// 캐릭터 도형: 몸(관절 번호가 붙은 한 덩어리), 머리 모양 10가지, 소품
import * as THREE from "../vendor/three.module.min.js";
import { Builder, lathe, limb, mat } from "./geo.js";
import { DIM } from "./pose.js";

// 관절 번호 (셰이더와 같은 순서)
export const BONE = {
  pelvis: 0, torso: 1, head: 2, armL: 3, foreL: 4, armR: 5, foreR: 6,
  thighL: 7, shinL: 8, footL: 9, thighR: 10, shinR: 11, footR: 12, eye: 13, tail: 14,
};
// 선수별 색 칸
export const SLOT = { skin: 0, shirt: 1, shorts: 2, shoes: 3, hair: 4, accent: 5, medal: 6, team: 7 };

const HY = DIM.headY, HR = DIM.headR;
const ball = (r, w, h) => new THREE.SphereGeometry(r, w, h);
const clamp01 = (t) => Math.min(1, Math.max(0, t));

/** 몸. detail 2: 가까이, 1: 멀리, 0: 그림자용 */
export function bodyGeometry(detail = 2) {
  const fine = detail === 2, face = detail > 0;
  const b = new Builder(), S = [4, 5, 6][detail], T = [6, 7, 11][detail];
  const flatZ = mat(0, 0, 0, 0, 0, 0, 1, 1, 0.8);
  // 머리
  b.add(ball(HR, [7, 10, 16][detail], [5, 7, 11][detail]), {
    bone: BONE.head, slot: SLOT.skin, m: mat(0, HY, 0, 0, 0, 0, 1, 0.95, 0.96),
    shade: (x, y) => 0.86 + 0.14 * clamp01((y - HY + 0.33) / 0.2),
  });
  // 윗도리: 아래로 살짝 퍼지는 체육복
  b.add(lathe([[0.001, 0.57], [0.2, 0.57], [0.222, 0.6], [0.215, 0.72], [0.205, 0.82], [0.165, 0.92], [0.075, 0.965], [0.07, 1.0]], T), {
    bone: BONE.torso, slot: SLOT.shirt, m: flatZ, shade: (x, y) => 0.8 + 0.2 * clamp01((0.98 - y) / 0.12),
  });
  if (detail === 1) b.add(new THREE.CylinderGeometry(0.236, 0.24, 0.05, T, 1, true), { bone: BONE.torso, slot: SLOT.accent, m: mat(0, 0.63, 0, 0, 0, 0, 1, 1, 0.8) });
  if (fine) {
    b.add(lathe([[0.213, 0.605], [0.2265, 0.61], [0.2255, 0.65], [0.212, 0.655]], T), { bone: BONE.torso, slot: SLOT.accent, m: flatZ });
    b.add(lathe([[0.1, 0.93], [0.105, 0.965], [0.07, 0.985]], 8), { bone: BONE.torso, slot: SLOT.accent, m: flatZ });
  }
  // 반바지
  b.add(lathe([[0.001, 0.47], [0.14, 0.48], [0.205, 0.55], [0.205, 0.63]], T), { bone: BONE.pelvis, slot: SLOT.shorts, m: flatZ });

  for (const s of [1, -1]) {
    const L = s > 0, X = s * DIM.shoulderX, SY = DIM.shoulderY;
    const arm = L ? BONE.armL : BONE.armR, fore = L ? BONE.foreL : BONE.foreR;
    const elbow = SY - DIM.upperArm, wrist = elbow - 0.15;
    b.add(limb(0.078, 0.082, SY, SY - 0.085, S, !fine), { bone: arm, slot: SLOT.shirt, m: mat(X, 0, 0) });
    if (face) b.add(limb(0.05, 0.05, SY - 0.1, elbow, S, !fine), { bone: arm, slot: SLOT.skin, m: mat(X, 0, 0) });
    b.add(limb(0.05, 0.044, elbow, wrist, S, !fine), { bone: fore, slot: SLOT.skin, m: mat(X, 0, 0) });
    if (face) b.add(ball(0.066, S, [0, 3, 5][detail]), { bone: fore, slot: SLOT.skin, m: mat(X, wrist - 0.03, 0.005) });

    const LX = s * DIM.hipX, knee = DIM.hipY - DIM.thigh, ankle = DIM.ankleY;
    const thigh = L ? BONE.thighL : BONE.thighR, shin = L ? BONE.shinL : BONE.shinR, foot = L ? BONE.footL : BONE.footR;
    if (!fine) b.add(new THREE.CylinderGeometry(0.09, 0.113, 0.24, S, 1, true), { bone: thigh, slot: SLOT.shorts, m: mat(LX, 0.53, 0) });
    else b.add(lathe([[0.001, 0.41], [0.108, 0.415], [0.113, 0.44], [0.1, 0.6], [0.07, 0.66], [0.001, 0.67]], S), { bone: thigh, slot: SLOT.shorts, m: mat(LX, 0, 0) });
    if (face) b.add(limb(0.066, 0.06, 0.48, knee, S, !fine), { bone: thigh, slot: SLOT.skin, m: mat(LX, 0, 0) });
    b.add(limb(0.06, 0.05, knee, ankle + 0.05, S, !fine), { bone: shin, slot: SLOT.skin, m: mat(LX, 0, 0) });
    b.add(ball(0.1, S + 1, [3, 4, 6][detail]), { bone: foot, slot: SLOT.shoes, m: mat(LX, 0.062, 0.045, 0, 0, 0, 0.82, 0.62, 1.42) });
    if (detail === 1) b.add(new THREE.CylinderGeometry(0.068, 0.066, 0.1, S, 1, true), { bone: shin, color: 0xffffff, m: mat(LX, ankle + 0.08, 0) });
    if (fine) {
      b.add(lathe([[0.056, ankle + 0.03], [0.061, ankle + 0.04], [0.063, ankle + 0.12], [0.05, ankle + 0.125]], S), { bone: shin, color: 0xffffff, m: mat(LX, 0, 0) });
      b.add(new THREE.CylinderGeometry(0.1, 0.1, 0.034, 10), { bone: foot, color: 0xfffaf0, m: mat(LX, 0.018, 0.045, 0, 0, 0, 0.84, 1, 1.46) });
      b.add(ball(0.062, 6, 5), { bone: BONE.head, slot: SLOT.skin, m: mat(s * (HR - 0.005), HY - 0.045, -0.01, 0, 0, 0, 0.6, 1, 0.8), shade: () => 0.92 });
    }
    if (face) { // 눈·볼
      b.add(ball(1, fine ? 8 : 5, fine ? 6 : 4), { bone: BONE.eye, color: 0x2a1d26, m: mat(s * 0.118, HY - 0.03, 0.303, 0, s * 0.36, 0, 0.04, 0.062, 0.018) });
      b.add(ball(1, fine ? 7 : 4, fine ? 4 : 3), { bone: BONE.head, color: 0xff9a8c, m: mat(s * 0.198, HY - 0.1, 0.248, 0, s * 0.66, 0, 0.046, 0.028, 0.012) });
    }
    if (fine) { // 눈빛·눈썹
      b.add(ball(1, 5, 4), { bone: BONE.eye, color: 0xffffff, m: mat(s * 0.118 + 0.013, HY - 0.004, 0.32, 0, 0, 0, 0.014, 0.018, 0.008) });
      b.add(ball(1, 6, 4), { bone: BONE.head, slot: SLOT.hair, m: mat(s * 0.122, HY + 0.072, 0.31, 0, s * 0.36, s * -0.12, 0.044, 0.011, 0.014) });
    }
  }
  if (face) { // 활짝 웃는 입
    b.add(new THREE.CircleGeometry(0.05, 9, Math.PI, Math.PI), { bone: BONE.head, color: 0x8c2a2f, m: mat(0, HY - 0.098, 0.322, 0.3, 0, 0, 1, 0.92, 1) });
    b.add(new THREE.CircleGeometry(0.026, 7, Math.PI, Math.PI), { bone: BONE.head, color: 0xff7f86, m: mat(0, HY - 0.122, 0.3205, 0.36, 0, 0, 1, 0.7, 1) });
  }
  return b.build(true);
}

