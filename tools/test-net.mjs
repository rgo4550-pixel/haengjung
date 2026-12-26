// 서버 시험: 보안 규칙 공격 시험 + 70명 경기 전체 흐름(관리자·참가자 새로고침, 접속 끊김 포함).
//
//   준비(저장소 밖 폴더): npm i firebase firebase-tools   (Java 필요)
//   저장소에서: firebase emulators:start --only database,auth --project demo-run
//   다른 창에서: node tools/test-net.mjs --deps /그폴더/node_modules [--emulator 127.0.0.1:9000:9099]
//   에뮬레이터 안의 데이터만 지우고 씁니다. 실제 서버에는 접속하지 않습니다.
import { readFile } from "node:fs/promises";
import net from "node:net";
import { useDeps, parseArgs, emulatorConfig, memoryStorage, createBot, sleep, until } from "./net-env.mjs";

const args = parseArgs({ deps: process.env.FIREBASE_DEPS, emulator: "127.0.0.1:9000:9099", bots: 70 });
useDeps(args.deps);
const { createNet } = await import("../js/net.js");
const physics = await import("../js/physics.js");
const cfg = await import("../js/config.js");
const { encodeSnapshot, decodeSnapshot } = await import("../js/net/codec.js");
const { createAggregator } = await import("../js/net/aggregator.js");
const { createInterpolator } = await import("../js/net/interp.js");

const config = emulatorConfig(args.emulator);
const { host, port, authPort } = config.emulator;
const PASSWORD = "haengjung-1234";
const TS = { ".sv": "timestamp" };
const rulesText = await readFile(new URL("../database.rules.json", import.meta.url), "utf8");

let passed = 0, failed = 0;
function ok(cond, what, extra = "") {
  cond ? passed++ : failed++;
  console.log(`${cond ? "  통과" : "✗ 실패"}  ${what}${extra === "" ? "" : `  (${extra})`}`);
}
const section = (s) => console.log(`\n■ ${s}`);

