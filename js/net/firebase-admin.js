// 관리자 쪽 공통: 로그인, 진행 맡기(lease), 선수 소식 모으기, 내보내기, 비우기. 게임별 심판은 referee가 맡는다.
// 이 화면이 전원의 소식을 모아 초당 5번 중계하므로, 경기 중에는 관리자 화면을 켜 두어야 한다.
// 필요한 정보가 모두 서버에 있어서 새로고침하거나 다른 기기에서 로그인해도 그대로 이어진다.
import { SNAPSHOT_HZ } from "../config.js";
import { netError, isDenied, within } from "./util.js";

const FORGET_MS = 30 * 60000; // 30분 넘게 끊긴 자리는 정리

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
/** 규칙에서 ",3," 처럼 찾기 쉽게 양끝에도 쉼표 */
export const listOf = (idxs) => `,${idxs.join(",")},`;

/**
 * createReferee(desk) → {
 *   refresh()             state가 바뀌거나 진행을 맡거나 놓음
 *   feed(자리, 소식)      선수의 prog
 *   tick()                초당 5번. desk.ready일 때만 불린다
 *   canTidy()             오래된 자리를 치워도 되는지
 *   kickPatch(자리)       내보낼 때 함께 고칠 값
 *   clearedState()        전체 비우기 뒤의 state
 *   actions               이 게임의 단추들(net에 그대로 붙는다)
 * }
 */
