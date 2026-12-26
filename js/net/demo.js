// 체험판: Firebase도 인터넷도 없이 가짜 선수 69명과 달린다. 실제 경기와 같은 진행표(aggregator)를 쓴다.
import { MAX_PLAYERS, SNAPSHOT_HZ, PROGRESS_HZ, START_LEAD_MS } from "../config.js";
import { createRunner, advance, tap } from "../physics.js";
import { createAggregator } from "./aggregator.js";
import { netError } from "./util.js";

const NAMES = `김교감,급식실장,3반담임,체육쌤,분필요정,도서관지기,복도순찰대,칼퇴요정,커피수혈,방학언제와
교무실난로,종례빨리,운동장여신,1학년부장,과학실유령,음악쌤,보건쌤,행정실장,당직전설,회식킹
결재대기중,연필깎이,받아쓰기왕,구구단마왕,줄넘기장인,피구에이스,리코더신,색종이달인,풀뚜껑,칠판지우개
알림장요정,월요병환자,금요일사랑,급식두그릇,우유당번,청소반장,짝꿍구함,운동화끈,오늘도무사히,무릎조심
만보걷기,새벽출근러,연수중독,복사기수리공,코팅장인,가위손쌤,물통챙겨,호루라기,단소명인,미술쌤
영어쌤,4반담임,6학년부장,돌봄쌤,늘봄요정,사서쌤,영양쌤,교장바라기,친목회총무,간식담당
배구에이스,족구왕,텀블러분실,주차전쟁,스승의날,수학여행,현장학습,소풍가자,개교기념일`.split(/[,\n]/);

const FIRST_BOTS = 22; // 처음부터 와 있는 선수. 나머지는 한 명씩 들어온다
const ARRIVE_MS = 260;
const AUTO_START_MS = 6000;
const CEREMONY_LEAD_MS = 1500;
const mix = (a, b) => a + (b - a) * Math.random();

export function createDemoNet({ on, emit, forget }) {
  const roster = new Map();
  const free = Array.from({ length: NAMES.length + 1 }, (_, i) => i).sort(() => Math.random() - 0.5);
  const queue = [...NAMES].sort(() => Math.random() - 0.5);
  let bots = []; // {idx, pace}
  let state = { phase: "lobby", round: 0, startAt: 0, entrants: [], ceremonyAt: 0 };
  let me = null;
  let agg = null;
  let racers = [];
  let lastShot = 0;
  let lastMine = 0;
  let autoStart = null;
  const now = () => Date.now();

  const setState = (s) => emit("state", (state = { ...state, ...s }));
  const tellRoster = () => emit("roster", new Map(roster));
  function addBot() {
    const name = queue.pop();
    if (name === undefined) return;
    const idx = free.pop();
    roster.set(idx, { idx, name, online: true });
    bots.push({ idx, pace: mix(4.4, 7) }); // 초당 연타 수
  }

  emit("connection", true);
  emit("state", state);
  for (let i = 0; i < FIRST_BOTS; i++) addBot();
  tellRoster();
  setInterval(() => {
    if (state.phase !== "lobby" || !queue.length) return;
    addBot();
    tellRoster();
  }, ARRIVE_MS);

  function start() {
    clearTimeout(autoStart);
    if (state.phase === "racing") throw netError("already-racing");
    while (queue.length) addBot();
    tellRoster();
    forget("snapshot"); forget("ranking");
    racers = bots.map(({ idx, pace }) => ({
      idx, runner: createRunner(), pace: pace * mix(0.93, 1.07), nextTap: mix(80, 450), lastSent: mix(-250, 0), sent: false,
    }));
    setState({
      phase: "racing", round: state.round + 1, startAt: now() + START_LEAD_MS, ceremonyAt: 0,
      entrants: [...roster.keys()].sort((a, b) => a - b),
    });
    agg = createAggregator(state);
  }

  function runBot(b, t) {
    if (b.sent) return;
    while (b.nextTap <= t && b.runner.finishMs === null) {
      advance(b.runner, b.nextTap);
      tap(b.runner, b.nextTap);
      const mood = 1 + 0.12 * Math.sin(b.nextTap / 2600 + b.idx); // 기운이 났다 빠졌다
      b.nextTap += (1000 / (b.pace * mood)) * mix(0.75, 1.25);
    }
    advance(b.runner, t);
    if (b.runner.finishMs === null && t - b.lastSent < 1000 / PROGRESS_HZ) return;
    b.lastSent = t;
    b.sent = b.runner.finishMs !== null;
    agg.push(b.idx, b.runner);
  }

  function finishRace() {
    emit("ranking", agg.ranking((idx) => roster.get(idx)?.name ?? "?"));
    agg = null;
    setState({ phase: "ceremony", ceremonyAt: now() + CEREMONY_LEAD_MS });
  }

  setInterval(() => {
    const t = now() - state.startAt;
    if (!agg || t < 0) return;
    for (const b of racers) runBot(b, t);
    if (now() - lastShot < 1000 / SNAPSHOT_HZ - 5) return;
    lastShot = now();
    const { snapshot, done } = agg.tick(t, now());
    emit("snapshot", snapshot);
    if (done) finishRace();
  }, 50);

  function removePerson(idx) {
    roster.delete(idx);
    bots = bots.filter((b) => b.idx !== idx);
    racers = racers.filter((b) => b.idx !== idx);
    agg?.remove(idx);
    if (me === idx) { me = null; emit("kicked", true); }
  }

  return {
    on,
    serverNow: now,
    async join(name) {
      if (me === null) {
        me = free.pop() ?? Array.from({ length: MAX_PLAYERS }, (_, i) => i).find((i) => !roster.has(i));
        if (state.phase === "lobby") autoStart = setTimeout(start, AUTO_START_MS);
      }
      roster.set(me, { idx: me, name, online: true });
      tellRoster();
      return { idx: me };
    },
    resume: async () => null,
    sendProgress(r) {
      if (!agg || me === null || (r.finishMs == null && now() - lastMine < 1000 / PROGRESS_HZ)) return;
      lastMine = now();
      agg.push(me, r);
    },
    /** (다시) 출발. 시상식 뒤에 부르면 새 판을 시작한다 */
    demoStart: start,
    async adminLogin() { emit("adminActive", true); },
    adminResume: async () => false,
    async adminStart() { start(); },
    async adminFinishNow() { if (agg) finishRace(); },
    async adminLobby() {
      agg = null;
      forget("snapshot"); forget("ranking");
      setState({ phase: "lobby", startAt: 0, entrants: [], ceremonyAt: 0 });
    },
    async adminKick(idx) { removePerson(idx); tellRoster(); },
    async adminClearAll() {
      for (const idx of [...roster.keys()]) removePerson(idx);
      tellRoster();
      await this.adminLobby();
    },
  };
}
