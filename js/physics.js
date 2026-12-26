// 달리기 물리: 연타 → 속도 → 위치. 화면(DOM)과 무관하고 Node에서도 똑같이 동작합니다.
//
// 원리: 연타 한 번마다 속도가 TAP_BOOST만큼 툭 오르고, 저항(DRAG)이 조깅 속도 쪽으로 계속 끌어내립니다.
//       평균 속도 ≈ 조깅 속도 + (초당 연타 수 × TAP_BOOST ÷ DRAG), 최고 속도에 가까울수록 효과가 줄어듭니다.
// 값을 바꾼 뒤에는 `node tools/test-physics.mjs`로 경기 시간을 확인하세요.
//
// 문서에 없는 추가 기능
//  - createRunner({x, v, t}): 새로고침한 선수를 달리던 상태에서 이어 줍니다.
//  - MIN_FINISH_MS / MAX_SPEED: 이보다 빠른 기록·속도는 나올 수 없습니다(서버 검증용).
import { TRACK_M } from "./config.js";

/* ───────── 조절하는 값 ─────────
   경기를 전체적으로 길게/짧게: config.js의 TRACK_M(거리)만 바꾸는 것이 가장 쉽습니다.
     예) 200 → 240이면 약 20% 길어집니다. 크게 늘리면 CHEER_FROM_S도 같은 비율로 늦춰 주세요. */
const TAP_BOOST = 0.77; // 연타 한 번의 힘(m/s). 키우면 경기가 짧아지고 연타 실력 차이가 커집니다
const DRAG = 1.1; // 저항(1/초). 키우면 멈췄을 때 빨리 느려지고 경기는 길어집니다
const JOG_SPEED = 2.3; // 안 눌러도 달리는 속도(m/s). 키우면 느린 사람이 덜 뒤처집니다
export const MAX_SPEED = 10; // 넘을 수 없는 최고 속도(m/s)
const TOP_CURVE = 6; // 클수록 최고 속도 근처에서만 연타 효과가 줄어듭니다
const MIN_TAP_GAP_MS = 60; // 이보다 촘촘한 연타는 무시(자동 클릭·여러 손가락 방지)

const CHEER_FROM_S = 45; // '막판 응원' 시작(초). 이때부터 조깅 속도가 점점 빨라집니다
const CHEER_ACCEL = 0.2; // 응원으로 1초마다 더해지는 조깅 속도(m/s)
const CHEER_MAX_SPEED = 6; // 응원으로 오를 수 있는 조깅 속도의 한계(m/s)

/* ───────── 계산 ───────── */
const STEP_MS = 10; // 고정 계산 간격
const LATE_TAP_MS = 120; // 이만큼 늦게 도착한 연타까지는 실제로 누른 시각에 정확히 반영

const jogSpeedAt = (step) => {
  const cheer = Math.max(0, (step * STEP_MS) / 1000 - CHEER_FROM_S) * CHEER_ACCEL;
  return Math.min(JOG_SPEED + cheer, CHEER_MAX_SPEED);
};

const boosted = (v) => v + TAP_BOOST * Math.max(0, 1 - (v / MAX_SPEED) ** TOP_CURVE);

/** 저항만 받으며 sec초 동안 간 거리(정확한 해) */
const glide = (v, jog, sec) => jog * sec + ((v - jog) * (1 - Math.exp(-DRAG * sec))) / DRAG;

