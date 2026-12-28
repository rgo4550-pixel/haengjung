// 선수 전원 그리기와 움직임.
// 관절 각도는 작은 텍스처 한 장에 적고, 관절 회전은 GPU가 한다 → 95명이어도 그리기 호출 십여 번.
import * as THREE from "../vendor/three.module.min.js";
import { MAX_PLAYERS, TRACK_M } from "../config.js";
import { canvasTexture, FONT } from "./geo.js";
import { lookOf } from "./looks.js";
import * as M from "./models.js";
import { DIM, POSE_N, approach, cadence, cheerPose, idlePose, mixPose, readyPose, runPose, smooth, writePose } from "./pose.js";
import { KEYS, crowdPose, losePose } from "./tug-poses.js";
import { PODIUM } from "./world.js";

const N = MAX_PLAYERS + 1, COLS = 8, STRIDE = COLS * 4;
export const REFEREE = MAX_PLAYERS; // 줄다리기 심판이 쓰는 자리(참가자는 0~94)
export const KIT = { team: 1, stick: 2, megaphone: 4, referee: 8 }; // 덧입는 것
export const CHAR_SCALE = 1.22; // 화면에서 잘 보이게 조금 키움
const HALF_LANE = 7.1; // 좌우로 갈 수 있는 한계
const ME_SLOT_X = TRACK_M + 9;
const { sin, cos, abs, min, max, exp, sqrt, PI } = Math;

const tint = new THREE.Color();
const f = (n) => n.toFixed(4);
/** 관절 회전 셰이더. uPose 한 줄 = 선수 한 명 */
export const POSE_GLSL = /* glsl */ `
uniform highp sampler2D uPose;
attribute float aIdx; attribute float aBone;
vec4 poseAt(int k){ return texelFetch(uPose, ivec2(k, int(aIdx + .5)), 0); }
void rx(inout vec3 p, inout vec3 n, float y, float z, float a){
  float s = sin(a), c = cos(a); p.yz -= vec2(y, z);
  p.yz = vec2(p.y*c - p.z*s, p.y*s + p.z*c) + vec2(y, z); n.yz = vec2(n.y*c - n.z*s, n.y*s + n.z*c);
}
void ry(inout vec3 p, inout vec3 n, float a){
  float s = sin(a), c = cos(a);
  p.xz = vec2(p.x*c + p.z*s, p.z*c - p.x*s); n.xz = vec2(n.x*c + n.z*s, n.z*c - n.x*s);
}
void rz(inout vec3 p, inout vec3 n, float x, float y, float a){
  float s = sin(a), c = cos(a); p.xy -= vec2(x, y);
  p.xy = vec2(p.x*c - p.y*s, p.x*s + p.y*c) + vec2(x, y); n.xy = vec2(n.x*c - n.y*s, n.x*s + n.y*c);
}
void poseVertex(inout vec3 p, inout vec3 n){
  vec4 root = poseAt(0), misc = poseAt(1), body = poseAt(7);
  int b = int(aBone + .5);
  if (b >= 7 && b <= 12) {
    vec4 leg = poseAt(b >= 10 ? 3 : 2); int k = b >= 10 ? b - 10 : b - 7;
    if (k == 2) rx(p, n, ${f(DIM.ankleY)}, 0., leg.z);
    if (k >= 1) rx(p, n, ${f(DIM.hipY - DIM.thigh)}, 0., leg.y);
    rx(p, n, ${f(DIM.hipY)}, 0., leg.x);
  } else if (b != 0) {
    if (b >= 3 && b <= 6) {
      bool r = b >= 5; vec4 arm = poseAt(r ? 5 : 4); float sd = r ? -1. : 1., longer = 1. + misc.w;
      p.y = ${f(DIM.shoulderY)} + (p.y - ${f(DIM.shoulderY)}) * longer;
      if (b == 4 || b == 6) rx(p, n, ${f(DIM.shoulderY)} - ${f(DIM.upperArm)} * longer, 0., arm.z);
      rz(p, n, sd * ${f(DIM.shoulderX)}, ${f(DIM.shoulderY)}, sd * arm.y);
      rx(p, n, ${f(DIM.shoulderY)}, 0., arm.x);
    } else if (b != 1) {
      if (b == 13) p.y = mix(p.y, ${f(DIM.headY - 0.035)}, misc.z * .92);
      if (b == 14) rx(p, n, ${f(DIM.tailY)}, ${f(DIM.tailZ)}, body.y);
      rx(p, n, ${f(DIM.neckY)}, 0., poseAt(5).w);
      ry(p, n, poseAt(4).w);
    }
    rz(p, n, 0., ${f(DIM.waistY)}, body.z);
    ry(p, n, poseAt(3).w);
    rx(p, n, ${f(DIM.waistY)}, 0., poseAt(2).w);
  }
  vec4 whole = poseAt(6);
  rz(p, n, 0., ${f(DIM.hipY)}, whole.z);
  rx(p, n, ${f(DIM.hipY)}, 0., whole.y);
  p.y += body.x;
  p *= misc.x * vec3(2. - misc.y, misc.y, 2. - misc.y);
  p.y += body.w * misc.x;
  ry(p, n, root.w);
  p += root.xyz;
}`;

