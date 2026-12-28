// 관절 각도 계산. 발이 땅에서 미끄러지지 않도록 발 위치를 먼저 정하고 무릎·엉덩이를 거꾸로 푼다.

// 캐릭터 관절 치수(m, 크기 1 기준). characters.js의 도형과 셰이더가 같은 값을 쓴다.
export const DIM = {
  hipX: 0.1, hipY: 0.62, thigh: 0.28, shin: 0.26, ankleY: 0.08,
  waistY: 0.6, neckY: 0.97, headY: 1.29, headR: 0.34,
  shoulderX: 0.215, shoulderY: 0.87, upperArm: 0.17,
  tailY: 1.42, tailZ: -0.3,
};

// 자세 한 벌에 들어가는 값
export const K = {
  pelvis: 0, footLz: 1, footLy: 2, footLp: 3, footRz: 4, footRy: 5, footRp: 6,
  lean: 7, twist: 8, roll: 9, armL: 10, abdL: 11, elbL: 12, armR: 13, abdR: 14, elbR: 15,
  headYaw: 16, headPitch: 17, hop: 18, tail: 19,
  // 넘어지기·줄다리기용. 달리기 자세에서는 모두 0
  pitch: 20, tilt: 21, // 엉덩이를 축으로 온몸 기울기: +면 앞으로 / 옆으로 (라디안)
  stretch: 22, // 팔이 늘어나는 비율(0 = 그대로)
  tuck: 23, // 1이면 다리를 땅이 아니라 몸에 붙여 접는다(구르기)
};
export const POSE_N = 24;

const { sin, cos, acos, atan2, sqrt, min, max, exp, PI } = Math;
const TAU = PI * 2;
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const smooth = (a, b, t) => { t = clamp01((t - a) / (b - a)); return t * t * (3 - 2 * t); };

const SWEEP = 0.66; // 한 걸음에서 발이 땅에 붙어 뒤로 가는 거리

/** 속도에 맞는 보폭 정보. 발이 땅에 붙은 동안 몸이 간 거리 = 발이 뒤로 간 거리 */
const duty = (v) => 0.58 - 0.34 * smooth(0.8, 8.5, v);
const sweepScale = (v) => 0.38 + 0.62 * smooth(0, 4.5, v);
/** 초당 걸음 주기(좌우 한 번씩 = 1) */
export const cadence = (v, scale) => (v * duty(v)) / (SWEEP * sweepScale(v) * scale);

function runFoot(out, k, phase, v) {
  const p = phase - Math.floor(phase);
  const d = duty(v), a = sweepScale(v), front = 0.28 * a, back = -0.38 * a;
  if (p < d) { // 땅을 딛는 구간: 일정한 속도로 뒤로
    const u = p / d, toe = smooth(0.45, 1, u);
    out[k] = front + (back - front) * u;
    out[k + 1] = 0.1 * toe * a;
    out[k + 2] = 0.65 * toe * a - 0.18 * (1 - smooth(0, 0.18, u)) * a;
  } else { // 공중으로 발을 차올려 앞으로
    const s = (p - d) / (1 - d), kick = smooth(1, 7, v);
    const e = 0.5 - 0.5 * cos(PI * s);
    out[k] = back + (front - back) * e - 0.07 * a * sin(TAU * s);
    out[k + 1] = 0.1 * a * (1 - s) + (0.12 + 0.24 * kick) * sin(PI * s ** 0.8);
    out[k + 2] = (0.65 * a + 0.5 * kick * sin(PI * s)) * (1 - s) ** 1.2 - 0.18 * a * s;
  }
}

