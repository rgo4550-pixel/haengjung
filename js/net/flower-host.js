// 무궁화 꽃이 피었습니다의 진행표와 중계 문자열. 실제 서버(flower.js)와 체험판(flower-demo.js)이 같은 코드를 쓴다.
// 판정(걸림, 도착)은 각 휴대폰이 하고, 여기서는 소식을 모아 모두에게 보일 모습과 순위를 만든다.
import { MAX_PLAYERS } from "../config.js";
import { FLOWER_MS, GOAL_M, makeCalls, minFinish, rankFlower } from "../games/flower-rules.js";
import { put, take } from "./codec.js";

const SILENT_MS = 6000; // 이만큼 소식이 없는 사람은 기다리지 않는다
const GRACE_MS = 1500; // 다 들어온 뒤 마무리까지. 시간이 다 됐을 때 마지막 소식을 기다리는 시간이기도 하다
const FINISHED = 1 << 17, EMPTY = (1 << 18) - 1, X_SCALE = 2000;

export const FLOWER_LOBBY = { phase: "lobby", round: 0, startAt: 0, seed: 0, entrants: [], ceremonyAt: 0 };

/** 모양: 판 3글자 + 시각 4글자 + 자리마다 위치 또는 기록 3글자, 걸린 횟수 1글자 */
export function encodeFlower({ round, t, x, finish, caught }) {
  let count = MAX_PLAYERS;
  while (count > 0 && x[count - 1] < 0) count--;
  let s = put(round & 0x3ffff, 3) + put(Math.max(0, Math.round(t)), 4);
  for (let i = 0; i < count; i++) {
    if (x[i] < 0) s += put(EMPTY, 3);
    else if (finish.has(i)) s += put(FINISHED | Math.min(FINISHED - 2, Math.round(finish.get(i) / 2)), 3); // 2ms 단위(최대 262초)
    else s += put(Math.min(FINISHED - 1, Math.round(x[i] * X_SCALE)), 3);
    s += put(Math.min(63, caught[i]), 1);
  }
  return s;
}

export function decodeFlower(s) {
  const x = new Float32Array(MAX_PLAYERS).fill(-1), caught = new Uint8Array(MAX_PLAYERS), finish = new Map();
  for (let i = 0; i < MAX_PLAYERS && 11 + i * 4 <= s.length; i++) {
    const n = take(s, 7 + i * 4, 3);
    if (n === EMPTY) continue;
    caught[i] = take(s, 10 + i * 4, 1);
    if (n & FINISHED) { finish.set(i, (n & (FINISHED - 1)) * 2); x[i] = GOAL_M; } else x[i] = n / X_SCALE;
  }
  return { round: take(s, 0, 3), t: take(s, 3, 4), x, finish, caught };
}

export function createFlowerSheet({ round, entrants, seed }) {
  const fastest = minFinish(makeCalls(seed));
  const people = new Map(entrants.map((idx) => [idx, { x: 0, t: 0, finishMs: null, caught: 0 }]));
  let doneAt = null;
  return {
    round,
    push(idx, { x, t, finishMs = null, caught = 0 }) {
      const p = people.get(idx);
      if (!p || p.finishMs !== null || (finishMs === null && t < p.t)) return;
      if (finishMs !== null && (finishMs < fastest || finishMs > FLOWER_MS)) return; // 있을 수 없는 기록
      Object.assign(p, { x: finishMs !== null ? GOAL_M : Math.min(GOAL_M - 0.05, Math.max(0, x)), t, finishMs, caught });
    },
    remove: (idx) => people.delete(idx),
    /** 새로고침한 관리자 화면이 중계하던 모습부터 이어서 */
    resumeFrom({ x, caught, finish }) {
      for (const [idx, p] of people) if (p.t === 0 && x[idx] >= 0) Object.assign(p, { x: x[idx], caught: caught[idx], finishMs: finish.get(idx) ?? null });
    },
    /** 출발 뒤 t의 모습. done이면 마무리할 때 */
    tick(t) {
      const x = new Float32Array(MAX_PLAYERS).fill(-1), caught = new Uint8Array(MAX_PLAYERS), finish = new Map();
      let waiting = 0;
      for (const [idx, p] of people) {
        x[idx] = p.x; caught[idx] = p.caught;
        if (p.finishMs !== null) finish.set(idx, p.finishMs);
        else if (t - p.t < SILENT_MS) waiting++;
      }
      if (waiting && t < FLOWER_MS) doneAt = null; else doneAt ??= t;
      return { snapshot: { round, t, x, finish, caught }, done: doneAt !== null && t - doneAt >= GRACE_MS };
    },
    ranking: (nameOf) => rankFlower([...people].map(([idx, p]) => ({ idx, name: nameOf(idx), x: p.x, finishMs: p.finishMs, caught: p.caught }))),
  };
}
