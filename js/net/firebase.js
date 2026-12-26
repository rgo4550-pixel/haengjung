// 참가자 쪽 통신. 데이터 모양(/game 아래, 보안은 database.rules.json):
//  state           {phase, round, startAt, entrants:",0,3,7,", ceremonyAt, ranking:JSON문자열}  관리자만 씀
//  snap            전원 위치 문자열(codec.js)                                                  관리자만 씀
//  slots/자리      {n:닉네임, o:접속 중이면 0, 끊기면 {k, at:끊긴 시각}}                       모두 읽음
//  owners/자리     그 자리 주인의 비밀 번호표(pid)                                              관리자만 읽음
//  players/pid     {i:자리, at:마지막 갱신, k:끊김 표시용 일회용 열쇠}                          관리자만 읽음
//  prog/pid        {r:판, x, v, t, f:완주 기록}                                                관리자만 읽음
// 참가자는 로그인하지 않는다. 대신 자기 휴대폰만 아는 pid로 "내 자리"임을 증명한다.
// 자리를 고칠 때는 players/pid/at도 같이 써야 하므로, pid를 모르면 남의 자리를 건드릴 수 없다.
// 연결이 끊길 때는 서버가 대신 쓰는데(onDisconnect) 이때는 한 곳에만 쓸 수 있어서, pid 대신 접속할 때마다
// 새로 만든 일회용 열쇠 k로 증명한다. k는 이미 끊긴 뒤에야 공개되고, 다시 접속하면 바뀌므로 알려져도 해가 없다.
import { MAX_PLAYERS, PROGRESS_HZ, TRACK_M } from "../config.js";
import { netError, sleep, isDenied, within } from "./util.js";
import { decodeSnapshot } from "./codec.js";
import { createAdmin } from "./firebase-admin.js";

const SDK = "https://www.gstatic.com/firebasejs/13.5.1/";
const CLAIM_KEY = "hj-claim";
const TAKEOVER_MS = 181000; // 빈자리가 없으면 3분 넘게 끊긴 자리를 새 사람이 쓴다(규칙의 180000보다 조금 길게)
const HIDE_MS = 60000; // 끊긴 지 1분이 넘은 사람은 대기실 명단에서 감춘다
const STUCK_MS = 5000; // 보낸 것이 이만큼 확인되지 않으면 연결을 새로 맺는다

const LOBBY = { phase: "lobby", round: 0, startAt: 0, entrants: [], ceremonyAt: 0 };

function randomKey(bytes) {
  const raw = String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)));
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}
const newPid = () => randomKey(16); // 22글자
const newKey = () => randomKey(6);
const offlineAt = (slot) => slot.o?.at || 0; // 접속 중이면 0

function safeStorage() {
  try { return globalThis.sessionStorage; } catch { return null; } // 쿠키 차단 환경
}

