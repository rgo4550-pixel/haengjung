// 무궁화 꽃이 피었습니다의 몸짓: 살금살금, 급정지, '얼음!' 자세 열 가지, 물풍선에 맞아 날아가기.
import { K, POSE_N, mixPose, relaxed, runPose, smooth } from "./pose.js";
import { KEYS, key } from "./tug-poses.js";

const { sin, cos, abs, max, min, floor, exp, PI } = Math;
const frac = (v) => v - floor(v);

/** 살금살금 → 종종걸음. v가 빠를수록 급해진다 */
export function sneakPose(out, phase, v, seed) {
  runPose(out, phase, v + 0.7, 0, seed);
  const c = cos(2 * PI * phase), s = sin(2 * PI * phase), rush = smooth(1.1, 1.9, v), kind = floor(frac(seed * 3.31) * 3), soft = 1 - rush * 0.55;
  out[K.pelvis] -= 0.09 * soft; out[K.lean] += 0.26 * soft + 0.08 * rush; out[K.footLy] *= 1.7 - 0.4 * rush; out[K.footRy] *= 1.7 - 0.4 * rush; out[K.roll] += 0.1 * s;
  if (kind === 0) { // 두 손을 고양이처럼
    out[K.armL] = -1.25 + 0.4 * c; out[K.armR] = -1.25 - 0.4 * c; out[K.elbL] = out[K.elbR] = -0.95; out[K.abdL] = out[K.abdR] = 0.2;
  } else if (kind === 1) { // 팔을 활짝 벌려 균형 잡기
    out[K.abdL] = 1.15 + 0.22 * s; out[K.abdR] = 1.15 - 0.22 * s; out[K.armL] = out[K.armR] = -0.2; out[K.elbL] = out[K.elbR] = -0.35;
  } else { out[K.armL] = 0.75 * c - 0.3; out[K.armR] = -0.75 * c - 0.3; out[K.elbL] = out[K.elbR] = -1.5; }
  out[K.headPitch] = -out[K.lean] * 0.85; out[K.headYaw] = 0.12 * sin(phase * 1.7 + seed);
}

/** 멈추려고 발을 끌며 버틴다. 팔은 풍차처럼 */
export function skidPose(out, t, seed, k) {
  relaxed(out, t, seed); const a = t * 17 + seed * 5;
  out[K.pitch] = -0.34 * k; out[K.pelvis] = -0.14 * k; out[K.footLz] = 0.3; out[K.footRz] = 0.12; out[K.footLp] = -0.42; out[K.footRp] = -0.25; out[K.lean] = 0.2;
  out[K.armL] = -1.6 + 1.3 * sin(a); out[K.armR] = -1.6 + 1.3 * sin(a + 2.4); out[K.abdL] = 0.7 + 0.45 * cos(a); out[K.abdR] = 0.7 + 0.45 * cos(a + 2.4); out[K.elbL] = out[K.elbR] = -0.25; out[K.headPitch] = 0.12;
}

