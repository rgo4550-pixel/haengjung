// 줄다리기 서버 시험: 새 규칙 공격 시험 + 70명 토너먼트 전체 + 게임 옮겨 다니기 + 데이터 사용량 재기.
// 실행 방법은 test-net.mjs와 같다. node tools/test-tug-net.mjs --deps /그폴더/node_modules [--old 예전규칙파일]
//   --old를 주면 새 규칙을 게시하기 전에도 달리기는 되고 줄다리기만 'rules'로 막히는지까지 본다.
import { readFile } from "node:fs/promises";
import { useDeps, parseArgs, emulatorConfig, memoryStorage, createBot, createTugBot, createKit, sleep, until } from "./net-env.mjs";

const args = parseArgs({ deps: process.env.FIREBASE_DEPS, emulator: "127.0.0.1:9000:9099", bots: 70, old: "" });
useDeps(args.deps);
const { createNet, createHub } = await import("../js/net.js");
const { createLink } = await import("../js/net/link.js");
const rules = await import("../js/games/tug-rules.js");
const physics = await import("../js/physics.js");

const config = emulatorConfig(args.emulator);
const kit = createKit(config);
const { ok, section, rest, owner, denied, allowed, anonToken, loadRules, meter } = kit;
const PASSWORD = "haengjung-1234";
const TS = { ".sv": "timestamp" };
const PID = (c) => c.repeat(22);
const code = (p) => p.then(() => "성공", (e) => e.code ?? e.message);
const last = (n, ev) => { let v; n.on(ev, (x) => { v = x; })(); return v; };
const KB = (n) => (n / 1024).toFixed(1) + "KB";
const MB = (n) => (n / 1048576).toFixed(2) + "MB";
/** 휴대폰 한 대(또는 관리자 화면 하나): 연결 하나로 여러 방을 드나든다 */
const device = (cfg = config) => {
  const link = createLink(cfg), storage = memoryStorage();
  return { link, storage, hub: createHub({ link }), net: (game) => createNet({ game, link, storage }) };
};

if (args.old) {
  section("새 규칙을 게시하기 전(예전 규칙)");
  await loadRules(await readFile(args.old, "utf8"));
  await owner("PUT", "", null);
  await owner("PUT", "secret/adminKey", PASSWORD);
  const phone = device(), desk = device();
  ok((await code(phone.net("tug").join("가"))) === "rules", "줄다리기 입장은 'rules'");
  ok((await code(desk.net("tug").adminLogin(PASSWORD))) === "rules", "줄다리기 관리자 로그인도 'rules'");
  const run = phone.net("run"), boss = desk.net("run");
  const { idx } = await run.join("가");
  await boss.adminLogin(PASSWORD);
  await boss.adminStart();
  await until(() => last(run, "state").phase === "racing" && last(run, "state").entrants.includes(idx), 3000, "출발");
  ok(true, "같은 화면에서 달리기는 그대로 시작됨");
  ok((await code(desk.hub.adminCall("tug"))) === "rules", "모두 부르기는 'rules'");
  desk.hub.adminCounts({ run: 1, tug: 0 });
  await sleep(500);
  ok(last(phone.hub, "call") === null && JSON.stringify(last(phone.hub, "counts")) === "{}", "hub는 빈 값으로 조용히");
  await boss.adminFinishNow();
  await run.leave();
  await sleep(200);
}

await loadRules(await readFile(new URL("../database.rules.json", import.meta.url), "utf8"));
await owner("PUT", "", null);
await owner("PUT", "secret/adminKey", PASSWORD);