// ── REST로 규칙 두드려 보기 ──
async function rest(method, path, body, token) {
  const [p, query] = path.split("?");
  const url = `http://${host}:${port}/${p}.json?ns=demo-run-default-rtdb${query ? "&" + query : ""}${token && token !== "owner" ? "&auth=" + token : ""}`;
  const res = await fetch(url, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: token === "owner" ? { Authorization: "Bearer owner" } : {},
  });
  return { ok: res.ok, status: res.status, body: await res.json() };
}
const owner = (method, path, body) => rest(method, path, body, "owner");
const denied = async (what, method, path, body, token) => { const r = await rest(method, path, body, token); ok(r.status === 401, "거절: " + what, r.status); };
const allowed = async (what, method, path, body, token) => { const r = await rest(method, path, body, token); ok(r.ok, "허용: " + what, r.status); };
async function anonToken() {
  const r = await fetch(`http://${host}:${authPort}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: '{"returnSecureToken":true}',
  });
  const { idToken, localId } = await r.json();
  return { token: idToken, uid: localId };
}

await fetch(`http://${host}:${port}/.settings/rules.json?ns=demo-run-default-rtdb`, { method: "PUT", body: rulesText, headers: { Authorization: "Bearer owner" } })
  .then(async (r) => { if (!r.ok) throw new Error("규칙 오류: " + (await r.text())); });
await owner("PUT", "", null);

section("규칙과 물리 상수가 맞는지");
{
  const speed = Number(/'t'\)\.val\(\) \* ([\d.]+) \+ 1/.exec(rulesText)[1]) * 1000;
  const minFinish = Number(/newData\.val\(\) >= (\d{4,})/.exec(rulesText)[1]);
  const track = Number(/newData\.val\(\) >= 0 && newData\.val\(\) <= (\d+)"/.exec(rulesText)[1]);
  const slowest = physics.advanceIdle({ x: 0, v: 0, t: 0 }, 300000).finishMs;
  const maxFinish = Number(/newData\.val\(\) >= \d{4,} && newData\.val\(\) <= (\d+)/.exec(rulesText)[1]);
  ok(speed >= physics.MAX_SPEED && speed <= physics.MAX_SPEED * 1.1, "최고 속도", `규칙 ${speed}, 물리 ${physics.MAX_SPEED}`);
  ok(minFinish <= physics.MIN_FINISH_MS && minFinish > physics.MIN_FINISH_MS * 0.95, "가장 빠른 완주", `규칙 ${minFinish}, 물리 ${physics.MIN_FINISH_MS}`);
  ok(maxFinish > slowest, "가장 느린 완주", `규칙 ${maxFinish}, 물리 ${Math.round(slowest)}`);
  ok(track === cfg.TRACK_M && rulesText.includes(`.child('x').val() === ${cfg.TRACK_M}`), "트랙 길이", track);
  ok(rulesText.includes(`.length <= ${cfg.NAME_MAX} `) && cfg.MAX_PLAYERS === 95, "닉네임 길이와 정원");
}

section("보안 규칙: 관리자");
const PID = (c) => c.repeat(22);
const claim = (pid, i, name = "선수", over = {}) => ({ [`owners/${i}`]: pid, [`players/${pid}`]: { i: String(i), at: TS, k: "key" + pid[0] }, [`slots/${i}`]: { n: name, o: 0 }, ...over });
const thief = await anonToken();
await denied("암호가 아직 없을 때 빈 관리자 등록", "PUT", `admins/${thief.uid}`, "null", thief.token);
await denied("암호가 아직 없을 때 경기 시작", "PUT", "game/state", { phase: "racing", round: 1 }, thief.token);
await owner("PUT", "secret/adminKey", "1234");
await denied("8자보다 짧은 암호", "PUT", `admins/${thief.uid}`, "1234", thief.token);
await owner("PUT", "secret/adminKey", 20261226);
await allowed("콘솔이 숫자로 저장한 암호", "PUT", `admins/${thief.uid}`, "20261226", thief.token);
await owner("PUT", "secret/adminKey", PASSWORD);
await denied("암호가 바뀌면 예전 관리자는 무효", "PUT", "game/state", { phase: "lobby", round: 1 }, thief.token);
for (const p of ["", "secret", "secret/adminKey", "admins", `admins/${thief.uid}`, "game", "game/owners", "game/players", "game/prog"]) await denied(`/${p} 읽기`, "GET", p, undefined, thief.token);
await denied("틀린 암호로 관리자 등록", "PUT", `admins/${thief.uid}`, "wrong-password", thief.token);
await denied("다른 사람 이름으로 관리자 등록", "PUT", "admins/someone", PASSWORD, thief.token);
await denied("암호 바꿔치기", "PUT", "secret/adminKey", "hacked-hacked", thief.token);
await denied("로그인 없이 경기 시작", "PUT", "game/state", { phase: "racing", round: 1 });
await denied("관리자가 아닌 사람의 경기 시작", "PUT", "game/state", { phase: "racing", round: 1 }, thief.token);
await denied("가짜 전체 위치 중계", "PUT", "game/snap", "AAAAAAA", thief.token);
await denied("전체 비우기", "DELETE", "game", undefined, thief.token);
const boss = await anonToken();
await allowed("맞는 암호로 관리자 등록", "PUT", `admins/${boss.uid}`, PASSWORD, boss.token);
await denied("관리자도 암호는 못 읽음", "GET", "secret/adminKey", undefined, boss.token);

section("보안 규칙: 자리와 닉네임");
await allowed("자리 잡기", "PATCH", "game", claim(PID("a"), 0));
await denied("이미 주인이 있는 자리 빼앗기", "PATCH", "game", claim(PID("b"), 0));
await denied("한 번호표로 두 자리", "PATCH", "game", claim(PID("a"), 1));
await denied("9글자 닉네임", "PATCH", "game", claim(PID("b"), 1, "가나다라마바사아자"));
await denied("빈칸 닉네임", "PATCH", "game", claim(PID("b"), 1, "   "));
await denied("숫자 닉네임 형식", "PATCH", "game", claim(PID("b"), 1, 1234));
await denied("정원 밖 자리(95번)", "PATCH", "game", claim(PID("b"), 95));
await denied("이상한 자리 이름", "PATCH", "game", claim(PID("b"), "01"));
await denied("몰래 다른 값 끼워 넣기", "PATCH", "game", claim(PID("b"), 1, "선수", { "slots/1": { n: "선수", o: 0, memo: "x".repeat(9999) } }));
await denied("닉네임 없이 자리만", "PATCH", "game", { "owners/1": PID("b"), [`players/${PID("b")}`]: { i: "1", at: TS, k: "k" } });
await denied("남의 닉네임 바꾸기", "PUT", "game/slots/0/n", "바보");
await denied("남을 접속 끊김으로 만들기", "PATCH", "game", { "slots/0/o": { k: "keyb", at: TS }, [`players/${PID("b")}/at`]: TS });
await denied("남의 자리 지우기", "DELETE", "game/slots/0");
await allowed("내 상태 바꾸기(번호표를 아는 사람)", "PATCH", "game", { "slots/0/o": 0, [`players/${PID("a")}/at`]: TS, [`players/${PID("a")}/k`]: "key2" });
await denied("지난 접속의 열쇠로 끊김 표시(뒤늦은 끊김 신호)", "PUT", "game/slots/0/o", { k: "keya", at: TS });
await allowed("서버가 대신 쓰는 끊김 표시", "PUT", "game/slots/0/o", { k: "key2", at: TS });
await denied("방금 끊긴 자리 빼앗기", "PATCH", "game", claim(PID("b"), 0));
await owner("PUT", "game/slots/0/o", { k: "key2", at: Date.now() - 4 * 60000 });
await allowed("3분 넘게 끊긴 자리 쓰기", "PATCH", "game", claim(PID("b"), 0));
await denied("자리를 잃은 예전 주인의 복귀", "PATCH", "game", { "slots/0/o": 0, [`players/${PID("a")}/at`]: TS });
const pub = await rest("GET", "game/slots");
ok(pub.ok && !JSON.stringify(pub.body).includes("bbbb"), "공개 명단에 비밀 번호표가 없음", JSON.stringify(pub.body));

section("보안 규칙: 달리기 기록");
await allowed("두 번째 선수 입장", "PATCH", "game", claim(PID("c"), 1));
await allowed("세 번째 선수 입장", "PATCH", "game", claim(PID("d"), 2));
const B = `game/prog/${PID("b")}`;
const at = (t, x, more = {}) => ({ r: 1, x, v: 6, t, ...more });
const fin = (f, more = {}) => ({ r: 1, x: 200, v: 0, t: f, f, ...more });
const race = (ago) => owner("PUT", "game/state", { phase: "racing", round: 1, startAt: Date.now() - ago, entrants: ",0,1," });
await denied("대기실에서 위치 보내기", "PUT", B, at(1000, 5));
await race(-3000);
await denied("출발 전에 달리기", "PUT", B, at(3000, 15));
await race(10000);
await allowed("정상 위치", "PUT", B, at(9000, 50));
await denied("한 번에 100m 순간 이동", "PUT", B, at(9500, 101));
await denied("너무 먼 거리", "PUT", B, at(10000, 150));
await denied("미래 시각", "PUT", B, at(20000, 60));
await denied("너무 빠른 속도 값", "PUT", B, at(9500, 52, { v: 50 }));
await denied("다른 판 번호", "PUT", B, { ...at(9500, 52), r: 2 });
await denied("다른 값 끼워 넣기", "PUT", B, at(9500, 52, { memo: "x" }));
await denied("참가 명단에 없는 사람", "PUT", `game/prog/${PID("d")}`, at(9000, 50));
await denied("모르는 번호표", "PUT", `game/prog/${PID("z")}`, at(9000, 50));
await denied("너무 빠른 완주", "PUT", B, fin(12000));
await denied("50m에서 바로 완주", "PUT", B, fin(11000));
await race(30000);
await denied("9초 50m → 22.5초 완주(불가능한 속도)", "PUT", B, fin(22500));
await denied("미래 시각 완주", "PUT", B, fin(33000));
await denied("거리가 모자란 완주", "PUT", B, { ...fin(29000), x: 180 });
await allowed("정상 완주", "PUT", B, fin(29000));
await allowed("같은 완주 다시 보내기", "PUT", B, fin(29000));
await denied("완주 기록 고치기", "PUT", B, fin(25000));
await denied("완주 기록 지우기", "DELETE", B);
await owner("PUT", "game/state", { phase: "ceremony", round: 1, startAt: 1, entrants: ",0,1," });
await denied("경기가 끝난 뒤 기록 보내기", "PUT", `game/prog/${PID("c")}`, fin(28000));

section("압축, 진행표, 움직임 잇기");
{
  const x = new Float32Array(95).fill(-1), finish = new Map([[4, 33412], [94, 74999]]);
  x[0] = 0; x[3] = 123.456; x[4] = 200; x[93] = 199.95; x[94] = 200;
  const text = encodeSnapshot({ round: 7, t: 41234.6, x, finish });
  const back = decodeSnapshot(text, 200);
  ok(back.round === 7 && back.t === 41235 && back.finish.get(4) === 33412 && back.finish.get(94) === 74999 && back.finish.size === 2
    && back.x.every((v, i) => Math.abs(v - x[i]) < 0.002), "문자열로 바꿨다 되돌리기", `${text.length}글자`);

  const agg = createAggregator({ round: 1, entrants: [0, 1] });
  agg.push(0, { x: 200, v: 0, t: 30000, finishMs: 30000 });
  agg.push(1, { x: 100, v: 6, t: 20000 });
  let t = 20000, r;
  do { t += 200; r = agg.tick(t, t); } while (!r.done && t < 200000);
  const guess = agg.ranking(String)[1].finishMs;
  ok(r.done && guess > 30000 && guess < 75000, "끊긴 선수도 완주 처리되고 경기가 끝남", `예상 기록 ${guess}ms, 종료 ${t}ms`);
  agg.push(1, { x: 200, v: 0, t: 38000, finishMs: 38000 });
  ok(agg.ranking(String)[1].finishMs === 38000, "늦게 온 진짜 기록이 예상 기록보다 우선");

  // 5Hz 스냅숏이 들쭉날쭉 도착하고 2초 끊기는 상황을 60fps로 재생
  const it = createInterpolator(), outX = new Float32Array(95), outV = new Float32Array(95);
  const run = physics.createRunner(), shots = [];
  for (let k = 0, tap = 0; k <= 45000; k += 200) {
    while (tap <= k) { physics.advance(run, tap); physics.tap(run, tap); tap += 180; }
    physics.advance(run, k);
    const xs = new Float32Array(95).fill(-1);
    xs[0] = run.x;
    const stalled = k > 15000 && k < 17000;
    if (!stalled) shots.push({ arrive: k + 60 + Math.random() * 120, s: { round: 1, t: k, x: xs, finish: new Map(run.finishMs ? [[0, Math.round(run.finishMs)]] : []) } });
  }
  let prev = 0, back2 = 0, stop = 0, jump = 0, worst = 0;
  for (let k = 0; k < 45000; k += 16.7) {
    while (shots[0]?.arrive <= k) it.push(shots.shift().s);
    it.sample(k, outX, outV);
    const step = outX[0] - prev;
    if (k > 3000) {
      if (step < 0) back2++;
      if (outX[0] < 199 && step < 0.02) stop++;
      jump = Math.max(jump, step);
      const lin = run.finishMs && (200 * k) / run.finishMs;
      if (k < run.finishMs) worst = Math.max(worst, lin - outX[0]);
    }
    prev = outX[0];
  }
  ok(back2 === 0 && stop === 0 && jump < 0.25 && prev === 200, "다른 선수 움직임: 뒤로 가기·멈춤·순간 이동 없음(2초 끊김 포함)", `최대 한 프레임 ${jump.toFixed(3)}m, 최대 뒤처짐 ${worst.toFixed(1)}m`);
}

// ── 실제 코드로 70명 경기 ──
section(`${args.bots}명 전체 경기`);
await owner("PUT", "game", null);

/** 오가는 바이트를 세는 중계기. 휴대폰 한 대와 관리자가 실제로 받는 양을 잰다 */
async function meter() {
  const count = { down: 0, socks: new Set(), blocked: false };
  const server = net.createServer((a) => {
    if (count.blocked) { a.destroy(); return; }
    const b = net.connect(port, host);
    count.socks.add(a).add(b);
    a.pipe(b); b.pipe(a);
    b.on("data", (d) => { count.down += d.length; });
    for (const s of [a, b]) { s.on("error", () => {}); s.on("close", () => { a.destroy(); b.destroy(); }); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  count.config = { ...config, emulator: { host: "127.0.0.1", port: server.address().port, authPort } };
  count.cut = (on) => { count.blocked = on; if (on) for (const s of count.socks) s.destroy(); };
  return count;
}

const open = (over = {}) => createNet({ config, storage: memoryStorage(), ...over });
const code = (p) => p.then(() => "성공", (e) => e.code);
const last = (n, ev) => { let v; n.on(ev, (x) => { v = x; })(); return v; };

ok((await code(createNet({ config: { apiKey: "", databaseURL: "" }, storage: memoryStorage() }).join("가"))) === "unconfigured", "설정이 비어 있으면 'unconfigured'");
ok((await code(createNet({ config: { apiKey: "" }, storage: memoryStorage() }).adminLogin("x"))) === "unconfigured", "관리자도 'unconfigured'");
const adminMeter = await meter(), phoneMeter = await meter(), shaky = await meter();

const bots = [], total = Number(args.bots);
const stores = [];
const t0 = Date.now();
await Promise.all(Array.from({ length: total }, async (_, i) => {
  stores[i] = memoryStorage();
  const n = open({ storage: stores[i], config: i === 0 ? phoneMeter.config : i === 1 ? shaky.config : config });
  const bot = createBot(n, physics, 4.2 + Math.random() * 2.8);
  bots[i] = bot;
  bot.idx = (await n.join("선수" + i)).idx;
}));
ok(new Set(bots.map((b) => b.idx)).size === total, `관리자 없이 ${total}명이 한꺼번에 입장, 자리 겹침 없음`, `${Date.now() - t0}ms`);
await until(() => last(bots[0].net, "roster").size === total, 5000, "명단");
ok([...last(bots[0].net, "roster").values()].every((r) => r.online && r.name), "모든 휴대폰에 전원 명단");

let admin = open({ config: adminMeter.config });
ok((await code(admin.adminLogin("wrong-password"))) === "wrong-password", "틀린 암호는 'wrong-password'");
ok((await code(admin.adminStart())) === "not-admin", "로그인 전에는 시작 못 함");
ok((await code(admin.adminLogin(PASSWORD))) === "성공", "관리자 로그인");
await until(() => last(admin, "roster").size === total, 5000, "관리자 명단");

// 휴대폰 화면 잠금: 끊겼다가 돌아와도 같은 자리
const sleeper = bots[1];
shaky.cut(true);
await until(() => last(bots[0].net, "roster").get(sleeper.idx)?.online === false, 5000, "끊김 표시");
shaky.cut(false);
await until(() => last(bots[0].net, "roster").get(sleeper.idx)?.online, 20000, "복귀 표시");
ok(last(sleeper.net, "kicked") === undefined, "잠깐 끊겼다 돌아와도 자리 유지");

// 내보내기
const guest = open();
const { idx: guestIdx } = await guest.join("손님");
await until(() => last(admin, "roster").has(guestIdx), 3000, "손님");
await admin.adminKick(guestIdx);
await until(() => last(guest, "kicked"), 3000, "내보내기");
ok(!last(admin, "roster").has(guestIdx), "내보내기");

phoneMeter.down = adminMeter.down = 0;
const away = bots[2]; // 접속해 있는데 서버에 끊김으로 잘못 적힌 상황
await owner("PUT", `game/slots/${away.idx}/o`, { k: "x", at: Date.now() });
await sleep(300);
ok(last(bots[0].net, "roster").get(away.idx).online, "접속 중인데 끊김으로 잘못 표시되면 스스로 고침");

await admin.adminStart();
await until(() => last(bots[0].net, "state").phase === "racing", 3000, "시작");
const start = last(bots[0].net, "state");
ok(start.entrants.length === total, "접속한 전원이 출전", start.entrants.length);
ok((await code(admin.adminStart())) === "already-racing", "두 번 시작 방지");
const late = open();
await late.join("지각생");
ok(!last(late, "state").entrants.includes((await late.join("지각생")).idx), "경기 중 입장한 사람은 구경");

let snaps = 0, badSnap = 0, prevSnap = null, maxGap = 0, lastAt = 0;
bots[0].net.on("snapshot", (s) => {
  if (s.round !== start.round) return;
  snaps++;
  if (lastAt) maxGap = Math.max(maxGap, Date.now() - lastAt);
  lastAt = Date.now();
  if (prevSnap) for (const i of start.entrants) if (s.x[i] < prevSnap.x[i] - 0.01) { badSnap++; console.log("        뒤로:", i, prevSnap.t, prevSnap.x[i], "→", s.t, s.x[i]); }
  prevSnap = s;
});
const elapsed = () => bots[0].net.serverNow() - start.startAt;

// 12초: 참가자 3번 새로고침(메모리를 잃고 저장소만 남음)
await until(() => elapsed() > 12000, 30000, "12초");
{
  const old = bots[3];
  const keep = { x: old.runner.x, v: old.runner.v, t: old.runner.t };
  old.stop(); old.muted = true;
  const n = open({ storage: stores[3] });
  const bot = createBot(n, physics, 6);
  bot.restore = { round: start.round, runner: keep };
  const back = await n.resume();
  ok(back?.idx === old.idx && back.name === "선수3", "경기 중 새로고침한 참가자가 같은 자리로 복귀");
  bot.idx = back.idx;
  // createBot은 state를 받을 때 상태를 만들므로 restore가 이미 적용됐는지 확인
  ok(bot.runner.x >= keep.x, "달리던 위치에서 이어 달림", bot.runner.x.toFixed(1) + "m");
  bots[3] = bot;
}
// 14초: 4번은 완전히 사라짐(배터리 방전)
bots[4].muted = true;

// 16초: 관리자 새로고침: 기존 화면은 죽고(연결 끊김) 3초 뒤 새 화면이 로그인
await until(() => elapsed() > 16000, 30000, "16초");
adminMeter.cut(true);
await sleep(3000);
const admin2 = open();
await admin2.adminLogin(PASSWORD);
const beforeBack = snaps;
await sleep(1500);
ok(snaps - beforeBack >= 5, "관리자가 새 화면으로 이어받아 중계 재개", `1.5초에 ${snaps - beforeBack}번`);
adminMeter.cut(false); // 옛 관리자 화면이 되살아나도 진행을 빼앗지 않아야 한다
await until(() => last(admin, "connection"), 20000, "옛 관리자 복귀");
await sleep(1000);
ok(last(admin, "adminActive") === false && last(admin2, "adminActive") === true, "관리자 화면 두 개: 마지막 로그인만 진행");
adminMeter.down = 0;

// 1번 참가자는 결승선 직전에 끊겨서, 완주 순간에 오프라인이었다가 돌아온다
await until(() => sleeper.runner.x > 185, 60000, "185m");
shaky.cut(true);
await until(() => sleeper.finishMs !== null, 20000, "오프라인 완주");
await sleep(500);
shaky.cut(false);

const state = await until(() => { const s = last(bots[0].net, "state"); return s.phase === "ceremony" && s; }, 100000, "시상식");
const endAt = elapsed();
const ranking = last(bots[0].net, "ranking");
ok(ranking.length === total, "전원이 순위표에 있음", ranking.length);
ok(ranking.every((r, i) => !i || r.finishMs >= ranking[i - 1].finishMs), "기록순 정렬");
const mismatch = bots.filter((b, i) => i !== 4 && ranking.find((r) => r.idx === b.idx).finishMs !== b.finishMs);
ok(mismatch.length === 0, "순위표가 각 휴대폰의 기록과 정확히 같음(끊겼다 돌아온 선수 포함)", `다른 사람 ${mismatch.length}명`);
const lost = ranking.find((r) => r.idx === bots[4].idx);
ok(lost.finishMs > 22000 && lost.finishMs < 75000, "사라진 선수는 예상 기록으로 완주", `${lost.finishMs}ms`);
const slowestReal = Math.max(...bots.filter((_, i) => i !== 4).map((b) => b.finishMs));
console.log(`        1등 ${ranking[0].finishMs}ms, 꼴찌 ${ranking.at(-1).finishMs}ms(진짜 기록 중 꼴찌 ${slowestReal}ms), 시상식 전환 ${Math.round(endAt)}ms`);
ok(state.ceremonyAt - (start.startAt + ranking.at(-1).finishMs) < 9000, "꼴찌 완주 뒤 9초 안에 시상식");
ok(badSnap === 0, "중계 위치가 뒤로 가지 않음");
ok(maxGap < 5500, "관리자 새로고침 동안의 중계 공백", `${maxGap}ms`);
const perPhone = phoneMeter.down;
console.log(`        중계 ${snaps}번, 휴대폰 1대가 한 판에 받은 양 ${(perPhone / 1024).toFixed(0)}KB(명단·순위표 포함), ${total}대 ${(perPhone * total / 1048576).toFixed(1)}MB`);
ok(perPhone * total < 12 * 1048576, "휴대폰 전체 데이터가 한 판 12MB 이하");

section("두 번째 판과 정리");
await admin2.adminLobby();
await until(() => last(bots[0].net, "state").phase === "lobby", 3000, "대기실");
ok(last(bots[0].net, "snapshot") === undefined && last(bots[0].net, "ranking") === undefined, "지난 판의 위치·순위가 남지 않음");
adminMeter.down = 0;
await admin.adminStart(); // 옛 관리자 화면에서 단추를 누르면 그쪽이 넘겨받는다
await until(() => last(admin, "adminActive") && !last(admin2, "adminActive"), 3000, "넘겨받기");
await until(() => last(bots[0].net, "state").phase === "racing", 3000, "두 번째 시작");
const second = last(bots[0].net, "state");
ok(second.round === start.round + 1, "단추를 누른 관리자 화면이 진행을 넘겨받음");
await until(() => bots[0].net.serverNow() - second.startAt > 20000, 40000, "20초");
const adminBytes = adminMeter.down;
console.log(`        관리자 화면이 20초 동안 받은 양 ${(adminBytes / 1024).toFixed(0)}KB → 45초면 약 ${(adminBytes * 45 / 20 / 1048576).toFixed(1)}MB`);
// 관리자 화면이 잠깐 끊겼다가 로그인 없이 스스로 돌아온다
adminMeter.cut(true);
await sleep(4000);
adminMeter.cut(false);
const cutAt = Date.now();
await until(() => last(admin, "connection"), 30000, "관리자 재접속");
await until(() => bots[0].net.serverNow() - second.startAt - last(bots[0].net, "snapshot").t < 600, 10000, "중계 재개");
ok(last(admin, "adminActive"), "관리자 연결이 4초 끊겼다 돌아오면 스스로 중계 재개", `${Date.now() - cutAt}ms`);
const kickIdx = bots[5].idx;
await admin.adminKick(kickIdx);
await admin.adminFinishNow();
await until(() => last(bots[0].net, "state").phase === "ceremony", 3000, "지금 끝내기");
const forced = last(bots[0].net, "ranking");
ok(forced.length === second.entrants.length - 1 && !forced.some((r) => r.idx === kickIdx) && forced.every((r) => r.name !== "?" && r.finishMs > 22000), "지금 끝내기: 달리던 사람도 예상 순위, 내보낸 사람은 제외", forced.length);
await admin.adminClearAll();
await until(() => last(bots[6].net, "kicked"), 3000, "전체 비우기");
const left = (await owner("GET", "game")).body;
ok(!left.slots && !left.owners && !left.players && !left.prog && left.state.phase === "lobby", "전체 비우기 뒤 자리가 모두 빔", JSON.stringify(left.state));
bots.forEach((b) => b.stop());

section("정원과 예전 행사 자리");
{
  const slots = {}, owners = {};
  for (let i = 0; i < 95; i++) { slots[i] = { n: "옛날", o: { k: "x", at: Date.now() - 1000 } }; owners[i] = PID("q"); }
  await owner("PATCH", "game", { slots, owners });
  const n = open();
  ok((await code(n.join("새사람"))) === "full", "95자리가 다 차면 'full'");
  await owner("PUT", "game/slots/42/o", { k: "x", at: Date.now() - 24 * 3600000 });
  await sleep(300);
  ok((await n.join("새사람")).idx === 42, "어제 행사에서 남은 자리는 다시 씀");
}

await owner("PUT", "game", null);
console.log(`\n${failed ? "✗" : "✓"} 통과 ${passed}, 실패 ${failed}`);
process.exit(failed ? 1 : 0);