const FREEZE = [
  key({ pelvis: 0, footL: [0.16, 0.36, 0.5], footR: [0, 0, 0], arm: -0.15, abd: 1.35, elb: -0.35, lean: 0.12, tilt: 0.09 }), // 한 발 들고 학
  key({ pitch: 0.95, pelvis: -0.02, footL: [-0.5, 0.42, 1.5], footR: [0, 0, 0], arm: -0.35, abd: 1.4, elb: -0.1, headPitch: -0.7 }), // 비행기
  key({ pelvis: -0.12, footL: [0.36, 0.05, -0.35], footR: [-0.38, 0.14, 0.9], armL: 0.95, armR: -1.35, elb: -1.35, lean: 0.42, headPitch: -0.35 }), // 달리다 그대로
  key({ pitch: -0.36, pelvis: -0.05, footL: [0.34, 0.2, -0.5], footR: [0.04, 0, 0], armL: -2.7, armR: -2.0, abdL: 0.75, abdR: 1.1, elb: -0.2, headPitch: 0.15 }), // 뒤로 넘어갈락 말락
  key({ pelvis: -0.27, footL: [0.1, 0, 0], footR: [-0.12, 0, 0.1], arm: -2.55, abd: 0.45, elb: -1.75, lean: 0.35, headPitch: 0.1 }), // 머리 감싸고 웅크리기
  key({ pelvis: 0.05, footL: [0.02, 0.1, 0.75], footR: [-0.02, 0.1, 0.75], arm: -2.95, abd: 0.28, elb: -0.45, headPitch: -0.2 }), // 까치발 만세
  key({ pelvis: -0.1, footL: [0.05, 0, 0], footR: [-0.04, 0.02, 0.2], arm: -1.85, abd: -0.18, elb: -1.95, lean: 0.12, roll: 0.1, headPitch: 0.08 }), // 입 틀어막기
  key({ pelvis: -0.16, footL: [0.24, 0.24, 0.1], footR: [-0.16, 0, 0], armL: -1.7, armR: -1.1, abd: 0.3, elb: -1.2, lean: 0.45, headPitch: -0.4 }), // 살금살금 호랑이 발
  key({ tilt: 0.34, pelvis: -0.05, footL: [0.1, 0.32, 0.3], footR: [0, 0, 0], armL: -0.2, armR: -0.2, abdL: 1.7, abdR: 0.85, elb: -0.15, roll: -0.16 }), // 옆으로 휘청
  key({ pelvis: -0.2, footL: [0.22, 0, 0], footR: [-0.2, 0, 0.1], arm: -1.55, abd: 0.1, elb: -0.05, lean: 0.5, headPitch: -0.45 }), // 앞으로 나란히
];
/** '얼음!' t = 멈춘 뒤 초. 처음엔 휘청, 잠깐 멈췄다가 갈수록 부들부들 떤다 */
export function freezePose(out, kind, t, seed) {
  const p = FREEZE[((kind % FREEZE.length) + FREEZE.length) % FREEZE.length]; out.set(p);
  const settle = exp(-4.5 * t), sway = sin(t * 11 + seed) * settle, tremble = smooth(0.7, 2.2, t) * sin(t * 47 + seed * 3), slow = smooth(0.3, 1.5, t) * sin(t * 3.4 + seed);
  out[K.tilt] += 0.17 * sway + 0.02 * tremble + 0.06 * slow; out[K.pitch] += 0.12 * cos(t * 9 + seed) * settle + 0.03 * slow;
  out[K.armL] += 0.4 * sway + 0.055 * tremble; out[K.armR] -= 0.4 * sway - 0.055 * tremble; out[K.abdL] += 0.05 * tremble + 0.1 * slow; out[K.abdR] += 0.05 * tremble - 0.1 * slow; out[K.headYaw] += 0.05 * tremble;
}