/** 결승선까지 dist(m)를 가는 데 걸리는 초. 구간 안에 답이 있을 때만 부릅니다. */
function timeToCover(dist, v, jog, maxSec) {
  let lo = 0;
  let hi = maxSec;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (glide(v, jog, mid) < dist) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** s를 toMs까지 진행. 구간은 고정 간격과 연타 시각에서만 나뉘므로 프레임 속도와 무관합니다. */
function run(s, toMs, taps) {
  let next = 0;
  while (s.finishMs === null) {
    while (next < taps.length && taps[next] <= s.t) {
      s.v = boosted(s.v);
      next++;
    }
    if (s.t >= toMs) break;

    const step = Math.floor(s.t / STEP_MS);
    const end = Math.min((step + 1) * STEP_MS, toMs, taps[next] ?? Infinity);
    const sec = (end - s.t) / 1000;
    const jog = jogSpeedAt(step);
    const dx = glide(s.v, jog, sec);
    if (s.x + dx >= TRACK_M) {
      const need = timeToCover(TRACK_M - s.x, s.v, jog, sec);
      s.finishMs = Math.round((s.t + need * 1000) * 10) / 10;
      s.v = jog + (s.v - jog) * Math.exp(-DRAG * need);
      s.t = s.finishMs;
      s.x = TRACK_M;
    } else {
      s.x += dx;
      s.v = jog + (s.v - jog) * Math.exp(-DRAG * sec);
      s.t = end;
    }
  }
  if (s.finishMs !== null && toMs > s.t) {
    // 완주 뒤에는 결승선 위치에 두고 속도만 자연스럽게 0으로
    s.v *= Math.exp((-DRAG * (toMs - s.t)) / 1000);
    s.t = toMs;
  }
  return next; // 반영한 연타 수
}

export function createRunner({ x = 0, v = 0, t = 0 } = {}) {
  return {
    x,
    v,
    t,
    finishMs: null,
    lastTap: -Infinity,
    // 확정된 상태는 화면보다 조금 뒤에 두고, 그 뒤의 연타(taps)를 매번 다시 얹습니다.
    // 그래서 터치 신호가 몇십 ms 늦게 와도 누른 시각 그대로 계산됩니다.
    base: { x, v, t, finishMs: null },
    taps: [],
  };
}

export function tap(r, tMs) {
  if (r.finishMs !== null || !(tMs >= 0) || tMs === Infinity) return false;
  if (tMs - r.lastTap < MIN_TAP_GAP_MS) return false;
  r.lastTap = tMs;
  r.taps.push(Math.max(tMs, r.base.t)); // 너무 늦은 연타는 버리지 않고 가장 이른 가능한 시각에
  return true;
}

export function advance(r, tMs) {
  if (!(tMs > r.t) || tMs === Infinity) return;
  if (r.finishMs === null) {
    const settled = Math.floor((tMs - LATE_TAP_MS) / STEP_MS) * STEP_MS;
    if (settled > r.base.t) r.taps.splice(0, run(r.base, settled, r.taps));
    const now = { ...r.base };
    run(now, tMs, r.taps);
    r.x = now.x;
    r.v = now.v;
    r.t = now.t;
    r.finishMs = now.finishMs;
  } else {
    run(r, tMs, []);
  }
}

export function advanceIdle({ x, v, t, finishMs = null }, tMs) {
  const s = { x, v, t, finishMs };
  if (x >= TRACK_M && finishMs === null) s.finishMs = t;
  run(s, tMs, []);
  return s;
}

/** 이론상 가장 빠른 완주(ms): 출발부터 허용된 최소 간격으로 쉬지 않고 누른 기록에서 여유 0.2초를 뺀 값 */
export const MIN_FINISH_MS = (() => {
  const r = createRunner();
  const limit = (TRACK_M / JOG_SPEED) * 1000;
  for (let t = 0; t < limit; t += MIN_TAP_GAP_MS) tap(r, t);
  advance(r, limit + 60000);
  return Math.floor(r.finishMs) - 200;
})();

/** 화면·효과용 0..1. 조깅 = 0 근처, 아주 빠른 연타 = 1 근처 */
export function speedRatio(v) {
  const top = MAX_SPEED * 0.9;
  return Math.min(1, Math.max(0, (v - JOG_SPEED) / (top - JOG_SPEED) || 0));
}

/* ───────── 순위 ───────── */
const recordOf = (ms) => (Number.isFinite(ms) && ms >= 0 ? ms : Infinity);
const distanceOf = (x) => (Number.isFinite(x) ? x : -1);

/** 완주자는 기록순, 그다음 거리순, 완전히 같으면 번호순 */
export function rank({ x, finish }, idx, entrants) {
  const myRecord = recordOf(finish.get(idx));
  const myX = distanceOf(x[idx]);
  let place = 1;
  for (const other of entrants) {
    if (other === idx) continue;
    const record = recordOf(finish.get(other));
    const otherX = distanceOf(x[other]);
    let ahead;
    if (record !== myRecord) ahead = record < myRecord;
    else if (record === Infinity && otherX !== myX) ahead = otherX > myX;
    else ahead = other < idx;
    if (ahead) place++;
  }
  return place;
}

export function sortRanking(list) {
  return [...list].sort((a, b) => {
    const ra = recordOf(a.finishMs);
    const rb = recordOf(b.finishMs);
    return ra === rb ? a.idx - b.idx : ra < rb ? -1 : 1;
  });
}
