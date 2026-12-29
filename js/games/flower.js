// 무궁화 꽃이 피었습니다 한 게임의 진행: 대기 → 3,2,1 → 살금살금 → 시상식 → 최종 결과. 규칙은 flower-rules.js, 약속은 docs/FLOWER.md.
// 걸렸는지는 내 휴대폰이 서버 시계에 맞춰 스스로 판정한다. 그래서 통신이 느려도 억울하게 걸리지 않는다.
import { MAX_PLAYERS } from "../config.js";
import { createCrowd } from "../net/flower-interp.js";
import { rank } from "../physics.js";
import { createCeremony } from "./ceremony.js";
import { FLOWER_MS, GOAL_M, HURRY_MS, advance, createSneaker, itAt, makeCalls, speedRatio, tap } from "./flower-rules.js";

const SAVE_KEY = "hj-flower";

export function createFlower({ ui, fx, scene, sound, button, net, me, fit, toLobby }) {
  const xs = new Float32Array(MAX_PLAYERS).fill(-1), vs = new Float32Array(MAX_PLAYERS), finish = new Map();
  const flower = { phase: "ready", it: { pose: "away", k: 0, said: 0 }, me: me.idx, left: FLOWER_MS };
  const world = { x: xs, v: vs, finish, flower };
  let state = null, roster = new Map(), ranking = null, view = "";
  let calls = [], sneaker = null, crowd = null, goPerf = 0, running = false, over = false;
  let lastCount = -1, lastSave = 0, lastCall = -1, lastPose = "", caughtAll = null;
  const arrived = new Set();

  const playTime = (perf) => perf - goPerf;
  const syncClock = () => { goPerf = performance.now() + state.startAt - net.serverNow(); };
  const playing = () => Boolean(state?.entrants.includes(me.idx));
  function show(next) {
    if (view === next) return false;
    view = next;
    requestAnimationFrame(fit);
    return true;
  }
  const calm = () => { running = false; button.setEnabled(false); button.setSpeed(0); fx.speedLines(0); sound.chant(null); sound.musicDuck(false); };

  const ceremony = createCeremony({
    ui, fx, scene, sound, net, me,
    open: () => { show("ceremony" + state.round); scene.setMode("flower-podium"); },
    results: (list) => ui.flower.showResults({ ranking: list, myIdx: me.idx, colorOf: scene.colorOf }),
  });

  // ── 새로고침해도 이어 하기 ──
  function save(now, force) {
    if (!force && now - lastSave < 250) return;
    lastSave = now;
    try { sessionStorage.setItem(SAVE_KEY, JSON.stringify({ round: state.round, base: sneaker.base })); } catch { /* 저장 불가 환경 */ }
  }
  function restore() {
    let saved = null;
    try {
      const s = JSON.parse(sessionStorage.getItem(SAVE_KEY));
      if (s?.round === state.round && state.startAt < net.serverNow()) saved = { ...s.base, v: 0 };
    } catch { /* 저장된 기록 없음 */ }
    sneaker = createSneaker(calls, saved);
    if (saved) resume(net.serverNow() - state.startAt);
  }
  /** 화면을 껐다 켠 동안은 서 있었던 것으로 본다(그사이 미끄러져 걸리지 않게) */
  function resume(t) {
    if (sneaker.finishMs !== null) return;
    sneaker.base.v = 0;
    sneaker.taps.length = 0;
    advance(sneaker, t);
  }

  function reset() {
    finish.clear(); arrived.clear();
    xs.fill(-1); vs.fill(0);
    lastCount = lastCall = -1; lastPose = ""; ranking = null; over = false; caughtAll = null;
    ceremony.reset();
    calm();
  }

  function onState(s) {
    const fresh = !state || s.round !== state.round || s.phase !== state.phase;
    state = s;
    if (!fresh) return;
    if (s.phase === "lobby") reset();
    if (s.phase === "racing") { reset(); calls = makeCalls(s.seed); crowd = createCrowd(calls); syncClock(); restore(); }
    if (s.phase === "ceremony") calm();
    render();
  }

  function render() {
    if (!state) return;
    if (state.phase === "lobby") {
      if (show("lobby")) scene.setMode("flower-lobby");
      flower.phase = "ready";
      const here = [...roster.values()].filter((p) => p.online !== false);
      ui.showLobby({ count: here.length, names: here.map((p) => p.name), me: me.name });
    } else if (state.phase === "racing" && show("play" + state.round)) {
      const watching = !playing() || sneaker.finishMs !== null;
      scene.setMode("flower-play");
      scene.flower.setPlayers({ ids: state.entrants, me: me.idx, view: watching ? "watch" : "me" });
      ui.flower.showPlay({ watching });
      for (const idx of state.entrants) xs[idx] = 0;
      if (playing() && sneaker.finishMs !== null) { finish.set(me.idx, sneaker.finishMs); arrived.add(me.idx); ui.flower.showArrive({ rank: myRank(), ms: sneaker.finishMs }); }
    }
    toLobby(state.phase === "lobby");
  }

  const myRank = () => rank(world, me.idx, state.entrants);

  // ── 나에게 일어난 일 ──
  function onEvent(e) {
    if (e.type === "caught") {
      fx.speedLines(0);
      hitSomeone({ idx: me.idx, from: e.from, to: e.to });
      sound.play("throw");
      const { round } = state;
      setTimeout(() => { if (state.phase === "racing" && state.round === round) { sound.play("splash"); fx.splash(true); ui.flower.caught({ n: sneaker.caught }); navigator.vibrate?.(120); } }, 330);
    } else if (e.type === "safe") {
      ui.flower.safe({ streak: e.streak, close: e.close });
    } else if (e.type === "bonus") {
      ui.flower.bonus();
    } else if (e.type === "finish") {
      finish.set(me.idx, sneaker.finishMs);
      arrive(me.idx);
      save(0, true);
      button.setEnabled(false); running = false; fx.speedLines(0);
      ui.flower.showArrive({ rank: myRank(), ms: sneaker.finishMs });
      scene.flower.setPlayers({ ids: state.entrants, me: me.idx, view: "watch" });
      requestAnimationFrame(fit);
      sound.play("arrive");
      if (myRank() <= 3) fx.confetti();
    }
  }
  const hitSomeone = ({ idx, from, to }) => scene.flower.caught(idx, { from, to });
  function arrive(idx) {
    if (arrived.has(idx)) return;
    arrived.add(idx);
    scene.flower.arrive(idx, arrived.size);
  }

  // ── 매 프레임 ──
  function countdown(t) {
    if (t < 0) {
      const n = Math.ceil(-t / 1000);
      if (n <= 3 && n !== lastCount) { lastCount = n; ui.showCountdown(n); sound.play("count"); }
    } else if (lastCount !== 0) {
      lastCount = 0;
      if (t < 1500) { ui.showCountdown(0); sound.play("go"); }
    }
  }

  /** 술래의 동작이 바뀌는 순간의 소리와 화면 */
  function followTagger(it, t) {
    if (it.i !== lastCall) {
      lastCall = it.i;
      if (t < it.call.turn) sound.chant({ say: it.call.turn - it.call.from, left: it.call.turn - t, style: it.call.style });
      sound.musicDuck(false);
    }
    if (it.pose === lastPose) return;
    const was = lastPose;
    lastPose = it.pose;
    if (it.pose === "turn") { sound.chant(null); sound.play("turn"); sound.musicDuck(true); }
    if (it.pose === "look" && was === "turn" && playing() && sneaker.finishMs === null && sneaker.moved > 0.8 && sneaker.v <= 0.15 && it.call.look - sneaker.stopAt < 260) {
      sound.play("ice"); fx.frost(); scene.flower.safe();
    }
  }

  function playFrame(now) {
    const t = playTime(now), mine = playing();
    countdown(t);
    const canGo = t >= 0 && t < FLOWER_MS && mine && sneaker.finishMs === null;
    if (canGo !== running) { running = canGo; button.setEnabled(canGo); }
    const it = itAt(calls, Math.min(t, FLOWER_MS));
    flower.phase = t < 0 ? "count" : t < FLOWER_MS ? "play" : "over";
    flower.it = it;
    flower.left = Math.max(0, FLOWER_MS - Math.max(0, t));

    crowd.sample(Math.max(0, t), xs, vs);
    for (const idx of state.entrants) if (xs[idx] < 0) { xs[idx] = 0; vs[idx] = 0; }
    if (mine) {
      if (t > 0 && sneaker.finishMs === null) {
        for (const e of advance(sneaker, t)) onEvent(e);
        save(now);
      }
      // 걸린 것은 0.12초 뒤에 확정된다. 그때까지는 맞은 자리에 멈춰 둔다
      const unsure = sneaker.caught > sneaker.base.caught;
      xs[me.idx] = sneaker.finishMs !== null ? GOAL_M : unsure ? Math.max(xs[me.idx], sneaker.base.x) : sneaker.x;
      vs[me.idx] = sneaker.finishMs !== null ? 0 : sneaker.v;
      if (t > 0) net.sendProgress(sneaker);
      const k = running ? speedRatio(sneaker.v) : 0;
      button.setSpeed(k); fx.speedLines(k * 0.7);
    }
    for (const idx of finish.keys()) { xs[idx] = GOAL_M; vs[idx] = 0; }
    if (t >= 0 && t < FLOWER_MS) followTagger(it, t);
    if (t >= FLOWER_MS && !over) {
      over = true;
      calm();
      if (t < FLOWER_MS + 2500) sound.play("whistle");
      if (mine && sneaker.finishMs === null) ui.flower.showTimeUp({ rank: myRank(), x: sneaker.x });
      requestAnimationFrame(fit);
    }
    ui.flower.update({
      t: Math.max(0, t), left: flower.left, it, x: mine ? xs[me.idx] : 0, rank: mine ? myRank() : 0, total: state.entrants.length, home: finish.size,
      caught: mine ? sneaker.caught : 0, streak: mine ? sneaker.streak : 0, moving: mine && sneaker.v > 0.15, down: mine && t < sneaker.down,
      xs, finish, entrants: state.entrants, myIdx: me.idx, colorOf: scene.colorOf, watching: !mine || sneaker.finishMs !== null,
    });
  }

  function onSnapshot(s) {
    if (state?.phase !== "racing" || s.round !== state.round) return;
    const hits = crowd.push(s).filter((h) => h.idx !== me.idx || !playing());
    hits.forEach(hitSomeone);
    if (hits.length) sound.play(hits.length > 3 ? "gasp" : "splash", { power: 0.4 });
    for (const [idx, ms] of s.finish) if (idx !== me.idx && !finish.has(idx)) {
      finish.set(idx, ms);
      if (caughtAll) arrive(idx); else arrived.add(idx); // 처음 받은 소식의 사람들은 이미 도착해 있던 사람
    }
    caughtAll = s.caught;
  }

  function musicFrame(now) {
    if (state?.phase === "racing") {
      const t = playTime(now);
      if (t >= 0 && t < FLOWER_MS + 600) return sound.music("flower", t / 1000, { fastFrom: (FLOWER_MS - HURRY_MS) / 1000 });
      return sound.music(null);
    }
    if (state?.phase === "ceremony" && ceremony.music(state.ceremonyAt)) return;
    sound.music("lobby", net.serverNow() / 1000);
  }

  sound.prepare("flower");
  scene.flower.prepare();
  fx.prepare("flower");
  button.setLabel("살금살금");
  const offs = [
    net.on("state", onState),
    net.on("roster", (map) => {
      roster = map;
      scene.setRoster(map, me.idx);
      if (state?.phase === "lobby") { xs.fill(-1); render(); }
    }),
    net.on("snapshot", onSnapshot),
    net.on("ranking", (list) => { ranking = list; }),
    net.on("connection", (on) => { if (on && state?.phase === "racing" && !running) syncClock(); }),
  ];

  return {
    world,
    kind: "sneak",
    get inLobby() { return state?.phase === "lobby"; },
    get covered() { return view.startsWith("ceremony") && ceremony.done; },
    frame(now) {
      musicFrame(now);
      if (state?.phase === "racing") playFrame(now);
      else if (state?.phase === "ceremony") ceremony.frame(state.ceremonyAt, ranking);
      else for (const idx of roster.keys()) xs[idx] = 0;
    },
    onTap(stamp) {
      if (!running || !tap(sneaker, playTime(stamp))) return null;
      const power = speedRatio(sneaker.v);
      scene.punch(power);
      return power;
    },
    wake() {
      if (state?.phase !== "racing") return;
      if (net.serverNow() - state.startAt - playTime(performance.now()) > 300) syncClock();
      const t = playTime(performance.now());
      if (playing() && t - sneaker.t > 400) resume(t);
    },
    stop() { offs.forEach((off) => off()); calm(); },
  };
}