const AIR = {
  shock: key({ hop: 0.16, pelvis: 0, footL: [0.14, 0.1, 0.2], footR: [-0.12, 0.14, 0.5], arm: -2.7, abd: 0.6, elb: -0.35, headPitch: -0.3 }),
  struck: key({ pitch: -0.75, tuck: 1, pelvis: 0, footL: [0.5, 0.3, -0.4], footR: [0.42, 0.42, -0.6], arm: -1.5, abd: 0.35, elb: -0.05, lean: 0.75, headPitch: 0.7 }),
  star: key({ pitch: -1.5, tuck: 1, pelvis: 0, footL: [0.34, 0.12, 0], footR: [-0.34, 0.2, 0.3], arm: -2.4, abd: 1.25, elb: -0.1, headPitch: -0.2 }),
  ball1: key({ pitch: -2.6, tuck: 1, pelvis: 0, foot: [0.2, 0.36, 0.4], arm: -1.5, abd: 0.25, elb: -1.1, lean: 0.8, headPitch: 0.7 }),
  ball2: key({ pitch: -4.6, tuck: 1, pelvis: 0, foot: [0.2, 0.36, 0.4], arm: -1.7, abd: 0.3, elb: -1.0, lean: 0.8, headPitch: 0.7 }),
  roll: key({ pitch: -2 * PI - 0.55, pelvis: -0.44, footL: [0.44, 0.3, -0.8], footR: [0.4, 0.42, -0.9], arm: -1.9, abd: 0.9, elb: -0.5, headPitch: 0.3 }),
  rollSit: key({ pitch: -2 * PI - 0.12, pelvis: -0.45, foot: [0.46, 0, -0.25], arm: 0.55, abd: 0.42, elb: -0.1, lean: 0.1, headPitch: 0.15 }),
  slide: key({ pitch: -1.52, pelvis: -0.4, footL: [0.5, 0.18, -0.9], footR: [0.42, 0.34, -1.1], arm: -2.7, abd: 0.7, elb: -0.15, headPitch: 0.25 }),
};
const SIT = KEYS.sit;
/** 날아가는 세 가지. [초, 자세, 간 거리(0..1), 높이(m)] 맞은 순간이 0 */
const FLIGHTS = [
  [[0, "struck", 0.02, 0], [0.12, "struck", 0.26, 1.1], [0.27, "ball1", 0.52, 1.9], [0.43, "ball2", 0.74, 1.2], [0.56, "roll", 0.88, 0], [0.7, "rollSit", 0.97, 0.12], [0.84, "rollSit", 1, 0]],
  [[0, "struck", 0.02, 0], [0.14, "star", 0.3, 1.5], [0.32, "star", 0.6, 1.9], [0.5, "slide", 0.82, 0.05], [0.6, "slide", 0.9, 0.3], [0.7, "slide", 0.97, 0], [0.9, "sit", 1, 0]],
  [[0, "struck", 0.02, 0], [0.15, "struck", 0.32, 1.4], [0.33, "star", 0.62, 1.7], [0.5, "bump", 0.84, 0], [0.62, "bump", 0.92, 0.42], [0.75, "bump", 0.98, 0], [0.88, "sit", 1, 0]],
];
export const UP_AT = 1.62; // 맞은 뒤 이만큼 지나면 다시 서 있다
const here = { go: 0, up: 0, spin: 0 };
/** t = 맞은 뒤 초. 음수면 풍선이 날아오는 중(헉!). → 간 비율, 높이, 몸이 도는 각도 */
export function hitPose(out, kind, t, seed) {
  if (t < 0) { out.set(AIR.shock); out[K.armL] += 0.25 * sin(t * 50); out[K.armR] += 0.25 * cos(t * 50); here.go = here.up = here.spin = 0; return here; }
  const track = FLIGHTS[kind % 3]; let i = 0; while (i + 1 < track.length && t >= track[i + 1][0]) i++;
  const a = track[i], b = track[min(i + 1, track.length - 1)], u = b[0] > a[0] ? min(1, (t - a[0]) / (b[0] - a[0])) : 1;
  mixPose(out, AIR[a[1]] ?? KEYS[a[1]], AIR[b[1]] ?? KEYS[b[1]], u); here.go = a[2] + (b[2] - a[2]) * u;
  here.up = b[3] === 0 && a[3] > 0 ? a[3] * (1 - u * u) : a[3] + (b[3] - a[3]) * (1 - (1 - u) * (1 - u)); here.spin = kind % 3 === 1 ? 2 * PI * smooth(0, 0.6, t) : 0;
  if (t > 0.86) { // 어질어질 → 부르르 물 털기 → 벌떡
    const sit = min(1, (t - 0.86) / 0.12); mixPose(out, out, SIT, sit); if (kind % 3 === 0) out[K.pitch] = SIT[K.pitch]; // 한 바퀴 돌았으니 처음 각도로
    const shake = smooth(1.02, 1.1, t) * (1 - smooth(1.36, 1.44, t)), dizzy = 1 - smooth(1, 1.1, t);
    out[K.headYaw] += 0.75 * sin(t * 46) * shake + 0.3 * sin(t * 9) * dizzy; out[K.twist] += 0.4 * sin(t * 46 - 0.8) * shake; out[K.roll] += 0.16 * sin(t * 10) * dizzy; out[K.abdL] += 0.5 * shake; out[K.abdR] += 0.5 * shake; out[K.headPitch] += 0.2 * shake;
    const rise = smooth(1.36, UP_AT, t); if (rise > 0) { mixPose(out, out, KEYS.crouch, min(1, rise * 2)); if (rise > 0.5) mixPose(out, out, KEYS.stand, (rise - 0.5) * 2); }
  }
  return here;
}

/** 술래를 '탁!' 치는 순간. u 0..1 */
export function slapPose(out, u, seed) {
  relaxed(out, u, seed); const wind = smooth(0, 0.4, u), hit = smooth(0.4, 0.62, u);
  out[K.armR] = -2.9 * wind + 1.25 * hit; out[K.abdR] = 0.25; out[K.elbR] = -0.9 * wind * (1 - hit) - 0.05; out[K.twist] = -0.45 * wind + 0.8 * hit; out[K.armL] = 0.6 * wind; out[K.hop] = 0.42 * sin(min(1, u) * PI);
  out[K.footLy] = 0.18 * wind; out[K.footLz] = 0.2; out[K.lean] = 0.35 * hit; out[K.headPitch] = -0.25;
}