/** 달리기 한 순간. phase는 걸음 주기, style은 looks.js의 runStyle */
export function runPose(out, phase, v, style, seed) {
  runFoot(out, K.footLz, phase, v);
  runFoot(out, K.footRz, phase + 0.5, v);
  const power = smooth(0.5, 7, v), a = sweepScale(v), d = duty(v);
  const c = cos(TAU * phase), bounce = -cos(2 * TAU * (phase - d / 2));
  out[K.pelvis] = -0.06 * a + 0.045 * a * bounce;
  out[K.lean] = 0.08 + 0.24 * power;
  out[K.twist] = 0.3 * a * c;
  out[K.roll] = 0.05 * a * sin(TAU * phase);
  const swing = (0.5 + 0.65 * power) * a;
  if (style === 1) {
    out[K.armL] = out[K.armR] = 1.25 + 0.08 * c; out[K.abdL] = out[K.abdR] = 0.35;
    out[K.elbL] = out[K.elbR] = -0.12;
    out[K.lean] += 0.18;
  } else if (style === 2) {
    out[K.armL] = -2.75 + 0.25 * c; out[K.armR] = -2.75 - 0.25 * c;
    out[K.abdL] = 0.3 + 0.12 * bounce; out[K.abdR] = 0.3 + 0.12 * bounce;
    out[K.elbL] = -0.35 - 0.3 * c; out[K.elbR] = -0.35 + 0.3 * c;
  } else {
    out[K.armL] = swing * c - 0.12; out[K.armR] = -swing * c - 0.12;
    out[K.abdL] = out[K.abdR] = 0.2;
    const bend = -1.0 - 0.7 * power;
    out[K.elbL] = bend + 0.3 * c; out[K.elbR] = bend - 0.3 * c;
  }
  out[K.headYaw] = -out[K.twist] * 0.85 + 0.05 * sin(phase * 0.7 + seed);
  out[K.headPitch] = -out[K.lean] * 0.75 + 0.03 * bounce;
  out[K.hop] = out[K.pitch] = out[K.tilt] = out[K.stretch] = out[K.tuck] = 0;
  out[K.tail] = 0.35 * power + 0.35 * a * bounce;
}

export function relaxed(out, t, seed) {
  out.fill(0);
  const b = sin(t * 2.1 + seed);
  out[K.pelvis] = -0.012 + 0.006 * b;
  out[K.lean] = 0.02 + 0.015 * b;
  out[K.abdL] = out[K.abdR] = 0.16 + 0.02 * b;
  out[K.elbL] = out[K.elbR] = -0.25;
  out[K.footLz] = 0.02; out[K.footRz] = -0.02;
  out[K.headYaw] = 0.55 * sin(t * 0.55 + seed * 3) * smooth(-0.2, 0.7, sin(t * 0.37 + seed));
  out[K.headPitch] = -0.05 + 0.04 * sin(t * 0.8 + seed);
}

/** 대기실: 숨쉬기 + 가끔 스트레칭·제자리 뛰기·손 흔들기 */
export function idlePose(out, t, seed) {
  relaxed(out, t, seed);
  const period = 5.5, clock = t / period + seed * 7.13, turn = Math.floor(clock), u = clock - turn;
  const w = smooth(0.08, 0.2, u) * (1 - smooth(0.8, 0.94, u));
  const kind = Math.floor(((turn * 0.618 + seed * 3.7) % 1 + 1) % 1 * 8);
  if (kind === 0) { // 기지개 + 옆구리 늘리기
    const s = sin(t * 2.2 + seed);
    out[K.armL] = out[K.armR] = -3.0 * w; out[K.elbL] = out[K.elbR] = -0.25 * (1 + w);
    out[K.roll] = 0.28 * s * w;
  } else if (kind === 1) { // 제자리 콩콩
    const h = Math.abs(sin(t * 6));
    out[K.hop] = 0.17 * h * w; out[K.pelvis] -= 0.09 * (1 - h) * w;
    out[K.armL] = out[K.armR] = (-0.4 + 0.5 * h) * w; out[K.elbL] = out[K.elbR] = -0.25 - 1.1 * w;
  } else if (kind === 2) { // 손 흔들기
    out[K.armR] = -2.7 * w; out[K.abdR] = 0.16 + 0.25 * w;
    out[K.elbR] = -0.25 - 0.4 * w * (1 + sin(t * 9)); out[K.roll] = -0.07 * w;
  } else if (kind === 3) { // 무릎 굽혀 풀기
    const h = 0.5 - 0.5 * cos(t * 3.4);
    out[K.pelvis] -= 0.17 * h * w; out[K.lean] += 0.3 * h * w;
    out[K.armL] = out[K.armR] = -1.1 * h * w;
  } else if (kind === 4) { // 다리 들어 풀기
    const s = sin(t * 4.2);
    out[K.footLy] = max(0, s) * 0.28 * w; out[K.footLz] += max(0, s) * 0.16 * w;
    out[K.footRy] = max(0, -s) * 0.28 * w; out[K.footRz] += max(0, -s) * 0.16 * w;
    out[K.armL] = 0.8 * s * w; out[K.armR] = -0.8 * s * w; out[K.elbL] = out[K.elbR] = -0.25 - 1.1 * w;
  }
}

