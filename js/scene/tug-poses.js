// 줄다리기의 "장면이 정해진 동작": 넘어지기, 엉덩방아, 주저앉기, 환호, 응원.
// 자세 열쇠를 시간순으로 이어 붙여, 끝난 뒤 몇 초인지만 알면 언제든 같은 장면이 나온다(중간에 들어와도 똑같다).
import { K, POSE_N, mixPose, relaxed, smooth } from "./pose.js";

const { sin, abs, max, min, floor } = Math;
const TAU = Math.PI * 2;
const DEFAULTS = { abdL: 0.16, abdR: 0.16, elbL: -0.25, elbR: -0.25 };

/** 이름 붙인 값 → 자세. foot: [앞뒤, 높이, 발끝 각도], L·R 대신 arm·abd·elb로 양쪽을 한 번에 */
export function key(v) {
  const p = new Float32Array(POSE_N);
  for (const [k, x] of Object.entries({ ...DEFAULTS, ...v })) {
    if (k === "foot" || k === "footL" || k === "footR") {
      for (const s of k === "foot" ? ["L", "R"] : [k[4]]) { p[K[`foot${s}z`]] = x[0]; p[K[`foot${s}y`]] = x[1]; p[K[`foot${s}p`]] = x[2]; }
    } else if (k === "arm" || k === "abd" || k === "elb") p[K[k + "L"]] = p[K[k + "R"]] = x;
    else p[K[k]] = x;
  }
  return p;
}

export const KEYS = {
  stand: key({}),
  stumble: key({ pitch: 0.55, pelvis: -0.12, footL: [0.3, 0.02, -0.2], footR: [-0.32, 0.12, 0.8], arm: -1.7, abd: 0.6, elb: -0.4, headPitch: -0.3 }),
  dive: key({ pitch: 1.2, pelvis: -0.02, foot: [-0.42, 0.3, 1.3], arm: -2.9, abd: 0.45, elb: -0.1, headPitch: -0.5 }),
  belly: key({ pitch: 1.5, pelvis: -0.4, foot: [-0.5, 0.04, 1.35], arm: -2.85, abd: 0.4, elb: -0.15, lean: -0.12, headPitch: -0.62 }),
  bellyKick: key({ pitch: 1.55, pelvis: -0.38, footL: [-0.42, 0.34, 2.2], footR: [-0.46, 0.2, 1.9], arm: -2.7, abd: 0.55, elb: -0.2, lean: -0.05, headPitch: -0.45 }),
  bellyUp: key({ pitch: 1.4, pelvis: -0.41, foot: [-0.5, 0.03, 1.35], arm: -2.0, abd: 0.35, elb: -1.0, lean: -0.42, headPitch: -0.75 }),
  crawl: key({ pitch: 1.24, pelvis: -0.27, foot: [-0.32, -0.02, 1.2], arm: -1.45, abd: 0.14, elb: -0.05, lean: 0.12, headPitch: 0.25 }),
  crawlUp: key({ pitch: 1.12, pelvis: -0.27, foot: [-0.32, -0.02, 1.2], arm: -1.35, abd: 0.14, elb: -0.05, lean: 0.05, headPitch: -0.75 }),
  kneel: key({ pitch: 0.1, pelvis: -0.3, foot: [-0.3, -0.02, 1.25], arm: -0.35, abd: 0.12, elb: -0.35, lean: 0.42, headPitch: 0.42 }),
  sit: key({ pitch: -0.12, pelvis: -0.45, foot: [0.46, 0, -0.25], arm: 0.55, abd: 0.42, elb: -0.1, lean: -0.05, headPitch: 0.05 }),
  sitSad: key({ pitch: 0.02, pelvis: -0.45, footL: [0.34, 0, 0], footR: [0.4, 0, -0.1], arm: -0.85, abd: 0.05, elb: -0.55, lean: 0.4, headPitch: 0.4 }),
  sideFall: key({ pitch: 0.5, tilt: 0.8, pelvis: -0.2, footL: [-0.1, 0.08, 0.4], footR: [-0.2, 0.1, 0.6], armL: -1.9, armR: -2.4, abd: 0.7, elb: -0.4 }),
  side: key({ pitch: 0.12, tilt: 1.5, pelvis: -0.4, footL: [0.06, -0.33, 0.1], footR: [-0.14, -0.3, 0.3], armL: -0.8, armR: -2.3, abdL: 0.05, abdR: 0.2, elb: -0.7, roll: -0.18, headPitch: 0.1 }),
  tuckIn: key({ pitch: 1.4, pelvis: -0.1, tuck: 1, foot: [0.2, 0.02, 0.4], arm: -1.9, abd: 0.15, elb: -0.8, lean: 0.75, headPitch: 0.8 }),
  tuckTop: key({ pitch: 2.7, pelvis: 0.02, tuck: 1, foot: [0.2, 0.36, 0.4], arm: -1.5, abd: 0.2, elb: -1.1, lean: 0.85, headPitch: 0.8 }),
  tuckOver: key({ pitch: 4.3, pelvis: -0.24, tuck: 1, foot: [0.3, 0.05, 0.4], arm: -1.2, abd: 0.2, elb: -1.2, lean: 0.85, headPitch: 0.8 }),
  tuckSit: key({ pitch: TAU - 0.2, pelvis: -0.45, tuck: 1, foot: [0.44, 0, -0.2], arm: 0.4, abd: 0.5, elb: -0.2, lean: 0.1, headPitch: 0.05 }),
  hunch: key({ pitch: 0.12, pelvis: -0.1, footL: [0.12, 0, 0], footR: [-0.12, 0, 0], arm: -0.98, abd: 0.02, elb: -0.12, lean: 0.85, headPitch: 0.1 }),
  flat: key({ pitch: -1.5, pelvis: -0.38, foot: [0.5, 0.03, -1.1], arm: -2.2, abd: 0.95, elb: -0.2, headPitch: 0.3 }),
  tipBack: key({ pitch: -0.95, pelvis: -0.2, footL: [0.42, 0.12, -0.5], footR: [0.36, 0.3, -0.7], arm: -2.2, abd: 0.7, elb: -0.4, headPitch: 0.35 }),
  bump: key({ pitch: -0.6, pelvis: -0.46, footL: [0.44, 0.3, -0.8], footR: [0.4, 0.42, -0.9], arm: -1.9, abd: 0.9, elb: -0.5, headPitch: 0.3 }),
  rollBack: key({ pitch: -1.45, pelvis: -0.36, footL: [0.3, 0.6, -1.2], footR: [0.22, 0.66, -1.4], arm: -1.6, abd: 1.0, elb: -0.4, headPitch: 0.45 }),
  crouch: key({ pitch: 0.12, pelvis: -0.25, footL: [0.08, 0, 0], footR: [-0.08, 0, 0], arm: 0.5, abd: 0.35, elb: -0.5, lean: 0.4, headPitch: -0.2 }),
  leap: key({ pelvis: 0, hop: 0.5, footL: [-0.1, 0.1, 0.7], footR: [-0.2, 0.16, 0.9], arm: -2.9, abd: 0.35, elb: -0.1, headPitch: -0.25 }),
};

