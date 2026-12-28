// 부하 시험: 가짜 선수 N명이 실제 서버(또는 에뮬레이터)에 접속해 연타한다. 행사 전에 리허설할 때 쓰세요.
//
//   준비(저장소 밖 아무 폴더): npm i firebase
//   node tools/loadtest.mjs --deps /그폴더/node_modules --bots 60
//     → js/firebase-config.js의 서버에 60명이 입장. 관리자 화면에서 [시작]을 누르면 달립니다.
//   추가 옵션
//     --rate 5.5                          평균 초당 연타 수(선수마다 ±25%)
//     --game run                          tug로 하면 줄다리기 방에 들어가 줄을 당깁니다
//     --rounds 1                          이만큼 경기하고 종료(줄다리기는 대회 수)
//     --password 관리자암호               관리자 역할까지 대신해서 자동 시작
//     --emulator 127.0.0.1:9000:9099      실제 서버 대신 에뮬레이터(주소:DB포트:인증포트)
//   무료 요금제는 동시 접속 100개까지이므로 휴대폰 + 봇 + 관리자를 합쳐 100을 넘기지 마세요.
//   끝나거나 Ctrl+C로 멈추면 봇이 나갑니다. 경기나 시상식 중이었다면 자리가 "끊김"으로 남으니 관리자 화면의 전원 내보내기를 누르세요.
import { useDeps, parseArgs, emulatorConfig, memoryStorage, createBot, createTugBot, sleep, until } from "./net-env.mjs";

const args = parseArgs({ deps: process.env.FIREBASE_DEPS, bots: 40, rate: 5.5, rounds: 1, game: "run", password: "", emulator: "" });
useDeps(args.deps);
const { createNet } = await import("../js/net.js");
const rules = await import("../js/games/tug-rules.js");
const tug = args.game === "tug";
const physics = await import("../js/physics.js");
const { firebaseConfig } = await import("../js/firebase-config.js");
const config = args.emulator ? emulatorConfig(args.emulator) : firebaseConfig;
if (!args.emulator && !config.databaseURL) {
  console.error("js/firebase-config.js가 비어 있습니다.");
  process.exit(2);
}

let admin = null;
if (args.password) {
  admin = createNet({ config, game: args.game, storage: memoryStorage() });
  await admin.adminLogin(args.password);
  console.log("관리자 로그인 완료");
}

const count = Number(args.bots);
const began = Date.now();
const gaps = [], lags = [];
let failed = 0;
const bots = await Promise.all(Array.from({ length: count }, async (_, i) => {
  await sleep(Math.random() * 3000);
  const net = createNet({ config, game: args.game, storage: memoryStorage() });
  const rate = Number(args.rate) * (0.75 + Math.random() * 0.5);
  const bot = tug ? createTugBot(net, rules, rate) : createBot(net, physics, rate);
  let last = 0, state = null;
  net.on("state", (s) => { state = s; last = 0; });
  net.on("snapshot", (s) => {
    if (!["racing", "match"].includes(state?.phase) || s.round !== state.round) return;
    if (last) gaps.push(Date.now() - last);
    last = Date.now();
    lags.push(net.serverNow() - state.startAt - s.t);
  });
  try {
    bot.idx = (await net.join(`봇${i + 1}`)).idx;
  } catch (e) { failed++; console.log(`봇${i + 1} 입장 실패: ${e.code || e.message}`); }
  return bot;
}));
const joined = bots.filter((b) => b.idx !== null);
console.log(`입장 ${joined.length}/${count}명, 자리 겹침 ${joined.length - new Set(joined.map((b) => b.idx)).size}, ${((Date.now() - began) / 1000).toFixed(1)}초`);
if (!joined.length) process.exit(1);
async function finish(exitCode) {
  await Promise.all(bots.map((b) => b.net.leave()));
  process.exit(exitCode);
}
process.on("SIGINT", () => finish(0));

const watch = joined[0].net;
let state;
watch.on("state", (s) => { state = s; });
const pct = (list, p) => (list.length ? Math.round([...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * p)]) : "-");
const relayText = () => `중계 간격 중간값 ${pct(gaps, 0.5)}ms / 상위 99% ${pct(gaps, 0.99)}ms, 중계 지연 중간값 ${pct(lags, 0.5)}ms / 상위 99% ${pct(lags, 0.99)}ms`;

/** 줄다리기 대회 한 번. 암호가 있으면 관리자 단추까지 대신 누른다 */
async function playTournament() {
  if (admin) {
    await until(() => state.phase === "lobby" || admin.adminLobby().then(() => false), 10000, "대기실");
    await admin.adminMakeTeams(); await sleep(3000);
    await admin.adminOpenBracket(); await sleep(3000);
    await admin.adminStartMatch();
  } else console.log("관리자 화면에서 팀을 나누고 경기를 시작해 주세요…");
  let shown = state.phase === "ceremony" ? "" : null;
  for (;;) {
    await until(() => state.phase === "match" || (state.phase === "ceremony" && shown !== ""), 3600000, "다음 경기");
    if (state.phase === "ceremony") break;
    shown = String(state.round);
    gaps.length = lags.length = 0;
    await until(() => state.phase !== "match", 60000, "경기 종료");
    if (state.result) console.log(`${rules.roundName(state.bracket, state.match.round)}: ${state.result.sumA} 대 ${state.result.sumB} (${state.result.how}). ${relayText()}`);
    if (admin && state.phase === "result") { await sleep(3000); await (rules.nextMatch(state.bracket) ? admin.adminStartMatch() : admin.adminCeremony()); }
  }
  console.log("우승:", state.teams.find((t) => t.id === rules.standings(state.bracket)[0]?.id)?.name);
}

let doneRound = state.phase === "ceremony" ? state.round : -1;
for (let n = 1; n <= Number(args.rounds); n++) {
  if (tug) { await playTournament(); continue; }
  if (admin) { await sleep(1500); await admin.adminStart(); } else console.log("관리자 화면에서 [시작]을 눌러 주세요…");
  await until(() => state.phase === "racing", 3600000, "시작");
  console.log(`${n}번째 경기: ${state.entrants.length}명 출발`);
  gaps.length = lags.length = 0;
  let ranking;
  const off = watch.on("ranking", (r) => { ranking = r; });
  await until(() => state.phase === "ceremony" && state.round !== doneRound, 150000, "경기 종료");
  off();
  doneRound = state.round;
  const wrong = ranking.filter((r) => { const b = joined.find((j) => j.idx === r.idx); return b && b.finishMs !== r.finishMs; });
  console.log(`완주 ${ranking.length}명, 1등 ${(ranking[0].finishMs / 1000).toFixed(2)}초, 꼴찌 ${(ranking.at(-1).finishMs / 1000).toFixed(2)}초, 봇의 기록과 다른 순위표 항목 ${wrong.length}개`);
  console.log(relayText());
}
await finish(failed ? 1 : 0);
