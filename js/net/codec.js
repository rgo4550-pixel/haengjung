// 전원의 위치를 짧은 문자열 하나로 바꾼다.
// 모양: 판 번호 3글자 + 출발 뒤 시각(ms) 4글자 + 자리(0번부터)마다 3글자
// 3글자 = 18비트. 맨 앞 비트가 0이면 위치(1/600m 단위), 1이면 완주 기록(ms), 전부 1이면 빈자리.
import { MAX_PLAYERS } from "../config.js";

const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const VALUE = new Map([...ABC].map((c, i) => [c, i]));
const FINISHED = 1 << 17;
const EMPTY = (1 << 18) - 1;
const X_SCALE = 600;

export function put(n, width) {
  let s = "";
  for (let i = width - 1; i >= 0; i--) s += ABC[(n >> (6 * i)) & 63];
  return s;
}
export function take(s, at, width) {
  let n = 0;
  for (let i = at; i < at + width; i++) n = n * 64 + (VALUE.get(s[i]) ?? 0);
  return n;
}

export function encodeSnapshot({ round, t, x, finish }) {
  let count = MAX_PLAYERS;
  while (count > 0 && x[count - 1] < 0) count--;
  let s = put(round & 0x3ffff, 3) + put(Math.max(0, Math.round(t)), 4);
  for (let i = 0; i < count; i++) {
    if (x[i] < 0) s += put(EMPTY, 3);
    else if (finish.has(i)) s += put(FINISHED | Math.min(FINISHED - 2, Math.round(finish.get(i))), 3);
    else s += put(Math.min(FINISHED - 1, Math.round(x[i] * X_SCALE)), 3);
  }
  return s;
}

export function decodeSnapshot(s, trackM) {
  const x = new Float32Array(MAX_PLAYERS).fill(-1);
  const finish = new Map();
  const count = Math.min(MAX_PLAYERS, Math.floor((s.length - 7) / 3));
  for (let i = 0; i < count; i++) {
    const n = take(s, 7 + i * 3, 3);
    if (n === EMPTY) continue;
    if (n & FINISHED) {
      finish.set(i, n & (FINISHED - 1));
      x[i] = trackM;
    } else x[i] = n / X_SCALE;
  }
  return { round: take(s, 0, 3), t: take(s, 3, 4), x, finish };
}