let shellSeg = 16, shellRows = 6; // 머리카락 껍질의 기본 촘촘함. hairGeometry가 정한다
/**
 * 머리카락 껍질. low(z) → 이 방향에서 머리카락이 내려오는 높이(-1~1),
 * radius(y, az) → 머리 반지름 배수. 가장자리는 머리 안쪽으로 접어 넣는다.
 */
function shell(low, radius, seg = shellSeg, rows = shellRows) {
  const pos = [], idx = [];
  for (let j = 0; j <= rows + 1; j++) for (let i = 0; i <= seg; i++) {
    const az = (i / seg) * Math.PI * 2, end = Math.acos(low(Math.cos(az), az));
    const th = end * Math.min(1, j / rows), y = Math.cos(th);
    const z = Math.cos(az), temple = 0.075 * Math.exp(-(((z - 0.5) / 0.22) ** 2)) * (1 - Math.max(0, y)); // 관자놀이에서 살이 비치지 않게
    const r = HR * (j > rows ? 0.88 : radius(y, az) + 0.03 + temple);
    pos.push(Math.sin(th) * Math.sin(az) * r, y * r, Math.sin(th) * Math.cos(az) * r);
  }
  for (let j = 0; j <= rows; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, c = a + seg + 1;
    if (j > 0) idx.push(a, c, a + 1);
    idx.push(a + 1, c, c + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const ss = (a, b, t) => { t = clamp01((t - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 앞·옆·뒤 높이로 머리선 만들기 */
const line = (front, side, back, wave = 0) => (z, az) =>
  (z > 0 ? side + (front - side) * ss(0.12, 0.8, z) : side + (back - side) * ss(0, 0.6, -z)) + (z > 0.45 ? wave * Math.sin(az * 9 + 0.6) : 0);

const HAIR = { bone: BONE.head, slot: SLOT.hair };
const ACC = { bone: BONE.head, slot: SLOT.accent };
const headM = mat(0, HY, 0);
const gloss = (x, y) => 0.88 + 0.3 * ss(HY + 0.05, HY + 0.3, y) + 0.12 * Math.sin(y * 40) * ss(HY + 0.12, HY + 0.2, y);
const base = (b, low, r = () => 1.07) => b.add(shell(low, r), { ...HAIR, m: headM, shade: gloss });

const STYLES = [
  // 0 짧은 머리
  (b) => base(b, line(0.44, -0.12, -0.62, 0.09), (y, a) => 1.07 + 0.03 * Math.sin(a * 6) * (1 - y)),
  // 1 단발
  (b) => base(b, line(0.4, -0.62, -0.72, 0.03), (y) => 1.08 + 0.13 * ss(0.3, -0.6, y)),
  // 2 포니테일
  (b) => {
    base(b, line(0.5, -0.1, -0.5), () => 1.06);
    b.add(ball(0.06, 8, 5), { bone: BONE.tail, slot: SLOT.accent, m: mat(0, DIM.tailY, -0.345) });
    b.add(lathe([[0.001, -0.42], [0.05, -0.36], [0.1, -0.2], [0.09, -0.06], [0.03, 0.02]], 8), { bone: BONE.tail, slot: SLOT.hair, m: mat(0, DIM.tailY, -0.37, 0.5) });
  },
  // 3 양갈래
  (b) => {
    base(b, line(0.42, -0.2, -0.5, 0.05), () => 1.06);
    for (const s of [1, -1]) {
      b.add(ball(0.055, 7, 5), { bone: BONE.tail, slot: SLOT.accent, m: mat(s * 0.335, DIM.tailY - 0.02, -0.14) });
      b.add(lathe([[0.001, -0.32], [0.045, -0.27], [0.088, -0.14], [0.03, 0.01]], 7), { bone: BONE.tail, slot: SLOT.hair, m: mat(s * 0.36, DIM.tailY - 0.03, -0.16, 0.25, 0, s * 0.55) });
    }
  },
  // 4 똥머리
  (b) => {
    base(b, line(0.46, -0.05, -0.5), () => 1.06);
    b.add(ball(0.145, 10, 7), { ...HAIR, m: mat(0, HY + 0.44, -0.1), shade: () => 1.12 });
    b.add(new THREE.TorusGeometry(0.095, 0.03, 5, 10), { ...ACC, m: mat(0, HY + 0.345, -0.08, Math.PI / 2 - 0.2) });
  },
  // 5 뽀글머리
  (b) => b.add(shell(line(0.34, -0.3, -0.62), (y, a) => 1.26 + 0.1 * Math.sin(a * 6) * Math.sin(y * 8 + 1) * Math.sqrt(1 - y * y), 20, 7), { ...HAIR, m: headM, shade: (x, y, z) => 0.95 + 0.16 * Math.sin(x * 34) * Math.sin(y * 30 + z * 30) }),
  // 6 야구모자
  (b) => {
    base(b, line(0.3, -0.18, -0.55), () => 1.05);
    b.add(shell(line(0.36, 0.3, 0.16), () => 1.14), { ...ACC, m: headM });
    b.add(ball(1, 12, 4), { ...ACC, m: mat(0, HY + 0.13, 0.36, 0.16, 0, 0, 0.255, 0.03, 0.24), shade: () => 0.88 });
    b.add(ball(0.035, 6, 4), { ...ACC, m: mat(0, HY + 0.392, 0) });
  },
  // 7 삐죽머리
  (b) => {
    base(b, line(0.46, -0.08, -0.6, 0.1));
    for (const [x, z, h] of [[0, 0.16, 0.24], [0.15, 0.06, 0.22], [-0.15, 0.06, 0.22], [0.07, -0.1, 0.25], [-0.09, -0.08, 0.24], [0.17, -0.16, 0.2], [-0.17, -0.17, 0.2], [0, -0.26, 0.21]]) {
      const y = Math.sqrt(0.115 - x * x - z * z);
      b.add(new THREE.ConeGeometry(0.1, h, 5), { ...HAIR, m: mat(x * 1.2, HY + y + 0.05, z * 1.2, z * 2 + 0.25, 0, -x * 2.4), shade: gloss });
    }
  },
  // 8 긴 생머리
  (b) => {
    base(b, line(0.44, -0.45, -0.7, 0.03), (y) => 1.07 + 0.05 * ss(0, -0.6, y));
    b.add(lathe([[0.001, 0.74], [0.17, 0.77], [0.27, 0.92], [0.3, 1.1], [0.32, 1.3]], 10), { ...HAIR, m: mat(0, 0, -0.17, 0.06, 0, 0, 0.95, 1, 0.62), shade: (x, y) => 0.85 + 0.2 * ss(0.75, 1.2, y) });
  },
  // 9 벙거지 모자
  (b) => {
    base(b, line(0.3, -0.42, -0.62), (y) => 1.06 + 0.06 * ss(0.2, -0.6, y));
    b.add(lathe([[0.49, 0.05], [0.5, 0.075], [0.375, 0.17], [0.33, 0.33], [0.27, 0.395], [0.001, 0.41]], 14), { ...ACC, m: mat(0, HY, 0, -0.07) });
    b.add(lathe([[0.36, 0.1], [0.49, 0.05]], 14), { ...ACC, m: mat(0, HY, 0, -0.07), shade: () => 0.6 });
  },
];
export const HAIR_STYLES = STYLES.length;

export function hairGeometry(style, simple = false) {
  const b = new Builder();
  [shellSeg, shellRows] = simple ? [10, 4] : [16, 6];
  STYLES[style](b);
  return b.build(true);
}

/** 뒤로 묶은 운동회 머리띠. slot: 자기 색(accent) 또는 팀 색(team) */
export function bandGeometry(slot = SLOT.accent, simple = false) {
  const b = new Builder();
  b.add(lathe([[0.37, 0.085], [0.396, 0.09], [0.386, 0.155], [0.36, 0.16]], simple ? 10 : 16), { bone: BONE.head, slot, m: mat(0, HY, 0, -0.12) });
  for (const s of [1, -1]) {
    b.add(new THREE.BoxGeometry(0.055, 0.24, 0.015), { bone: BONE.tail, slot, m: mat(s * 0.05, HY + 0.03, -0.42, 0.45, 0, s * 0.3) });
  }
  return b.build(true);
}

export function glassesGeometry() {
  const b = new Builder();
  for (const s of [1, -1]) {
    b.add(new THREE.TorusGeometry(0.085, 0.012, 4, 12), { bone: BONE.head, color: 0x33262f, m: mat(s * 0.12, HY - 0.025, 0.33, 0, s * 0.3) });
  }
  b.add(new THREE.BoxGeometry(0.07, 0.016, 0.016), { bone: BONE.head, color: 0x33262f, m: mat(0, HY - 0.01, 0.35) });
  return b.build(true);
}

/** 앞뒤 번호표. uv는 한 칸 기준(0~1), 어느 번호인지는 셰이더가 고른다 */
export function bibGeometry() {
  const pos = [], nor = [], uv = [], idx = [];
  for (const s of [1, -1]) {
    const o = pos.length / 3;
    for (let i = 0; i <= 3; i++) for (const v of [0, 1]) {
      const a = (i / 3 - 0.5) * 1.3;
      pos.push(Math.sin(a) * 0.226 * s, 0.665 + v * 0.17, Math.cos(a) * 0.187 * s);
      nor.push(Math.sin(a) * s, 0, Math.cos(a) * s);
      uv.push(i / 3, v);
    }
    for (let i = 0; i < 3; i++) { const a = o + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry(), n = pos.length / 3;
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(new Array(n * 3).fill(1), 3));
  g.setAttribute("aBone", new THREE.Float32BufferAttribute(new Array(n).fill(BONE.torso), 1));
  g.setAttribute("aSlot", new THREE.Float32BufferAttribute(new Array(n).fill(-1), 1));
  g.setIndex(idx);
  return g;
}

/** 팀 조끼. 소매와 옷깃은 자기 옷 색이 그대로 보인다 */
export function vestGeometry() {
  const b = new Builder(), T = 11, m = mat(0, 0, 0, 0, 0, 0, 1, 1, 0.82);
  b.add(lathe([[0.224, 0.655], [0.238, 0.66], [0.232, 0.72], [0.224, 0.82], [0.188, 0.915], [0.1, 0.962]], T), { bone: BONE.torso, slot: SLOT.team, m, shade: (x, y) => 0.84 + 0.16 * clamp01((0.98 - y) / 0.12) });
  b.add(lathe([[0.2385, 0.715], [0.2395, 0.72], [0.2375, 0.755], [0.236, 0.76]], T), { bone: BONE.torso, color: 0xffffff, m });
  return b.build(true);
}

const HAND_Y = DIM.shoulderY - DIM.upperArm - 0.18; // 손 가운데 높이(팔을 내렸을 때)

/** 두 손에 든 응원 막대풍선 */
export function stickGeometry(simple = false) {
  const b = new Builder(), seg = simple ? 5 : 7;
  for (const s of [1, -1]) {
    const o = { bone: s > 0 ? BONE.foreL : BONE.foreR, m: mat(s * DIM.shoulderX, HAND_Y, 0.02, 0.5) };
    b.add(lathe([[0.001, -0.66], [0.05, -0.63], [0.068, -0.56], [0.068, -0.12], [0.045, -0.03], [0.03, 0.06], [0.001, 0.07]], seg), { ...o, slot: SLOT.team });
    b.add(lathe([[0.0705, -0.42], [0.0715, -0.41], [0.0715, -0.33], [0.0705, -0.32]], seg), { ...o, color: 0xffffff });
  }
  return b.build(true);
}

/** 심판의 청기·홍기: 왼손(화면 왼쪽)은 파랑, 오른손은 빨강 */
export function refereeGeometry() {
  const b = new Builder();
  for (const s of [1, -1]) {
    const bone = s > 0 ? BONE.foreL : BONE.foreR, X = s * DIM.shoulderX, color = s < 0 ? 0x2f7de1 : 0xe8413a;
    b.add(new THREE.CylinderGeometry(0.014, 0.014, 0.72, 5), { bone, color: 0xfffaf0, m: mat(X, HAND_Y - 0.3, 0.02) });
    b.add(new THREE.BoxGeometry(0.4, 0.28, 0.014), { bone, color, m: mat(X + s * 0.2, HAND_Y - 0.5, 0.02) });
  }
  // 목에 건 호루라기
  b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 8), { bone: BONE.torso, color: 0xffd21f, m: mat(0, 0.74, 0.2, 0, 0, Math.PI / 2) });
  b.add(new THREE.BoxGeometry(0.028, 0.024, 0.06), { bone: BONE.torso, color: 0xffd21f, m: mat(0, 0.755, 0.225) });
  for (const s of [1, -1]) b.add(new THREE.BoxGeometry(0.014, 0.2, 0.01), { bone: BONE.torso, color: 0x3f2f4f, m: mat(s * 0.045, 0.855, 0.178, -0.2, 0, s * -0.42) });
  return b.build(true);
}

/** 받아 온 확성기를 오른손에 쥐여 준다(팔을 들어 입에 대면 앞을 향한다) */
export function megaphoneGeometry(model) {
  const g = new THREE.BufferGeometry(), p = model.attributes.position, n = model.attributes.normal, c = model.attributes.color;
  const m = mat(-DIM.shoulderX, HAND_Y - 0.1, 0.1).multiply(mat(0, 0, 0, 2.7)).multiply(mat(0, -0.14, 0.06, 0, -Math.PI / 2 + Math.PI, 0, 0.86)), nm = new THREE.Matrix3().getNormalMatrix(m);
  const pos = [], nor = [], col = [], v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    pos.push(...v.fromBufferAttribute(p, i).applyMatrix4(m)); nor.push(...v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize());
    col.push(c.getX(i), c.getY(i), c.getZ(i));
  }
  const add = (k, list, size) => g.setAttribute(k, new THREE.Float32BufferAttribute(list, size));
  add("position", pos, 3); add("normal", nor, 3); add("color", col, 3);
  add("aBone", new Array(p.count).fill(BONE.foreR), 1); add("aSlot", new Array(p.count).fill(-1), 1);
  g.setIndex(model.index);
  return g;
}

/** 시상식 메달 */
export function medalGeometry() {
  const b = new Builder();
  for (const s of [1, -1]) b.add(new THREE.BoxGeometry(0.03, 0.2, 0.012), { bone: BONE.torso, color: 0xc8352b, m: mat(s * 0.045, 0.86, 0.185, -0.12, 0, s * -0.42) });
  b.add(new THREE.CylinderGeometry(0.075, 0.075, 0.025, 14), { bone: BONE.torso, slot: SLOT.medal, m: mat(0, 0.735, 0.215, Math.PI / 2) });
  return b.build(true);
}

/** 1등 왕관 (가운데 바닥 기준) */
export function crownGeometry() {
  const b = new Builder(), n = 5;
  b.add(lathe([[0.2, 0], [0.215, 0.02], [0.215, 0.09], [0.2, 0.1], [0.185, 0.05]], 15), { color: 0xffc21a });
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, x = Math.sin(a) * 0.2, z = Math.cos(a) * 0.2;
    b.add(new THREE.ConeGeometry(0.085, 0.2, 4), { color: 0xffc21a, m: mat(x, 0.17, z, 0, a, 0, 1, 1, 0.45) });
    b.add(ball(0.035, 6, 5), { color: 0xffe98a, m: mat(x, 0.28, z) });
    b.add(ball(0.028, 5, 4), { color: i % 2 ? 0xe8413a : 0x2f7de1, m: mat(x * 1.08, 0.055, z * 1.08) });
  }
  return b.build();
}