/** 선수용 재질: 관절 회전 + 선수별 색 + 가장자리 빛 */
function rigMaterial(uniforms, { map = null, bib = false } = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, map });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nuniform highp sampler2D uLook; attribute float aSlot;\n${POSE_GLSL}`)
      .replace("#include <uv_vertex>", bib
        ? "#include <uv_vertex>\nvMapUv = (vec2(mod(aIdx, 10.), 9. - floor(aIdx / 10. + .001)) + uv) / 10.;" : "#include <uv_vertex>")
      .replace("#include <color_vertex>", "#include <color_vertex>\nif (aSlot > -.5) vColor.rgb *= texelFetch(uLook, ivec2(int(aSlot + .5), int(aIdx + .5)), 0).rgb;")
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = normal, posed = position;\nposeVertex(posed, objectNormal);")
      .replace("#include <begin_vertex>", "vec3 transformed = posed;");
    s.fragmentShader = s.fragmentShader.replace("#include <emissivemap_fragment>",
      "float rim = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 2.6);\ntotalEmissiveRadiance += (diffuseColor.rgb * .75 + .12) * rim * .55;");
  };
  m.customProgramCacheKey = () => (bib ? "rig-bib" : "rig");
  return m;
}

/** 햇빛 방향으로 눕힌 그림자. 스텐실로 겹쳐도 한 번만 어두워진다 */
function shadowMaterial(uniforms, sun) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uSun: { value: sun } },
    vertexShader: `${POSE_GLSL}\nuniform vec3 uSun; varying float vFade;
