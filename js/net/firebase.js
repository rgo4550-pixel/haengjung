// 게임 방 하나의 자리·이름·접속. 모든 게임이 같은 코드를 쓴다(js/net/run.js, js/net/tug.js가 게임별 부분).
// 데이터 모양(base = 달리기왕은 /game, 그 밖은 /rooms/게임. 보안은 database.rules.json):
//  state           경기 진행 상태. 모양은 게임마다 다르고 {phase, round, startAt, entrants:",0,3,7,"}는 공통  관리자만 씀
//  snap            경기 중계 문자열                                                            관리자만 씀
//  slots/자리      {n:닉네임, o:접속 중이면 0, 끊기면 {k, at:끊긴 시각}}                       모두 읽음
//  owners/자리     그 자리 주인의 비밀 번호표(pid)                                              관리자만 읽음
//  players/pid     {i:자리, at:마지막 갱신, k:끊김 표시용 일회용 열쇠}                          관리자만 읽음
//  prog/pid        경기 중인 선수의 소식 {r:판, t:출발 뒤 ms, …게임별 숫자}                     관리자만 읽음
//  lease, memo     진행을 맡은 관리자 화면, 관리자용 메모                                       관리자만 읽음
// 참가자는 로그인하지 않는다. 대신 자기 휴대폰만 아는 pid로 "내 자리"임을 증명한다.
// 자리를 고치거나 비울 때는 players/pid도 같이 써야 하므로, pid를 모르면 남의 자리를 건드릴 수 없다.
// 연결이 끊길 때는 서버가 대신 쓰는데(onDisconnect) 이때는 한 곳에만 쓸 수 있어서, pid 대신 접속할 때마다
// 새로 만든 일회용 열쇠 k로 증명한다. k는 이미 끊긴 뒤에야 공개되고, 다시 접속하면 바뀌므로 알려져도 해가 없다.
import { MAX_PLAYERS } from "../config.js";
import { netError, sleep, isDenied, within } from "./util.js";

const TAKEOVER_MS = 181000; // 빈자리가 없으면 3분 넘게 끊긴 자리를 새 사람이 쓴다(규칙의 180000보다 조금 길게)
const HIDE_MS = 60000; // 끊긴 지 1분이 넘은 사람은 대기실 명단에서 감춘다

function randomKey(bytes) {
  const raw = String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)));
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}
const newPid = () => randomKey(16); // 22글자
const newKey = () => randomKey(6);
const offlineAt = (slot) => slot.o?.at || 0; // 접속 중이면 0

/**
 * link: js/net/link.js의 연결, events: 이 방의 알림
 * game: {
 *   base, claimKey        자료 위치, 새로고침 복귀용 저장 이름(게임마다 다르다)
 *   onState(값|null)      state가 바뀜
 *   onSnap(문자열|null)   snap이 바뀜
 *   holds(자리)           끊기거나 나가도 자리를 남겨 두어야 하는지(지금 경기·대회에 나온 선수)
 * }
 */
