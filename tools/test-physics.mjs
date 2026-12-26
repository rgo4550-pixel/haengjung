// 물리 검사: node tools/test-physics.mjs  (실패하면 종료 코드 1)
import {
  createRunner, tap, advance, advanceIdle, speedRatio, rank, sortRanking, MIN_FINISH_MS, MAX_SPEED,
} from "../js/physics.js";
import { TRACK_M } from "../js/config.js";

let failed = 0;
function check(name, ok, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "  ok  " : " FAIL "} ${name}${detail ? `  (${detail})` : ""}`);
}
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const sec = (ms) => (ms / 1000).toFixed(2);

// 같은 씨앗이면 늘 같은 난수
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let z = Math.imul(s ^ (s >>> 15), 1 | s);
    z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z;
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}
const normal = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** 사람 같은 연타 시각. fatigue=0.15면 30초에 걸쳐 15% 느려짐 */
function humanTaps(rate, r, { jitter = 0.15, fatigue = 0, reaction = 250 } = {}) {
  const out = [];
  for (let t = reaction; t < 80000; ) {
    out.push(t);
    const now = rate * (1 - fatigue * Math.min(1, t / 30000));
    t += (1000 / now) * Math.max(0.3, 1 + jitter * normal(r));
  }
  return out;
}
const machineTaps = (gap, until = 80000) => Array.from({ length: Math.ceil(until / gap) }, (_, i) => i * gap);

/** 연타를 시각 순서대로 넣으며 프레임마다 진행. late = 연타 신호가 늦게 도착하는 ms */
function race(taps, { fps = 60, late = 0, until = 80000, onFrame } = {}) {
  const r = createRunner();
  let i = 0;
  for (let f = 1; r.finishMs === null && r.t < until; f++) {
    const t = Math.min(until, (f * 1000) / fps);
    while (i < taps.length && taps[i] + late <= t) tap(r, taps[i++]);
    advance(r, t);
    onFrame?.(r);
  }
  return r;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

console.log(`\n■ 연타 속도별 완주 시간 (${TRACK_M} m, 사람 같은 흔들림, 30회씩)`);
console.log("  초당 연타 | 평균(초) | 최소~최대    | 유지 속도(m/s)");
const avg = {};
const range = {};
for (const rate of [0, 1, 2, 3, 4, 5, 5.5, 6, 7, 8, 9, 10, 12, 14]) {
  const times = [];
  const speeds = [];
  for (let k = 0; k < 30; k++) {
    const r = race(rate ? humanTaps(rate, rng(k * 97 + rate * 1000)) : [], {
      onFrame: (q) => q.t > 8000 && q.t < 20000 && speeds.push(q.v),
    });
    times.push(r.finishMs);
  }
  avg[rate] = mean(times) / 1000;
  range[rate] = [Math.min(...times) / 1000, Math.max(...times) / 1000];
  console.log(`  ${String(rate).padStart(8)}  | ${avg[rate].toFixed(2).padStart(7)}  | ${range[rate].map((v) => v.toFixed(1)).join(" ~ ").padEnd(12)} | ${mean(speeds).toFixed(2)}`);
}

console.log("\n■ 경기 시간 목표");
const within = (rate, lo, hi) => check(`초당 ${rate}회 → ${lo}~${hi}초`, range[rate][0] >= lo && range[rate][1] <= hi, `${avg[rate].toFixed(1)}초`);
within(3, 45, 52);
within(5, 32, 38);
within(5.5, 32, 38);
within(6, 32, 38);
within(8, 26, 29);
for (const rate of [10, 12, 14]) check(`초당 ${rate}회도 22초 이상`, range[rate][0] >= 22);
for (const [a, b] of [[5, 6], [6, 7], [7, 8]]) check(`초당 ${a}회와 ${b}회의 차이 1.5초 이상`, avg[a] - avg[b] >= 1.5, `${(avg[a] - avg[b]).toFixed(1)}초`);
const idle = race([]);
check("한 번도 안 눌러도 75초 안에 완주", idle.finishMs <= 75000, `${sec(idle.finishMs)}초`);
check("안 누르면 60초보다는 늦음", idle.finishMs > 60000);

console.log("\n■ 최고 속도와 최소 기록");
let topV = 0;
let best = Infinity;
for (let gap = 1; gap <= 130; gap++) {
  const r = race(machineTaps(gap), { onFrame: (q) => (topV = Math.max(topV, q.v)) });
  best = Math.min(best, r.finishMs);
}
check("어떤 자동 연타도 MIN_FINISH_MS보다 빠를 수 없음", best >= MIN_FINISH_MS, `최고 ${sec(best)}초, 기준 ${sec(MIN_FINISH_MS)}초`);
check("MIN_FINISH_MS가 지나치게 느슨하지 않음(0.5초 이내)", best - MIN_FINISH_MS < 500);
{
  // 최소 간격에 가까운 불규칙 연타(여러 손가락)로도 넘을 수 없는지
  let fastest = Infinity;
  for (let k = 0; k < 300; k++) {
    const r = rng(k + 5000);
    const list = [];
    for (let t = 0; t < 40000; t += 60 + r() * r() * 40) list.push(t);
    fastest = Math.min(fastest, race(list, { fps: 30 }).finishMs);
  }
  check("불규칙한 초고속 연타도 마찬가지", fastest >= MIN_FINISH_MS && fastest >= 22000, `최고 ${sec(fastest)}초`);
}
check("속도는 MAX_SPEED를 넘지 않음", topV <= MAX_SPEED, `${topV.toFixed(2)} / ${MAX_SPEED}`);

console.log("\n■ 반응성");
const steady = machineTaps(1000 / 5.5);
const vAt = (taps, from, to) => {
  const v = [];
  race(taps, { until: to, onFrame: (q) => q.t >= from && v.push(q.v) });
  return mean(v);
};
const cruise = vAt(steady, 8000, 12000);
const reach = vAt(steady, 1400, 1600) / cruise;
check("1.5초에 유지 속도의 72~90%", reach >= 0.72 && reach <= 0.9, `${(reach * 100).toFixed(0)}%`);
const stop = steady.filter((t) => t < 10000);
const drop = vAt(stop, 10950, 11050) / cruise;
check("멈추고 1초 뒤 속도가 35% 이상 줄어듦", drop <= 0.65, `${(drop * 100).toFixed(0)}%로 감소`);
let lo = Infinity;
let hi = 0;
race(steady, { fps: 200, until: 12000, onFrame: (q) => q.t > 8000 && ((lo = Math.min(lo, q.v)), (hi = Math.max(hi, q.v))) });
check("연타 사이 속도 출렁임 15% 이하", (hi - lo) / cruise <= 0.15, `${(((hi - lo) / cruise) * 100).toFixed(0)}%`);

console.log("\n■ 프레임 속도와 무관");
const taps = humanTaps(6, rng(7), { fatigue: 0.1 });
const ref = race(taps, { fps: 60 });
for (const fps of [7, 24, 30, 90, 120, 144]) {
  const r = race(taps, { fps });
  check(`${fps}fps`, near(r.finishMs, ref.finishMs, 0.1), `${r.finishMs}ms`);
}
const giant = createRunner();
taps.forEach((t) => tap(giant, t));
advance(giant, 80000);
check("화면이 꺼졌다 켜진 것처럼 한 번에", near(giant.finishMs, ref.finishMs, 0.1), `${giant.finishMs}ms`);
const late = race(taps, { late: 40 });
check("연타 신호가 40ms 늦게 와도 같은 기록", near(late.finishMs, ref.finishMs, 5), `${late.finishMs}ms`);
for (const t of [5000, 12345.6, 20000]) {
  const a = race(taps, { fps: 30, until: t });
  const b = race(taps, { fps: 120, until: t });
  check(`${t}ms의 위치 일치`, near(a.x, b.x, 1e-6) && near(a.v, b.v, 1e-6));
}
{
  const r = race(taps, { until: 4000 });
  const old = r.lastTap + 1000;
  advance(r, 6000);
  const plain = advanceIdle({ x: r.x, v: r.v, t: r.t }, 7000);
  check("많이 늦은 연타도 인정", tap(r, old));
  advance(r, 7000);
  check("많이 늦은 연타도 앞으로 보냄", r.x > plain.x);
}

console.log("\n■ advanceIdle = advance");
for (const cut of [0, 1234.5, 9876.54, 44999, 30000]) {
  const r = createRunner();
  taps.filter((t) => t < Math.min(cut, 15000)).forEach((t) => tap(r, t));
  advance(r, cut);
  const start = { x: r.x, v: r.v, t: r.t };
  let same = true;
  for (const to of [cut + 3, cut + 777.7, cut + 5000, 50000, 80000]) {
    const p = advanceIdle(start, to);
    advance(r, to);
    same &&= near(p.x, r.x, 1e-6) && near(p.v, r.v, 1e-3) && p.t === r.t;
    same &&= p.finishMs === r.finishMs || near(p.finishMs, r.finishMs, 0.11);
  }
  check(`${cut}ms에 멈춘 선수`, same && r.finishMs !== null, `${sec(r.finishMs)}초`);
}
{
  const s = Object.freeze({ x: 10, v: 3, t: 4000 });
  const back = advanceIdle(s, 3000);
  check("과거 시각이면 그대로, 입력은 바꾸지 않음", back.x === 10 && back.t === 4000 && back.finishMs === null);
  check("이미 완주한 위치", advanceIdle({ x: TRACK_M, v: 5, t: 30000 }, 31000).finishMs === 30000);
  const r = race(taps, { until: 10000 });
  const resumed = createRunner(r);
  advance(resumed, 80000);
  advance(r, 80000);
  check("새로고침 뒤 이어 달리기", near(resumed.finishMs, r.finishMs, 0.11));
}

console.log("\n■ 연타 규칙");
{
  const r = createRunner();
  check("출발 전 연타는 무시", tap(r, -1) === false && tap(r, NaN) === false);
  check("출발 순간 연타는 인정", tap(r, 0) === true);
  check("너무 촘촘한 연타는 무시", tap(r, 20) === false && tap(r, 100) === true);
  advance(r, -500);
  check("출발 전에는 안 움직임", r.x === 0 && r.t === 0);
  advance(r, 80000);
  const f = r.finishMs;
  check("완주 뒤 연타는 무시", tap(r, 80100) === false);
  advance(r, 90000);
  check("완주 뒤 위치·기록 고정, 속도는 0으로", r.finishMs === f && r.x === TRACK_M && r.v < 0.01);
}
{
  // 어떤 순간에도, 어떤 연타를 해도, 안 누른 사람보다 뒤처지지 않는다
  let ok = true;
  for (let k = 0; k < 40; k++) {
    const r = rng(k + 1);
    const some = humanTaps(0.2 + r() * 12, r, { jitter: 0.6 }).filter((t) => t > k * 1000);
    race(some, { fps: 20, onFrame: (q) => (ok &&= q.x >= advanceIdle({ x: 0, v: 0, t: 0 }, q.t).x - 1e-9) });
  }
  check("연타한 사람은 안 한 사람보다 절대 느리지 않음", ok);
}
check("speedRatio는 0~1", speedRatio(0) === 0 && speedRatio(NaN) === 0 && speedRatio(99) === 1 && speedRatio(6) > 0.3);

console.log("\n■ 순위");
{
  const x = Float32Array.from([50, 80, 80, -1, NaN, TRACK_M, TRACK_M]);
  const finish = new Map([[5, 31000.2], [6, 31000.1]]);
  const entrants = [4, 3, 2, 1, 0, 5, 6];
  const places = [0, 1, 2, 3, 4, 5, 6].map((i) => rank({ x, finish }, i, entrants));
  check("완주 → 거리 → 번호순, 위치 없는 사람은 뒤로", places.join() === "5,3,4,6,7,2,1", places.join());
  const list = [{ idx: 9, finishMs: 300 }, { idx: 2, finishMs: 300 }, { idx: 1, finishMs: null }, { idx: 0, finishMs: 400 }];
  check("sortRanking", sortRanking(list).map((e) => e.idx).join() === "2,9,0,1" && list[0].idx === 9);
}

console.log("\n■ 70명 가상 경기 (평균 초당 5.8회, 개인차 ±1.2회, 피로 0~25%) 20판");
{
  const cols = { first: [], third: [], median: [], last: [], gap13: [] };
  for (let game = 0; game < 20; game++) {
    const r = rng(1000 + game);
    const times = [];
    for (let i = 0; i < 70; i++) {
      const rate = Math.min(9.5, Math.max(2.8, 5.8 + 1.2 * normal(r)));
      times.push(race(humanTaps(rate, r, { fatigue: r() * 0.25, reaction: 150 + r() * 500 })).finishMs / 1000);
    }
    times.sort((a, b) => a - b);
    cols.first.push(times[0]);
    cols.third.push(times[2]);
    cols.median.push((times[34] + times[35]) / 2);
    cols.last.push(times[69]);
    cols.gap13.push(times[2] - times[0]);
  }
  for (const [label, key] of [["1등", "first"], ["3등", "third"], ["중간", "median"], ["꼴찌", "last"], ["1~3등 차이", "gap13"]]) {
    console.log(`  ${label}: 평균 ${mean(cols[key]).toFixed(1)}초 (${Math.min(...cols[key]).toFixed(1)} ~ ${Math.max(...cols[key]).toFixed(1)})`);
  }
  check("중간 등수가 30~40초", mean(cols.median) >= 30 && mean(cols.median) <= 40);
  check("연타한 꼴찌는 중간보다 평균 15초 안쪽으로 뒤", mean(cols.last) - mean(cols.median) <= 15, `${(mean(cols.last) - mean(cols.median)).toFixed(1)}초`);
}

console.log(failed ? `\n실패 ${failed}개` : "\n모두 통과");
process.exit(failed ? 1 : 0);
