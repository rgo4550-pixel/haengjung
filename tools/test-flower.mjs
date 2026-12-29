// 무궁화 꽃이 피었습니다 규칙과 난이도 시험: node tools/test-flower.mjs
import { DOWN_MS, FLOWER_MS, GOAL_M, advance, createSneaker, itAt, knockOf, makeCalls, minFinish, rankFlower, tap } from "../js/games/flower-rules.js";
import { createBot } from "../js/games/flower-bot.js";

let bad = 0;
const check = (name, ok, note = "") => { if (!ok) bad++; console.log(`${ok ? "  통과" : "✗ 실패"}  ${name}${note ? `  (${note})` : ""}`); };
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

console.log("■ 시각표");
const calls = makeCalls(3);
check("씨앗이 같으면 같은 시각표", JSON.stringify(calls) === JSON.stringify(makeCalls(3)));
let joined = true, fair = true;
for (let k = 0; k < 500; k++) {
  const c = makeCalls(k);
  c.forEach((x, i) => { if (i && x.from !== c[i - 1].until) joined = false; if (x.turn - x.from < 1240 || x.until - x.look < 890) fair = false; });
}
const count = {};
let twice = false;
for (let k = 0; k < 300; k++) makeCalls(k).forEach((x, i, c) => { count[x.style] = (count[x.style] ?? 0) + 1; if (i && x.style === c[i - 1].style) twice = true; });
const total = Object.values(count).reduce((a, b) => a + b);
check("여섯 가지 외침이 고루 섞이고 같은 방식이 잇달아 나오지 않음", !twice && Object.keys(count).length === 6 && Object.values(count).every((n) => n / total > 0.08), Object.entries(count).map(([k, n]) => `${k} ${(n / total * 100).toFixed(0)}%`).join(", "));
check("빈틈 없이 이어짐", joined);
check("외침과 노려보는 시간이 너무 짧지 않음", fair);
let steady = true;
for (const c of calls) { let was = 0; for (let t = c.from; t < c.turn; t += 20) { const { said } = itAt(calls, t); if (said < was - 1e-9) steady = false; was = said; } if (was < 0.97) steady = false; }
check("외친 정도는 뒤로 가지 않고 돌아보기 직전에 가득 참", steady);

console.log("\n■ 움직임");
const [first] = calls;
const drive = (until, hz, t = 0) => { const s = createSneaker(calls), log = []; for (; t < until; t += 1000 / hz) { log.push(...advance(s, t)); tap(s, t); } return { s, log }; };
{
  const { s, log } = drive(first.look + 200, 7);
  log.push(...advance(s, first.look + 500));
  const hit = log.find((e) => e.type === "caught");
  check("안 멈추면 걸려서 뒤로", hit && Math.abs(hit.to - Math.max(0, hit.from - knockOf(0))) < 1e-9 && s.caught === 1);
  check("넘어진 동안은 못 누름", !tap(s, first.look + 600) && s.down >= hit.t + DOWN_MS);
}
{
  const { s, log } = drive(first.turn - 1000, 7);
  log.push(...advance(s, calls[1].from + 300));
  check("미리 멈추면 안 걸림", s.caught === 0 && log.some((e) => e.type === "safe"));
}
for (const [hz, lo, hi] of [[3, 0.05, 0.5], [6, 0.4, 0.8], [10, 0.6, 0.95]]) {
  const { s } = drive(3000, hz); advance(s, 3000);
  let t = 3000; while (s.v > 0.25) { t += 10; advance(s, t); }
  check(`초당 ${hz}번 누르다 멈추면 미끄러지는 시간`, (t - 3000) / 1000 >= lo && (t - 3000) / 1000 <= hi, `${(t - 3000) / 1000}초`);
}
{
  const play = (fps) => { const s = createSneaker(calls); const taps = Array.from({ length: 20 }, (_, i) => i * 150 + 40); let k = 0; for (let t = 0; t <= 6000; t += 1000 / fps) { while (taps[k] <= t) tap(s, taps[k++]); advance(s, t); } advance(s, 6200); return s.x; };
  check("프레임 속도와 무관", Math.abs(play(60) - play(20)) < 1e-9, `${play(60).toFixed(3)}m`);
}

console.log("\n■ 70명 80판");
const rows = [];
let tooFast = 0;
for (let g = 0; g < 80; g++) {
  const c = makeCalls(g * 31 + 5);
  const bots = Array.from({ length: 70 }, () => createBot(c, { pace: 4 + random() * 4, nerve: random(), random }));
  for (let t = 250; t <= FLOWER_MS + 500; t += 250) for (const b of bots) b.play(t);
  const list = rankFlower(bots.map(({ s }, idx) => ({ idx, x: s.x, finishMs: s.finishMs, caught: s.caught })));
  if (list.some((p) => p.finishMs !== null && p.finishMs < minFinish(c))) tooFast++;
  rows.push({ first: list[0].finishMs ?? FLOWER_MS, third: list[2].finishMs ?? FLOWER_MS, home: list.filter((p) => p.finishMs !== null).length, hit: list.reduce((a, p) => a + p.caught, 0) / 70, clean: list.filter((p) => !p.caught).length, last: list.at(-1).x });
}
const mean = (f) => rows.reduce((a, r) => a + r[f], 0) / rows.length;
console.log(`  1등 ${(mean("first") / 1000).toFixed(0)}초, 3등 ${(mean("third") / 1000).toFixed(0)}초, 도착 ${mean("home").toFixed(0)}명, 걸린 횟수 평균 ${mean("hit").toFixed(1)}번, 한 번도 안 걸림 ${mean("clean").toFixed(0)}명, 꼴찌 ${mean("last").toFixed(0)}m`);
check("1등은 65~105초", mean("first") > 65000 && mean("first") < 105000);
check("도착하는 사람은 60% 이상", mean("home") > 42);
check("한 사람이 평균 1~5번 걸림", mean("hit") > 1 && mean("hit") < 5);
check("도착 기록이 이론상 한계보다 빠르지 않음", tooFast === 0);
console.log(bad ? `\n실패 ${bad}` : "\n모두 통과");
process.exit(bad ? 1 : 0);