section("새 규칙: hub와 방 공통");
const thief = await anonToken(), boss = await anonToken();
await allowed("관리자 등록", "PUT", `admins/${boss.uid}`, PASSWORD, boss.token);
await allowed("hub 읽기", "GET", "hub");
await denied("아무나 부르기", "PUT", "hub/call", { id: "tug", at: TS });
await denied("로그인만 한 사람의 부르기", "PUT", "hub/call", { id: "tug", at: TS }, thief.token);
await allowed("관리자의 부르기", "PUT", "hub/call", { id: "tug", at: TS }, boss.token);
for (const p of ["rooms", "rooms/tug", "rooms/tug/owners", "rooms/tug/players", "rooms/tug/prog", "rooms/tug/memo", "rooms/tug/lease"]) await denied(`/${p} 읽기`, "GET", p, undefined, thief.token);
for (const p of ["state", "snap", "slots"]) await allowed(`/rooms/tug/${p} 읽기`, "GET", `rooms/tug/${p}`);
await denied("아무나 상태 바꾸기", "PUT", "rooms/tug/state", { phase: "match" }, thief.token);
await denied("가짜 중계", "PUT", "rooms/tug/snap", "1|0|0|0|0|", thief.token);
await denied("방 통째로 지우기", "DELETE", "rooms/tug", undefined, thief.token);
const claim = (pid, i, name = "선수") => ({ [`owners/${i}`]: pid, [`players/${pid}`]: { i: String(i), at: TS, k: "key" + pid[0] }, [`slots/${i}`]: { n: name, o: 0 } });
const freeSeat = (pid, i) => ({ [`slots/${i}`]: null, [`owners/${i}`]: null, [`players/${pid}`]: null });
await allowed("자리 잡기", "PATCH", "rooms/tug", claim(PID("a"), 0));
await allowed("둘째 자리", "PATCH", "rooms/tug", claim(PID("b"), 1));
await denied("이미 주인이 있는 자리 빼앗기", "PATCH", "rooms/tug", claim(PID("c"), 0));
await denied("정원 밖 자리", "PATCH", "rooms/tug", claim(PID("c"), 95));
await denied("9글자 닉네임", "PATCH", "rooms/tug", claim(PID("c"), 2, "가나다라마바사아자"));
await denied("없는 방에 마음대로 자리 만들기", "PATCH", "rooms/junk", claim(PID("c"), 2));
await denied("이상한 방 이름(관리자도)", "PUT", "rooms/Bad-Name/state", { phase: "lobby" }, boss.token);
await allowed("다음에 만들 게임: 관리자가 방을 열면", "PUT", "rooms/quiz/state", { phase: "lobby", round: 0 }, boss.token);
await allowed("다음에 만들 게임: 참가자가 들어온다", "PATCH", "rooms/quiz", claim(PID("c"), 2));
await denied("남의 이름 바꾸기", "PUT", "rooms/tug/slots/0/n", "바보");
await denied("남의 자리 지우기", "DELETE", "rooms/tug/slots/0");
await denied("남의 번호표 없이 자리 비우기", "PATCH", "rooms/tug", { "slots/0": null, "owners/0": null });
await denied("내 번호표를 버리며 남의 자리 비우기", "PATCH", "rooms/tug", { ...freeSeat(PID("b"), 1), "slots/0": null, "owners/0": null });
await denied("자리는 두고 번호표만 지우기", "DELETE", `rooms/tug/players/${PID("b")}`);
await allowed("서버가 대신 쓰는 끊김 표시", "PUT", "rooms/tug/slots/1/o", { k: "keyb", at: TS });
await allowed("내 자리 비우기", "PATCH", "rooms/tug", freeSeat(PID("b"), 1));
await allowed("비운 자리에 새 사람", "PATCH", "rooms/tug", claim(PID("d"), 1));

