// 무궁화 꽃이 피었습니다의 다른 선수들을 부드럽게. 걸리면 뒤로 가야 하고, 술래가 노려보는 동안은 짐작으로 움직이면 안 돼서 달리기의 interp.js와 따로 둔다.
import { MAX_PLAYERS } from "../config.js";
import { GOAL_M, callAt } from "../games/flower-rules.js";

const COAST_MS = 900; // 소식이 늦어도 이만큼은 그 속도로 간다고 본다

export function createCrowd(calls) {
  const x = new Float32Array(MAX_PLAYERS).fill(-1), v = new Float32Array(MAX_PLAYERS);
  const shown = new Float32Array(MAX_PLAYERS).fill(-1), pace = new Float32Array(MAX_PLAYERS), caught = new Uint8Array(MAX_PLAYERS);
  let last = null, lastT = null;
  return {
    /** 새 소식. 그사이 걸린 사람들 [{idx, from, to}]을 돌려준다(처음 받은 소식에서는 없음) */
    push(s) {
      if (last && s.t <= last.t) return [];
      const hits = [];
      for (let i = 0; i < MAX_PLAYERS; i++) {
        if (last && last.x[i] >= 0 && s.x[i] >= 0) {
          if (s.caught[i] > caught[i]) { hits.push({ idx: i, from: Math.max(shown[i], s.x[i]), to: s.x[i] }); shown[i] = s.x[i]; v[i] = pace[i] = 0; }
          else v[i] = Math.max(0, (s.x[i] - last.x[i]) / ((s.t - last.t) / 1000));
        }
        x[i] = s.x[i];
        caught[i] = s.caught[i];
      }
      last = s;
      return hits;
    },
    sample(t, outX, outV) {
      if (!last) return;
      const dt = lastT === null ? 0 : Math.max(0, t - lastT);
      lastT = t;
      const { look } = calls[callAt(calls, last.t)];
      const until = Math.min(t, last.t + COAST_MS, Math.max(last.t, look)); // 노려보기 시작한 뒤로는 앞서 짐작하지 않는다
      const ease = 1 - Math.exp(-dt / 110);
      for (let i = 0; i < MAX_PLAYERS; i++) {
        if (x[i] < 0) { outX[i] = shown[i] = -1; outV[i] = 0; continue; }
        const target = Math.min(GOAL_M, x[i] + (v[i] * (until - last.t)) / 1000);
        const was = shown[i];
        shown[i] = was < 0 || dt > 1000 ? target : Math.max(was, was + (target - was) * ease);
        if (dt > 0) pace[i] += (((shown[i] - (was < 0 ? shown[i] : was)) / dt) * 1000 - pace[i]) * (1 - Math.exp(-dt / 100));
        outX[i] = shown[i];
        outV[i] = pace[i] < 0.05 ? 0 : pace[i];
      }
    },
  };
}
