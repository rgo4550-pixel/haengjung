// 달리기왕 한 게임의 진행: 대기 → 3,2,1 → 달리기 → 시상식 → 순위표.
// main.js(껍데기)가 매 프레임 frame()을, 버튼을 누를 때 onTap()을 부른다.
import { TRACK_M, MAX_PLAYERS } from "../config.js";
import { createInterpolator } from "../net/interp.js";
import { createRunner, tap, advance, speedRatio, rank } from "../physics.js";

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
const FANFARE_AT = CEREMONY.find((c) => c.stage === 3).at, FANFARE_MS = 11900;

export function createRun({ ui, fx, scene, sound, button, net, me, fit, toLobby }) {
  const xs = new Float32Array(MAX_PLAYERS).fill(-1);
  const vs = new Float32Array(MAX_PLAYERS);
  const finish = new Map();
  const world = { x: xs, v: vs, finish };
  const hud = { rank: 0, total: 0, t: 0, x: 0, v: 0, xs, finish, entrants: [], myIdx: me.idx, roster: new Map(), colorOf: scene.colorOf };

  let state = null, roster = new Map(), ranking = null;
  let view = ""; // 지금 보여 주는 화면(같은 화면을 두 번 그리지 않게)
  let runner = createRunner(), goPerf = 0, running = false;
  let interp = createInterpolator();
  let lastCount = -1, lastStep = -1, lastSave = 0;

  const raceTime = (perf) => perf - goPerf;
  const syncClock = () => { goPerf = performance.now() + state.startAt - net.serverNow(); };
  const calm = () => { running = false; button.setEnabled(false); button.setSpeed(0); fx.speedLines(0); };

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
    calm();
  }

  function onState(s) {
    const fresh = !state || s.round !== state.round || s.phase !== state.phase;
    state = s;
    hud.entrants = s.entrants || [];
    if (!fresh) return;
    if (s.phase === "lobby") resetRace();
    if (s.phase === "racing") { resetRace(); syncClock(); restore(); }
    if (s.phase === "ceremony") calm();
    render();
  }

  const racingMe = () => hud.entrants.includes(me.idx);

  function render() {
    if (!state) return;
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
    toLobby(state.phase === "lobby");
  }

  function finished(celebrate) {
    calm();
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
      if (n <= 3 && n !== lastCount) { lastCount = n; ui.showCountdown(n); sound.play("count"); }
    } else if (lastCount !== 0) {
      lastCount = 0;
      if (t < 1500) { ui.showCountdown(0); sound.play("go"); }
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
    ui.updateRace(hud);
  }

  function ceremonyFrame() {
    if (!ranking) return;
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

  function musicFrame(now) {
    let crowd = 0;
    if (state?.phase === "racing") {
      const t = raceTime(now);
      // 선두가 결승선에 가까워질수록 함성이 커진다
      if (t > 0) crowd = Math.min(1, Math.max(0, (xs.reduce((a, b) => Math.max(a, b), 0) / TRACK_M - 0.6) * 2.5));
      sound.ambience(crowd);
      if (t >= 0) return sound.music("race", t / 1000);
      if (t > -3200) return sound.music(null); // 3, 2, 1은 조용한 가운데
    } else {
      sound.ambience(0);
      if (state?.phase === "ceremony") {
        const t = net.serverNow() - state.ceremonyAt - FANFARE_AT;
        if (t < 0) return sound.music(null); // 북소리만
        if (t < FANFARE_MS) return sound.music("victory", t / 1000);
      }
    }
    sound.music("lobby", net.serverNow() / 1000);
  }

  sound.prepare("run");
  button.setLabel("달려!");
  const offs = [
    net.on("state", onState),
    net.on("roster", (map) => {
      roster = map;
      hud.roster = map;
      scene.setRoster(map, me.idx);
      if (state?.phase === "lobby") { xs.fill(-1); render(); }
    }),
    net.on("snapshot", (s) => {
      if (state?.phase !== "racing" || s.round !== state.round) return;
      interp.push(s);
      if (!finish.size && s.finish.size) sound.play("crowd"); // 첫 완주자
      for (const [idx, ms] of s.finish) if (idx !== me.idx || runner.finishMs == null) finish.set(idx, ms);
    }),
    net.on("ranking", (list) => { ranking = list; }),
    net.on("connection", (on) => { if (on && state?.phase === "racing" && !running) syncClock(); }),
  ];

  return {
    world,
    kind: "run", // 버튼 효과와 소리의 종류
    get inLobby() { return state?.phase === "lobby"; },
    get covered() { return view.startsWith("ceremony") && lastStep === CEREMONY.length - 1; }, // 순위표가 화면을 덮으면 3D는 쉰다
    frame(now) {
      musicFrame(now);
      if (state?.phase === "racing") raceFrame(now);
      else if (state?.phase === "ceremony") ceremonyFrame();
      else for (const idx of roster.keys()) xs[idx] = 0;
    },
    /** 받아들인 연타면 세기(0..1), 아니면 null */
    onTap(stamp) {
      if (!running || !tap(runner, raceTime(stamp))) return null;
      const power = speedRatio(runner.v);
      scene.punch(power);
      return power;
    },
    // 화면이 꺼진 동안 휴대폰 시계(performance.now)가 멈추는 기기가 있어, 늦어졌으면 서버 시각에 다시 맞춘다
    wake() { if (state?.phase === "racing" && net.serverNow() - state.startAt - raceTime(performance.now()) > 300) syncClock(); },
    stop() { offs.forEach((off) => off()); calm(); sound.ambience(0); },
  };
}
