// 줄다리기 경기장: 잔디와 모래판, 줄(처짐·떨림은 tug.js가 계산), 리본, 끌린 자국, 응원석 소품, 팀 시상대, 1인칭 내 손
import * as THREE from "../vendor/three.module.min.js";
import { Builder, FONT, canvasTexture, lathe, mat, seeded } from "./geo.js";
import { loadProps } from "./props.js";

export const FIELD = { x: 0, z: -264 }; // 줄 한가운데. 학교 앞 모래 운동장
export const TEAM_COLOR = { a: "#2f7de1", b: "#e8413a" };
export const ROPE_N = 84; // 줄을 나누는 마디 수
const ROPE_R = 0.062, MARKS = 60;
export const STAGE = { h: [2.9, 1.6, 0.3], z: [-1.9, 0, 1.9], half: 4.3, deep: 1.9 }; // 1등, 2등, 3등 단

export class TugField {
  /** world에서 잔디·모래 그림, 관중 도형, 공용 재질을 빌려 쓴다 */
  constructor(scene, world) {
    this.world = world;
    this.group = new THREE.Group(); this.group.position.set(FIELD.x, 0, FIELD.z); this.group.visible = false; scene.add(this.group);
    this.play = new THREE.Group(); this.group.add(this.play); // 시상식 때는 숨기는 것
    this.addGround(); this.addRope(); this.addRibbon(); this.addMarks(); this.addAudience(); this.addStage(); this.addHands();
  }

  add(geometry, material, order = 0, parent = this.group) { const m = new THREE.Mesh(geometry, material); m.renderOrder = order; parent.add(m); return m; }

