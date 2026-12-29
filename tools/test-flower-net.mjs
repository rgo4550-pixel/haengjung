// 무궁화 꽃이 피었습니다 서버 시험: 가짜 휴대폰 70대로 한 판 전체, 관리자 새로고침, 끊긴 사람, 거짓 기록, 데이터 사용량. 약 3분.
// 실행 방법은 test-net.mjs와 같다. node tools/test-flower-net.mjs --deps /그폴더/node_modules
import { readFile } from "node:fs/promises";
import { useDeps, parseArgs, emulatorConfig, memoryStorage, createKit, sleep, until } from "./net-env.mjs";

const args = parseArgs({ deps: process.env.FIREBASE_DEPS, emulator: "127.0.0.1:9000:9099", bots: 70 });
useDeps(args.deps);
const { createNet } = await import("../js/net.js");
const { createLink } = await import("../js/net/link.js");
const { FLOWER_MS, GOAL_M, makeCalls } = await import("../js/games/flower-rules.js");
const { createBot } = await import("../js/games/flower-bot.js");
const { decodeFlower, encodeFlower } = await import("../js/net/flower-host.js");

const { warn } = console;
console.warn = (...a) => { if (!/FIREBASE WARNING/.test(a.join(" "))) warn(...a); }; // 자리다툼의 거절 안내는 정상
const config = emulatorConfig(args.emulator);
const { ok, section, owner, loadRules, meter, summary } = createKit(config);
const PASSWORD = "haengjung-1234";
const N = Number(args.bots);
const device = (cfg = config, storage = memoryStorage()) => { const link = createLink(cfg); return { link, storage, net: createNet({ game: "flower", link, storage }) }; };
const watch = (net) => { const now = {}; for (const e of ["state", "ranking", "snapshot", "roster"]) net.on(e, (v) => { now[e] = v; }); return now; };

section("중계 문자열");
{
  const x = new Float32Array(95).fill(-1), caught = new Uint8Array(95), finish = new Map([[3, 91234], [94, 149998]]);
  x[0] = 0; x[1] = 31.4159; x[3] = x[94] = GOAL_M; caught[1] = 7;
  const text = encodeFlower({ round: 5, t: 91500, x, finish, caught }), back = decodeFlower(text);
  ok(back.round === 5 && back.t === 91500 && Math.abs(back.x[1] - 31.4159) < 0.001 && back.caught[1] === 7 && back.x[2] === -1, "그대로 되돌아옴");
  ok(back.finish.get(3) === 91234 && back.finish.get(94) === 149998 && text.length <= 1000, "기록도, 길이도 규칙 안", text.length);
}

await loadRules(await readFile(new URL("../database.rules.json", import.meta.url), "utf8"));
await owner("PUT", "", null);
await owner("PUT", "secret/adminKey", PASSWORD);

section(`${N}명 한 판`);
let desk = device();
const deskStorage = desk.storage;
await desk.net.adminLogin(PASSWORD);
const phoneMeter = await meter();
const phones = [];
for (let i = 0; i < N; i++) {
  const d = device(i === 0 ? phoneMeter.config : config);
  phones.push({ ...d, now: watch(d.net), name: `선수${i}`, pace: 4 + (i % 8) * 0.5, nerve: (i * 7 % 10) / 10, muted: false });
}
await Promise.all(phones.map(async (p) => { p.idx = (await p.net.join(p.name)).idx; }));
ok(new Set(phones.map((p) => p.idx)).size === N, "모두 다른 자리");
phoneMeter.reset();
await desk.net.adminStart();
await until(() => phones.every((p) => p.now.state.phase === "racing"), 5000, "출발");
ok(new Set(phones.map((p) => p.now.state.seed)).size === 1 && phones[0].now.state.seed > 0, "모두 같은 시각표");
const { startAt, round, seed } = phones[0].now.state, calls = makeCalls(seed);
for (const p of phones) p.bot = createBot(calls, p);
const timer = setInterval(() => {
  for (const p of phones) {
    const t = p.net.serverNow() - startAt;
    if (p.muted || t <= 0 || p.now.state.phase !== "racing") continue;
    p.bot.play(t);
    p.net.sendProgress(p.bot.s);
  }
}, 60);

