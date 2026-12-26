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
const QUALITY_KEY = "hj-quality";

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
let entered = false;      // 경기장에 들어왔는지
let out = false;          // 관리자가 내보냈는지
let connected = false;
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
  if (now - lastSave < 250) return;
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
  if (out) return;
  const fresh = !state || s.round !== state.round || s.phase !== state.phase;
  state = s;
  hud.entrants = s.entrants || [];
  if (!fresh) return;
  if (s.phase === "lobby") resetRace();
  if (s.phase === "racing") { resetRace(); syncClock(); restore(); }
  if (s.phase === "ceremony") { running = false; button.setEnabled(false); button.setSpeed(0); fx.speedLines(0); }
  render();
}

const racingMe = () => !!me && hud.entrants.includes(me.idx);

function render() {
  if (!entered || !state) return;
  if (state.phase === "lobby") {
    if (show("lobby")) scene.setMode("lobby");
    const here = [...roster.values()].filter((p) => p.online !== false); // 관리자 화면의 인원과 같게
    ui.showLobby({ count: here.length, names: here.map((p) => p.name), me: me.name });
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
  // 나보다 조금 먼저 들어온 사람의 기록은 아직 오는 중일 수 있다. 결승선에 닿아 있으면 앞선 것으로 본다
  if (celebrate) for (const idx of hud.entrants) if (!finish.has(idx) && xs[idx] >= TRACK_M - 0.06) finish.set(idx, runner.finishMs - 0.1);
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
    if (n <= 3 && n !== lastCount) { lastCount = n; if (entered) { ui.showCountdown(n); sound.play("count"); } }
  } else if (lastCount !== 0) {
    lastCount = 0;
    if (entered && t < 1500) { ui.showCountdown(0); sound.play("go"); }
  }
  // 경기 중에 새로고침하고 돌아온 사람도 바로 이어서 누를 수 있게 매번 확인한다
  const canRun = t >= 0 && racingMe() && runner.finishMs == null;
  if (canRun !== running) { running = canRun; button.setEnabled(canRun); }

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
  const joinedLate = lastStep === -1 && step > 0; // 중간에 들어온 사람은 소리 없이 따라잡는다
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
  if (entry && !joinedLate) { if (stage < 3) sound.play("finish"); else if (!sound.musicReady("victory")) sound.play("fanfare"); fx.confetti(); }
}

// ── 배경음악 ──
const FANFARE_AT = CEREMONY.find((c) => c.stage === 3).at, FANFARE_MS = 11900;
function musicFrame(now) {
  if (out) return sound.music(null);
  if (state && state.phase === "racing") {
    const t = raceTime(now);
    if (t >= 0) return sound.music("race", t / 1000);
    if (t > -3200) return sound.music(null); // 3, 2, 1은 조용한 가운데
  } else if (state && state.phase === "ceremony") {
    const t = net.serverNow() - state.ceremonyAt - FANFARE_AT;
    if (t < 0) return sound.music(null); // 북소리만
    if (t < FANFARE_MS) return sound.music("victory", t / 1000);
  }
  sound.music("lobby", net.serverNow() / 1000);
}

// ── 화질 ──
// 느린 휴대폰이면 한 단계씩 낮춘다. 가끔 한 번 멈칫한 것은 넘어가고, 절전 모드의 30fps도 정상으로 본다
const SLOW_MS = 40, VERY_SLOW_MS = 66; // 프레임 간격: 25fps, 15fps
let quality = 2, strikes = 0;
const pace = { time: 0, frames: 0, longest: 0 };
function applyQuality(q) { quality = q; scene.setQuality(q); fx.setQuality(q); }
function resetPace(time = 0) { pace.time = time; pace.frames = pace.longest = 0; }
function watchPace(ms) {
  if (ms > 1000) return resetPace(); // 화면을 껐다 켬
  pace.time += ms;
  if (pace.time <= ms) return; // 화면을 바꾼 직후 1초는 재지 않는다
  pace.frames++;
  pace.longest = Math.max(pace.longest, ms);
  if (pace.time < 1200 || pace.frames < 4) return;
  const usual = (pace.time - pace.longest) / (pace.frames - 1);
  strikes = usual > VERY_SLOW_MS ? 2 : usual > SLOW_MS ? strikes + 1 : 0;
  resetPace();
  if (strikes < 2 || quality === 0) return;
  strikes = 0;
  applyQuality(quality - 1);
  resetPace(-1000);
  try { sessionStorage.setItem(QUALITY_KEY, quality); } catch { /* 저장 불가 환경 */ }
}
function firstQuality() {
  try {
    const saved = sessionStorage.getItem(QUALITY_KEY);
    if (saved !== null) return Number(saved);
  } catch { /* 저장 불가 환경 */ }
  return (navigator.deviceMemory ?? 8) <= 4 ? 1 : 2; // 중저가 휴대폰은 한 단계 낮게 시작
}

let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const raw = now - last, dt = Math.min(0.1, raw / 1000);
  last = now;
  musicFrame(now);
  if (out) return;
  if (state && state.phase === "racing") raceFrame(now);
  else if (state && state.phase === "ceremony") ceremonyFrame();
  else for (const idx of roster.keys()) xs[idx] = 0;
  const covered = view.startsWith("ceremony") && lastStep === CEREMONY.length - 1; // 순위표가 화면을 덮으면 3D는 쉰다
  if (!covered) scene.update(dt, world);
  fx.update(dt);
  if (!covered) watchPace(raw);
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
net.on("connection", (on) => { connected = on; if (entered) ui.setConnection(on); if (on && state && state.phase === "racing" && !running) syncClock(); });
net.on("kicked", () => {
  out = true;
  running = false;
  ui.showFatal("경기장에서 나왔어요", "다시 참가하려면 아래 버튼을 누르고 닉네임을 다시 적어 주세요.");
});

async function keepAwake() {
  try { await navigator.wakeLock?.request("screen"); } catch { /* 지원하지 않는 휴대폰 */ }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !entered) return;
  keepAwake();
  // 화면이 꺼진 동안 휴대폰 시계(performance.now)가 멈추는 기기가 있어, 늦어졌으면 서버 시각에 다시 맞춘다
  if (state.phase === "racing" && net.serverNow() - state.startAt - raceTime(performance.now()) > 300) syncClock();
});
ui.onMute((m) => sound.setMuted(m));
ui.setMuted(sound.muted);

// ── 입장 순서 ──
applyQuality(firstQuality());
scene.setMode("title");
fit();
requestAnimationFrame(loop);
const resumed = net.resume().catch(() => null);
// 경기나 시상식 도중에 새로고침한 사람은 첫 화면을 거치지 않고 바로 돌아온다
const straightBack = resumed.then((back) => (back && state.phase !== "lobby" ? true : new Promise(() => {})));
const hurry = await Promise.race([ui.showTitle(), straightBack]) === true;
if (!hurry) { sound.unlock(); sound.play("click"); }
const waiting = setTimeout(() => ui.toast("다시 연결하고 있어요"), 700);
me = await resumed;
clearTimeout(waiting);
const returning = !!me;
if (!me) {
  await ui.askNickname(async (name) => { me = { ...(await net.join(name)), name }; });
  sound.play("click");
}
hud.myIdx = me.idx;
scene.setRoster(roster, me.idx);
if (!hurry) await ui.showTravel(2600);
if (!out) {
  scene.setMode("lobby");
  entered = true; // 설명을 읽는 동안에도 뒤에서 경기 진행을 보여 준다
  ui.setConnection(connected);
  keepAwake();
  render();
  if (!returning) { await ui.showHowto(); sound.play("click"); }
  fit();
}
