// 줄다리기 규칙 검사: node tools/test-tug.mjs
import * as T from "../js/games/tug-rules.js";
let bad = 0;
const ok = (name, pass, note = "") => { if (!pass) bad++; console.log(`  ${pass ? "ok  " : "실패"} ${name}${note ? `  (${note})` : ""}`); };
const people = (n) => Array.from({ length: n }, (_, i) => i);

console.log("팀 나누기");
for (const n of [2, 3, 10, 20, 21, 61, 70, 95]) {
  const teams = T.makeTeams(people(n)), sizes = teams.map((t) => t.members.length);
  ok(`${n}명`, sizes.reduce((a, b) => a + b) === n && new Set(teams.flatMap((t) => t.members)).size === n
    && Math.max(...sizes) <= T.TEAM_MAX && Math.max(...sizes) - Math.min(...sizes) <= 1 && teams.length >= 2, `${teams.length}팀 ${sizes}`);
}
{
  const teams = T.makeTeams(people(20));
  const [x, y] = [teams[0].members[0], teams[1].members[0]];
  ok("꽉 찬 팀으로는 못 옮김", T.moveMember(teams, x, 1) === null);
  ok("맞바꾸기", T.teamOf(T.swapMembers(teams, x, y), x).id === 1 && T.teamOf(teams, x).id === 0);
  ok("빼기", T.teamOf(T.moveMember(teams, x, null), x) === null);
}

console.log("토너먼트");
for (let n = 2; n <= 16; n++) {
  let br = T.makeBracket(people(n)), games = 0, sane = true, m;
  while ((m = T.nextMatch(br))) {
    sane &&= typeof m.a === "number" && typeof m.b === "number" && m.a !== m.b;
    br = T.setResult(br, m.round, m.index, Math.random() < 0.5 ? m.a : m.b, "time");
    if (++games > 20) break;
  }
  const places = T.standings(br);
  ok(`${n}팀`, sane && games === n - 1 && places.length === n && new Set(places.map((p) => p.id)).size === n && places.filter((p) => p.place === 1).length === 1, `${games}경기`);
}
{
  let br = T.makeBracket([0, 1, 2]), m;
  while ((m = T.nextMatch(br))) br = T.setResult(br, m.round, m.index, m.a, "bye");
  ok("상대가 모두 끊긴 부전승도 등수에 들어간다", T.standings(br).map((p) => p.place).join() === "1,2,3");
}
ok("점수가 대진표에 남는다", T.setResult(T.makeBracket([0, 1]), 0, 0, 1, "time", [100.5, 101.2])[0][0].score[1] === 101.2);
ok("이름", (() => { const br = T.makeBracket(people(7)); return [0, 1, 2].map((r) => T.roundName(br, r)).join() === "8강,준결승,결승"; })());

console.log("승부");
/** 초당 연타 수로 한 경기를 돌린다 */
function play(ratesA, ratesB, seed = 1) {
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const a = ratesA.map((_, i) => i), b = ratesB.map((_, i) => 100 + i), match = T.createMatch({ a, b });
  const bots = [...ratesA, ...ratesB].map((rate, i) => ({ idx: i < a.length ? i : 100 + i - a.length, rate, next: random() * 200, tapper: T.createTapper() }));
  let peak = 0;
  for (let t = 0; t < 30000; t += 50) {
    for (const p of bots) {
      while (p.next <= t) { T.tapTug(p.tapper, p.next); p.next += (1000 / p.rate) * (0.75 + random() * 0.5); }
      if (t % 250 === 0) match.push(p.idx, { n: p.tapper.n, t: Math.min(t, T.TUG_MS) });
    }
    const s = match.tick(t);
    peak = Math.max(peak, Math.abs(s.pos));
    const back = T.decodeTug(T.encodeTug(7, s));
    if (Math.abs(back.pos - s.pos) > 0.001 || back.rates.length !== s.rates.length) ok("중계 문자열", false);
    if (s.winner) return { ...s, peak };
  }
}
const team = (n, rate) => Array(n).fill(rate);
let r = play(team(10, 6), team(10, 5.5));
ok("비슷하면 20초를 채운다", r.how === "time" && r.winner === "a", `줄 ${r.pos.toFixed(2)}`);
r = play(team(10, 3), team(10, 6));
ok("크게 차이 나면 일찍 끝난다", r.how === "ko" && r.winner === "b", `${(r.t / 1000).toFixed(1)}초`);
r = play(team(9, 6), team(10, 5.7));
ok("한 명 적어도 평균이 높으면 이긴다", r.winner === "a", `합계 ${r.sumA}:${r.sumB}`);
r = play(team(1, 5), team(1, 5.4));
ok("1대1도 된다", !!r);
{
  let ko = 0; const N = 300; let s = 5;
  const rand = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  for (let i = 0; i < N; i++) { const t = () => Array.from({ length: 9 }, () => 4 + rand() * 3); if (play(t(), t(), i + 1).how === "ko") ko++; }
  ok("보통 팀끼리는 대부분 끝까지 간다", ko / N < 0.2, `일찍 끝남 ${Math.round((ko / N) * 100)}%`);
}
{ const m = T.createMatch({ a: [0], b: [1] }); ok("아무도 안 눌러도 끝난다", m.tick(T.TUG_MS).winner === null && !!m.tick(T.TUG_MS + 1500).winner); }
{ const t = T.createTapper(); let n = 0; for (let i = 0; i <= 25000; i += 10) if (T.tapTug(t, i)) n++; ok("연타 한도와 시간 뒤 무시", n === 334, `${n}번`); }
console.log(bad ? `\n실패 ${bad}개` : "\n모두 통과");
process.exit(bad ? 1 : 0);