/** 진 팀이 완전히 끌려가 넘어지는 다섯 가지. [초, 자세, 앞으로 간 거리(m)] */
const TUMBLES = [
  [[0, null, 0], [0.22, "stumble", 0.4], [0.5, "dive", 1.2], [0.72, "belly", 1.7], [0.88, "bellyKick", 2.0], [1.15, "belly", 2.25], [2.1, "belly", 2.3], [2.7, "bellyUp", 2.3], [4.2, "bellyUp", 2.3], [4.7, "belly", 2.3]], // 철퍼덕 미끄러지기
  [[0, null, 0], [0.25, "stumble", 0.45], [0.55, "crawl", 1.1], [0.72, "crawl", 1.35], [1.6, "crawl", 1.4], [2.1, "crawlUp", 1.4], [3.2, "crawlUp", 1.4], [3.8, "kneel", 1.35]], // 무릎 꿇고 손 짚기
  [[0, null, 0], [0.24, "stumble", 0.45], [0.48, "tuckIn", 0.95], [0.66, "tuckTop", 1.35], [0.84, "tuckOver", 1.8], [1.08, "tuckSit", 2.2], [9, "tuckSit", 2.25]], // 앞구르기
  [[0, null, 0], [0.26, "stumble", 0.4], [0.52, "sideFall", 0.95], [0.75, "side", 1.25], [2.6, "side", 1.3], [3.3, "sit", 1.3]], // 옆으로 넘어지기
  [[0, null, 0], [0.22, "stumble", 0.4], [0.44, "stumble", 0.95], [0.66, "stumble", 1.4], [0.95, "bump", 1.65], [1.15, "sit", 1.7], [2.6, "sit", 1.7], [3.2, "sitSad", 1.7]], // 비틀비틀 달리다 엉덩방아
];
/** 이긴 팀: 줄이 갑자기 가벼워져 뒤로 넘어졌다가 벌떡 일어난다. 마지막 자세가 끝나면 환호 */
const FALLBACKS = [
  [[0, null, 0], [0.24, "tipBack", -0.3], [0.42, "bump", -0.5], [0.6, "sit", -0.55], [1.25, "sit", -0.55], [1.55, "crouch", -0.45], [1.75, "leap", -0.4], [1.98, "crouch", -0.4]],
  [[0, null, 0], [0.24, "tipBack", -0.35], [0.4, "bump", -0.55], [0.68, "rollBack", -0.6], [1.05, "bump", -0.6], [1.35, "sit", -0.55], [1.7, "crouch", -0.45], [1.9, "leap", -0.4], [2.12, "crouch", -0.4]],
  [[0, null, 0], [0.2, "stumble", -0.3], [0.3, "tipBack", -0.55], [0.5, "bump", -0.7], [0.66, "sit", -0.75], [1.05, "crouch", -0.65], [1.25, "leap", -0.6], [1.46, "crouch", -0.55]],
];
/** 시간이 끝나서 진 팀: 줄을 놓고 주저앉기 */
const SLUMPS = [
  [[0, null, 0], [0.5, "hunch", 0.1], [9, "hunch", 0.1]],
  [[0, null, 0], [0.45, "crouch", 0.05], [0.9, "kneel", 0.05]],
  [[0, null, 0], [0.4, "crouch", 0], [0.72, "bump", -0.15], [0.95, "sit", -0.2], [1.8, "sit", -0.2], [2.4, "sitSad", -0.2]],
  [[0, null, 0], [0.4, "crouch", 0], [0.72, "bump", -0.15], [1.0, "sit", -0.2], [1.6, "flat", -0.25]],
  [[0, null, 0], [0.55, "hunch", 0.1], [1.7, "hunch", 0.1], [2.1, "crouch", 0.1], [2.5, "sitSad", 0]],
];

