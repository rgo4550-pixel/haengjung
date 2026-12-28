// 줄다리기왕 한 게임의 진행: 대기 → 팀 발표 → 대진표 → 경기(20초) → 결과 → … → 시상식 → 순위표.
import { TUG_MS, TEAM_MAX, createTapper, tapTug, nextMatch, standings, teamOf } from "./tug-rules.js";
import { matchName } from "../ui/bracket.js";

const SAVE_KEY = "hj-tug";
const RESULT_MS = 7000; // 결과 장면을 보여 준 뒤 대진표로
const HEAVE_MS = 1550; // '영차!' 간격. 경기 음악(약 155박)의 네 박자와 같다. js/scene/tug.js의 HEAVE와 같게
const FULL_RATE = 9; // 이만큼(초당) 누르면 힘 게이지가 가득
const CEREMONY = [
  { at: 0, stage: 0 }, { at: 1400, drum: true }, { at: 3000, stage: 1 }, { at: 6400, drum: true },
  { at: 8000, stage: 2 }, { at: 11400, drum: true }, { at: 13000, stage: 3 }, { at: 21000, stage: 4 },
];
const FANFARE_AT = CEREMONY.find((c) => c.stage === 3).at, FANFARE_MS = 11900;
const EMPTY = new Float32Array(0), NO_FINISH = new Map();