section("새 규칙: 연타 기록");
const A = `rooms/tug/prog/${PID("a")}`;
const play = (ago, over = {}) => owner("PUT", "rooms/tug/state", { v: 1, phase: "match", round: 3, startAt: Date.now() - ago, entrants: ",0,", ...over });
await owner("PUT", "rooms/tug/state", { v: 1, phase: "lobby", round: 3 });
await denied("경기 전 연타", "PUT", A, { r: 3, t: 1000, n: 5 });
await play(-3000);
await denied("출발 전 연타", "PUT", A, { r: 3, t: 1000, n: 5 });
await play(10000);
await allowed("정상 연타", "PUT", A, { r: 3, t: 6000, n: 40 });
await denied("출전하지 않은 사람", "PUT", `rooms/tug/prog/${PID("d")}`, { r: 3, t: 6000, n: 40 });
await denied("모르는 번호표", "PUT", `rooms/tug/prog/${PID("z")}`, { r: 3, t: 6000, n: 40 });
await denied("다른 판", "PUT", A, { r: 4, t: 7000, n: 45 });
await denied("미래 시각", "PUT", A, { r: 3, t: 15000, n: 45 });
await denied("너무 빠른 연타", "PUT", A, { r: 3, t: 7000, n: 200 });
await denied("횟수 줄이기", "PUT", A, { r: 3, t: 7000, n: 20 });
await denied("시간 되돌리기", "PUT", A, { r: 3, t: 5000, n: 45 });
await denied("글자 횟수", "PUT", A, { r: 3, t: 7000, n: "45" });
await denied("정해지지 않은 칸", "PUT", A, { r: 3, t: 7000, n: 45, memo: "x" });
await denied("긴 글", "PUT", A, { r: 3, t: 7000, s: "x".repeat(41) });
await denied("시각 없이", "PUT", A, { r: 3, n: 45 });
await denied("기록 지우기", "DELETE", A);
await allowed("다음에 만들 게임의 숫자 칸", "PUT", A, { r: 3, t: 7000, n: 45, x: 1.5, s: "답" });
await play(5000, { round: 4 });
await allowed("새 경기는 0부터 다시", "PUT", A, { r: 4, t: 1000, n: 6 });
await denied("뒤늦은 옛 관리자 화면의 저장(v가 어긋남)", "PUT", "rooms/tug/state", { v: 1, phase: "lobby", round: 1 }, boss.token);
await allowed("차례가 맞는 저장", "PUT", "rooms/tug/state", { v: 2, phase: "lobby", round: 4 }, boss.token);
await owner("PUT", "rooms", null);
await owner("PUT", "hub", null);

// ── 70명 ──
const total = Number(args.bots);
section(`${total}명 토너먼트`);
const adminMeter = await meter(), phoneMeter = await meter(), watchMeter = await meter(), shaky = await meter();
const phones = [], bots = [];
const t0 = Date.now();
await Promise.all(Array.from({ length: total }, async (_, i) => {
  phones[i] = device(i === 0 ? phoneMeter.config : i === 1 ? shaky.config : config);
  const net = phones[i].net("tug");
  bots[i] = createTugBot(net, rules, 4.4 + Math.random() * 2.4);
  bots[i].name = "선수" + i;
  bots[i].idx = (await net.join(bots[i].name)).idx;
}));
ok(new Set(bots.map((b) => b.idx)).size === total, `관리자 없이 ${total}명 입장, 자리 겹침 없음`, `${Date.now() - t0}ms`);

const desk = device(adminMeter.config);
let admin = desk.net("tug");
const runAdmin = desk.net("run");
ok((await code(admin.adminMakeTeams())) === "not-admin", "로그인 전에는 못 나눔");
ok((await code(admin.adminLogin("wrong-password"))) === "wrong-password", "틀린 암호");
ok((await code(admin.adminLogin(PASSWORD))) === "성공", "관리자 로그인");
ok(await runAdmin.adminResume(), "같은 화면에서 달리기 관리도 암호 없이 이어짐");
await until(() => last(admin, "roster").size === total, 5000, "명단");
const spectator = bots[2]; // 팀에 넣지 않고 구경만
const byIdx = new Map(bots.map((b) => [b.idx, b]));
const settled = (check, what, ms = 5000) => until(() => phones.every((_, i) => check(last(bots[i].net, "state"))), ms, what);
const same = (pick) => new Set(bots.map((b) => JSON.stringify(pick(last(b.net, "state"))))).size === 1;

ok((await code(admin.adminStartMatch())) === "not-ready", "대진표 전에는 시작 못 함");
await desk.hub.adminCall("tug");
desk.hub.adminCounts({ run: 0, tug: total });
await until(() => last(phones[5].hub, "call") === "tug" && last(phones[5].hub, "counts").tug === total, 3000, "부르기");
ok(true, "부르기와 인원이 휴대폰에 도착");
await desk.hub.adminCall(null);
await until(() => last(phones[5].hub, "call") === null, 3000, "부르기 끝");

phoneMeter.reset(); adminMeter.reset();
await admin.adminMakeTeams();
await settled((s) => s.phase === "teams", "팀 발표");
let teams = last(admin, "state").teams;
ok(teams.length === Math.ceil(total / 10) && teams.every((t) => t.members.length <= 10) && teams.flatMap((t) => t.members).length === total, "전원이 10명 이하 팀으로", `${teams.length}팀`);
await admin.adminSetTeams(rules.moveMember(teams, spectator.idx, null));
await until(() => !rules.teamOf(last(bots[9].net, "state").teams, spectator.idx), 3000, "팀 수정");
ok(true, "손으로 고친 팀이 바로 보임");
ok((await code(admin.adminSetTeams(teams.map((t) => ({ ...t, members: [1, 2] }))))) === "bad-teams", "겹친 팀은 거절");
await admin.adminOpenBracket();
await settled((s) => s.phase === "bracket", "대진표");
ok(same((s) => [s.teams, s.bracket]), "모든 휴대폰의 팀과 대진표가 같음");

