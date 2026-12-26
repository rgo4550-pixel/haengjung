// 다른 선수들을 부드럽게: 초당 5번 오는 위치 사이를 이어 주고, 소식이 끊기면 몇 초간 달리던 속도로 이어 간다.
// 받은 위치는 늘 조금 과거의 것이라, 그 속도로 그만큼 더 달린 "지금 위치"를 예측해 돌려준다.
// (과거 위치를 그대로 쓰면 내 순위가 실제보다 평균 7등쯤 높게 나온다)
// 사용: const i = createInterpolator(); i.push(snapshot); 매 프레임 i.sample(출발 뒤 ms, outX, outV)
import { MAX_PLAYERS, TRACK_M } from "../config.js";

const KEEP = 12; // 보관하는 스냅숏 수(약 2.4초)
const MIN_DELAY = 250; // 이만큼 과거를 보여 준다. 통신이 느리면 조금씩 늘어난다
const MAX_DELAY = 700;
const COAST_MS = 2500; // 소식이 끊겨도 같은 속도로 달리는 시간. 그 뒤로는 서서히 느려진다
const JUMP_M = 25; // 이보다 많이 어긋나면(화면을 껐다 켰을 때) 바로 옮긴다

export function createInterpolator() {
  let shots = [];
  let unseen = false; // 새 스냅숏이 왔는데 아직 화면에 쓰지 않음
  let delay = MIN_DELAY;
  let lastT = null;
  const shown = new Float64Array(MAX_PLAYERS).fill(-1);
  const speed = new Float64Array(MAX_PLAYERS);
  const ahead = new Float64Array(MAX_PLAYERS); // 예측한 지금 위치

  function reset() {
    shots = [];
    delay = MIN_DELAY;
    lastT = null;
    shown.fill(-1);
    speed.fill(0);
    ahead.fill(0);
  }

  /** 스냅숏에 적힌 대로의 위치. 결승선을 지난 순간은 기록으로 정확히 안다 */
  function lineAt(a, b, idx, t) {
    const xa = a.x[idx], xb = b.x[idx];
    if (xa < 0) return xb;
    const f = b.finish.get(idx);
    const end = f !== undefined && f > a.t && f < b.t ? f : b.t;
    if (t >= end) return xb;
    return xa + (xb - xa) * Math.max(0, (t - a.t) / (end - a.t));
  }

  /** 마지막 약 0.6초의 평균 속도(m/ms) */
  function recentSpeed(idx) {
    const b = shots[shots.length - 1];
    let i = shots.length - 1;
    while (i > 0 && b.t - shots[i].t < 600) i--;
    const a = shots[i];
    if (a === b) return b.t > 0 ? Math.max(0, b.x[idx]) / b.t : 0;
    return a.x[idx] < 0 ? 0 : Math.max(0, (b.x[idx] - a.x[idx]) / (b.t - a.t));
  }

  function targetAt(idx, t) {
    const last = shots[shots.length - 1];
    if (t >= last.t) {
      if (last.finish.has(idx)) return TRACK_M;
      const ahead = t - last.t;
      const coast = ahead <= COAST_MS ? ahead : COAST_MS + 1500 * (1 - Math.exp(-(ahead - COAST_MS) / 1500));
      return Math.min(TRACK_M - 0.05, last.x[idx] + recentSpeed(idx) * coast);
    }
    if (t <= shots[0].t) {
      const first = shots[0];
      return shots.length > 1 || first.t <= 0 ? first.x[idx] : (first.x[idx] * Math.max(0, t)) / first.t;
    }
    let i = shots.length - 1;
    while (shots[i - 1].t > t) i--;
    return lineAt(shots[i - 1], shots[i], idx, t);
  }

  return {
    push(s) {
      const last = shots[shots.length - 1];
      if (last && s.round !== last.round) reset();
      else if (last && s.t <= last.t) return; // 순서가 뒤바뀐 소식
      shots.push(s);
      if (shots.length > KEEP) shots.shift();
      unseen = true;
    },

    /** outX: 위치(m, 없는 자리 -1), outV: 속도(m/s) */
    sample(tMs, outX, outV) {
      if (!shots.length) return;
      const last = shots[shots.length - 1];
      if (unseen) {
        unseen = false;
        const want = Math.min(MAX_DELAY, Math.max(MIN_DELAY, tMs - last.t + 200));
        delay += (want - delay) * (want > delay ? 0.2 : 0.03);
      }
      const dt = lastT === null ? 0 : tMs - lastT;
      const first = lastT === null || dt < 0 || dt > 1000;
      lastT = tMs;
      const t = tMs - delay;
      for (let idx = 0; idx < MAX_PLAYERS; idx++) {
        if (last.x[idx] < 0) {
          shown[idx] = -1; speed[idx] = 0; ahead[idx] = 0;
          outX[idx] = -1; outV[idx] = 0;
          continue;
        }
        const target = targetAt(idx, t);
        if (first || shown[idx] < 0 || target - shown[idx] > JUMP_M) {
          shown[idx] = Math.max(target, dt < 0 ? 0 : shown[idx], 0);
          speed[idx] = target >= TRACK_M ? 0 : recentSpeed(idx) * 1000;
        } else if (dt > 0) {
          // 목표를 부드럽게 따라가되 절대 뒤로 가지 않는다
          const ease = 1 - Math.exp(-dt / 90);
          const step = Math.max(0, (target - shown[idx]) * ease + (speed[idx] * dt * (1 - ease)) / 1000);
          let next = Math.min(target >= TRACK_M ? TRACK_M : TRACK_M - 0.05, shown[idx] + step);
          if (target >= TRACK_M && TRACK_M - next < 0.02) next = TRACK_M;
          speed[idx] += (((next - shown[idx]) / dt) * 1000 - speed[idx]) * (1 - Math.exp(-dt / 120));
          shown[idx] = next;
        }
        const arrived = shown[idx] >= TRACK_M || last.finish.get(idx) <= tMs;
        ahead[idx] = arrived ? TRACK_M : Math.min(TRACK_M - 0.05, Math.max(ahead[idx], shown[idx] + (speed[idx] * delay) / 1000));
        outX[idx] = ahead[idx];
        outV[idx] = arrived ? 0 : speed[idx];
      }
    },
  };
}