await sleep(20000);
const gone = phones[5], liar = phones[6];
gone.muted = true; gone.link.app && (await gone.link.fb.goOffline?.(gone.link.db));
liar.muted = true;
await liar.link.write(`rooms/flower/prog/${JSON.parse(liar.storage.getItem("hj-claim-flower") ?? "{}").pid}`, { r: round, x: GOAL_M, v: 0, t: 15000, a: 0, f: 15000 }).then(() => ok(true, "거짓 기록 보냄"), () => ok(true, "거짓 기록이 규칙에 막힘"));
await sleep(1500);
ok(!phones[0].now.snapshot.finish.has(liar.idx), "있을 수 없는 기록은 도착으로 치지 않음");

const before = phones[0].now.snapshot;
await desk.net.leave();
await sleep(1500);
desk = device(config, deskStorage);
await desk.net.adminLogin(PASSWORD);
await until(() => phones[0].now.snapshot.t > before.t + 2000, 6000, "새 관리자 화면의 중계");
// 걸린 순간에는 중계가 닿기까지 0.4초쯤 크게 어긋나 보이므로, 3초 안에 모두 맞는 때가 있는지 본다
let off = [];
const settled = () => {
  const shot = phones[0].now.snapshot;
  off = phones.filter((p) => !p.muted).map((p) => Math.abs(shot.x[p.idx] - p.bot.s.x));
  return Math.max(...off) < 2.5;
};
ok(await until(settled, 3000, "새 관리자 화면의 위치").then(() => true, () => false), "관리자가 새로고침해도 이어짐", `가장 큰 차이 ${Math.max(...off).toFixed(1)}m`);

await until(() => phones[0].now.state.phase === "ceremony" && phones[0].now.ranking, FLOWER_MS + 15000, "저절로 시상식");
clearInterval(timer);
const took = (phones[0].net.serverNow() - startAt) / 1000;
ok(took < FLOWER_MS / 1000 + 5, "제한 시간 안에 저절로 끝남", `${took.toFixed(0)}초`);
await until(() => phones.filter((p) => p !== gone).every((p) => p.now.ranking), 4000, "순위 전달");
const list = phones[0].now.ranking;
ok(list.length === N && list.every((r, i) => !i || (list[i - 1].finishMs ?? 1e9) < (r.finishMs ?? 1e9) || (list[i - 1].finishMs ?? 1e9) === (r.finishMs ?? 1e9)), "순위가 차례대로");
const mine = phones.filter((p) => !p.muted);
const same = mine.filter((p) => { const r = list.find((q) => q.idx === p.idx); return p.bot.s.finishMs === null ? r.finishMs === null : r.finishMs === Math.round(p.bot.s.finishMs) && r.caught === p.bot.s.caught; });
ok(same.length === mine.length, "모든 기록과 걸린 횟수가 휴대폰과 같음", `${same.length}/${mine.length}`);
ok(list.find((r) => r.idx === gone.idx).finishMs === null, "끊긴 사람은 간 거리로 남음");
console.log(`  도착 ${list.filter((r) => r.finishMs !== null).length}명, 1등 ${(list[0].finishMs / 1000).toFixed(1)}초`);
const kb = phoneMeter.billed() / 1024;
console.log(`  휴대폰 한 대가 받은 양 ${kb.toFixed(0)}KB → ${N}명이면 한 판 ${(kb * N / 1024).toFixed(1)}MB`);
ok(kb < 220, "휴대폰 한 대 한 판에 220KB 아래");

section("관리자 단추");
await desk.net.adminLobby();
await until(() => phones[0].now.state.phase === "lobby", 3000, "대기실");
await desk.net.adminStart();
await until(() => phones[0].now.state.phase === "racing", 3000, "두 번째 판");
ok(phones[0].now.state.seed !== seed && phones[0].now.state.round > round, "새 판은 새 시각표");
ok((await desk.net.adminStart().then(() => "", (e) => e.code)) === "already-racing", "경기 중에는 다시 시작 못 함");
await sleep(5000);
await desk.net.adminKick(phones[1].idx);
await until(() => !phones[0].now.state.entrants.includes(phones[1].idx), 3000, "내보내기");
ok(true, "경기 중 내보내기");
await desk.net.adminFinishNow();
await until(() => phones[0].now.state.phase === "ceremony", 3000, "지금 끝내기");
ok(!phones[0].now.ranking.some((r) => r.idx === phones[1].idx), "지금 끝내기, 내보낸 사람은 순위에 없음");
await desk.net.adminClearAll();
await until(() => phones[0].now.state.phase === "lobby", 3000, "비우기");
ok(true, "모두 내보내기");
process.exit(summary());