/** 시간표를 따라 자세를 채우고 앞으로 간 거리를 돌려준다. from = 시작 순간의 자세 */
function play(out, track, t, from) {
  let i = 0;
  while (i + 1 < track.length && t >= track[i + 1][0]) i++;
  const a = track[i], b = track[min(i + 1, track.length - 1)], A = a[1] ? KEYS[a[1]] : from, B = b[1] ? KEYS[b[1]] : from;
  const u = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 1, w = smooth(0, 1, u);
  mixPose(out, A, B, min(1, w));
  return a[2] + (b[2] - a[2]) * min(1, max(0, u));
}

const frac = (v) => v - floor(v);
export const variety = (seed, n) => floor(frac(seed * 7.31) * n);

/** 진 팀의 한 사람. t = 끝난 뒤 초(음수면 아직 버티는 중) */
export function losePose(out, t, seed, ko, from, order) {
  const list = ko ? TUMBLES : SLUMPS, kind = (order + variety(seed, 2)) % list.length;
  const go = play(out, list[kind], t, from), calm = smooth(1.4, 2.4, t), breath = sin(t * 5 + seed);
  out[K.lean] += 0.05 * breath * calm; // 헉헉
  if (ko && kind === 2) { out[K.headYaw] += 0.35 * sin(t * 4) * smooth(1.1, 1.5, t); out[K.roll] += 0.12 * sin(t * 4 + 1) * smooth(1.1, 1.5, t); } // 어질어질
  if (ko && kind === 0 && t > 4.7) out[K.armL] += 0.5 * abs(sin(t * 7)); // 땅을 친다
  if (ko && kind === 0) { const kick = smooth(1.2, 1.6, t) * (1 - smooth(2.0, 2.4, t)); out[K.footLy] += 0.16 * max(0, sin(t * 11)) * kick; out[K.footRy] += 0.16 * max(0, -sin(t * 11)) * kick; }
  return go;
}