export function createAdmin(room, events, createReferee) {
  const { link, at } = room;
  const tab = newId(); // 관리자 화면마다 다른 이름표. lease에 적힌 화면만 진행을 맡는다
  let loggedIn = false;
  let leader = false;
  let synced = true; // 다시 접속한 직후, 끊긴 사이의 소식을 다 받기 전에는 false
  let lastTick = 0;
  let unsent = 0; // 아직 확인받지 못한 중계
  const pidToIdx = new Map();
  const idxToPid = new Map();
  const progress = new Map(); // pid → 마지막 소식
  let memo = null;

  const update = (patch) => within(link.fb.update(at(), patch));
  /** 서버에 한 번 다녀온다. 답은 순서대로 오므로, 끝나면 밀린 소식을 모두 받은 상태다 */
  const catchUp = () => within(link.write(room.base + "/ping", link.fb.serverTimestamp()));

  const desk = {
    room, lead, update, catchUp, tidy,
    get leader() { return leader; },
    /** 관리자 화면끼리만 보는 메모(/memo) */
    get memo() { return memo; },
    /** 모아 둔 소식을 심판에게 처음부터 다시 */
    replay() { for (const pid of progress.keys()) feed(pid); },
    onlineSeats: () => [...room.slots].filter(([, s]) => s.o === 0).map(([idx]) => idx).sort((a, b) => a - b),
    /** 중계 문자열 보내기. 밀리면 건너뛴다 */
    relay(text) {
      if (unsent >= 3) return;
      unsent++;
      link.write(room.base + "/snap", text).catch(() => {}).finally(() => { unsent--; });
    },
  };
  const referee = createReferee(desk);

  function feed(pid) {
    if (pidToIdx.has(pid)) referee.feed(pidToIdx.get(pid), progress.get(pid));
  }
  function tick() {
    if (!leader || !synced || !link.connected) return;
    lastTick = Date.now();
    referee.tick();
  }

  // ── 로그인 ──
  async function adminLogin(password) {
    await room.online();
    await link.login(password);
    await enter();
  }

  async function adminResume() {
    if (!(await link.signedIn())) return false;
    await room.online();
    if (!(await link.permitted(takeLease))) return false;
    await enter();
    return true;
  }

  async function enter() {
    await takeLease();
    if (loggedIn || room.closed) return;
    loggedIn = true;
    const { onValue, onChildAdded, onChildChanged, onChildRemoved, onDisconnect } = link.fb;
    const { cleanups } = room;
    cleanups.push(onValue(at("/owners"), (s) => {
      pidToIdx.clear(); idxToPid.clear();
      s.forEach((c) => { pidToIdx.set(c.val(), Number(c.key)); idxToPid.set(Number(c.key), c.val()); });
      desk.replay();
    }));
    const onProgress = (s) => { progress.set(s.key, s.val()); feed(s.key); if (Date.now() - lastTick > 400) tick(); };
    cleanups.push(onChildAdded(at("/prog"), onProgress), onChildChanged(at("/prog"), onProgress));
    cleanups.push(onChildRemoved(at("/prog"), (s) => progress.delete(s.key)));
    cleanups.push(onValue(at("/memo"), (s) => { memo = s.val(); }));
    cleanups.push(onValue(at("/lease"), (s) => {
      if (!s.exists()) { claimEmptyLease(); return; }
      setLeader(s.val().id === tab);
    }));
    cleanups.push(events.on("connection", async (on) => {
      synced = false;
      if (!on) return;
      onDisconnect(at("/lease")).remove().catch(() => {});
      await catchUp().then(() => { synced = true; }).catch(() => {});
    }));
    cleanups.push(events.on("state", () => referee.refresh()));
    const timer = setInterval(tick, 1000 / SNAPSHOT_HZ);
    cleanups.push(() => { clearInterval(timer); leaveDesk(); });
    // 새 방의 첫 관리자. 상태가 있어야 참가자가 자리를 잡을 수 있다(아무 이름으로나 방을 만들지 못하게 막은 규칙)
    if (!(await link.fb.get(at("/state"))).exists()) await update({ state: referee.clearedState() }).catch(() => {});
    if (referee.canTidy()) tidy().catch(() => {});
  }

  function leaveDesk() {
    if (!leader || !link.connected) return;
    leader = false;
    link.fb.onDisconnect(at("/lease")).cancel().catch(() => {});
    link.fb.remove(at("/lease")).catch(() => {});
  }

  // ── 진행 맡기 ──
  const takeLease = () => within(link.fb.set(at("/lease"), { id: tab }));
  const claimEmptyLease = () => link.fb.runTransaction(at("/lease"), (v) => (v ? undefined : { id: tab })).catch(() => {});

  function setLeader(on) {
    if (leader !== on || events.last("adminActive") === undefined) events.emit("adminActive", on);
    leader = on;
    referee.refresh();
  }

  /** 단추를 누른 화면이 진행을 맡는다 */
  async function lead() {
    if (!loggedIn) throw netError("not-admin");
    if (!link.connected) throw netError("offline");
    if (!leader) await takeLease();
  }

  // ── 자리 ──
  async function adminKick(idx) {
    await lead();
    const pid = idxToPid.get(idx);
    const gone = { [`slots/${idx}`]: null, [`owners/${idx}`]: null, ...referee.kickPatch(idx) };
    if (pid) Object.assign(gone, { [`players/${pid}`]: null, [`prog/${pid}`]: null });
    await update(gone);
  }

  async function adminClearAll() {
    await lead();
    await update({ state: referee.clearedState(), slots: null, owners: null, players: null, prog: null, snap: null, memo: null });
  }

  /** 지난 행사에서 남은 자리와 주인 없는 번호표 정리 */
  async function tidy() {
    const g = (await link.fb.get(at())).val() || {};
    const gone = {};
    const owners = Object.entries(g.owners || {}).filter(([, pid]) => pid);
    const alive = new Set();
    for (const [i, pid] of owners) {
      const slot = g.slots?.[i];
      if (slot && (slot.o === 0 || link.serverNow() - slot.o.at < FORGET_MS)) alive.add(pid);
      else gone[`owners/${i}`] = gone[`slots/${i}`] = null;
    }
    for (const pid of Object.keys(g.players || {})) if (!alive.has(pid)) gone[`players/${pid}`] = null;
    if (Object.keys(gone).length) await link.fb.update(at(), gone);
  }
  return { adminLogin, adminResume, adminKick, adminClearAll, ...referee.actions };
}
