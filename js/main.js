// 참가자 화면: 각 담당 모듈(그래픽·물리·서버·화면·타격감)을 하나의 게임으로 묶는다.
import { TRACK_M, MAX_PLAYERS } from "./config.js";
import { createNet } from "./net.js";
import { createInterpolator } from "./net/interp.js";
import { createRunner, tap, advance, speedRatio, rank } from "./physics.js";
import { createScene } from "./scene.js";
import { createUI } from "./ui.js";
import { createTapButton, createFx, sound } from "./fx.js";

const demo = new URLSearchParams(location.search).has("demo") || "demo" in document.documentElement.dataset;
const $ = (id) => document.getElementById(id);
const SAVE_KEY = "hj-run";

// 시상식 진행표: 모두 같은 서버 시각을 기준으로 움직여 휴대폰마다 동시에 보인다
const CEREMONY = [
  { at: 0, stage: 0 },
  { at: 1400, drum: true }, // 북소리는 1.6초 뒤에 '쾅' 하고 끝난다
  { at: 3000, stage: 1 },
  { at: 5900, drum: true },
  { at: 7500, stage: 2 },
  { at: 10900, drum: true },
  { at: 12500, stage: 3 },
  { at: 19000, stage: 4 }, // 순위표
];

const ui = createUI($("app"));
const fx = createFx($("fx"));
const net = createNet({ demo });
let scene;
try {
  scene = createScene($("scene"));
} catch (e) {
  console.error(e);
  ui.showFatal("이 휴대폰에서는 3D 화면을 열 수 없어요", "크롬이나 사파리 최신 버전에서 다시 열어 주세요.");
  throw e;
}

const xs = new Float32Array(MAX_PLAYERS).fill(-1);
const vs = new Float32Array(MAX_PLAYERS);
const finish = new Map();
const world = { x: xs, v: vs, finish };
const hud = { rank: 0, total: 0, t: 0, x: 0, v: 0, xs, finish, entrants: [], myIdx: null, roster: new Map(), colorOf: scene.colorOf };

let state = null, roster = new Map(), ranking = null;
let me = null;            // {idx, name}
let entered = false;      // 게임 방법 팝업까지 닫았는지
let view = "";            // 지금 보여 주는 화면(같은 화면을 두 번 그리지 않게)
let runner = createRunner(), goPerf = 0, running = false;
let interp = createInterpolator();
let lastCount = -1, lastStep = -1, lastSave = 0;

const raceTime = (perf) => perf - goPerf;
const syncClock = () => { goPerf = performance.now() + state.startAt - net.serverNow(); };

const button = createTapButton($("tapHost"), {
  onTap(stamp, pos) {
    if (!running || !tap(runner, raceTime(stamp))) return false;
    const power = speedRatio(runner.v);
    fx.tapBurst(pos.x - fxBox.left, pos.y - fxBox.top, power);
    scene.punch(power);
    sound.play("tap", { power });
    return true;
  },
});
button.setEnabled(false);

let fxBox = $("fx").getBoundingClientRect();
const fit = () => { scene.setViewport({ bottom: ui.panelHeight(), top: ui.hudHeight?.() ?? 0 }); fx.resize(); fxBox = $("fx").getBoundingClientRect(); };
addEventListener("resize", fit);

// ── 새로고침해도 이어 달리기 ──
function save(now) {
  if (now - lastSave < 500) return;
  lastSave = now;
  try { sessionStorage.setItem(SAVE_KEY, JSON.stringify({ round: state.round, runner })); } catch { /* 저장 불가 환경 */ }
}
function restore() {
  runner = createRunner();
  try {
    const s = JSON.parse(sessionStorage.getItem(SAVE_KEY));
    if (s && s.round === state.round && state.startAt < net.serverNow()) runner = Object.assign(createRunner(s.runner), { finishMs: s.runner.finishMs });
  } catch { /* 저장된 기록 없음 */ }
}

// ── 화면 전환 ──
function show(next) {
  if (view === next) return false;
  view = next;
  requestAnimationFrame(fit);
  return true;
}

function resetRace() {
  finish.clear();
  xs.fill(-1); vs.fill(0);
  interp = createInterpolator();
  lastCount = -1; lastStep = -1; ranking = null;
  running = false;
  button.setEnabled(false); button.setSpeed(0); fx.speedLines(0);
}

function onState(s) {
  const fresh = !state || s.round !== state.round || s.phase !== state.phase;
  state = s;
  hud.entrants = s.entrants || [];
  if (!fresh) return;
  if (s.phase === "lobby") resetRace();
  if (s.phase === "racing") { resetRace(); syncClock(); restore(); }
  if (s.phase === "ceremony") { running = false; button.setEnabled(false); button.setSpeed(0); fx.speedLines(0); }
  render();
}

const racingMe = () => me && hud.entrants.includes(me.idx);

function render() {
  if (!entered || !state) return;
  if (state.phase === "lobby") {
    if (show("lobby")) scene.setMode("lobby");
    ui.showLobby({ count: roster.size, names: [...roster.values()].map((p) => p.name), me: me.name });
  } else if (state.phase === "racing") {
    const watching = !racingMe();
    if (show("race" + state.round)) {
      scene.setMode(watching ? "watch" : "race");
      ui.showRace({ watching });
      if (!watching && runner.finishMs != null) finished(false);
    }
  }
}

function finished(celebrate) {
  running = false;
  button.setEnabled(false); button.setSpeed(0); fx.speedLines(0);
  finish.set(me.idx, runner.finishMs);
  const r = rank({ x: xs, finish }, me.idx, hud.entrants);
  ui.showFinish({ rank: r, ms: runner.finishMs });
  scene.setMode("watch");
  requestAnimationFrame(fit); // 버튼 판이 내려가면 화면을 넓게 쓴다
  if (celebrate) { sound.play("finish"); if (r <= 3) fx.confetti(); }
}