/** 한 경기를 시작하고 결과를 기다린다 */
async function playMatch(during = async () => {}) {
  await admin.adminStartMatch();
  await settled((s) => s.phase !== "result" && s.phase !== "bracket", "경기 시작");
  const s = last(bots[5].net, "state");
  if (s.phase === "ceremony") return null;
  let shots = 0, back = 0, prev = null;
  const off = bots[5].net.on("snapshot", (x) => { if (x.round !== s.round) return; shots++; if (prev && (x.t < prev.t || x.sumA < prev.sumA || x.sumB < prev.sumB)) back++; prev = x; });
  await during(s, () => bots[5].net.serverNow() - s.startAt);
  await settled((v) => v.phase === "result" && v.round === s.round, "결과", 30000);
  off();
  return { s: last(bots[5].net, "state"), start: s, shots, back };
}
const wait = async (now, ms) => until(() => now() >= ms, 40000, ms + "ms");
const sumOf = (members) => members.reduce((n, idx) => n + byIdx.get(idx).tapper.n, 0);

// 1경기: 연타 수가 끝까지 정확히 전달되는지
phoneMeter.reset(); watchMeter.reset(); adminMeter.reset();
let m = await playMatch((s, now) => wait(now, 21000).catch(() => {}));
ok(m.s.result.sumA === sumOf(m.start.match.a.members) && m.s.result.sumB === sumOf(m.start.match.b.members), "마지막 연타까지 합계가 휴대폰과 정확히 같음", `${m.s.result.sumA}:${m.s.result.sumB} ${m.s.result.how}`);
{
  const { a, b } = m.start.match, { score, winner } = m.s.bracket[m.s.match.round][m.s.match.index], { sumA, sumB, pos } = m.s.result;
  const [avgA, avgB] = [sumA / a.members.length, sumB / b.members.length];
  ok(Math.abs(score[0] - avgA) <= 0.0501 && Math.abs(score[1] - avgB) <= 0.0501 && Math.abs((avgA - avgB) / rules.KO_LEAD - pos) < 0.001 && (avgA === avgB || (score[0] > score[1]) === (winner === a.team)), "대진표 점수가 판정에 쓴 평균과 같음", score.join(" : "));
}
ok(m.back === 0 && m.shots > 60, "중계가 초당 5번, 뒤로 가지 않음", `${m.shots}번`);
ok(byIdx.get(m.s.result.mvp.idx).tapper.n === m.s.result.mvp.taps, "최고 연타 선수", m.s.result.mvp.taps + "번");
const firstPlayers = [...m.start.match.a.members, ...m.start.match.b.members].includes(bots[0].idx);
console.log(`        한 경기 동안 휴대폰 1대(${firstPlayers ? "선수" : "구경"})가 받은 양 ${KB(phoneMeter.down)} (${phoneMeter.packets}묶음, 요금 추정 ${KB(phoneMeter.billed())}), 관리자 ${KB(adminMeter.billed())}`);

// 2경기: 한쪽만 누른다 → KO. 달리기 경기를 동시에 진행한다
const runner = device();
const runNet = runner.net("run"), runBot = createBot(runNet, physics, 6);
runBot.idx = (await runNet.join("달리기")).idx;
await until(() => last(runAdmin, "roster").size === 1, 3000, "달리기 명단");
await runAdmin.adminStart();
let loser;
m = await playMatch(async (s) => { loser = s.match.a.members; loser.forEach((idx) => { byIdx.get(idx).muted = true; }); });
loser.forEach((idx) => { byIdx.get(idx).muted = false; });
ok(m.s.result.how === "ko" && m.s.result.winner === "b" && m.s.result.at - m.s.startAt < 12000 && m.s.result.pos === -1, "압도하면 시간 전에 끝남", `${m.s.result.at - m.s.startAt}ms`);

