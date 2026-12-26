// 관리자 화면: 로그인하면 이 화면이 모든 선수의 위치를 모아 휴대폰으로 중계한다.
import { createNet } from "./net.js";
import { createAdminUI } from "./admin-ui.js";

const demo = new URLSearchParams(location.search).has("demo");
const net = createNet({ demo });
const now = { state: null, roster: new Map(), snapshot: null, ranking: null, connected: false, adminActive: true };
let inPanel = false;

const ui = createAdminUI(document.getElementById("admin"), {
  async login(password) { await net.adminLogin(password); openPanel(); },
  start: () => net.adminStart(),
  finishNow: () => net.adminFinishNow(),
  lobby: () => net.adminLobby(),
  kick: (idx) => net.adminKick(idx),
  clearAll: () => net.adminClearAll(),
});

function openPanel() {
  inPanel = true;
  ui.showPanel();
  refresh();
  keepAwake();
}

function refresh() {
  if (!inPanel || !now.state) return;
  const racing = now.state.phase === "racing";
  const snapshot = now.snapshot && now.snapshot.round === now.state.round ? now.snapshot : null;
  ui.update({
    ...now,
    snapshot,
    online: [...now.roster.values()].filter((p) => p.online !== false).map((p) => p.idx),
    finishCount: snapshot ? snapshot.finish.size : 0,
    elapsed: racing ? net.serverNow() - now.state.startAt : 0,
  });
}

net.on("state", (v) => { now.state = v; if (v.phase !== "ceremony") now.ranking = null; refresh(); });
net.on("roster", (v) => { now.roster = v; refresh(); });
net.on("snapshot", (v) => { now.snapshot = v; });
net.on("ranking", (v) => { now.ranking = v; refresh(); });
net.on("connection", (v) => { now.connected = v; refresh(); });
net.on("adminActive", (v) => { now.adminActive = v; refresh(); });
setInterval(refresh, 200);

// 경기 중 화면이 꺼지면 중계가 멈추므로 화면을 켜 둔다
async function keepAwake() {
  try { await navigator.wakeLock?.request("screen"); } catch { /* 지원하지 않는 기기 */ }
}
document.addEventListener("visibilitychange", () => { if (inPanel && !document.hidden) keepAwake(); });

if (await net.adminResume?.().catch(() => false)) openPanel();
else ui.showLogin();
