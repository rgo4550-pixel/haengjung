// 참가자 화면의 껍데기: 첫 화면 → 닉네임 → 이동중 → 게임 선택 → 고른 게임(js/games/*.js).
// 게임이 바뀌어도 3D 화면·버튼·소리는 하나를 계속 쓴다. 약속: docs/GAMES.md
import { GAMES, gameOf } from "./games.js";
import { createHub, createNet } from "./net.js";
import { createScene } from "./scene.js";
import { createUI } from "./ui.js";
import { createTapButton, createFx, sound } from "./fx.js";
import { createRun } from "./games/run.js";
import { createTug } from "./games/tug.js";
import { createFlower } from "./games/flower.js";

// iOS 15.0~15.3에는 없는 기능
if (!Array.prototype.at) Object.defineProperty(Array.prototype, "at", { value(i) { return this[i < 0 ? this.length + i : i]; } });

const PLAY = { run: createRun, tug: createTug, flower: createFlower };
const demo = new URLSearchParams(location.search).has("demo") || "demo" in document.documentElement.dataset;
const $ = (id) => document.getElementById(id);
const QUALITY_KEY = "hj-quality";
const ROOM_KEY = "hj-room"; // 새로고침하면 돌아갈 게임

const ui = createUI($("app"));
const fx = createFx($("fx"));
let scene;
try {
  scene = createScene($("scene"));
} catch (e) {
  console.error(e);
  ui.showFatal("이 휴대폰에서는 3D 화면을 열 수 없어요", "크롬이나 사파리 최신 버전에서 다시 열어 주세요.");
  throw e;
}

const hub = createHub({ demo });
const hall = { counts: {}, call: null }; // 게임별 인원과 관리자가 부른 게임
const idle = { x: new Float32Array(0), v: new Float32Array(0), finish: new Map() }; // 게임 밖에서 3D에 넘기는 빈 값
let room = null;      // 지금 들어가 있는 방 {id, net, me, play, leaving}
let out = false;      // 관리자가 내보냈는지
let connected = false;
const explained = new Set(); // 방법을 이미 본 게임
let answered = null;    // 이미 대답한 부름
let choosing = false;   // 게임 선택창이 떠 있는지

const button = createTapButton($("tapHost"), {
  onTap(stamp, pos) {
    const power = room?.play?.onTap(stamp) ?? null;
    if (power === null) return false;
    const { kind } = room.play;
    fx.tapBurst(pos.x - fxBox.left, pos.y - fxBox.top, power, kind);
    sound.play(kind === "run" ? "tap" : kind, { power });
    return true;
  },
});
button.setEnabled(false);

let fxBox = $("fx").getBoundingClientRect();
const fit = () => { scene.setViewport({ bottom: ui.panelHeight(), top: ui.hudHeight() }); fx.resize(); fxBox = $("fx").getBoundingClientRect(); };
addEventListener("resize", fit);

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

// ── 매 프레임 ──
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const raw = now - last, dt = Math.min(0.1, raw / 1000);
  last = now;
  if (out) return sound.music(null);
  const play = room?.play;
  if (play) play.frame(now, dt);
  else sound.music("lobby", hub.serverNow() / 1000);
  if (!play?.covered && !choosing) { scene.update(dt, play?.world ?? idle); watchPace(raw); } // 가려진 동안 3D는 쉰다
  fx.update(dt);
}

// ── 방 드나들기 ──
const remember = (id) => { try { id ? sessionStorage.setItem(ROOM_KEY, id) : sessionStorage.removeItem(ROOM_KEY); } catch { /* 저장 불가 환경 */ } };
const remembered = () => { try { return sessionStorage.getItem(ROOM_KEY); } catch { return null; } };

/** 게임 방에 들어간다. name이 없으면 새로고침 전 자리로 돌아가고, 그 자리가 없으면 null */
async function open(id, name) {
  const net = createNet({ demo, game: id });
  try {
    const me = name ? { ...(await net.join(name)), name } : await net.resume();
    if (!me) { net.leave(); return null; }
    remember(id);
    return { id, net, me, play: null, busy: await phaseOf(net) !== "lobby" };
  } catch (e) {
    net.leave();
    throw e;
  }
}
const phaseOf = (net) => new Promise((done) => { const off = net.on("state", (s) => { done(s.phase); queueMicrotask(() => off()); }); });