// 3경기: 관리자 새로고침 + 선수 새로고침 + 선수 끊김
m = await playMatch(async (s, now) => {
  const [p, q, gone] = s.match.a.members.map((idx) => byIdx.get(idx)).filter((b) => b !== bots[0]);
  await wait(now, 5000);
  const i = bots.indexOf(p), old = p;
  old.stop(); old.muted = true;
  const fresh = createNet({ game: "tug", link: createLink(config), storage: phones[i].storage });
  bots[i] = createTugBot(fresh, rules, 5);
  bots[i].restore = { round: s.round, n: old.tapper.n };
  const back = await fresh.resume();
  ok(back?.idx === p.idx && back.name === p.name, "경기 중 새로고침한 선수가 같은 자리로");
  bots[i].idx = back.idx; bots[i].name = p.name; byIdx.set(p.idx, bots[i]);
  gone.muted = true; // 배터리 방전
  gone.frozen = gone.tapper.n;
  await wait(now, 8000);
  adminMeter.cut(true); // 관리자 화면이 죽고 새 화면이 이어받는다
  await sleep(2000);
  const desk2 = device();
  const admin2 = desk2.net("tug");
  await admin2.adminLogin(PASSWORD);
  const before = last(bots[5].net, "snapshot").t;
  await until(() => last(bots[5].net, "snapshot").t > before + 800, 5000, "중계 재개");
  adminMeter.cut(false);
  await until(() => last(admin, "connection"), 30000, "옛 관리자 복귀");
  await sleep(500);
  ok(last(admin, "adminActive") === false && last(admin2, "adminActive") === true, "옛 관리자 화면이 돌아와도 새 화면이 심판");
});
// 방전된 선수가 마지막에 누르고 미처 보내지 못한 연타는 서버가 알 수 없다(전송 한 번 사이라 최대 2번)
const unsent = sumOf(m.start.match.a.members) - m.s.result.sumA;
ok(unsent >= 0 && unsent <= 2 && m.s.result.sumB === sumOf(m.start.match.b.members), "관리자·선수 새로고침, 방전을 겪어도 합계가 정확", `${m.s.result.sumA}:${m.s.result.sumB} ${m.s.result.how}`);
bots.forEach((b) => { b.muted = false; });

// 4경기: 한 팀이 통째로 사라짐 → 부전승
{
  const s = last(admin, "state"), next = rules.nextMatch(s.bracket);
  const team = s.teams.find((t) => t.id === next.a);
  const nets = team.members.map((idx) => byIdx.get(idx)).filter((b) => b !== bots[0] && b !== bots[5]);
  const kept = team.members.filter((idx) => !nets.includes(byIdx.get(idx)));
  if (kept.length) await admin.adminSetTeams(s.teams.map((t) => ({ ...t, members: t.members.filter((i) => !kept.includes(i)) })));
  await Promise.all(nets.map((b) => b.net.leave())); // 대회 중에 나감: 자리는 끊김으로 남는다
  await until(() => nets.every((b) => last(admin, "roster").get(b.idx)?.online === false), 5000, "끊김 표시");
  ok(true, "대회 중에 나간 선수는 이름과 함께 끊김으로 남음");
  await admin.adminStartMatch();
  await until(() => last(admin, "state").phase === "match", 5000, "부전승 뒤 경기");
  const after = last(admin, "state");
  const done = after.bracket[next.round][next.index];
  ok(done.score === undefined, "부전승에는 점수가 없음");
  ok(done.how === "bye" && done.winner === next.b && after.match.round * 10 + after.match.index > next.round * 10 + next.index, "팀이 통째로 없으면 상대가 부전승하고 다음 경기로");
  // 나갔던 사람들이 돌아온다
  await Promise.all(nets.map(async (b) => {
    const i = bots.indexOf(b);
    b.stop();
    const net = createNet({ game: "tug", link: createLink(config), storage: phones[i].storage });
    bots[i] = createTugBot(net, rules, 5);
    const back = await net.join(b.name);
    if (back.idx !== b.idx) ok(false, "나갔던 자리로 복귀");
    bots[i].idx = back.idx; bots[i].name = b.name; byIdx.set(back.idx, bots[i]);
  }));
  // 관리자 '지금 끝내기'
  await until(() => bots[5].net.serverNow() - after.startAt > 6000, 20000, "6초");
  await admin.adminFinishNow();
  await until(() => last(admin, "state").phase === "result", 5000, "지금 끝내기");
  const r = last(admin, "state").result;
  ok(["a", "b"].includes(r.winner) && r.how === "time", "지금 끝내기: 앞선 팀의 승리", JSON.stringify(r));
  ok(!last(admin, "state").bracket.some((row) => row.some((x) => x.winner === undefined)), "대진표가 온전함");
}