export function createFirebaseNet(events, config, storage = safeStorage()) {
  const { emit, on } = events;
  const configured = !!config.emulator || !!(config.apiKey && config.databaseURL);

  let fb = null; // {app, db, ...SDK 함수}
  let connected = false;
  let offset = null;
  let state = LOBBY;
  let slots = null; // Map<자리, {n, o}>
  let me = null; // {pid, idx, name}
  let rosterKey = "";

  emit("connection", false);
  emit("state", state);
  emit("roster", new Map());

  // ── 접속 ──
  async function loadSdk() {
    for (let attempt = 1; ; attempt++) {
      try {
        const [app, database] = await Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-database.js")]);
        return { ...app, ...database };
      } catch (e) {
        if (attempt === 5) throw netError("offline", e);
        await sleep(1000 * attempt);
      }
    }
  }

  async function connect() {
    if (!configured) throw netError("unconfigured");
    const sdk = await loadSdk();
    const { emulator, ...options } = config;
    if (emulator) {
      options.apiKey ||= "demo";
      options.projectId ||= "demo-run";
      options.databaseURL ||= `https://${options.projectId}-default-rtdb.firebaseio.com`;
    }
    // 관리자 로그인 기억은 앱 이름별로 저장되므로 이름이 늘 같아야 한다(시험에서 여러 개를 띄울 때만 다르게)
    const app = sdk.initializeApp(options, sdk.getApps().length ? newPid() : "haengjung");
    const db = sdk.getDatabase(app);
    if (emulator) sdk.connectDatabaseEmulator(db, emulator.host, emulator.port);
    fb = { ...sdk, app, db, at: (path) => sdk.ref(db, path) };

    fb.onValue(fb.at(".info/serverTimeOffset"), (s) => {
      // 통신이 느릴수록 실제보다 작게 나오므로 가장 큰 값이 가장 정확하다. 크게 다르면 휴대폰 시계가 바뀐 것
      const v = s.val() || 0;
      offset = offset === null || Math.abs(v - offset) > 2000 ? v : Math.max(offset, v);
    });
    fb.onValue(fb.at(".info/connected"), (s) => {
      connected = s.val() === true;
      if (connected && me) announce();
      emit("connection", connected);
    });
    fb.onValue(fb.at("game/state"), (s) => onState(s.val()));
    fb.onValue(fb.at("game/snap"), (s) => {
      const text = s.val();
      if (text) emit("snapshot", decodeSnapshot(text, TRACK_M));
      else events.forget("snapshot");
    });
    fb.onValue(fb.at("game/slots"), onSlots);
    setInterval(emitRoster, 15000);
    return fb;
  }

  const ready = connect();
  ready.catch((e) => { if (e.code !== "unconfigured") console.error(e); });

  const serverNow = () => Date.now() + (offset || 0);

  async function online() {
    await ready;
    await within((async () => { while (!connected || !slots) await sleep(50); })());
  }

  // ── 받기 ──
  function onState(v) {
    state = v
      ? {
          phase: v.phase, round: v.round, startAt: v.startAt || 0, ceremonyAt: v.ceremonyAt || 0,
          entrants: (v.entrants || "").split(",").filter(Boolean).map(Number),
        }
      : LOBBY;
    emitRoster();
    if (state.phase === "ceremony") emit("ranking", JSON.parse(v.ranking || "[]").map(([idx, name, finishMs]) => ({ idx, name, finishMs })));
    else events.forget("ranking");
    emit("state", state);
  }

  function onSlots(snap) {
    slots = new Map();
    snap.forEach((c) => { slots.set(Number(c.key), c.val()); });
    if (me && connected) {
      const mine = slots.get(me.idx);
      if (!mine) return lose();
      if (offlineAt(mine)) announce(); // 예전 연결이 뒤늦게 끊기며 '오프라인'으로 바꿔 놓은 경우
    }
    emitRoster();
  }

  function emitRoster() {
    if (!slots) return;
    const now = serverNow();
    const racing = state.phase !== "lobby";
    const roster = new Map();
    for (const [idx, slot] of slots) {
      const off = offlineAt(slot);
      const visible = !off || now - off < HIDE_MS || idx === me?.idx || (racing && state.entrants.includes(idx));
      if (visible) roster.set(idx, { idx, name: slot.n, online: !off });
    }
    const key = JSON.stringify([...roster.values()]);
    if (key === rosterKey) return;
    rosterKey = key;
    emit("roster", roster);
  }

  // ── 내 자리 ──
  const saved = () => { try { return JSON.parse(storage.getItem(CLAIM_KEY)); } catch { return null; } };
  function save(claim) {
    try {
      if (claim) storage.setItem(CLAIM_KEY, JSON.stringify(claim));
      else storage.removeItem(CLAIM_KEY);
    } catch { /* 저장할 수 없으면 새로고침 복귀만 안 된다 */ }
  }
  const hello = ({ pid, idx }, k) => ({
    [`slots/${idx}/o`]: 0,
    [`players/${pid}/at`]: fb.serverTimestamp(),
    [`players/${pid}/k`]: k,
  });
  const goodbye = ({ idx }) => fb.onDisconnect(fb.at(`game/slots/${idx}/o`));
  /** 끊기면 서버가 대신 끊긴 시각을 적게 한다 */
  const holdOn = (claim, k) => goodbye(claim).set({ k, at: fb.serverTimestamp() }).catch(() => {});

  /** 접속 중이라고 알린다 */
  async function announce() {
    const claim = me, k = newKey();
    try {
      await fb.update(fb.at("game"), hello(claim, k));
      holdOn(claim, k);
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

  function settle(claim, k) {
    me = claim;
    save(claim);
    holdOn(claim, k);
    emitRoster();
    return { idx: claim.idx, name: claim.name };
  }

  /** 저장해 둔 자리로 돌아가기. 이미 남의 자리면 null */
  async function reclaim(claim, name = claim.name) {
    const k = newKey();
    try {
      await within(fb.update(fb.at("game"), { ...hello(claim, k), [`slots/${claim.idx}/n`]: name }));
      return settle({ ...claim, name }, k);
    } catch (e) {
      if (!isDenied(e)) throw e;
      save(null);
      return null;
    }
  }

  async function join(name) {
    await online();
    const old = me || saved();
    if (old) {
      const back = await reclaim(old, name);
      if (back) return { idx: back.idx };
    }
    const tried = new Set();
    for (let attempt = 0; attempt < 40; attempt++) {
      const all = Array.from({ length: MAX_PLAYERS }, (_, i) => i);
      let free = all.filter((i) => !slots.has(i));
      if (!free.length) free = all.filter((i) => offlineAt(slots.get(i)) && offlineAt(slots.get(i)) < serverNow() - TAKEOVER_MS);
      if (!free.length) throw netError("full");
      let pool = free.filter((i) => !tried.has(i));
      if (!pool.length) { tried.clear(); pool = free; }
      // 앞자리부터 채우되, 동시에 여러 명이 들어와도 덜 겹치도록 그 안에서 무작위로
      const idx = pool[Math.floor(Math.random() * Math.min(pool.length, 10 + attempt * 8))];
      const claim = { pid: newPid(), idx, name }, k = newKey();
      save(claim); // 응답을 못 받고 끊겨도 다음 시도에서 이 자리를 되찾는다
      try {
        await within(fb.update(fb.at("game"), {
          [`owners/${idx}`]: claim.pid,
          [`players/${claim.pid}`]: { i: String(idx), at: fb.serverTimestamp(), k },
          [`slots/${idx}`]: { n: name, o: 0 },
        }));
        settle(claim, k);
        return { idx };
      } catch (e) {
        if (!isDenied(e)) throw e;
        save(null);
        tried.add(idx);
        await sleep(30 + Math.random() * 120);
      }
    }
    throw netError("full");
  }

  async function resume() {
    const claim = saved();
    if (!claim || !configured) return null;
    await online();
    return reclaim(claim);
  }

  // ── 내 위치 보내기 ──
  let lastSent = 0;
  let waiting = 0; // 아직 확인받지 못한 전송 수
  let finishRound = null; // 완주 기록을 보내는 중이거나 보낸 판
  let lastReset = 0;

  async function write(path, value) {
    const timer = setTimeout(() => {
      // 화면을 껐다 켜면 연결이 살아 있는 척할 때가 있다. 끊고 다시 맺으면 SDK가 밀린 것을 이어 보낸다
      if (!connected || Date.now() - lastReset < 10000) return;
      lastReset = Date.now();
      fb.goOffline(fb.db);
      fb.goOnline(fb.db);
    }, STUCK_MS);
    try { return await fb.set(fb.at(path), value); } finally { clearTimeout(timer); }
  }

  async function deliverFinish(round, finishMs) {
    const f = Math.round(finishMs);
    while (me && state.phase === "racing" && state.round === round) {
      try {
        await write("game/prog/" + me.pid, { r: round, x: TRACK_M, v: 0, t: f, f });
        return;
      } catch { await sleep(700); }
    }
  }

  function sendProgress({ x, v, t, finishMs }) {
    if (!me || !fb || state.phase !== "racing" || !state.entrants.includes(me.idx)) return;
    if (finishMs != null) {
      if (finishRound === state.round) return;
      finishRound = state.round;
      deliverFinish(state.round, finishMs);
      return;
    }
    const now = Date.now();
    if (!connected || t <= 0 || waiting >= 2 || now - lastSent < 1000 / PROGRESS_HZ) return;
    lastSent = now;
    waiting++;
    const r2 = (n) => Math.round(n * 100) / 100;
    write("game/prog/" + me.pid, { r: state.round, x: r2(x), v: r2(v), t: Math.round(t) })
      .catch(() => {}) // 막 끝난 판에 보낸 것 등. 다음 위치가 곧 다시 간다
      .finally(() => { waiting--; });
  }

  const admin = createAdmin({
    sdkUrl: SDK, config, events, ready, online, serverNow, write,
    fb: () => fb, connected: () => connected, state: () => state, slots: () => slots,
  });

  return { on, serverNow, join, resume, sendProgress, ...admin };
}
