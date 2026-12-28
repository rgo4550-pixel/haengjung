// 줄다리기 체험판: Firebase 없이 나와 가짜 선수 39명이 토너먼트를 끝까지 한다. 진행은 실제와 같은 tug-host.js가 맡는다.
import { SNAPSHOT_HZ, PROGRESS_HZ, MAX_PLAYERS } from "../config.js";
import { TUG_MS, createTapper, tapTug, decodeTug, makeBracket, nextMatch, teamOf } from "../games/tug-rules.js";
import { createTugHost } from "./tug-host.js";
import { TUG_LOBBY } from "./tug-codec.js";
import { NAMES } from "./demo-names.js";

const BOTS = 39;
const FIRST_BOTS = 12;
const ARRIVE_MS = 180;
// 내가 들어온 뒤 저절로 넘어가는 시간
const WAIT = { lobby: 6000, teams: 7000, bracket: 5000, result: 11000 }; // result = 결과 7초 + 대진표 4초
const mix = (a, b) => a + (b - a) * Math.random();

export function createDemoTugNet({ on, emit, forget }) {
  const roster = new Map();
  const free = Array.from({ length: BOTS + 1 }, (_, i) => i).sort(() => Math.random() - 0.5);
  const queue = [...NAMES].sort(() => Math.random() - 0.5).slice(0, BOTS);
  const paces = new Map(); // 자리 → 초당 연타 수
  let state = TUG_LOBBY;
  let tally = [];
  let me = null;
  let pullers = [];
  let koShown = false; // 이번 대회에서 완전히 끌려간 경기를 보여 줬는지
  let heard = new Map(); // 자리 → 마지막 연타 소식
  let mySent = 0;
  let next = null; // 다음 단계 예약
  const now = () => Date.now();

  const tellRoster = () => emit("roster", new Map(roster));
  function addBot() {
    const name = queue.pop();
    if (name === undefined) return;
    const idx = free.pop();
    roster.set(idx, { idx, name, online: true });
    paces.set(idx, mix(4.2, 6.8));
  }

  const host = createTugHost({
    state: () => state,
    tally: () => tally,
    now,
    online: () => [...roster.keys()].sort((a, b) => a - b),
    nameOf: (idx) => roster.get(idx)?.name ?? "?",
    async publish(s, { tally: kept, fresh } = {}) {
      if (kept) tally = kept;
      if (s.phase === "teams") koShown = false;
      if (fresh) { heard = new Map(); forget("snapshot"); }
      const started = s.phase === "match" && s.round !== state.round;
      state = s;
      if (started) callPullers();
      emit("state", s);
      host.refresh();
      autopilot();
    },
    relay: (text) => emit("snapshot", decodeTug(text)),
    settle: async () => {},
    replay: () => { for (const [idx, p] of heard) host.feed(idx, p); },
  });
  const { actions } = host;

  function report(idx, p) {
    heard.set(idx, { ...p, r: state.round });
    host.feed(idx, heard.get(idx));
  }

  /** 경기마다 줄거리를 하나 정한다: 내가 나온 경기는 내 손에 승부가 달린 역전극, 내가 없는 첫 경기는 한 팀이 완전히 끌려간다 */
  function callPullers() {
    const sides = [state.match.a.members, state.match.b.members];
    const crush = !koShown && !sides.flat().includes(me);
    koShown ||= crush;
    const lead = Math.random() < 0.5 ? 1 : -1; // 먼저 앞서는 쪽
    const cycles = Math.random() < 0.5 ? 1 : 1.5; // 20초 동안 엎치락뒤치락하는 횟수. 끝날 때는 도로 비슷해진다
    pullers = sides.flatMap((members, side) => {
      const sign = side ? -lead : lead;
      const team = members.filter((idx) => idx !== me);
      const usual = team.reduce((sum, idx) => sum + paces.get(idx), 0) / team.length;
      const target = crush ? (sign > 0 ? 4 : 7.4) : 5.4; // 팀 평균 초당 연타 수
      return team.map((idx) => ({
        idx, tapper: createTapper(), nextTap: mix(80, 450), lastSent: mix(-250, 0),
        pace: (paces.get(idx) * target) / usual,
        spirit: (t) => (crush ? 1 + sign * 0.35 * Math.exp(-t / 2500) : 1 + sign * 0.35 * Math.cos((t / TUG_MS) * cycles * 2 * Math.PI)),
      }));
    });
  }

  function pull(p, t) {
    const end = Math.min(t, TUG_MS);
    while (p.nextTap <= end) {
      tapTug(p.tapper, p.nextTap);
      p.nextTap += (1000 / (p.pace * p.spirit(p.nextTap))) * mix(0.75, 1.25);
    }
    if (p.lastSent >= TUG_MS || (end < TUG_MS && end - p.lastSent < 1000 / PROGRESS_HZ)) return;
    p.lastSent = end;
    report(p.idx, { n: p.tapper.n, t: end });
  }

  const arrivals = setInterval(() => {
    if (state.phase !== "lobby" || !queue.length) return;
    addBot();
    tellRoster();
  }, ARRIVE_MS);

  let lastShot = 0;
  const match = setInterval(() => {
    const t = now() - state.startAt;
    if (state.phase !== "match" || t < 0) return;
    for (const p of pullers) pull(p, t);
    if (now() - lastShot < 1000 / SNAPSHOT_HZ - 5) return;
    lastShot = now();
    host.tick();
  }, 50);

  // ── 저절로 진행 ── 참가자로 들어왔을 때만. 관리자 체험판(admin.html?demo)에서는 단추로 넘긴다
  const steps = {
    lobby() { while (queue.length) addBot(); tellRoster(); return actions.adminMakeTeams(); },
    teams: () => actions.adminOpenBracket(myTeamFirst),
    bracket: () => actions.adminStartMatch(),
    result: () => (nextMatch(state.bracket) ? actions.adminStartMatch() : actions.adminCeremony()),
  };
  function autopilot() {
    clearTimeout(next);
    if (me === null || !steps[state.phase]) return;
    next = setTimeout(() => steps[state.phase]().catch(console.error), WAIT[state.phase]);
  }

  /** 내 팀이 첫 경기에 나오는 대진 순서 */
  function myTeamFirst(ids) {
    const mine = teamOf(state.teams, me)?.id;
    for (;;) {
      const order = [...ids].sort(() => Math.random() - 0.5);
      const first = nextMatch(makeBracket(order));
      if (mine === undefined || first.a === mine || first.b === mine) return order;
    }
  }

  emit("connection", true);
  emit("state", state);
  for (let i = 0; i < FIRST_BOTS; i++) addBot();
  tellRoster();

  async function adminKick(idx) {
    roster.delete(idx);
    pullers = pullers.filter((p) => p.idx !== idx);
    const changed = host.without(idx);
    if (me === idx) { me = null; emit("kicked", true); }
    tellRoster();
    if (changed) {
      state = changed;
      emit("state", state);
      host.refresh();
    }
  }

  return {
    on,
    serverNow: now,
    async join(name) {
      if (me === null) {
        me = free.pop() ?? Array.from({ length: MAX_PLAYERS }, (_, i) => i).find((i) => !roster.has(i));
        autopilot();
      }
      roster.set(me, { idx: me, name, online: true });
      tellRoster();
      return { idx: me };
    },
    resume: async () => null,
    async leave() { clearInterval(arrivals); clearInterval(match); clearTimeout(next); },
    sendTaps({ n, t }) {
      if (me === null || state.phase !== "match" || t <= 0 || (t < TUG_MS && now() - mySent < 1000 / PROGRESS_HZ)) return;
      if (heard.get(me)?.t === TUG_MS) return;
      mySent = now();
      report(me, { n, t: Math.min(t, TUG_MS) });
    },
    /** 시상식 뒤에 부르면 새 대회를 시작한다 */
    demoStart: () => steps.lobby(),
    async adminLogin() { emit("adminActive", true); },
    adminResume: async () => false,
    ...actions,
    adminOpenBracket: () => actions.adminOpenBracket(),
    adminKick,
    async adminClearAll() {
      const hadMe = me !== null;
      me = null;
      roster.clear();
      tellRoster();
      if (hadMe) emit("kicked", true);
      await actions.adminLobby();
    },
  };
}