// 출발 전 취소
await admin.adminStartMatch();
await admin.adminFinishNow();
ok(last(admin, "state").phase === "bracket" && last(admin, "state").match === null, "출발 전에 멈추면 경기가 취소됨");

// 5경기: 마지막 1초에 인터넷이 끊겼다 돌아온 선수의 연타
{
  const s = last(admin, "state"), next = rules.nextMatch(s.bracket);
  if (rules.teamOf(s.teams, bots[1].idx)?.id !== next.a) { // 끊길 선수를 이번 경기에 넣는다(대회 중 팀 고치기)
    const swap = s.teams.find((t) => t.id === next.a).members[0];
    await admin.adminSetTeams(rules.teamOf(s.teams, bots[1].idx) ? rules.swapMembers(s.teams, swap, bots[1].idx) : rules.moveMember(rules.moveMember(s.teams, swap, null), bots[1].idx, next.a));
  }
}
const pair = [];
m = await playMatch(async (s, now) => {
  for (const idx of [...s.match.a.members, ...s.match.b.members]) pair.push(byIdx.get(idx));
  await until(() => now() > 18500 || last(admin, "state").phase === "result", 40000, "18.5초");
  shaky.cut(true); await sleep(700); shaky.cut(false);
});
ok(m.s.result.at - m.s.startAt < rules.TUG_MS + 3500 && m.s.result.sumA + m.s.result.sumB <= sumOf(m.start.match.a.members) + sumOf(m.start.match.b.members), "끝날 무렵 끊긴 선수가 있어도 제때 끝남", `${m.s.result.at - m.s.startAt}ms, 합계 ${m.s.result.sumA + m.s.result.sumB}/${sumOf(m.start.match.a.members) + sumOf(m.start.match.b.members)}`);

// 끝까지
while (rules.nextMatch(last(admin, "state").bracket)) {
  m = await playMatch();
  if (!m) break;
  console.log(`        ${rules.roundName(m.s.bracket, m.s.match.round)} ${m.s.match.index + 1}경기: ${m.s.result.sumA}:${m.s.result.sumB} ${m.s.result.how}`);
}
ok((await code(admin.adminStartMatch())) !== "성공", "남은 경기가 없으면 시작 못 함");
await admin.adminCeremony();
await settled((s) => s.phase === "ceremony", "시상식");
const end = last(admin, "state");
ok(same((s) => [s.bracket, s.stats, s.ceremonyAt, rules.standings(s.bracket)]), "모든 휴대폰의 대진표·우승팀·순위·연타왕이 같음");
ok(end.bracket.flat().every((x) => x.how === "bye" || x.score?.length === 2), "치른 경기마다 점수가 남음", end.bracket.flat().map((x) => x.score?.join(":") ?? "부전승").join(" "));
const places = rules.standings(end.bracket);
ok(places.length === end.teams.filter((t) => end.bracket[0].some((x) => x.a === t.id || x.b === t.id)).length && places[0].place === 1, "모든 팀에 등수가 있음", places.map((p) => `${p.place}등 ${end.teams.find((t) => t.id === p.id).name}`).join(", "));
ok(end.stats.length > 50 && end.stats.every((p, i) => p.name !== "?" && p.taps >= 0 && p.perSec < 17 && (!i || p.taps <= end.stats[i - 1].taps)), "연타왕 순위", `${end.stats.length}명, 1위 ${end.stats[0].name} ${end.stats[0].taps}번 초당 ${end.stats[0].perSec}`);
ok(!end.stats.some((p) => p.idx === spectator.idx) || rules.teamOf(end.teams, spectator.idx), "구경만 한 사람은 연타 기록이 없음");
await until(() => last(runNet, "state").phase === "ceremony", 90000, "달리기 끝");
ok(last(runNet, "ranking")[0].finishMs === runBot.finishMs, "그동안 같은 관리자 화면에서 달리기 경기도 정상으로 끝남");