void main(){ vec3 p = position, n = normal; poseVertex(p, n);
  float h = max(p.y, 0.); p.xz -= uSun.xz / uSun.y * h; p.y = .035;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); vFade = 1. - smoothstep(45., 90., gl_Position.w); }`,
    fragmentShader: "varying float vFade; void main(){ gl_FragColor = vec4(.16, .06, .16, .34 * vFade); }",
    transparent: true, depthWrite: false,
    stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp,
  });
}

function instanced(geometry, capacity = N) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = geometry.index;
  for (const k in geometry.attributes) g.setAttribute(k, geometry.attributes[k]);
  g.setAttribute("aIdx", new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1));
  g.instanceCount = 0;
  return g;
}

export class Characters {
  constructor(scene, sun) {
    this.data = new Float32Array(N * STRIDE);
    this.poseTex = new THREE.DataTexture(this.data, COLS, N, THREE.RGBAFormat, THREE.FloatType);
    this.lookData = new Float32Array(N * STRIDE);
    this.lookTex = new THREE.DataTexture(this.lookData, COLS, N, THREE.RGBAFormat, THREE.FloatType);
    this.uniforms = { uPose: { value: this.poseTex }, uLook: { value: this.lookTex } };

    this.looks = Array.from({ length: N }, (_, i) => lookOf(i));
    Object.assign(this.looks[REFEREE], { shirt: "#fffaf0", shorts: "#26304d", accent: "#3f2f4f", style: 6, glasses: false, size: 1.06, seed: 3.1 });
    const c = new THREE.Color();
    this.looks.forEach((l, i) => [l.skin, l.shirt, l.shorts, l.shoes, l.hair, l.accent].forEach((hex, k) =>
      c.set(hex).toArray(this.lookData, i * STRIDE + k * 4)));
    this.lookTex.needsUpdate = true;

    this.group = new THREE.Group(); scene.add(this.group);
    const mat = rigMaterial(this.uniforms);
    const mesh = (geo, material, order = 0) => {
      const m = new THREE.Mesh(instanced(geo), material);
      m.frustumCulled = false; m.renderOrder = order; this.group.add(m); return m;
    };
    this.near = mesh(M.bodyGeometry(2), mat); // 가까운 사람은 자세한 몸, 먼 사람은 간단한 몸
    this.far = mesh(M.bodyGeometry(1), mat);
    this.hair = Array.from({ length: M.HAIR_STYLES }, (_, s) => mesh(M.hairGeometry(s), mat));
    this.band = mesh(M.bandGeometry(), mat);
    this.glasses = mesh(M.glassesGeometry(), mat);
    this.bibTex = canvasTexture(1024, 1024, drawBibs);
    this.bib = mesh(M.bibGeometry(), rigMaterial(this.uniforms, { map: this.bibTex, bib: true }));
    this.shadow = mesh(M.bodyGeometry(0), shadowMaterial(this.uniforms, sun), 6);
    this.blob = mesh(blobGeometry(), blobMaterial(this.uniforms), 5);
    this.medal = mesh(M.medalGeometry(), mat);
    // 줄다리기에서만 입는 것 (kit에 표시된 사람만)
    this.kit = new Uint8Array(N);
    this.vest = mesh(M.vestGeometry(), mat);
    this.teamBand = mesh(M.bandGeometry(M.SLOT.team), mat);
    this.stick = mesh(M.stickGeometry(), mat);
    this.referee = mesh(M.refereeGeometry(), mat);
    this.addMegaphone = (model) => { this.megaphone = mesh(M.megaphoneGeometry(model), mat); this.stale = true; };
    this.medal.visible = false;
    // 가장 낮은 화질에서 바꿔 쓰는 간단한 도형. 처음 필요할 때 한 번만 만든다
    this.simple = false;
    this.swaps = [
      ...this.hair.map((m, s) => [m, () => M.hairGeometry(s, true)]),
      [this.band, () => M.bandGeometry(M.SLOT.accent, true)], [this.teamBand, () => M.bandGeometry(M.SLOT.team, true)],
      [this.stick, () => M.stickGeometry(true)],
    ].map(([m, make]) => ({ mesh: m, full: m.geometry, simple: null, make }));

    this.present = []; // 지금 그리는 idx 목록
    this.myIdx = -1;
    this.pz = new Float32Array(N).fill(-1); // 화면상 전진 거리
    this.lat = new Float32Array(N); this.latV = new Float32Array(N); // 좌우 위치·속도
    this.home = new Float32Array(N); this.stagger = new Float32Array(N); // 기본 자리
    this.speed = new Float32Array(N); this.phase = new Float32Array(N);
    this.yaw = new Float32Array(N).fill(PI);
    this.order = new Int16Array(N).fill(-1); // 완주 순서
    this.finished = 0;
    this.arrived = new Uint8Array(N); this.arrivedAt = new Float32Array(N);
    this.pose = Array.from({ length: N }, () => new Float32Array(POSE_N));
    this.tmpA = new Float32Array(POSE_N); this.tmpB = new Float32Array(POSE_N);
    this.looks.forEach((l, i) => { this.phase[i] = l.seed % 1; idlePose(this.pose[i], 0, l.seed); });
    this.podiumAt = new Float32Array(3).fill(-1); // 시상대에 올라온 시각
    this.podiumIdx = [-1, -1, -1];
    this.tagX = new Float32Array(N); this.tagY = new Float32Array(N); // 이름표 화면 좌표
    this.here = new Uint8Array(N); this.level = new Uint8Array(N); this.cast = new Uint8Array(N); this.crowd = 1; this.stale = true;
    this.time = 0;
  }

  has(idx) { return this.here[idx] === 1; }

  setPresent(list) {
    this.present = list; this.here.fill(0); this.level.fill(0); this.stale = true;
    for (const i of list) this.here[i] = 1;
  }

  /**
   * 카메라에서 본 거리로 0=안 보임, 1=멀리, 2=가까이를 정하고, 달라졌을 때만 그릴 목록을 다시 적는다.
   * lod: near(m)보다 가까우면 자세한 몸(최대 cap명, 넘치면 거리를 줄인다), shade(m)보다 멀면 납작한 그림자만.
   */
  sortByView(camera, lod) {
    if (typeof lod === "number") lod = { near: lod, cap: N, shade: lod }; // tools/render-art용
    const D = this.data, L = this.present, m = camera.matrixWorldInverse.elements, tan = camera.projectionMatrix.elements;
    let changed = this.stale, close = 0;
    const nearDist = lod.near * this.crowd;
    for (const i of L) {
      const o = i * STRIDE, x = D[o], y = D[o + 1] + 1, z = D[o + 2];
      const vx = m[0] * x + m[4] * y + m[8] * z + m[12], depth = -(m[2] * x + m[6] * y + m[10] * z + m[14]);
      const seen = depth > -1.5 && abs(vx) < max(0, depth) / tan[0] + 2.6;
      const mine = i === this.myIdx && lod.near > 0;
      const now = !seen ? 0 : mine || depth < nearDist + (this.level[i] === 2 ? 1.2 : 0) ? 2 : 1;
      const cast = seen && depth < lod.shade + (this.cast[i] ? 1.5 : 0) ? 1 : 0;
      if (now === 2) close++;
      if (now !== this.level[i] || cast !== this.cast[i]) { this.level[i] = now; this.cast[i] = cast; changed = true; }
    }
    this.crowd = close > lod.cap ? this.crowd * 0.9 : min(1, close < lod.cap - 3 ? this.crowd * 1.02 : this.crowd);
    if (!changed) return;
    this.stale = false;
    const { kit, looks } = this, all = () => true, wears = (bit) => (i) => kit[i] & bit;
    this.fill(this.near, (i) => this.level[i] === 2); this.fill(this.far, (i) => this.level[i] === 1);
    this.fill(this.bib, (i) => !(kit[i] & (KIT.team | KIT.referee))); this.fill(this.blob, all); this.fill(this.shadow, (i) => this.cast[i]);
    this.shadow.visible &&= this.shadowOn;
    for (let s = 0; s < this.hair.length; s++) this.fill(this.hair[s], (i) => this.looks[i].style === s);
    this.fill(this.band, (i) => looks[i].band && !(kit[i] & KIT.team));
    this.fill(this.vest, wears(KIT.team)); this.fill(this.teamBand, (i) => kit[i] & KIT.team && looks[i].style !== 6 && looks[i].style !== 9);
    this.fill(this.stick, wears(KIT.stick)); this.fill(this.referee, wears(KIT.referee));
    if (this.megaphone) this.fill(this.megaphone, wears(KIT.megaphone));
    this.fill(this.glasses, (i) => this.looks[i].glasses && this.level[i] === 2);
  }

  fill(mesh, pick) {
    const a = mesh.geometry.attributes.aIdx; let n = 0;
    for (const i of this.present) if (this.level[i] > 0 && pick(i)) a.array[n++] = i;
    mesh.geometry.instanceCount = n; mesh.visible = n > 0; a.needsUpdate = n > 0;
  }

  setQuality(q) {
    this.shadowOn = q > 0;
    if (this.simple !== (q === 0)) {
      this.simple = q === 0;
      for (const w of this.swaps) w.mesh.geometry = this.simple ? (w.simple ??= instanced(w.make())) : w.full;
    }
    this.stale = true;
    this.blob.material.uniforms.uAlpha.value = q > 0 ? 0.3 : 0.5;
  }

  /** 출발선 자리 배치: 가운데부터 채우고, 나는 앞에서 둘째 줄 가운데에 선다 */
  layout(list, myIdx) {
    this.myIdx = myIdx;
    const n = list.length, per = min(10, max(5, Math.ceil(sqrt(n * 1.5)))), gap = min(1.75, 14 / per);
    const rows = Math.ceil(n / per), mySlot = (rows > 1 ? per : 0) + 0;
    const order = list.slice();
    const at = order.indexOf(myIdx), to = min(mySlot, n - 1);
    if (at >= 0) { order[at] = order[to]; order[to] = myIdx; }
    order.forEach((idx, k) => {
      const row = Math.floor(k / per), c = k % per;
      const inRow = min(per, n - row * per), side = c % 2 ? 1 : -1;
      const col = Math.ceil(c / 2) * side; // 0, 1, -1, 2, -2 ...
      const shift = inRow % 2 ? 0 : -0.5;
      this.home[idx] = (col + shift) * gap + (row % 2 ? gap * 0.25 : 0) + (this.looks[idx].seed % 1 - 0.5) * 0.25;
      this.stagger[idx] = 0.9 + row * 1.75 + (this.looks[idx].seed * 3 % 1) * 0.35;
      if (idx === myIdx) this.home[idx] = 0;
      else if (k > mySlot && abs(this.home[idx]) < 1) this.home[idx] = this.home[idx] < 0 ? -1.05 : 1.05; // 내 뒤는 비워 내가 잘 보이게
      if (this.pz[idx] < 0) this.lat[idx] = this.home[idx];
    });
  }

  /** 덧입는 것과 팀 색을 정한다. color가 없으면 그대로 둔다 */
  dress(idx, kit, color) {
    this.kit[idx] = kit; this.stale = true;
    if (color === undefined) return;
    tint.set(color).toArray(this.lookData, idx * STRIDE + M.SLOT.team * 4); this.lookTex.needsUpdate = true;
  }

  setMedal(idx, color) { tint.set(color).toArray(this.lookData, idx * STRIDE + M.SLOT.medal * 4); this.lookTex.needsUpdate = true; }

  /** 새 판 준비: 완주·위치 기억을 지운다 */
  resetRace() {
    this.pz.fill(-1); this.order.fill(-1); this.arrived.fill(0); this.arrivedAt.fill(0); this.finished = 0;
    this.speed.fill(0); this.latV.fill(0); this.lat.set(this.home); this.yaw.fill(PI);
  }

  noteFinishers(finish) {
    if (finish.size === this.finished) return;
    for (const idx of finish.keys()) if (this.order[idx] < 0) this.order[idx] = this.finished++;
  }

  /** 완주한 뒤 서는 자리. 먼저 온 사람이 더 안쪽으로 들어가 뒤에 오는 사람과 부딪히지 않는다 */
  slotX(idx) { return idx === this.myIdx ? ME_SLOT_X : TRACK_M + 7 + max(0, Math.ceil(this.present.length / 6) - 1 - Math.floor(this.order[idx] / 6)) * 1.6 + (this.looks[idx].seed % 1) * 0.5; }
  slotLat(idx) {
    if (idx === this.myIdx) return 0;
    const c = this.order[idx] % 6; return (c % 2 ? 1 : -1) * (2.6 + (c >> 1) * 1.85);
  }

  /** 경기 중 위치. 좌우로 겹치지 않게 서로 살짝 비켜 달린다 */
  moveRace(dt, x, v) {
    const { present: L, lat, latV, pz, home, speed } = this, n = L.length;
    for (let a = 0; a < n; a++) {
      const i = L[a]; let push = 0;
      const mine = i === this.myIdx;
      if (pz[i] > 3) for (let b = 0; b < n; b++) {
        if (b === a) continue;
        const j = L[b], dz = abs(pz[i] - pz[j]); if (dz > 1.5) continue;
        const dl = lat[i] - lat[j], g = 1.15 - abs(dl); if (g <= 0) continue;
        push += (dl > 0 || (dl === 0 && i > j) ? g : -g) * (1 - dz / 1.5);
      }
      const me = this.myIdx;
      if (!mine && me >= 0 && this.here[me] && this.order[me] < 0 && pz[i] < pz[me] && pz[i] > pz[me] - 7) { // 카메라와 나 사이를 비운다
        const dl = lat[i] - lat[me], g = 1.7 - abs(dl); if (g > 0) push += dl < 0 ? -g : g;
      }
      const goal = this.order[i] >= 0 ? this.slotLat(i) : home[i];
      const want = push * (mine ? 1 : 5) + (goal - lat[i]) * (this.order[i] >= 0 ? 2.8 : 0.7), top = this.order[i] >= 0 ? 5 : 3.2;
      latV[i] += (min(top, max(-top, want)) - latV[i]) * (1 - exp(-6 * dt));
    }
    for (let a = 0; a < n; a++) {
      const i = L[a], before = pz[i];
      if (this.arrived[i]) { speed[i] *= exp(-8 * dt); latV[i] = 0; continue; }
      lat[i] = min(HALF_LANE, max(-HALF_LANE, lat[i] + latV[i] * dt));
      const target = x[i] >= 0 ? x[i] : 0;
      if (this.order[i] >= 0) { // 결승선을 지나 속도를 줄이며 자기 자리로
        const goal = this.slotX(i);
        if (before < 0) { pz[i] = goal; lat[i] = this.slotLat(i); this.arrived[i] = 1; continue; }
        const left = goal - before;
        pz[i] = before + min(max(0, left), min(max(speed[i], 4), sqrt(max(0, left) * 7) + 0.4) * dt);
        if (goal - pz[i] < 0.06) this.arrived[i] = 1;
      } else if (before < 0 || abs(target - before) > 8) {
        pz[i] = target; speed[i] = v[i]; continue;
      } else {
        // 속도로 밀고 실제 위치로 부드럽게 맞춘다. 뒤로 가지는 않는다
        const guess = before + v[i] * dt;
        pz[i] = max(before, guess + (target - guess) * (1 - exp(-10 * dt)));
      }
      const real = dt > 0 ? (this.groundX(i, pz[i]) - this.groundX(i, before)) / dt : 0;
      speed[i] += (real - speed[i]) * (1 - exp(-14 * dt));
    }
  }

  /** 출발선 뒤에 선 줄 간격은 처음 30m 동안 서서히 사라져 실제 거리와 같아진다 */
  groundX(i, p) { return p - this.stagger[i] * (1 - smooth(0, 30, p)); }

  /** 결승선을 지난 뒤: 셋에 하나는 숨이 차서 허리를 숙이거나 주저앉았다가 일어나 환호한다. 1~3등과 나는 바로 환호 */
  finishPose(out, i, t, seed) {
    this.arrivedAt[i] ||= t;
    const since = t - this.arrivedAt[i];
    if (i !== this.myIdx && this.order[i] > 2 && this.order[i] % 3 === 0 && since < 7) losePose(out, since, seed, false, KEYS.stand, this.order[i] / 3);
    else cheerPose(out, t, seed, 1);
  }

  /** 한 프레임. view는 카메라 감독(cameras.js): 위치 pos와 초점거리 focal을 쓴다 */
  update(dt, mode, x, v, finish, view) {
    const camPos = view.pos, small = (view.w / 390) * 40; // 멀어도 키가 이만큼(px)은 보이게 한다
    this.time += dt;
    const t = this.time, D = this.data;
    const racing = mode === "race" || mode === "watch";
    if (racing) { this.noteFinishers(finish); this.moveRace(dt, x, v); }
    const L = this.present;
    for (let a = 0; a < L.length; a++) {
      const i = L[a], look = this.looks[i], o = i * STRIDE, pose = this.pose[i], goal = this.tmpA, out = this.tmpB;
      let wx = 0, wy = 0, wz = 0, yaw = PI, scale = CHAR_SCALE * look.size, squash = 1, spd = 0;

      if (mode === "title") {
        const sp = 4.2 + (i * 0.37 % 1) * 1.3, len = 46, along = (t * sp + i * 3.4) % len;
        wz = PODIUM.z - 14 + along; wx = ((i * 0.618) % 1 - 0.5) * 9; wx += Math.sign(wx) * 0.8;
        yaw = 0; spd = sp; scale *= smooth(0, 1.5, along) * smooth(len, len - 1.5, along);
        idlePose(goal, t, look.seed);
      } else if (mode === "podium") {
        const p = this.podiumIdx.indexOf(i), since = p >= 0 ? this.podiumAt[p] : -1;
        if (since >= 0) {
          const u = t - since, fall = max(0, 1 - u / 0.42);
          wx = PODIUM.x[p]; wz = PODIUM.z; wy = PODIUM.h[p] + fall * fall * 7;
          if (u > 0.42 && u < 0.9) squash = 1 - 0.3 * sin((u - 0.42) * 6.5) * exp(-(u - 0.42) * 5);
          yaw = 0; scale *= 1.12; cheerPose(goal, t, look.seed, p === 0 ? 1.1 : 1);
        } else {
          wx = this.crowdX[a]; wz = this.crowdZ[a];
          yaw = Math.atan2(-wx, PODIUM.z + 9 - wz);
          crowdPose(goal, t, look.seed, 0.8, i % 6);
        }
      } else {
        const lobby = mode === "lobby", p = lobby ? 0 : max(0, this.pz[i]);
        if (lobby) this.lat[i] += (this.home[i] - this.lat[i]) * (1 - exp(-4 * dt));
        wx = this.lat[i]; wz = -this.groundX(i, p); spd = lobby ? 0 : this.speed[i];
        let face = PI;
        if (this.arrived[i]) { face = i === this.myIdx ? PI : PI + Math.sign(wx) * 0.6; this.finishPose(goal, i, t, look.seed); }
        else if (lobby) idlePose(goal, t, look.seed);
        else readyPose(goal, t, look.seed);
        if (!lobby && !this.arrived[i]) face = PI - max(-0.35, min(0.35, this.latV[i] / max(3, spd)));
        this.yaw[i] += (face - this.yaw[i]) * (1 - exp(-7 * dt)); yaw = this.yaw[i];
        // 먼 선수도 점처럼 작아지지 않게 조금 키운다
        if (racing) {
          const dx = wx - camPos.x, dy = 1.4 - camPos.y, dz = wz - camPos.z, dist = sqrt(dx * dx + dy * dy + dz * dz);
          scale *= min(2.2, max(1, (small * dist) / (view.focal * 2.1)));
          if (i !== this.myIdx) scale *= smooth(2, 3.6, dist); // 카메라 코앞을 막는 사람은 비켜 준다
        }
      }

      approach(pose, goal, 11, dt);
      const w = smooth(0.15, 1.1, spd);
      let from = pose;
      if (w > 0) {
        this.phase[i] = (this.phase[i] + cadence(spd, scale) * dt) % 1024;
        runPose(goal, this.phase[i], spd, look.runStyle, look.seed);
        mixPose(out, pose, goal, w); from = out;
      }
      D[o] = wx; D[o + 1] = wy; D[o + 2] = wz; D[o + 3] = yaw;
      D[o + 4] = scale; D[o + 5] = squash;
      D[o + 24] = mode === "podium" && i === this.podiumIdx[0] && this.podiumAt[0] >= 0 ? 0.42 : 0; // 왕관만큼 이름표를 올린다
      const blink = (t * 0.31 + look.seed) % 1; D[o + 6] = blink < 0.035 ? sin(blink / 0.035 * PI) : 0;
      writePose(D, o, from);
    }
    this.poseTex.needsUpdate = true;
  }

  /** 시상대를 둘러싼 응원단 자리 */
  layoutCrowd() {
    const n = this.present.length;
    this.crowdX = new Float32Array(n); this.crowdZ = new Float32Array(n);
    let ring = 0, k = 0;
    while (k < n) {
      const r = 5.6 + ring * 1.35, cap = Math.floor((r * 3.7) / 1.35);
      const m = min(cap, n - k);
      for (let c = 0; c < m; c++, k++) {
        const a = m > 1 ? (c / (m - 1) - 0.5) * 3.7 : 0;
        this.crowdX[k] = sin(a) * r + (this.looks[this.present[k]].seed % 1 - 0.5) * 0.3;
        this.crowdZ[k] = PODIUM.z + 0.6 - cos(a) * r;
      }
      ring++;
    }
  }

  setPodium(entries, stage) {
    const a = this.medal.geometry.attributes.aIdx, c = new THREE.Color(); let n = 0;
    for (let p = 0; p < 3; p++) {
      const idx = entries[p] ? entries[p].idx : -1, shown = idx >= 0 && stage >= 3 - p;
      if (shown && this.podiumAt[p] < 0) this.podiumAt[p] = this.time;
      if (!shown) this.podiumAt[p] = -1;
      this.podiumIdx[p] = idx;
      if (shown) { a.array[n++] = idx; c.set(["#ffc21a", "#d5dde6", "#d98a4b"][p]).toArray(this.lookData, idx * STRIDE + 24); }
    }
    this.lookTex.needsUpdate = true;
    this.medal.geometry.instanceCount = n; this.medal.visible = n > 0; a.needsUpdate = true;
  }

  clearPodium() { this.podiumAt.fill(-1); this.podiumIdx.fill(-1); this.medal.visible = false; }
}

function drawBibs(ctx) {
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `60px ${FONT}`;
  for (let i = 0; i < 100; i++) {
    const x = (i % 10) * 102.4, y = Math.floor(i / 10) * 102.4;
    ctx.fillStyle = "#fffdf6"; ctx.fillRect(x, y, 102.4, 102.4);
    ctx.fillStyle = "#c8352b"; ctx.fillRect(x, y, 102.4, 14); ctx.fillRect(x, y + 90, 102.4, 13);
    ctx.fillStyle = "#3f2f4f"; ctx.fillText(String(i + 1), x + 51.2, y + 54);
  }
}

function blobGeometry() {
  const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-PI / 2); return g;
}

/** 발밑의 둥근 그림자 */
function blobMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms: { uPose: uniforms.uPose, uAlpha: { value: 0.3 } },
    vertexShader: `uniform highp sampler2D uPose; attribute float aIdx; varying vec2 vUv; varying float vA;
void main(){ int i = int(aIdx + .5); vec4 r = texelFetch(uPose, ivec2(0, i), 0), m = texelFetch(uPose, ivec2(1, i), 0);
  float hop = texelFetch(uPose, ivec2(7, i), 0).w, lie = sin(texelFetch(uPose, ivec2(6, i), 0).y); vUv = uv * 2. - 1.; vA = 1. - hop * 1.6;
  vec3 p = position * m.x * vec3(1.05, 1., .95) + vec3(r.x + sin(r.w) * lie * m.x * .45, r.y + .03, r.z + cos(r.w) * lie * m.x * .45);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: "uniform float uAlpha; varying vec2 vUv; varying float vA; void main(){ float d = 1. - smoothstep(.15, 1., length(vUv)); gl_FragColor = vec4(.16, .05, .14, d * uAlpha * 1.6 * vA); }",
    transparent: true, depthWrite: false,
  });
}