/** 출발 직전 준비 자세 */
export function readyPose(out, t, seed) {
  relaxed(out, t, seed);
  const b = sin(t * 3 + seed);
  out[K.pelvis] = -0.13 + 0.012 * b; out[K.lean] = 0.5 + 0.02 * b;
  out[K.footLz] = 0.2; out[K.footRz] = -0.24; out[K.footRy] = 0.06; out[K.footRp] = 0.5;
  out[K.armL] = 0.75; out[K.armR] = -0.85; out[K.elbL] = -1.3; out[K.elbR] = -1.5;
  out[K.abdL] = out[K.abdR] = 0.18;
  out[K.headYaw] = 0; out[K.headPitch] = -0.42; out[K.twist] = 0.18;
}

/** 완주·응원: 만세 점프, 박수, 손 흔들기를 사람마다 다르게 */
export function cheerPose(out, t, seed, energy) {
  relaxed(out, t, seed);
  const kind = Math.floor((seed * 5.3) % 1 * 3), h = Math.abs(sin(t * 4.4 + seed * 9));
  if (kind === 0 || energy > 1) {
    out[K.hop] = 0.3 * h * energy; out[K.pelvis] = -0.1 * (1 - h);
    out[K.armL] = out[K.armR] = -2.85; out[K.abdL] = out[K.abdR] = 0.22 + 0.16 * h;
    out[K.elbL] = out[K.elbR] = -0.3 - 0.35 * (1 - h);
    out[K.footLz] = -0.05 * h; out[K.footRz] = 0.05 * h; out[K.footLp] = out[K.footRp] = 0.55 * smooth(0.25, 0.8, h);
  } else if (kind === 1) { // 박수
    const c = 0.5 + 0.5 * sin(t * 13 + seed);
    out[K.armL] = out[K.armR] = -1.35; out[K.elbL] = out[K.elbR] = -0.55;
    out[K.abdL] = out[K.abdR] = -0.28 + 0.38 * c; out[K.pelvis] = -0.03 * h;
  } else { // 크게 손 흔들기
    const s = sin(t * 7 + seed);
    out[K.armR] = -2.8; out[K.abdR] = 0.25 + 0.3 * s; out[K.elbR] = -0.2;
    out[K.armL] = -0.3; out[K.elbL] = -1.2; out[K.roll] = 0.07 * s; out[K.pelvis] = -0.03 * h;
  }
  out[K.headPitch] = -0.14; out[K.tail] = 0.3 * h;
}

/** a를 b 쪽으로 부드럽게 옮긴다 */
export function approach(a, b, rate, dt) {
  const k = 1 - exp(-rate * dt);
  for (let i = 0; i < POSE_N; i++) a[i] += (b[i] - a[i]) * k;
}

export function mixPose(out, a, b, w) {
  for (let i = 0; i < POSE_N; i++) out[i] = a[i] + (b[i] - a[i]) * w;
}

const L1 = DIM.thigh, L2 = DIM.shin, REACH = L1 + L2 - 0.004;