section("게임 옮겨 다니기");
await admin.adminLobby();
await settled((s) => s.phase === "lobby" && !s.teams.length && !s.bracket.length, "대기실");
{
  const p = phones[6];
  let net = bots[6].net, seats = new Set();
  bots[6].stop();
  for (let k = 0; k < 12; k++) {
    await net.leave();
    net = p.net(k % 2 ? "tug" : "run");
    const { idx } = await net.join("왕복");
    seats.add(idx);
  }
  await sleep(500);
  const sit = async (base) => Object.values((await owner("GET", `${base}/slots`)).body ?? {}).filter((s) => s?.n === "왕복").length;
  ok((await sit("game")) === 0 && (await sit("rooms/tug")) === 1, "12번 옮겨도 자리는 하나만", `run ${await sit("game")}, tug ${await sit("rooms/tug")}`);
  const loose = p.net("run"); // 기다리지 않고 바로 나가고 바로 들어가기
  const joining = code(loose.join("왕복"));
  loose.leave();
  ok((await joining) === "left", "입장하는 중에 나가면 'left'");
  net.leave();
  net = p.net("tug");
  ok(Number.isInteger((await net.join("왕복")).idx), "나가자마자 다시 들어오기");
  await sleep(300);
  ok((await sit("game")) === 0 && (await sit("rooms/tug")) === 1, "자리가 새지 않음");
  const s = p.link.fb.db._repoInternal ?? p.link.fb.db._repo;
  const listens = s?.persistentConnection_?.listens?.size;
  ok(listens === undefined || listens <= 5, "구독도 새지 않음(방 3 + hub 2)", listens);
  await admin.adminKick([...last(net, "roster").values()].find((r) => r.name === "왕복").idx);
  await until(() => last(net, "kicked"), 3000, "내보내기");
  ok(true, "내보내기");
  await net.leave();
}

section("데이터 사용량: 7팀 대회를 처음부터 끝까지");
bots.forEach((b) => b.stop());
{
  const live = bots.filter((_, i) => i !== 6);
  const again = live.map((b) => { const t = createTugBot(b.net, rules, 5 + Math.random()); t.idx = b.idx; return t; });
  const deskMeter = await meter();
  const boss2 = device(deskMeter.config), host = boss2.net("tug");
  await host.adminLogin(PASSWORD);
  const visitor = device(watchMeter.config), guest = visitor.net("tug");
  watchMeter.reset();
  await guest.join("구경");
  console.log(`        새로 들어온 휴대폰 1대의 첫 접속: ${KB(watchMeter.billed())}`);
  await sleep(500);
  phoneMeter.reset(); deskMeter.reset(); watchMeter.reset();
  await host.adminMakeTeams();
  await host.adminSetTeams(rules.moveMember(last(host, "state").teams, [...last(host, "roster").values()].find((r) => r.name === "구경").idx, null));
  await host.adminOpenBracket();
  let matches = 0;
  while (rules.nextMatch(last(host, "state").bracket)) {
    await host.adminStartMatch();
    matches++;
    await until(() => last(host, "state").phase === "result", 40000, "결과");
  }
  await host.adminCeremony();
  await sleep(500);
  const seated = live.length;
  const all = phoneMeter.billed() * seated + deskMeter.billed();
  console.log(`        ${seated}명 ${last(host, "state").teams.length}팀 ${matches}경기: 선수 1대 ${KB(phoneMeter.billed())}(${phoneMeter.packets}묶음), 구경만 한 1대 ${KB(watchMeter.billed())}, 관리자 ${MB(deskMeter.billed())} → 대회 전체 ${MB(all)}`);
  ok(all < 15 * 1048576, "대회 한 번이 15MB 이하");
  // 가만히 둔 화면
  await host.adminLobby();
  await sleep(1000);
  watchMeter.reset();
  await sleep(100000);
  console.log(`        대기실에 100초 가만히 둔 휴대폰: ${watchMeter.down}바이트(${watchMeter.packets}묶음) → 하루 24시간 ${KB(watchMeter.billed() * 864)}`);
  again.forEach((b) => b.stop());
}
await admin.adminClearAll();
await sleep(500);
const left = (await owner("GET", "rooms/tug")).body;
ok(!left.slots && !left.owners && !left.players && !left.prog && !left.memo, "전체 비우기", JSON.stringify(left.state));
process.exit(kit.summary());