export function createRoom(link, events, storage, { base, claimKey, onState, onSnap, holds }) {
  const { emit } = events;
  let fb = null;
  let slots = null; // Map<자리, {n, o}>
  let me = null; // {pid, idx, name}
  let key = null; // 지금 접속의 일회용 열쇠
  let rosterKey = "";
  let closed = false; // leave()로 나간 방
  let noRules = false; // 이 방을 여는 보안 규칙이 아직 게시되지 않음
  const cleanups = [];

  emit("connection", false);
  emit("roster", new Map());

  // ── 구독 ──
  const at = (path = "") => fb.at(base + path);
  function subscribe() {
    noRules = false;
    const watch = (path, cb) => cleanups.push(fb.onValue(at(path), cb, (e) => { if (isDenied(e)) noRules = true; }));
    watch("/state", (s) => onState(s.val()));
    watch("/snap", (s) => onSnap(s.val()));
    watch("/slots", onSlots);
  }
  link.ready.then((sdk) => {
    if (closed) return;
    fb = sdk;
    subscribe();
    const timer = setInterval(emitRoster, 15000);
    cleanups.push(() => clearInterval(timer));
  }, () => {});
  cleanups.push(link.on("connection", (on) => {
    if (on && me) announce();
    emit("connection", on);
  }));

  async function online() {
    await link.ready;
    if (noRules && !closed) subscribe(); // 거절된 구독은 끊긴다. 그사이 규칙을 게시했으면 이번에는 열린다
    await within((async () => {
      while (!link.connected || !slots) {
        if (closed) throw netError("left");
        if (noRules) throw netError("rules");
        await sleep(50);
      }
    })());
  }

  // ── 명단 ──
  function onSlots(snap) {
    slots = new Map();
    snap.forEach((c) => { slots.set(Number(c.key), c.val()); });
    if (me && link.connected) {
      const mine = slots.get(me.idx);
      if (!mine) return lose();
      if (offlineAt(mine)) announce(); // 예전 연결이 뒤늦게 끊기며 '오프라인'으로 바꿔 놓은 경우
    }
    emitRoster();
  }

  function emitRoster() {
    if (!slots) return;
    const now = link.serverNow();
    const roster = new Map();
    for (const [idx, slot] of slots) {
      const off = offlineAt(slot);
      const visible = !off || now - off < HIDE_MS || idx === me?.idx || holds(idx);
      if (visible) roster.set(idx, { idx, name: slot.n, online: !off });
    }
    const text = JSON.stringify([...roster.values()]);
    if (text === rosterKey) return;
    rosterKey = text;
    emit("roster", roster);
  }

  // ── 내 자리 ──
  const saved = () => { try { return JSON.parse(storage.getItem(claimKey)); } catch { return null; } };
  function save(claim) {
    try {
      if (claim) storage.setItem(claimKey, JSON.stringify(claim));
      else storage.removeItem(claimKey);
    } catch { /* 저장할 수 없으면 새로고침 복귀만 안 된다 */ }
  }
  const hello = ({ pid, idx }, k) => ({
    [`slots/${idx}/o`]: 0,
    [`players/${pid}/at`]: fb.serverTimestamp(),
    [`players/${pid}/k`]: k,
  });
  const goodbye = ({ idx }) => fb.onDisconnect(at(`/slots/${idx}/o`));
  /** 끊기면 서버가 대신 끊긴 시각을 적게 한다 */
  function holdOn(claim, k) {
    key = k;
    goodbye(claim).set({ k, at: fb.serverTimestamp() }).catch(() => {});
  }

  /** 접속 중이라고 알린다 */
  async function announce() {
    const claim = me, k = newKey();
    try {
      await fb.update(at(), hello(claim, k));
      if (me === claim) holdOn(claim, k);
    } catch (e) {
      if (me === claim && isDenied(e)) lose();
    }
  }

  /** 관리자가 내보냈거나, 오래 끊긴 사이 자리가 다른 사람에게 넘어감 */
  function lose() {
    goodbye(me).cancel().catch(() => {});
    me = null;
    save(null);
    emitRoster();
    emit("kicked", true);
  }

  async function settle(claim, k) {
    me = claim;
    save(claim);
    holdOn(claim, k);
    if (closed) { // 입장하는 사이에 나감
      await giveUpSeat();
      throw netError("left");
    }
    emitRoster();
    return { idx: claim.idx, name: claim.name };
  }

  /** 저장해 둔 자리로 돌아가기. 이미 남의 자리면 null */
  async function reclaim(claim, name = claim.name) {
    const k = newKey();
    try {
      await within(fb.update(at(), { ...hello(claim, k), [`slots/${claim.idx}/n`]: name }));
    } catch (e) {
      if (!isDenied(e)) throw e;
      save(null);
      return null;
    }
    return settle({ ...claim, name }, k);
  }

  async function join(name) {
    await online();
    const old = me || saved();
    if (old) {
      const back = await reclaim(old, name);
      if (back) return { idx: back.idx };
    }
    const tried = new Set();
    for (let attempt = 0; attempt < 40 && !closed; attempt++) {
      const all = Array.from({ length: MAX_PLAYERS }, (_, i) => i);
      let free = all.filter((i) => !slots.has(i));
      if (!free.length) free = all.filter((i) => offlineAt(slots.get(i)) && offlineAt(slots.get(i)) < link.serverNow() - TAKEOVER_MS);
      if (!free.length) throw netError("full");
      let pool = free.filter((i) => !tried.has(i));
      if (!pool.length) { tried.clear(); pool = free; }
      // 앞자리부터 채우되, 동시에 여러 명이 들어와도 덜 겹치도록 그 안에서 무작위로
      const idx = pool[Math.floor(Math.random() * Math.min(pool.length, 10 + attempt * 8))];
      const claim = { pid: newPid(), idx, name }, k = newKey();
      save(claim); // 응답을 못 받고 끊겨도 다음 시도에서 이 자리를 되찾는다
      try {
        await within(fb.update(at(), {
          [`owners/${idx}`]: claim.pid,
          [`players/${claim.pid}`]: { i: String(idx), at: fb.serverTimestamp(), k },
          [`slots/${idx}`]: { n: name, o: 0 },
        }));
      } catch (e) {
        if (!isDenied(e)) throw e;
        save(null);
        tried.add(idx);
        await sleep(30 + Math.random() * 120);
        continue;
      }
      await settle(claim, k);
      return { idx };
    }
    throw netError(closed ? "left" : "full");
  }

  async function resume() {
    const claim = saved();
    if (!claim || !link.configured) return null;
    await online();
    return reclaim(claim);
  }

  // ── 나가기 ──
  /** 자리를 비우고 모든 구독을 끊는다. 언제 불러도, 여러 번 불러도 안전하다 */
  async function leave() {
    if (closed) return;
    closed = true;
    cleanups.forEach((off) => off());
    if (me) await giveUpSeat();
  }

  /** 경기 중인 선수의 자리는 이름과 함께 남겨 두고 '끊김'으로만 바꾼다(다시 들어오면 그 자리로 돌아온다) */
  async function giveUpSeat() {
    const claim = me, k = key;
    me = null;
    const markOffline = () => fb.set(at(`/slots/${claim.idx}/o`), { k, at: fb.serverTimestamp() });
    const giveUp = async () => {
      if (holds(claim.idx)) return markOffline();
      try {
        await fb.update(at(), { [`slots/${claim.idx}`]: null, [`owners/${claim.idx}`]: null, [`players/${claim.pid}`]: null });
        if (saved()?.pid === claim.pid) save(null);
      } catch (e) {
        if (isDenied(e)) await markOffline(); // 예전 규칙에서는 자리를 지울 수 없다
      }
    };
    const done = giveUp();
    goodbye(claim).cancel().catch(() => {});
    await within(done, 3000).catch(() => {}); // 인터넷이 끊겨 있으면 다시 이어질 때 처리된다
  }

  return {
    link, base, at, online, join, resume, leave, emitRoster, cleanups,
    get me() { return me; },
    get slots() { return slots; },
    get closed() { return closed; },
  };
}
