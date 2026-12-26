// 경기 진행표: 각자 보낸 위치를 모아 전체 위치를 만들고, 모두 완주했는지 판단한다.
// 소식이 끊긴 사람은 "연타를 멈춘 것"으로 보고 대신 달려 주므로 경기는 반드시 끝난다.
import { MAX_PLAYERS, TRACK_M } from "../config.js";
import { advanceIdle, sortRanking } from "../physics.js";

const FRESH_MS = 600; // 마지막 소식 뒤 이만큼은 그 속도로 계속 달린다고 본다
const SILENT_MS = 5000; // 이만큼 소식이 없어야 대신 완주 처리할 수 있다
const GRACE_REAL_MS = 1200; // 전원 진짜 기록이 모인 뒤 마무리까지
const GRACE_GUESS_MS = 4000; // 대신 완주한 사람이 있으면 진짜 기록을 더 기다린다
const HARD_END_MS = 85000; // 무슨 일이 있어도 이때는 끝낸다

export function createAggregator({ round, entrants }) {
  const runners = new Map(entrants.map((idx) => [idx, { x: 0, v: 0, t: 0, finishMs: null, shown: 0 }]));
  let completeSince = null;

  /** 지금부터 연타가 없다면 언제 완주하는지 */
  const guessFinish = (r) => r.guess ?? (r.guess = Math.round(advanceIdle({ x: r.x, v: r.v, t: r.t }, HARD_END_MS * 3).finishMs));

  return {
    round,
    /** 선수 한 명의 소식. finishMs가 있으면 확정 기록 */
    push(idx, { x, v, t, finishMs = null }) {
      const r = runners.get(idx);
      if (!r || r.finishMs !== null) return;
      if (finishMs === null && t < r.t) return;
      Object.assign(r, { x, v, t, finishMs: finishMs === null ? null : Math.round(finishMs), guess: null });
    },
    /** 다른 관리자 화면이 중계하던 위치부터 이어서(뒤로 가지 않게) */
    resumeFrom({ x }) {
      for (const [idx, r] of runners) if (x[idx] > r.shown) r.shown = x[idx];
    },
    remove: (idx) => runners.delete(idx),

    /** 출발 뒤 t(ms)의 전체 모습. wallMs는 마무리 대기 시간을 재는 시계 */
    tick(t, wallMs) {
      const x = new Float32Array(MAX_PLAYERS).fill(-1);
      const finish = new Map();
      let open = 0, guessed = 0;
      for (const [idx, r] of runners) {
        let ms = r.finishMs;
        const age = t - r.t;
        if (ms === null && (age > SILENT_MS || t > HARD_END_MS)) {
          const guess = guessFinish(r);
          if (guess <= t || t > HARD_END_MS) { ms = guess; guessed++; }
        }
        if (ms !== null) {
          finish.set(idx, ms);
          x[idx] = TRACK_M;
          continue;
        }
        open++;
        const fresh = Math.max(0, Math.min(age, FRESH_MS));
        let now = r.x + (r.v * fresh) / 1000;
        if (age > FRESH_MS && now < TRACK_M) now = advanceIdle({ x: now, v: r.v, t: r.t + fresh }, t).x;
        r.shown = Math.min(TRACK_M - 0.05, Math.max(r.shown, now)); // 뒤로 가거나, 기록 없이 완주하지 않는다
        x[idx] = r.shown;
      }
      if (open > 0) completeSince = null;
      else completeSince ??= wallMs;
      const done = completeSince !== null && wallMs - completeSince >= (guessed ? GRACE_GUESS_MS : GRACE_REAL_MS);
      return { snapshot: { round, t, x, finish }, done };
    },

    /** 최종 순위. 아직 못 들어온 사람은 예상 기록으로 채운다 */
    ranking(nameOf) {
      return sortRanking([...runners].map(([idx, r]) => ({ idx, name: nameOf(idx), finishMs: r.finishMs ?? guessFinish(r) })));
    },
  };
}
