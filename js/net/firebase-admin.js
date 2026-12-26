// 관리자 쪽 통신. 이 화면이 전원의 위치를 모아 초당 5번 중계하므로, 경기 중에는 관리자 화면을 켜 두어야 한다.
// 필요한 정보가 모두 서버에 있어서 새로고침하거나 다른 기기에서 로그인해도 그대로 이어진다.
import { MAX_PLAYERS, SNAPSHOT_HZ, START_LEAD_MS } from "../config.js";
import { netError, sleep, isDenied, within } from "./util.js";
import { encodeSnapshot } from "./codec.js";
import { createAggregator } from "./aggregator.js";

const CEREMONY_LEAD_MS = 1500; // 모든 휴대폰이 같은 순간에 시상식을 시작하도록 잠깐 뒤로 잡는다
const FORGET_MS = 30 * 60000; // 30분 넘게 끊긴 자리는 정리

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

export function createAdmin({ sdkUrl, config, events, ready, online, serverNow, write, fb, connected, state, slots }) {
  const tab = newId(); // 관리자 화면마다 다른 이름표. /game/lease에 적힌 화면만 진행을 맡는다
  let auth = null;
  let loggedIn = false;
  let leader = false;
  let synced = true; // 다시 접속한 직후, 끊긴 사이의 소식을 다 받기 전에는 false
  let agg = null;
  let closing = false;
  let lastTick = 0;
  let unsent = 0;
  const pidToIdx = new Map();
  const idxToPid = new Map();
  const progress = new Map(); // pid → 마지막 소식

  const game = (path = "") => fb().at("game" + path);

  // ── 로그인 ──
  async function loadAuth() {
    if (auth) return auth;
    await ready;
    const sdk = await import(sdkUrl + "firebase-auth.js");
    const instance = sdk.getAuth(fb().app);
    if (config.emulator) sdk.connectAuthEmulator(instance, `http://${config.emulator.host}:${config.emulator.authPort}`, { disableWarnings: true });
    await instance.authStateReady();
    auth = { sdk, instance };
    return auth;
  }

  async function adminLogin(password) {
    const { sdk, instance } = await loadAuth();
    await online();
    try {
      if (!instance.currentUser) await sdk.signInAnonymously(instance);
    } catch (e) {
      const off = /operation-not-allowed|admin-restricted|configuration-not-found/.test(e.code);
      throw netError(off ? "auth-disabled" : "offline", e);
    }
    const register = () => within(fb().set(fb().at("admins/" + instance.currentUser.uid), password));
    if (!(await permitted(register))) throw netError("wrong-password");
    await enter();
  }

  async function adminResume() {
    const { instance } = await loadAuth();
    if (!instance.currentUser) return false;
    await online();
    if (!(await permitted(takeLease))) return false;
    await enter();
    return true;
  }

  /** 규칙이 허락하면 true. 방금 한 로그인이 데이터베이스에 아직 전달되지 않았을 수 있어 몇 번 더 해 본다 */
  async function permitted(action) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await action();
        return true;
      } catch (e) {
        if (!isDenied(e)) throw e;
        await sleep(300);
      }
    }
    return false;
  }

  async function enter() {
    await takeLease();
    if (loggedIn) return;
    loggedIn = true;
    const { onValue, onChildAdded, onChildChanged, onChildRemoved } = fb();
    onValue(game("/owners"), (s) => {
      pidToIdx.clear(); idxToPid.clear();
      s.forEach((c) => { pidToIdx.set(c.val(), Number(c.key)); idxToPid.set(Number(c.key), c.val()); });
      for (const pid of progress.keys()) feed(pid);
    });
    const onProgress = (s) => { progress.set(s.key, s.val()); feed(s.key); if (Date.now() - lastTick > 400) tick(); };
    onChildAdded(game("/prog"), onProgress);
    onChildChanged(game("/prog"), onProgress);
    onChildRemoved(game("/prog"), (s) => progress.delete(s.key));
    onValue(game("/lease"), (s) => {
      if (!s.exists()) { claimEmptyLease(); return; }
      setLeader(s.val().id === tab);
    });
    events.on("connection", async (on) => {
      synced = false;
      if (!on) return;
      fb().onDisconnect(game("/lease")).remove().catch(() => {});
      await catchUp().then(() => { synced = true; }).catch(() => {});
    });
    events.on("state", refresh);
    setInterval(tick, 1000 / SNAPSHOT_HZ);
    if (state().phase !== "racing") tidy().catch(() => {});
  }

  /** 서버에 한 번 다녀온다. 답은 순서대로 오므로, 끝나면 밀린 소식을 모두 받은 상태다 */
  const catchUp = () => within(write("game/ping", fb().serverTimestamp()));

  // ── 진행 맡기 ──
  const takeLease = () => within(fb().set(game("/lease"), { id: tab }));
  const claimEmptyLease = () => fb().runTransaction(game("/lease"), (v) => (v ? undefined : { id: tab })).catch(() => {});

  function setLeader(on) {
    if (leader !== on || events.last("adminActive") === undefined) events.emit("adminActive", on);
    leader = on;
    refresh();
  }

  /** 단추를 누른 화면이 진행을 맡는다 */
  async function lead() {
    if (!loggedIn) throw netError("not-admin");
    if (!connected()) throw netError("offline");
    if (!leader) await takeLease();
  }

  // ── 모아서 중계 ──
  function refresh() {
    const s = state();
    if (!leader || s.phase !== "racing") { agg = null; return; }
    if (agg?.round === s.round) return;
    agg = createAggregator(s);
    const shot = events.last("snapshot");
    if (shot?.round === s.round) agg.resumeFrom(shot);
    for (const pid of progress.keys()) feed(pid);
  }

  function feed(pid) {
    const p = progress.get(pid);
    if (agg && p.r === agg.round && pidToIdx.has(pid)) agg.push(pidToIdx.get(pid), { x: p.x, v: p.v, t: p.t, finishMs: p.f ?? null });
  }

  function tick() {
    const t = serverNow() - state().startAt;
    if (!agg || !connected() || !synced || closing || t < 0) return;
    lastTick = Date.now();
    const { snapshot, done } = agg.tick(t, Date.now());
    if (unsent < 3) {
      unsent++;
      write("game/snap", encodeSnapshot(snapshot)).catch(() => {}).finally(() => { unsent--; });
    }
    if (done) closeRace();
  }

  /** 전원 완주. 서버에 다녀와서(밀린 소식을 모두 받은 뒤) 한 번 더 확인하고 끝낸다 */
  async function closeRace() {
    const { round } = agg;
    closing = true;
    try {
      await catchUp();
      if (agg?.round === round && agg.tick(serverNow() - state().startAt, Date.now()).done) await publishRanking();
    } catch (e) {
      console.warn("마무리를 다시 시도합니다", e);
    } finally { closing = false; }
  }

  function publishRanking() {
    const ranking = agg.ranking((idx) => slots().get(idx)?.n ?? "?");
    const x = new Float32Array(MAX_PLAYERS).fill(-1);
    const finish = new Map(ranking.map((r) => [r.idx, r.finishMs]));
    for (const idx of finish.keys()) x[idx] = 0;
    return within(fb().update(game(), {
      "state/phase": "ceremony",
      "state/ceremonyAt": serverNow() + CEREMONY_LEAD_MS,
      "state/ranking": JSON.stringify(ranking.map((r) => [r.idx, r.name, r.finishMs])),
      snap: encodeSnapshot({ round: agg.round, t: serverNow() - state().startAt, x, finish }),
    }));
  }

  // ── 단추 ──
  async function adminStart() {
    await lead();
    if (state().phase === "racing") throw netError("already-racing");
    const entrants = [...slots()].filter(([, s]) => s.o === 0).map(([idx]) => idx).sort((a, b) => a - b);
    if (!entrants.length) throw netError("no-players");
    await within(fb().update(game(), {
      state: { phase: "racing", round: state().round + 1, startAt: serverNow() + START_LEAD_MS, entrants: listOf(entrants) },
      prog: null,
      snap: null,
    }));
  }

  /** 기다리지 않고 지금 순위로 마무리. 아직 달리는 사람은 예상 기록으로 */
  async function adminFinishNow() {
    await lead();
    if (state().phase !== "racing") return;
    if (serverNow() < state().startAt) return adminLobby();
    while (!agg) await sleep(50);
    await publishRanking();
  }

  const listOf = (idxs) => `,${idxs.join(",")},`; // 규칙에서 ",3," 처럼 찾기 쉽게 양끝에도 쉼표
  const lobbyState = (round) => ({ phase: "lobby", round });

  async function adminLobby() {
    await lead();
    await within(fb().update(game(), { state: lobbyState(state().round), prog: null, snap: null }));
    tidy().catch(() => {});
  }

  async function adminKick(idx) {
    await lead();
    const pid = idxToPid.get(idx);
    agg?.remove(idx);
    const gone = { [`slots/${idx}`]: null, [`owners/${idx}`]: null };
    if (state().phase === "racing") gone["state/entrants"] = listOf(state().entrants.filter((i) => i !== idx));
    if (pid) Object.assign(gone, { [`players/${pid}`]: null, [`prog/${pid}`]: null });
    await within(fb().update(game(), gone));
  }

  async function adminClearAll() {
    await lead();
    await within(fb().update(game(), { state: lobbyState(state().round + 1), slots: null, owners: null, players: null, prog: null, snap: null }));
  }

  /** 지난 행사에서 남은 자리와 주인 없는 번호표 정리 */
  async function tidy() {
    const g = (await fb().get(game())).val() || {};
    const gone = {};
    const owners = Object.entries(g.owners || {}).filter(([, pid]) => pid);
    const alive = new Set();
    for (const [i, pid] of owners) {
      const slot = g.slots?.[i];
      if (slot && (slot.o === 0 || serverNow() - slot.o.at < FORGET_MS)) alive.add(pid);
      else gone[`owners/${i}`] = gone[`slots/${i}`] = null;
    }
    for (const pid of Object.keys(g.players || {})) if (!alive.has(pid)) gone[`players/${pid}`] = null;
    if (Object.keys(gone).length) await fb().update(game(), gone);
  }

  return { adminLogin, adminResume, adminStart, adminFinishNow, adminLobby, adminKick, adminClearAll };
}