// ── 매 프레임 ──
function raceFrame(now) {
  const t = raceTime(now);
  if (t < 0) {
    const n = Math.ceil(-t / 1000);
    if (n <= 3 && n !== lastCount) { lastCount = n; ui.showCountdown(n); sound.play("count"); }
  } else if (lastCount !== 0) {
    lastCount = 0;
    if (t < 1500) { ui.showCountdown(0); sound.play("go"); }
    if (racingMe() && runner.finishMs == null) { running = true; button.setEnabled(true); }
  }

  interp.sample(Math.max(0, t), xs, vs);
  for (const idx of hud.entrants) if (xs[idx] < 0 || Number.isNaN(xs[idx])) { xs[idx] = 0; vs[idx] = 0; }
  if (racingMe()) {
    if (t > 0 && runner.finishMs == null) {
      advance(runner, t);
      save(now);
      if (runner.finishMs != null) { lastSave = 0; save(now); finished(true); }
    }
    xs[me.idx] = runner.finishMs != null ? TRACK_M : runner.x;
    vs[me.idx] = runner.finishMs != null ? 0 : runner.v;
    if (t > 0) net.sendProgress(runner);
    if (running) { const k = speedRatio(runner.v); button.setSpeed(k); fx.speedLines(k); }
  }
  for (const idx of finish.keys()) { xs[idx] = TRACK_M; vs[idx] = 0; }

  hud.t = Math.max(0, t);
  hud.total = hud.entrants.length;
  hud.rank = racingMe() ? rank(world, me.idx, hud.entrants) : 0;
  hud.x = racingMe() ? xs[me.idx] : 0;
  hud.v = racingMe() ? vs[me.idx] : 0;
  if (entered) ui.updateRace(hud);
}

function ceremonyFrame() {
  if (!ranking || !entered) return;
  const t = net.serverNow() - state.ceremonyAt;
  let step = 0;
  while (step + 1 < CEREMONY.length && t >= CEREMONY[step + 1].at) step++;
  if (step === lastStep) return;
  const joinedLate = lastStep === -1 && step > 1; // 중간에 들어온 사람은 소리 없이 따라잡는다
  lastStep = step;
  if (show("ceremony" + state.round)) scene.setMode("podium");
  if (CEREMONY[step].drum && !joinedLate) {
    const place = 3 - CEREMONY[step + 1].stage;
    if (ranking[place]) sound.play("drum");
    return;
  }
  let stage = 0;
  for (let i = 0; i <= step; i++) stage = CEREMONY[i].stage ?? stage;
  const top3 = ranking.slice(0, 3);
  scene.showPodium(top3, Math.min(stage, 3));
  if (stage === 4) { ui.showResults(ranking, me.idx, scene.colorOf); return; }
  const entry = (stage && ranking[3 - stage]) || null;
  ui.showCeremony(stage, entry, { me: !!entry && entry.idx === me.idx });
  if (entry && !joinedLate) { sound.play(stage === 3 ? "fanfare" : "finish"); fx.confetti(); }
}

let last = performance.now(), slow = 0, frames = 0, quality = 2;
function loop(now) {
  requestAnimationFrame(loop);
  const raw = (now - last) / 1000, dt = Math.min(0.1, raw);
  last = now;
  if (state && state.phase === "racing") raceFrame(now);
  else if (state && state.phase === "ceremony") ceremonyFrame();
  else for (const idx of roster.keys()) xs[idx] = 0;
  scene.update(dt, world);
  fx.update(dt);
  // 느린 휴대폰에서는 화질을 한 단계씩 낮춘다
  if (raw < 0.5) { slow += raw; frames++; }
  if (frames === 90) {
    if (slow / frames > 1 / 32 && quality > 0) { scene.setQuality(--quality); fx.setQuality(quality); }
    slow = frames = 0;
  }
}

// ── 서버 소식 ──
net.on("state", onState);
net.on("roster", (map) => {
  roster = map;
  hud.roster = map;
  scene.setRoster(map, me ? me.idx : null);
  if (state && state.phase === "lobby") { xs.fill(-1); render(); }
});
net.on("snapshot", (s) => {
  if (!state || state.phase !== "racing" || s.round !== state.round) return;
  interp.push(s);
  for (const [idx, ms] of s.finish) if (!me || idx !== me.idx || runner.finishMs == null) finish.set(idx, ms);
});
net.on("ranking", (list) => { ranking = list; });
net.on("connection", (on) => { if (entered) ui.setConnection(on); if (on && state && state.phase === "racing" && !running) syncClock(); });
net.on("kicked", () => ui.showFatal("경기장에서 나왔어요", "다시 참가하려면 새로고침해 주세요."));

async function keepAwake() {
  try { await navigator.wakeLock?.request("screen"); } catch { /* 지원하지 않는 휴대폰 */ }
}
document.addEventListener("visibilitychange", () => { if (entered && !document.hidden) keepAwake(); });
ui.onMute((m) => sound.setMuted(m));
ui.setMuted(sound.muted);

// ── 입장 순서 ──
scene.setMode("title");
fit();
requestAnimationFrame(loop);
await ui.showTitle();
sound.unlock(); sound.play("click");
me = await net.resume().catch(() => null);
if (!me) {
  await ui.askNickname(async (name) => { me = { ...(await net.join(name)), name }; });
  sound.play("click");
}
hud.myIdx = me.idx;
scene.setRoster(roster, me.idx);
await ui.showTravel(2600);
scene.setMode("lobby");
entered = true; // 설명을 읽는 동안에도 뒤에서 경기 진행을 보여 준다
keepAwake();
render();
await ui.showHowto();
sound.play("click");
fit();