/** 발 목표 위치 → 엉덩이·무릎·발목 각도. tilt만큼 몸이 기울어도 발은 땅 기준 그대로 */
function solveLeg(data, o, pelvis, z, y, pitch, tilt) {
  const dy = DIM.hipY + pelvis - (DIM.ankleY + y);
  const d = min(REACH, max(0.12, sqrt(z * z + dy * dy)));
  const knee = PI - acos((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2));
  const hip = -(atan2(z, dy) + acos(min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  data[o] = hip - tilt; data[o + 1] = knee; data[o + 2] = pitch - hip - knee;
}

/** 자세를 셰이더용 칸(pose 텍스처 한 줄, o부터 32칸)에 적는다. 0~6칸과 24칸은 characters.js 몫 */
export function writePose(data, o, p) {
  const tilt = p[K.pitch] * (1 - p[K.tuck]);
  solveLeg(data, o + 8, p[K.pelvis], p[K.footLz], p[K.footLy], p[K.footLp], tilt);
  data[o + 11] = p[K.lean];
  solveLeg(data, o + 12, p[K.pelvis], p[K.footRz], p[K.footRy], p[K.footRp], tilt);
  data[o + 15] = p[K.twist];
  data[o + 16] = p[K.armL]; data[o + 17] = p[K.abdL]; data[o + 18] = p[K.elbL]; data[o + 19] = p[K.headYaw];
  data[o + 20] = p[K.armR]; data[o + 21] = p[K.abdR]; data[o + 22] = p[K.elbR]; data[o + 23] = p[K.headPitch];
  data[o + 7] = p[K.stretch]; data[o + 25] = p[K.pitch]; data[o + 26] = p[K.tilt];
  data[o + 28] = p[K.pelvis]; data[o + 29] = p[K.tail]; data[o + 30] = p[K.roll]; data[o + 31] = p[K.hop];
}

const HAND = DIM.upperArm + 0.01; // 팔꿈치에서 손 가운데까지

/**
 * 손을 (x, y, z)에 정확히 갖다 댄다. 좌표는 발밑을 원점으로 한 캐릭터 기준(크기 1, 앞 = +z).
 * side 1 = 왼손, -1 = 오른손. w(0~1)만큼만 섞는다. writePose 다음에 부른다. → 손이 못 미친 거리
 */
export function reachHand(data, o, p, side, x, y, z, w) {
  // 셰이더가 몸통에 하는 회전을 거꾸로 돌려, 몸통이 똑바로 선 좌표로 옮긴다
  let c, s, a;
  y -= DIM.hipY + p[K.pelvis];
  c = cos(p[K.pitch]); s = sin(p[K.pitch]); a = y * c + z * s; z = z * c - y * s; y = a;
  c = cos(p[K.tilt]); s = sin(p[K.tilt]); a = x * c + y * s; y = y * c - x * s; x = a;
  y += DIM.hipY - DIM.waistY;
  c = cos(p[K.lean]); s = sin(p[K.lean]); a = y * c + z * s; z = z * c - y * s; y = a;
  c = cos(p[K.twist]); s = sin(p[K.twist]); a = x * c - z * s; z = z * c + x * s; x = a;
  c = cos(p[K.roll]); s = sin(p[K.roll]); a = x * c + y * s; y = y * c - x * s; x = a;
  x -= side * DIM.shoulderX; y -= DIM.shoulderY - DIM.waistY;

  const k = 1 + p[K.stretch], U = DIM.upperArm * k, F = HAND * k;
  const far = sqrt(x * x + y * y + z * z), d = min((U + F) * 0.998, max(0.05, far)), fit = d / max(far, 1e-4);
  x *= fit; y *= fit; z *= fit;
  const elbow = -acos(max(-1, min(1, (d * d - U * U - F * F) / (2 * U * F))));
  const down = U + F * cos(elbow), front = -F * sin(elbow);
  const spread = Math.asin(max(-1, min(1, x / down))), low = -down * cos(spread);
  let swing = atan2(z, y) - atan2(front, low);
  if (swing > PI * 0.7) swing -= TAU; else if (swing < -PI * 1.3) swing += TAU;
  const q = o + (side > 0 ? 16 : 20);
  data[q] += (swing - data[q]) * w; data[q + 1] += (side * spread - data[q + 1]) * w; data[q + 2] += (elbow - data[q + 2]) * w;
  return far - d;
}