/** 이긴 팀의 한 사람 */
export function winPose(out, t, seed, ko, from, order) {
  if (!ko) { // 시간 승: 줄을 놓고 바로 뛰어오른다
    const start = 0.35 + 0.25 * frac(seed * 3.7);
    if (t < start) { mixPose(out, from, KEYS.crouch, smooth(0, start, t)); return 0; }
    if (t < start + 0.2) { mixPose(out, KEYS.crouch, KEYS.leap, smooth(start, start + 0.2, t)); return 0; }
    crowdPose(out, t, seed, 1.15, WIN_KINDS[variety(seed, WIN_KINDS.length)]);
    return 0;
  }
  const track = FALLBACKS[(order + variety(seed, 2)) % FALLBACKS.length], late = 0.3 * frac(seed * 3.7) * smooth(0.6, 1, t), end = track[track.length - 1];
  const u = t - late;
  if (u < end[0]) return play(out, track, u, from);
  crowdPose(out, t, seed, 1.15, WIN_KINDS[variety(seed, WIN_KINDS.length)]);
  return end[2];
}
const WIN_KINDS = [0, 3, 0, 4, 5];

export const CHEERS = 7;
/**
 * 응원 동작. kind 0 만세 점프, 1 박수, 2 한 손 흔들기, 3 주먹 불끈, 4 두 팔 좌우로, 5 머리 위 박수, 6 확성기.
 * power 0~1.2 = 들뜬 정도
 */
export function crowdPose(out, t, seed, power, kind) {
  relaxed(out, t, seed);
  const beat = abs(sin(t * 4.4 + seed * 9)), s = sin(t * 5.2 + seed);
  if (kind === 0) {
    out[K.hop] = 0.3 * beat * power; out[K.pelvis] = -0.1 * (1 - beat);
    out[K.armL] = out[K.armR] = -2.85; out[K.abdL] = out[K.abdR] = 0.22 + 0.16 * beat; out[K.elbL] = out[K.elbR] = -0.3 - 0.35 * (1 - beat);
    out[K.footLp] = out[K.footRp] = 0.55 * smooth(0.25, 0.8, beat) * min(1, power); out[K.tail] = 0.3 * beat;
  } else if (kind === 1) { const c = 0.5 + 0.5 * sin(t * 11 + seed); out[K.armL] = out[K.armR] = -1.3; out[K.elbL] = out[K.elbR] = -0.6; out[K.abdL] = out[K.abdR] = -0.24 + 0.4 * c; out[K.pelvis] = -0.03 * beat; }
  else if (kind === 2) { out[K.armR] = -2.8; out[K.abdR] = 0.25 + 0.35 * s; out[K.elbR] = -0.2; out[K.armL] = -0.4; out[K.elbL] = -1.2; out[K.hop] = 0.08 * beat * power; }
  else if (kind === 3) { // 오른 주먹 불끈불끈
    out[K.armR] = -2.2 - 0.6 * beat; out[K.elbR] = -1.3 + 1.0 * beat; out[K.abdR] = 0.2; out[K.armL] = -0.5; out[K.elbL] = -1.5;
    out[K.hop] = 0.16 * beat * power; out[K.twist] = 0.25 * (beat - 0.5); out[K.pelvis] = -0.07 * (1 - beat);
  } else if (kind === 4) { // 두 팔을 들고 좌우로
    out[K.armL] = out[K.armR] = -2.85; out[K.abdL] = 0.28 + 0.4 * s; out[K.abdR] = 0.28 - 0.4 * s; out[K.elbL] = out[K.elbR] = -0.15;
    out[K.roll] = -0.16 * s; out[K.pelvis] = -0.04 * abs(s);
  } else if (kind === 5) { // 머리 위 박수
    const c = 0.5 + 0.5 * sin(t * 9 + seed); out[K.armL] = out[K.armR] = -2.95; out[K.elbL] = out[K.elbR] = -0.2;
    out[K.abdL] = out[K.abdR] = -0.1 + 0.6 * c; out[K.hop] = 0.1 * beat * power; out[K.pelvis] = -0.05 * (1 - beat);
  } else if (kind === 6) { // 확성기
    out[K.armR] = -1.5; out[K.elbR] = -1.2; out[K.abdR] = -0.18; out[K.armL] = -2.4 - 0.4 * beat; out[K.elbL] = -0.5; out[K.abdL] = 0.3;
    out[K.lean] = 0.1 + 0.08 * beat; out[K.pelvis] = -0.05 * beat;
  }
  out[K.headPitch] = -0.08;
}
/** 땅에 앉은 자세로 바꾼다(윗몸은 그대로) */
export function seated(out) {
  out[K.pelvis] = -0.44 + out[K.hop] * 0.25; out[K.hop] = 0; out[K.pitch] = -0.06; out[K.lean] += 0.1;
  out[K.footLz] = 0.27; out[K.footRz] = 0.33; out[K.footLy] = out[K.footRy] = 0; out[K.footLp] = out[K.footRp] = 0;
}