/** 방 안의 진행을 시작하고, 나가게 되면 끝난다. 끝날 때 다음에 갈 게임(없으면 null)을 돌려준다 */
function playRoom(entry) {
  return new Promise((leave) => {
    const { id, net, me } = entry;
    const go = async (next) => {
      if (room !== entry) return;
      ui.onBack(null);
      entry.play.stop();
      off(); room = null; remember(null);
      net.leave();
      leave(next);
    };
    entry.go = go;
    const off = net.on("kicked", () => {
      out = true;
      remember(null);
      entry.play?.stop();
      net.leave(); // 안내 화면을 켜 둔 동안 데이터를 받지 않게
      ui.showFatal("경기장에서 나왔어요", "다시 참가하려면 아래 버튼을 누르고 닉네임을 다시 적어 주세요.");
    });
    room = entry;
    entry.play = PLAY[id]({
      ui, fx, scene, sound, button, net, me, fit,
      toLobby: (on) => { ui.onBack(on ? () => { sound.play("click"); go(null); } : null); if (on) answerCall(); },
    });
    answerCall(); // 새로고침하고 돌아온 사람에게도 묻는다
    ui.setConnection(connected);
    keepAwake();
    if (!explained.has(id) && !entry.back) { explained.add(id); ui.showHowto(id).then(() => sound.play("click")); }
    fit();
  });
}

// ── 관리자가 부른 게임 ──
async function answerCall() {
  const { call } = hall;
  if (!call || !room?.play?.inLobby || room.id === call || answered === call) return;
  answered = call;
  const entry = room;
  if (await ui.showCall({ title: gameOf(call).title })) entry.go(call);
  else if (!entry.play.inLobby) answered = null; // 경기가 시작되어 저절로 닫혔다. 대기실로 돌아오면 다시 묻는다
}

hub.on("counts", (v) => { hall.counts = v; if (choosing) ui.updateGameSelect(hall); });
hub.on("call", (id) => {
  hall.call = gameOf(id) ? id : null;
  if (!hall.call) answered = null;
  if (choosing) ui.updateGameSelect(hall);
  answerCall();
});
hub.on("connection", (on) => { connected = on; if (room) ui.setConnection(on); });

async function choose() {
  choosing = true;
  const id = await ui.showGameSelect({ games: GAMES, ...hall });
  choosing = false;
  answered = hall.call; // 부른 게임을 보고도 다른 게임을 골랐으면 또 묻지 않는다
  sound.play("click");
  return id;
}

const TROUBLE = {
  full: "자리가 다 찼어요. 다른 게임을 골라 주세요.",
  offline: "인터넷 연결이 불안정해요. 다시 눌러 주세요.",
  rules: "아직 준비 중인 게임이에요",
  unconfigured: "서버가 아직 연결되지 않았어요. 관리자에게 알려 주세요.",
};

async function keepAwake() {
  try { await navigator.wakeLock?.request("screen"); } catch { /* 지원하지 않는 휴대폰 */ }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !room) return;
  keepAwake();
  room.play?.wake();
});
ui.onMute((m) => sound.setMuted(m));
ui.setMuted(sound.muted);

// ── 입장 순서 ──
applyQuality(firstQuality());
scene.setMode("title");
fit();
requestAnimationFrame(loop);

const before = gameOf(remembered());
const resumed = before ? open(before.id).catch(() => null) : Promise.resolve(null);
// 경기나 시상식 도중에 새로고침한 사람은 첫 화면을 거치지 않고 바로 돌아온다
const straightBack = resumed.then((back) => (back?.busy ? true : new Promise(() => {})));
const hurry = await Promise.race([ui.showTitle(), straightBack]) === true;
if (!hurry) { sound.unlock(); sound.play("click"); }
const waiting = setTimeout(() => ui.toast("다시 연결하고 있어요"), 700);
let next = await resumed; // 들어갈 방 또는 null
clearTimeout(waiting);

let name = next?.me.name ?? null;
if (next) next.back = true;
else {
  await ui.askNickname(async (typed) => { name = typed; });
  sound.play("click");
}
if (!hurry) await ui.showTravel(2600);

let wanted = null; // 관리자가 불러서 바로 갈 게임
while (!out) {
  if (!next) {
    const id = wanted ?? await choose();
    wanted = null;
    const slow = setTimeout(() => ui.toast("입장하고 있어요"), 700);
    try { next = await open(id, name); } catch (e) {
      console.warn(e);
      ui.toast(TROUBLE[e.code] ?? TROUBLE.offline);
      continue;
    } finally { clearTimeout(slow); }
  }
  const entry = next;
  next = null;
  wanted = await playRoom(entry);
}
