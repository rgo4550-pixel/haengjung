// 무궁화 꽃이 피었습니다 체험판: 서버 없이 가짜 선수 69명과 한다. 실제 경기와 같은 진행표(flower-host.js)를 쓴다.
import { MAX_PLAYERS, PROGRESS_HZ, SNAPSHOT_HZ, START_LEAD_MS } from "../config.js";
import { createBot } from "../games/flower-bot.js";
import { makeCalls } from "../games/flower-rules.js";
import { netError } from "./util.js";
import { NAMES } from "./demo-names.js";
import { FLOWER_LOBBY, createFlowerSheet } from "./flower-host.js";

const FIRST_BOTS = 22, ARRIVE_MS = 260, AUTO_START_MS = 6000, CEREMONY_LEAD_MS = 1500;
const mix = (a, b) => a + (b - a) * Math.random();
const shuffled = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

export function createDemoFlowerNet({ on, emit, forget }) {
  const roster = new Map(), free = shuffled(Array.from({ length: NAMES.length + 1 }, (_, i) => i)), queue = shuffled(NAMES);
  let state = FLOWER_LOBBY, me = null, sheet = null, bots = [], lastShot = 0, lastMine = 0, autoStart = null;
  const now = () => Date.now();
  const setState = (s) => emit("state", (state = { ...state, ...s }));
  const tellRoster = () => emit("roster", new Map(roster));
  function addBot() {
    const name = queue.pop(), idx = name === undefined ? undefined : free.pop();
    if (idx !== undefined) roster.set(idx, { idx, name, online: true });
  }

  emit("connection", true);
  emit("state", state);
  for (let i = 0; i < FIRST_BOTS; i++) addBot();
  tellRoster();
  const arrivals = setInterval(() => { if (state.phase === "lobby" && queue.length) { addBot(); tellRoster(); } }, ARRIVE_MS);

  function start() {
    clearTimeout(autoStart);
    if (state.phase === "racing") throw netError("already-racing");
    if (!roster.size) throw netError("no-players");
    while (queue.length) addBot();
    tellRoster();
    forget("snapshot"); forget("ranking");
    const seed = Math.floor(Math.random() * 1e9), calls = makeCalls(seed);
    bots = [...roster.keys()].filter((idx) => idx !== me).map((idx) => ({ idx, bot: createBot(calls, { pace: mix(4, 7.5), nerve: Math.random() }) }));
    const next = { phase: "racing", round: state.round + 1, startAt: now() + START_LEAD_MS, seed, ceremonyAt: 0, entrants: [...roster.keys()].sort((a, b) => a - b) };
    sheet = createFlowerSheet(next);
    setState(next);
  }
  function finish() {
    emit("ranking", sheet.ranking((idx) => roster.get(idx)?.name ?? "?"));
    sheet = null;
    setState({ phase: "ceremony", ceremonyAt: now() + CEREMONY_LEAD_MS });
  }
  const race = setInterval(() => {
    const t = now() - state.startAt;
    if (!sheet || t < 0 || now() - lastShot < 1000 / SNAPSHOT_HZ - 5) return;
    lastShot = now();
    for (const { idx, bot } of bots) { bot.play(t); sheet.push(idx, bot.s); }
    const { snapshot, done } = sheet.tick(t);
    emit("snapshot", snapshot);
    if (done) finish();
  }, 50);
  function removePerson(idx) {
    roster.delete(idx);
    bots = bots.filter((b) => b.idx !== idx);
    sheet?.remove(idx);
    if (me === idx) { me = null; emit("kicked", true); }
  }

  return {
    on, serverNow: now,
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
    async leave() { clearInterval(arrivals); clearInterval(race); clearTimeout(autoStart); sheet = null; },
    sendProgress(p) {
      if (!sheet || me === null || (p.finishMs == null && now() - lastMine < 1000 / PROGRESS_HZ)) return;
      lastMine = now();
      sheet.push(me, p);
    },
    demoStart: start,
    async adminLogin() { emit("adminActive", true); },
    adminResume: async () => false,
    async adminStart() { start(); },
    async adminFinishNow() { if (sheet) finish(); },
    async adminLobby() { sheet = null; forget("snapshot"); forget("ranking"); setState({ ...FLOWER_LOBBY, round: state.round }); },
    async adminKick(idx) { removePerson(idx); tellRoster(); },
    async adminClearAll() { for (const idx of [...roster.keys()]) removePerson(idx); tellRoster(); await this.adminLobby(); },
  };
}