  addGround() {
    const flat = (w, l, z, map, sx, sz, order) => {
      const g = new THREE.PlaneGeometry(w, l); g.rotateX(-Math.PI / 2); g.translate(0, 0, z);
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / sx, p.getZ(i) / sz);
      this.add(g, new THREE.MeshLambertMaterial({ map, depthWrite: false }), order);
    };
    flat(31, 15, 0.2, this.world.grassTex, 5, 6, -15); // 잔디 구장
    flat(27, 4.6, 0, this.world.sandTex, 5, 5, -14); // 가운데 모래판
    const b = new Builder(), box = (x, z, w, l, color) => b.add(new THREE.PlaneGeometry(w, l), { color, m: mat(x, 0, z, -Math.PI / 2) });
    for (const s of [1, -1]) { box(0, 0.2 + s * 7.42, 31, 0.16, 0xfffdf4); box(s * 15.42, 0.2, 0.16, 15, 0xfffdf4); box(0, s * 2.3, 27, 0.12, 0xfffdf4); }
    box(0, 0, 0.16, 4.6, 0xe8413a); // 가운데 선
    for (const [x, color] of [[-WIN_X, 0x2f7de1], [WIN_X, 0xe8413a]]) for (let k = 0; k < 6; k++) box(x, -2 + k * 0.8, 0.14, 0.5, color); // 여기까지 끌고 오면 이긴다
    this.add(b.build(), new THREE.MeshBasicMaterial({ vertexColors: true, depthWrite: false }), -13);
  }

  /** 줄: 마디 위치만 매 프레임 보내고, 굵기·꼬임 무늬는 셰이더가 만든다 */
  addRope() {
    this.points = Array.from({ length: ROPE_N }, () => new THREE.Vector3());
    const seg = 7, at = [], idx = [];
    for (let i = 0; i < ROPE_N; i++) for (let k = 0; k <= seg; k++) at.push(i, (k / seg) * Math.PI * 2, 0);
    for (let i = 0; i < ROPE_N - 1; i++) for (let k = 0; k < seg; k++) { const a = i * (seg + 1) + k, c = a + seg + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setIndex(idx);
    const uniforms = { uP: { value: this.points }, uShift: this.shift = { value: 0 }, uSun: { value: this.world.sun } };
    const tube = `uniform vec3 uP[${ROPE_N}]; uniform float uShift; varying vec2 vU; varying vec3 vN;
vec3 ropeAt(){ int i = int(position.x + .5); vec3 c = uP[i], t = normalize(uP[min(i + 1, ${ROPE_N - 1})] - uP[max(i - 1, 0)]);
  vec3 side = normalize(cross(t, vec3(0., 1., 0.001))), up = cross(side, t);
  vN = side * cos(position.y) + up * sin(position.y); vU = vec2(c.x - uShift, position.y);
  float end = i == 0 || i == ${ROPE_N - 1} ? .4 : 1.;
  return c + vN * ${ROPE_R} * end; }`;
    this.rope = this.add(g, new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `${tube}\nvoid main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(ropeAt(), 1.); }`,
      fragmentShader: `uniform vec3 uSun; varying vec2 vU; varying vec3 vN; void main(){
  float twist = fract(vU.x * 5.5 + vU.y * .4775), groove = smoothstep(0., .22, twist) * smoothstep(1., .72, twist);
  float light = .62 + .5 * max(0., dot(normalize(vN), uSun)) + .12 * vN.y;
  vec3 c = mix(vec3(.60, .34, .13), vec3(1., .80, .47), groove) * light; gl_FragColor = vec4(c, 1.);\n#include <colorspace_fragment>\n}`,
    }), 0, this.play);
    this.ropeShadow = this.add(g, new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false,
      vertexShader: `${tube}\nuniform vec3 uSun; void main(){ vec3 p = ropeAt(); p.xz -= uSun.xz / uSun.y * p.y; p.y = .03; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
      fragmentShader: "void main(){ gl_FragColor = vec4(.16, .06, .16, .3); }",
    }), 6, this.play);
    this.rope.frustumCulled = this.ropeShadow.frustumCulled = false;
  }

  addRibbon() {
    const b = new Builder(), red = 0xf0342c;
    b.add(lathe([[0.075, -0.13], [0.1, -0.1], [0.105, 0], [0.1, 0.1], [0.075, 0.13]], 9), { color: red, m: mat(0, 0, 0, 0, 0, Math.PI / 2) });
    b.add(new THREE.SphereGeometry(0.1, 8, 6), { color: 0xff5a4e, m: mat(0, -0.06, 0.06) });
    for (const s of [1, -1]) {
      b.add(new THREE.TorusGeometry(0.1, 0.036, 5, 9), { color: red, m: mat(s * 0.14, -0.02, 0.08, 0.3, 0, 0, 1.25, 0.8, 1) }); // 나비 매듭
      b.add(new THREE.BoxGeometry(0.13, 0.5, 0.02), { color: s > 0 ? red : 0xff5a4e, m: mat(s * 0.09, -0.33, 0.07, 0, 0, s * 0.22) });
    }
    this.ribbon = this.add(b.build(), this.world.paint, 0, this.play);
  }

  /** 발뒤꿈치가 끌리며 모래에 남긴 자국 */
  addMarks() {
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), g = new THREE.InstancedBufferGeometry();
    g.index = quad.index; g.setAttribute("position", quad.attributes.position);
    this.marks = new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4); g.setAttribute("aMark", this.marks); g.instanceCount = MARKS;
    this.markMesh = this.add(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: "attribute vec4 aMark; varying vec2 vU; varying float vA; void main(){ vU = vec2(position.x + .5, position.z * 2.); vA = aMark.w; float x = mix(aMark.x, aMark.y, vU.x); gl_Position = projectionMatrix * modelViewMatrix * vec4(x, .012, aMark.z + position.z * .17, 1.); }",
      fragmentShader: "varying vec2 vU; varying float vA; void main(){ float d = 1. - vU.y * vU.y; gl_FragColor = vec4(.50, .31, .14, d * vA * .5 * smoothstep(0., .12, vU.x) * smoothstep(1., .9, vU.x)); }",
    }), -12, this.play);
    this.markMesh.frustumCulled = false; this.nextMark = 0;
  }
  clearMarks() { this.marks.array.fill(0); this.marks.needsUpdate = true; this.nextMark = 0; }
  /** 새 자국을 하나 잡는다 → 번호. dragMark로 늘린다 */
  newMark(x, z) { const k = this.nextMark; this.nextMark = (k + 1) % MARKS; this.marks.setXYZW(k, x, x, z, 0.4); return k; }
  dragMark(k, x) { this.marks.setY(k, x); this.marks.setW(k, Math.min(1, this.marks.getW(k) + 0.03)); this.marks.needsUpdate = true; }

  addAudience() {
    const r = seeded(91), spots = [], cols = [0xff6b5e, 0x4aa8ff, 0xffd23f, 0x6fcf6a, 0xffffff, 0xff9ec4, 0xffa64a, 0x9a7be0];
    for (let row = 0; row < 2; row++) for (let x = -15 + row * 0.6; x <= 15; x += 1.25) {
      const lean = x < 0 ? 0x4aa8ff : 0xff6b5e;
      spots.push({ m: mat(x + (r() - 0.5) * 0.5, row * 0.35, -9.6 - row * 1.2 + r() * 0.4, 0, (r() - 0.5) * 0.7 - x * 0.03, 0, 1.15 + r() * 0.3), tint: r() < 0.55 ? lean : cols[Math.floor(r() * 8)] });
    }
    this.world.audience(spots, 1, this.group);
  }

  addStage() {
    const g = this.stage = new THREE.Group(); g.visible = false; this.group.add(g);
    const b = new Builder(), cols = [0xffd34d, 0xe7edf4, 0xf0a873];
    b.add(new THREE.CylinderGeometry(7.2, 7.4, 0.14, 40), { color: 0xc8352b, m: mat(0, 0.07, 0) });
    b.add(new THREE.CylinderGeometry(6.8, 6.8, 0.04, 40), { color: 0xe35146, m: mat(0, 0.15, 0) });
    STAGE.h.forEach((h, i) => {
      const z = STAGE.z[i], w = STAGE.half * 2;
      b.box(0, 0, z, w, h - 0.12, STAGE.deep, 0xfffaf0); b.box(0, h - 0.14, z, w + 0.14, 0.14, STAGE.deep + 0.06, cols[i]);
    });
    this.add(b.build(), this.world.paint, 0, g);
    this.signTex = canvasTexture(1024, 384, (c) => this.drawSigns(c));
    this.names = ["", "", ""];
    const m = new THREE.MeshBasicMaterial({ map: this.signTex, transparent: true });
    STAGE.h.forEach((h, i) => {
      const tall = i === 2 ? 0.27 : 0.82, plate = new THREE.PlaneGeometry(tall * 8, tall), uv = plate.attributes.uv;
      for (let k = 0; k < 4; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / 3);
      plate.translate(0, i === 2 ? 0.1 : h - 0.14 - 0.08 - tall / 2, STAGE.z[i] + STAGE.deep / 2 + 0.02 + (i === 2 ? 0.05 : 0)); this.add(plate, m, 1, g);
    });
  }
  drawSigns(c) {
    ["#ffb300", "#8fa3b8", "#cf7a3e"].forEach((col, i) => {
      const y = i * 128, name = this.names?.[i] ?? "", mid = 512;
      c.textBaseline = "middle"; c.textAlign = "left"; c.font = `84px ${FONT}`;
      const w = Math.min(760, c.measureText(name).width), x = mid - (name ? w + 124 : 100) / 2;
      c.fillStyle = col; c.beginPath(); c.arc(x + 50, y + 64, 50, 0, 7); c.fill();
      c.fillStyle = "#3f2f4f"; c.fillText(name, x + 124, y + 68, 760);
      c.fillStyle = "#fff"; c.textAlign = "center"; c.font = `74px ${FONT}`; c.fillText(String(i + 1), x + 50, y + 68);
    });
  }
  setNames(names) { if (names.join("|") !== this.names.join("|")) { this.names = names; this.signTex.redraw(); } }

  /** 1인칭 내 손과 응원 막대. 카메라 앞에 붙어 다닌다(위치는 tug.js) */
  addHands() {
    this.hands = [1, -1].map(() => { const m = this.add(new THREE.BufferGeometry(), this.world.paint, 0); m.visible = false; m.frustumCulled = false; return m; });
  }
  dressHands(look) {
    this.hands.forEach((h, k) => {
      const b = new Builder(), s = k ? 1 : -1;
      b.add(lathe([[0.07, -0.62], [0.066, -0.3], [0.05, -0.08], [0.001, -0.04]], 9), { color: look.skin });
      b.add(lathe([[0.12, -0.9], [0.112, -0.5], [0.096, -0.34], [0.07, -0.33]], 9), { color: look.shirt });
      b.add(lathe([[0.1, -0.38], [0.104, -0.37], [0.101, -0.335], [0.09, -0.33]], 9), { color: look.accent });
      b.add(new THREE.SphereGeometry(0.095, 11, 8), { color: look.skin, m: mat(0, 0, 0, 0, 0, 0, 1, 1.05, 0.92) });
      b.add(new THREE.SphereGeometry(0.036, 7, 5), { color: look.skin, m: mat(-s * 0.075, 0.03, 0.045, 0, 0, s * 0.5, 1, 1.5, 1) });
      const m = mat(0, 0, 0.02, -0.2, 0, -s * 0.1);
      b.add(lathe([[0.001, -0.13], [0.05, -0.1], [0.062, -0.04], [0.075, 0.08], [0.095, 0.2], [0.095, 0.8], [0.08, 0.92], [0.001, 0.97]], 12), { color: k ? 0xffd800 : 0xffd800, m, shade: (x) => 0.92 + 0.8 * x * -s });
      for (const y of [0.36, 0.66]) b.add(lathe([[0.0955, y], [0.0975, y + 0.01], [0.0975, y + 0.09], [0.0955, y + 0.1]], 12), { color: 0x3f2f4f, m });
      h.geometry.dispose(); h.geometry = b.build();
    });
  }

  /** 받아 온 소품을 한 덩어리로 놓는다 */
  async load(onReady) {
    const M = await loadProps(new URL("../../assets/models/tug.glb", import.meta.url)).catch(() => null);
    await this.world.ready;
    if (!M || this.world.gone) return;
    const put = [], at = (name, x, z, yaw, s = 1, y = 0) => put.push([M[name], mat(x, y, z, 0, yaw, 0, s)]);
    at("drumBlue", -10.9, -4.3, 0.55, 1.15); at("drumRed", 10.9, -4.3, -0.55, 1.15);
    for (const s of [1, -1]) { at("bench", s * 13.2, -2.6, -s * 1.1, 1.05); at("cooler", s * 13.6, -0.6, -s * 1.2, 0.95); }
    const { shiba, pug } = this.world.models ?? {};
    if (shiba) put.push([shiba, mat(-8.7, 0, -2.9, 0, 0.5, 0, 1.15)], [pug, mat(8.8, 0, -2.9, 0, -0.6, 0, 1.15)]);
    this.add(mergeModels(put), this.world.paint, 0, this.play);
    this.add(mergeModels([1, -1].map((s) => [M.trophy, mat(s * (STAGE.half - 0.45), STAGE.h[0], STAGE.z[0] + 0.45, 0, 0, 0, 1.05)])), this.world.paint, 0, this.stage);
    const poles = [];
    for (const s of [1, -1]) for (let i = 0; i < 5; i++) poles.push({ m: mat(s * (7.2 + i * 2.1), 0, -8.9, 0, s > 0 ? 0 : 0, 0, 3.4), color: s < 0 ? 0x4b97f5 : 0xff5a50 });
    this.world.scatter(M.flag, this.world.paint, poles, 1, null, this.group);
    onReady(M);
  }
}

export const WIN_X = 2.6; // 리본이 이만큼 끌려가면 끝

/** 여러 모델을 자리와 함께 하나로 합친다(그리기 호출 1번) */
function mergeModels(list) {
  const pos = [], nor = [], col = [], idx = [], v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const [g, m] of list) {
    const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, base = pos.length / 3; nm.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z); col.push(c.getX(i), c.getY(i), c.getZ(i));
    }
    for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx); return out;
}
