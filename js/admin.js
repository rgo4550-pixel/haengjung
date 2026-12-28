// 관리자 화면의 배선: 로그인하면 달리기왕과 줄다리기왕을 한 화면에서 함께 진행한다.
// 이 화면이 모든 선수의 소식을 모아 휴대폰으로 전달하므로, 경기하는 동안 열려 있어야 한다.
import { GAMES } from "./games.js";
import { createHub, createNet } from "./net.js";
import { createAdminUI } from "./admin-ui.js";

const demo = new URLSearchParams(location.search).has("demo") || "demo" in document.documentElement.dataset;
const hub = createHub({ demo });
// 게임마다 통신 하나와 마지막으로 받은 값. locked는 이 게임만 열지 못한 까닭(예: 새 서버 규칙을 게시하지 않음)
const rooms = new Map(GAMES.map(({ id }) => [id, {
  net: createNet({ demo, game: id }),
  now: { state: null, roster: new Map(), snapshot: null, ranking: null, connected: false, adminActive: true },
  locked: "connecting",
}]));
let call = null, inPanel = false;

const ui = createAdminUI(document.getElementById("admin"), {
  async login(password) { await enter((net) => net.adminLogin(password)); },
  call: (id) => hub.adminCall(id),
  net: (id) => rooms.get(id).net,
  retry: (id) => openRoom(id, resume),
});

/** 새로고침한 관리자는 암호 없이 이어서 */
async function resume(net) {
  if (!(await net.adminResume())) throw Object.assign(new Error("로그인이 필요해요"), { code: "not-admin" });
}

async function openRoom(id, logIn) {
  const room = rooms.get(id);
  try {
    await logIn(room.net);
    room.locked = null;
  } catch (e) {
    room.locked = e.code ?? "unknown";
    throw e;
  } finally { refresh(); }
}

/** 첫 게임이 열리면 들어간다. 다른 게임은 못 열어도 그 칸에만 안내한다 */
async function enter(logIn) {
  const [first, ...others] = GAMES;
  await openRoom(first.id, logIn);
  inPanel = true;
  ui.showPanel();
  refresh();
  keepAwake();
  await Promise.all(others.map(({ id }) => openRoom(id, logIn).catch((e) => console.warn(id, e))));
}

const isBusy = ({ now }) => now.state?.phase === "racing" || now.state?.phase === "match";

function refresh() {
  if (!inPanel) return;
  const views = {}, counts = {};
  for (const [id, { net, now, locked }] of rooms) {
    const players = [...now.roster.values()];
    const online = new Set(players.filter((p) => p.online !== false).map((p) => p.idx));
    const { state } = now;
    views[id] = {
      ...now, locked, players, online,
      snapshot: now.snapshot && now.snapshot.round === state?.round ? now.snapshot : null,
      elapsed: isBusy({ now }) ? net.serverNow() - state.startAt : 0,
    };
    if (!locked) counts[id] = online.size;
  }
  ui.update({ rooms: views, call, connected: rooms.get(GAMES[0].id).now.connected });
  hub.adminCounts(counts);
}

for (const { net, now } of rooms.values()) {
  net.on("state", (v) => { now.state = v; if (v.phase !== "ceremony") now.ranking = null; refresh(); });
  net.on("roster", (v) => { now.roster = v; refresh(); });
  net.on("snapshot", (v) => { now.snapshot = v; });
  net.on("ranking", (v) => { now.ranking = v; refresh(); });
  net.on("connection", (v) => { now.connected = v; refresh(); });
  net.on("adminActive", (v) => { now.adminActive = v; refresh(); });
}
hub.on("call", (id) => { call = id; refresh(); });
setInterval(refresh, 200);

// 화면이 꺼지면 중계가 멈추므로 켜 두고, 경기 중에 실수로 닫으려 하면 한 번 묻는다
async function keepAwake() {
  try { await navigator.wakeLock?.request("screen"); } catch { /* 지원하지 않는 기기 */ }
}
document.addEventListener("visibilitychange", () => { if (inPanel && !document.hidden) keepAwake(); });
addEventListener("beforeunload", (event) => { if (inPanel && !demo && [...rooms.values()].some(isBusy)) event.preventDefault(); });

// 체험판은 암호 없이 바로 연다(진짜 암호를 연습 화면에 적지 않도록)
try { await enter(demo ? (net) => net.adminLogin("") : resume); } catch { ui.showLogin(); }