export function createTug({ ui, fx, scene, sound, button, net, me, fit, toLobby }) {
  const tug = { phase: "ready", pos: 0, rates: [], myRate: 0, winner: null, how: null, over: 0 };
  const world = { x: EMPTY, v: EMPTY, finish: NO_FINISH, tug };
  let state = null, roster = new Map();
  let view = "", role = "watch", lastCount = -1, lastStep = -1, lastHeave = 0, ended = false, drawn = "", staged = -1;
  let tapper = createTapper(), myTaps = [], goPerf = 0, target = null, playing = false;

  const matchTime = (perf) => perf - goPerf;
  const syncClock = () => { goPerf = performance.now() + state.startAt - net.serverNow(); };
  const calm = () => { playing = false; button.setEnabled(false); button.setSpeed(0); fx.speedLines(0); };
  const teamById = (id) => state.teams.find((t) => t.id === id) ?? null;
  const online = () => [...roster.values()].filter((p) => p.online !== false);

  function show(next) {
    if (view === next) return false;
    view = next;
    requestAnimationFrame(fit);
    return true;
  }

  // 새로고침해도 누른 횟수를 잃지 않게
  const save = () => { try { sessionStorage.setItem(SAVE_KEY, JSON.stringify({ round: state.round, n: tapper.n })); } catch { /* 저장 불가 환경 */ } };
  function restore() {
    tapper = createTapper();
    try {
      const s = JSON.parse(sessionStorage.getItem(SAVE_KEY));
      if (s?.round === state.round) tapper = createTapper({ n: s.n });
    } catch { /* 저장된 기록 없음 */ }
  }

  function setUpMatch() {
    staged = state.round;
    const { a, b } = state.match;
    role = a.members.includes(me.idx) ? "a" : b.members.includes(me.idx) ? "b" : "watch";
    const out = new Set([...a.members, ...b.members]);
    scene.tug.setMatch({
      a: { members: a.members, name: teamById(a.team)?.name ?? "" },
      b: { members: b.members, name: teamById(b.team)?.name ?? "" },
      crowd: online().map((p) => p.idx).filter((idx) => !out.has(idx)), view: role, me: me.idx,
    });
    scene.setMode("tug-match");
    button.setLabel(role === "watch" ? "응원!" : "당겨!");
  }

  function onState(s) {
    const fresh = !state || s.round !== state.round || s.phase !== state.phase;
    state = s;
    if (fresh) {
      calm();
      lastStep = -1;
      if (s.phase === "match") {
        syncClock(); restore();
        lastCount = -1; lastHeave = 0; ended = false; target = null; myTaps = [];
        Object.assign(tug, { phase: "ready", pos: 0, rates: [], myRate: 0, winner: null, how: null, over: 0 });
      }
    }
    render();
  }

  function render() {
    if (!state) return;
    toLobby(state.phase === "lobby");
    const { phase, teams } = state;
    if (phase === "lobby") {
      drawn = "";
      if (show("lobby")) scene.setMode("tug-lobby");
      const here = online();
      ui.tug.showLobby({ count: here.length, names: here.map((p) => p.name), me: me.name });
    } else if (phase === "teams") {
      if (show("teams")) scene.setMode("tug-lobby");
      const key = teams.map((t) => t.members.join()).join("/");
      if (key !== drawn) { if (!drawn) sound.play("reveal"); drawn = key; }
      ui.tug.showTeams({ teams, roster, myIdx: me.idx });
    } else if (phase === "bracket") {
      showBracket();
    } else if (phase === "match") {
      if (show("match" + state.round)) {
        setUpMatch();
        ui.tug.showMatch({ match: state.match, teams, roster, myIdx: me.idx, title: matchName(state.bracket, state.match), role });
      }
    } else if (phase === "result" && state.match && !view.startsWith("bracket")) {
      if (show("result" + state.round)) {
        if (staged !== state.round) setUpMatch(); // 결과 장면 도중에 들어온 사람
        ui.tug.showResult({ match: state.match, result: state.result, teams, roster, myIdx: me.idx, role });
      }
    }
  }

  function showBracket() {
    if (show("bracket" + state.phase + state.round)) scene.setMode("tug-lobby");
    ui.tug.showBracket({ teams: state.teams, bracket: state.bracket, next: nextMatch(state.bracket), myTeam: teamOf(state.teams, me.idx)?.id ?? null });
  }

  // ── 매 프레임 ──
  function matchFrame(now, dt) {
    const t = matchTime(now);
    if (t < 0) {
      const n = Math.ceil(-t / 1000);
      tug.phase = n <= 3 ? "count" : "ready";
      if (n <= 3 && n !== lastCount) { lastCount = n; ui.showCountdown(n); sound.play("count"); }
    } else if (lastCount !== 0) {
      lastCount = 0;
      if (t < 1500) { ui.showCountdown(0); sound.play("whistle"); }
    }
    if (t >= 0) tug.phase = "pull";
    tug.t = Math.max(0, t / 1000); // 몸짓의 '영차' 박자를 소리와 맞춘다
    const canTap = t >= 0 && t < TUG_MS;
    if (canTap !== playing) { playing = canTap; button.setEnabled(canTap); }
    if (t >= TUG_MS && !ended) { ended = true; if (t < TUG_MS + 1500) sound.play("whistle"); }

    if (role !== "watch" && t > 0) net.sendTaps({ n: tapper.n, t: Math.min(t, TUG_MS) });
    while (myTaps.length && now - myTaps[0] > 1000) myTaps.shift();
    tug.myRate = role === "watch" ? 0 : myTaps.length;
    if (role !== "watch") { const k = Math.min(1, tug.myRate / FULL_RATE); button.setSpeed(k); fx.speedLines(playing ? k * 0.6 : 0); }

    if (target) {
      tug.pos += (lively(target.pos) - tug.pos) * (1 - Math.exp(-7 * dt)); // 초당 5번 오는 위치를 부드럽게
      tug.rates = target.rates;
      const beat = Math.floor(t / HEAVE_MS);
      if (canTap && beat !== lastHeave) { lastHeave = beat; sound.play("heave", { power: Math.min(1, average(tug.rates) / FULL_RATE + 0.2) }); }
    }
    const { a, b } = state.match, s = target;
    ui.tug.updateMatch({
      left: Math.min(TUG_MS, Math.max(0, TUG_MS - t)), pos: tug.pos, sumA: s?.sumA ?? 0, sumB: s?.sumB ?? 0,
      avgA: s ? s.sumA / Math.max(1, a.members.length) : 0, avgB: s ? s.sumB / Math.max(1, b.members.length) : 0, myTaps: tapper.n,
    });
  }

  function resultFrame(dt) {
    const { result } = state, since = net.serverNow() - result.at;
    if (!view.startsWith("bracket") && since > RESULT_MS) return showBracket();
    if (!view.startsWith("result")) return;
    if (tug.phase !== "over") {
      Object.assign(tug, { phase: "over", winner: result.winner, how: result.how });
      if (since < 2500) {
        sound.play(result.how === "ko" ? "thud" : "whistle");
        sound.play(role === "watch" ? "crowd" : role === result.winner ? "win" : "lose");
        if (role === "watch" || role === result.winner) fx.confetti();
      }
    }
    tug.over = Math.max(0, since / 1000);
    tug.pos += (lively(result.pos) - tug.pos) * (1 - Math.exp(-6 * dt));
  }

  /** 등수별 팀. 3등은 두 팀일 수 있다 */
  function podium() {
    const places = standings(state.bracket);
    return [1, 2, 3].map((place) => places.filter((p) => p.place === place).map((p) => teamById(p.id)).filter(Boolean));
  }

  function ceremonyFrame() {
    const t = net.serverNow() - state.ceremonyAt;
    let step = 0;
    while (step + 1 < CEREMONY.length && t >= CEREMONY[step + 1].at) step++;
    if (step === lastStep) return;
    const joinedLate = lastStep === -1 && step > 0;
    lastStep = step;
    if (show("ceremony" + state.round)) scene.setMode("tug-podium");
    const top = podium();
    if (CEREMONY[step].drum && !joinedLate) {
      if (top[3 - CEREMONY[step + 1].stage].length) sound.play("drum");
      return;
    }
    let stage = 0;
    for (let i = 0; i <= step; i++) stage = CEREMONY[i].stage ?? stage;
    const people = top.map((teams) => teams.flatMap((team) => team.members).filter((idx) => roster.has(idx)).slice(0, TEAM_MAX * 2));
    scene.tug.showPodium({ first: people[0], second: people[1], third: people[2], names: top.map((teams) => teams.map((team) => team.name).join(" · ")) }, Math.min(stage, 3));
    if (stage === 4) {
      ui.tug.showResults({ standings: standings(state.bracket), bracket: state.bracket, teams: state.teams, roster, stats: state.stats, myIdx: me.idx });
      return;
    }
    const teams = stage ? top[3 - stage] : [];
    ui.tug.showCeremony(stage, teams.length ? { teams, roster } : null, { mine: teams.some((team) => team.members.includes(me.idx)) });
    if (teams.length && !joinedLate) { if (stage < 3) sound.play("finish"); else if (!sound.musicReady("victory")) sound.play("fanfare"); fx.confetti(); }
  }

  function musicFrame(now) {
    if (state?.phase === "match") {
      const t = matchTime(now);
      sound.ambience(t > 0 ? (role === "watch" ? 0.6 : 0.35) + 0.4 * Math.abs(tug.pos) : 0);
      if (t >= 0) return sound.music(t < TUG_MS + 400 ? "tug" : null, t / 1000);
      if (t > -3200) return sound.music(null);
    } else if (state?.phase === "result" && view.startsWith("result")) {
      sound.ambience(0.7);
      return sound.music(null);
    } else {
      sound.ambience(0);
      if (state?.phase === "ceremony") {
        const t = net.serverNow() - state.ceremonyAt - FANFARE_AT;
        if (t < 0) return sound.music(null);
        if (t < FANFARE_MS) return sound.music("victory", t / 1000);
      }
    }
    sound.music("lobby", net.serverNow() / 1000);
  }

  sound.prepare("tug");
  const offs = [
    net.on("state", onState),
    net.on("roster", (map) => {
      roster = map;
      scene.setRoster(map, me.idx);
      if (state?.phase === "lobby" || state?.phase === "teams") render();
    }),
    net.on("snapshot", (s) => { if (state?.phase === "match" && s.round === state.round) target = s; }),
    net.on("connection", (on) => { if (on && state?.phase === "match" && !playing) syncClock(); }),
  ];

  return {
    world,
    get kind() { return role === "watch" ? "cheer" : "pull"; }, // 버튼 효과와 소리의 종류
    get inLobby() { return state?.phase === "lobby"; },
    get covered() { return view.startsWith("ceremony") && lastStep === CEREMONY.length - 1; },
    frame(now, dt) {
      musicFrame(now);
      if (state?.phase === "match") matchFrame(now, dt);
      else if (state?.phase === "result") resultFrame(dt);
      else if (state?.phase === "ceremony") ceremonyFrame();
    },
    onTap(stamp) {
      if (!playing) return null;
      if (role === "watch") { scene.tug.cheer(0.6); return 0.4; }
      if (!tapTug(tapper, matchTime(stamp))) return null;
      myTaps.push(stamp);
      save();
      const power = Math.min(1, myTaps.length / FULL_RATE);
      scene.punch(power);
      return power;
    },
    wake() { if (state?.phase === "match" && net.serverNow() - state.startAt - matchTime(performance.now()) > 300) syncClock(); },
    stop() { offs.forEach((off) => off()); calm(); sound.ambience(0); },
  };
}

// 비슷한 팀끼리도 밀고 당기는 게 눈에 보이도록, 가운데 가까이의 움직임을 크게 보여 준다(승부 판정과는 무관)
const lively = (pos) => Math.sign(pos) * Math.abs(pos) ** 0.6;
const average = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
