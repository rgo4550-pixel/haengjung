// 무궁화 꽃이 피었습니다의 타격 효과: 물풍선과 물보라, 왕관 모양 물기둥, 바닥 물자국·충격 고리, 꽃잎 폭발, 화면에 튄 물방울, 속도선.
// 전부 GPU가 움직인다. 터질 때만 값을 적으므로 한꺼번에 20명이 맞아도 그리기 호출은 그대로다.
import * as THREE from "../vendor/three.module.min.js";
import { Builder, mat } from "./geo.js";

const { sin, cos, PI, random, max, min, exp, floor } = Math;
const BITS = 1800, MARKS = 64, CROWNS = 24, BALLS = 96;
// 알갱이 종류
export const BIT = { water: 0, petal: 1, spark: 2, mist: 3, star: 4 };

export class Splash {
  constructor(parent) {
    this.group = new THREE.Group(); parent.add(this.group); this.time = { value: 0 }; this.share = 1;
    this.addBits(); this.addMarks(); this.addCrowns(); this.addBalls(); this.addLens();
  }
  add(g, m, order) { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; this.group.add(o); return o; }
  quad(count, names) {
    const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute("position", q.attributes.position); g.instanceCount = count;
    const out = {}; for (const n of names) { out[n] = new THREE.InstancedBufferAttribute(new Float32Array(count * 4).fill(-99), 4); out[n].setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, out[n]); }
    return [g, out];
  }

  /* ───────── 알갱이(물방울·꽃잎·반짝이·물안개·번쩍) ───────── */
  addBits() {
    const [g, a] = this.quad(BITS, ["aFrom", "aDir", "aKind", "aTint"]); this.bit = a; this.nextBit = 0;
    this.bits = this.add(g, new THREE.ShaderMaterial({
      uniforms: { uTime: this.time }, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      // aFrom: 자리+태어난 시각, aDir: 속도+크기, aKind: 종류·수명·무게·난수, aTint: 색
      vertexShader: `uniform float uTime; attribute vec4 aFrom, aDir, aKind, aTint; varying vec2 vP; varying vec4 vC; varying float vK, vT, vR;
void main(){ float t = uTime - aFrom.w, life = aKind.y, u = t / life; vK = aKind.x; vT = u; vR = aKind.w; vP = position.xy * 2.; vC = aTint;
  if (t < 0. || u >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float k = aKind.x, r = aKind.w; vec3 vel = aDir.xyz; float drag = k > .5 && k < 1.5 ? 1.7 : k > 2.5 ? 2.6 : .35;
  float e = (1. - exp(-drag * t)) / drag; vec3 p = aFrom.xyz + vel * e; p.y -= .5 * aKind.z * t * t;
  if (k > .5 && k < 1.5) { p.x += sin(uTime * 2.1 + r * 40.) * .35 * u; p.z += cos(uTime * 1.7 + r * 30.) * .3 * u; }
  float floorY = .05; bool wet = k < .5 && p.y < floorY; p.y = max(p.y, floorY);
  float s = aDir.w; vec4 v = viewMatrix * vec4(p, 1.);
  if (k < .5) { // 물방울: 날아가는 쪽으로 늘어난다
    vec3 now = vel * exp(-drag * t) - vec3(0., aKind.z * t, 0.); vec2 d = (viewMatrix * vec4(now, 0.)).xy; float l = length(d); d = l > .01 ? d / l : vec2(0., 1.);
    float far = wet ? 1. : 1. + min(2.6, l * .13); s *= wet ? 1.5 : 1.; v.xy += (d * position.y * far + vec2(d.y, -d.x) * position.x * (wet ? 1. : .82)) * s * (1. - u * u * .7);
  } else if (k < 1.5) { // 꽃잎: 팔랑팔랑 뒤집힌다
    float a = uTime * (3. + r * 4.) + r * 60., b = uTime * (2. + r * 3.); vec2 q = position.xy * vec2(1., .72) * s * smoothstep(1., .75, u); q.y *= .35 + .65 * abs(cos(a));
    v.xy += mat2(cos(b), sin(b), -sin(b), cos(b)) * q; vC.rgb *= .78 + .22 * abs(cos(a));
  } else if (k < 2.5) v.xy += position.xy * s * (1. - u);
  else if (k < 3.5) v.xy += position.xy * s * (.55 + 1.5 * (1. - (1. - u) * (1. - u)));
  else { float a = r * 6.3, b = .55 + .75 * (1. - (1. - u) * (1. - u)); v.z += 1.; v.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * s * b; }
  gl_Position = projectionMatrix * v; }`,
      fragmentShader: `varying vec2 vP; varying vec4 vC; varying float vK, vT, vR;
void main(){ float d = length(vP), a = 0.; vec3 c = vC.rgb; float glow = 0.;
  if (vK < .5) { a = smoothstep(1., .82, d) * .86; float shine = smoothstep(.42, .1, length(vP - vec2(-.3, .35))); c = mix(c * (.72 + .4 * vP.y), vec3(1.), max(shine, smoothstep(.62, .95, d) * .55)); }
  else if (vK < 1.5) { float w = 1. - .35 * vP.x; a = smoothstep(1.04, .9, length(vec2(vP.x, vP.y * w))); c = mix(c, vec3(.93, .30, .56), smoothstep(-.1, -1., vP.x) * .75); }
  else if (vK < 2.5) { float s = max(0., 1. - d); a = s * s; glow = 1.; }
  else if (vK < 3.5) a = smoothstep(1., .1, d) * .55 * (1. - vT) * (1. - vT);
  else { float g = atan(vP.y, vP.x) / 6.2832 * 11. + 5.5, id = floor(g), q = abs(fract(g) * 2. - 1.), ray = fract(sin(id * 12.9 + vR * 50.) * 4375.5); float spike = .26 + (.34 + .4 * ray) * pow(1. - q, 1.7); a = smoothstep(spike, spike - .07, d) * (1. - vT * vT); c = mix(c, vec3(1.), smoothstep(spike, .12, d)); glow = .15; }
  gl_FragColor = vec4(c, 1.);\n#include <colorspace_fragment>\ngl_FragColor = vec4(gl_FragColor.rgb * a * vC.a, a * vC.a * (1. - glow)); }`,
    }), 40);
    this.tint = new THREE.Color();
  }
  /** 알갱이 하나 */
  emit(kind, x, y, z, vx, vy, vz, size, life, weight, color, alpha = 1, delay = 0) {
    const k = this.nextBit, { aFrom, aDir, aKind, aTint } = this.bit; this.nextBit = (k + 1) % BITS;
    aFrom.setXYZW(k, x, y, z, this.time.value + delay); aDir.setXYZW(k, vx, vy, vz, size); aKind.setXYZW(k, kind, life, weight, random()); this.tint.set(color); aTint.setXYZW(k, this.tint.r, this.tint.g, this.tint.b, alpha);
    this.fresh = true;
  }

  /* ───────── 바닥 고리와 물자국 ───────── */
  addMarks() {
    const [g, a] = this.quad(MARKS, ["aFrom", "aKind", "aTint"]); this.mark = a; this.nextMark = 0;
    g.attributes.position = new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2).attributes.position;
    this.marks = this.add(g, new THREE.ShaderMaterial({
      uniforms: { uTime: this.time }, transparent: true, depthWrite: false,
      // aKind: 종류(0 퍼지는 고리, 1 물웅덩이), 수명, 크기, 난수
      vertexShader: `uniform float uTime; attribute vec4 aFrom, aKind, aTint; varying vec2 vP; varying vec4 vC; varying float vK, vT, vR; void main(){ float u = (uTime - aFrom.w) / aKind.y; vT = u; vK = aKind.x; vR = aKind.w; vC = aTint; vP = position.xz;
  float s = aKind.z * (vK < .5 ? 1. - (1. - u) * (1. - u) * (1. - u) : min(1., .35 + u * 9.)); gl_Position = u < 0. || u >= 1. ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(aFrom.xyz + position * s, 1.); }`,
      fragmentShader: `varying vec2 vP; varying vec4 vC; varying float vK, vT, vR; void main(){ float d = length(vP), a;
  if (vK < .5) { float w = .34 * (1. - vT) + .05; a = smoothstep(1., .93, d) * smoothstep(1. - w, 1. - w * .3, d) * (1. - vT); }
  else { float g = atan(vP.y, vP.x) + vR * 6., e = .72 + .10 * sin(g * 5.) + .08 * sin(g * 9. + vR * 20.) + .08 * sin(g * 14.); a = smoothstep(e, e - .12, d) * min(1., (1. - vT) * 3.); }
  gl_FragColor = vec4(vC.rgb, a * vC.a);\n#include <colorspace_fragment>\n}`,
    }), 4);
  }
  ring(x, z, size, life, color, alpha = 0.9, y = 0.045) { this.setMark(0, x, y, z, size, life, color, alpha); }
  puddle(x, z, size) { this.setMark(1, x, 0.035, z, size, 9, 0x5a4a5e, 0.34); }
  setMark(kind, x, y, z, size, life, color, alpha) {
    const k = this.nextMark, { aFrom, aKind, aTint } = this.mark; this.nextMark = (k + 1) % MARKS; this.tint.set(color);
    aFrom.setXYZW(k, x, y, z, this.time.value); aKind.setXYZW(k, kind, life, size, random()); aTint.setXYZW(k, this.tint.r, this.tint.g, this.tint.b, alpha); for (const n in this.mark) this.mark[n].needsUpdate = true;
  }

  /* ───────── 왕관 모양 물기둥 ───────── */
  addCrowns() {
    const seg = 52, pos = [], idx = []; // x: 각도, y: 높이 단(0..2), z: 뾰족한 정도
    for (let j = 0; j <= 2; j++) for (let i = 0; i <= seg; i++) pos.push((i / seg) * 2 * PI, j / 2, 0.5 + 0.5 * sin((i / 4) * 2 * PI) * (0.7 + 0.3 * sin(i * 1.7)));
    for (let j = 0; j < 2; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, c = a + seg + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.instanceCount = CROWNS;
    this.crown = new THREE.InstancedBufferAttribute(new Float32Array(CROWNS * 4).fill(-99), 4); this.crownSize = new THREE.InstancedBufferAttribute(new Float32Array(CROWNS), 1); g.setAttribute("aAt", this.crown); g.setAttribute("aSize", this.crownSize); this.nextCrown = 0;
    this.add(g, new THREE.ShaderMaterial({
      uniforms: { uTime: this.time }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `uniform float uTime; attribute vec4 aAt; attribute float aSize; varying float vH, vT, vA; void main(){ float u = (uTime - aAt.w) / .5; vT = u; vH = position.y; vA = position.x;
  float rise = sin(min(1., u * 1.15) * 3.1416) , open = .35 + 1.25 * (1. - (1. - u) * (1. - u)); float h = position.y * (1. + .55 * position.z * position.y) * rise * 1.35, r = open * (.62 + .55 * position.y);
  vec3 p = aAt.xyz + vec3(cos(position.x) * r, h, sin(position.x) * r) * aSize; gl_Position = u < 0. || u >= 1. ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: "varying float vH, vT, vA; void main(){ float l = .5 + .5 * sin(vA * 13.); vec3 c = mix(vec3(.30, .66, 1.), vec3(.94, .99, 1.), smoothstep(.35, 1., vH) * .8 + l * .25); float a = mix(.06, .62, vH * vH) * (.65 + .35 * l) * (1. - vT * vT); gl_FragColor = vec4(c, a); }",
    }), 38);
  }

  /* ───────── 날아가는 물풍선 ───────── */
  addBalls() {
    const b = new Builder(); b.add(new THREE.SphereGeometry(0.42, 11, 7), { shade: (x, y) => 0.82 + 0.35 * max(0, y + 0.1) }); b.add(new THREE.ConeGeometry(0.12, 0.2, 6), { m: mat(0, 0.47, 0, PI) });
    b.add(new THREE.SphereGeometry(0.1, 6, 5), { m: mat(-0.17, 0.2, 0.3, 0, 0, 0.5, 1, 1.5, 0.5), color: 0xffffff, shade: () => 1.6 });
    this.balls = new THREE.InstancedMesh(b.build(), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2a3a55 }), BALLS); this.balls.frustumCulled = false; this.balls.count = 0;
    this.balls.setColorAt(0, new THREE.Color(1, 1, 1)); this.group.add(this.balls); this.flying = []; this._m = new THREE.Matrix4(); this._e = new THREE.Euler(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._c = new THREE.Color();
  }
  /** 손(from)에서 to까지 sec초 동안 포물선으로. 닿으면 land() */
  throwBall(from, to, sec, high, land, big = 1) { if (this.flying.length < BALLS) this.flying.push({ from: from.clone(), to: to.clone(), t: 0, sec, high, land, big, hue: [0x3ea6ff, 0xff5f8d, 0xffd23f, 0x5fd68a, 0xb58bff][floor(random() * 5)], spin: random() * 6 }); }

  /** 물풍선이 터진다. big 1 = 보통, 나일 때 1.5. few: 한꺼번에 많이 터질 때 물방울을 줄이는 비율 */
  burst(x, y, z, dx, dz, big, hue, few = 1) {
    const n = floor((big > 1 ? 130 : 44 * few) * this.share), blue = [0x7fd0ff, 0x4fb2ff, 0xbfeaff, 0x3a9bf5];
    this.emit(BIT.star, x, y, z, 0, 0, 0, big > 1 ? 3.2 : 1.7, 0.18, 0, 0xffe27a, 0.95); this.emit(BIT.mist, x, y, z, dx, 1.2, dz, 2.1 * big, 0.6, 0.6, 0xe9f7ff, 0.95);
    for (let i = 0; i < n; i++) {
      const a = random() * 2 * PI, up = random(), out = 1.6 + random() * 5.2; // 부채꼴로 솟았다가 뒤로 쏟아진다
      this.emit(BIT.water, x + cos(a) * 0.2, y + (random() - 0.5) * 0.7, z + sin(a) * 0.2, cos(a) * out + dx * up * 4.5, 1.5 + up * 6.6 * (0.7 + 0.3 * big), sin(a) * out + dz * up * 4.5, (0.1 + random() ** 2 * 0.24) * (0.8 + 0.3 * big), 0.55 + random() * 0.55, 15, blue[i & 3]);
    }
    for (let i = 0; i < 7 * this.share; i++) { const a = random() * 6.3; this.emit(BIT.petal, x, y, z, cos(a) * 5, 2 + random() * 4, sin(a) * 5, 0.16, 0.7, 11, hue); } // 찢어진 풍선 조각
    const k = this.nextCrown; this.nextCrown = (k + 1) % CROWNS; this.crown.setXYZW(k, x, 0.04, z, this.time.value + 0.02); this.crownSize.setX(k, 0.95 * big); this.crown.needsUpdate = this.crownSize.needsUpdate = true;
    this.ring(x, z, 2.7 * big, 0.45, 0xe6f6ff); this.puddle(x, z, 1.5 * big);
  }
  /** 꽃잎이 확 피어오른다 */
  petals(x, y, z, n, power, wide = 1) {
    const tone = [0xff9fcb, 0xffc4e0, 0xffe9f3, 0xe9b6f3]; n = floor(n * this.share);
    for (let i = 0; i < n; i++) { const a = random() * 2 * PI, o = (0.4 + random()) * power; this.emit(BIT.petal, x + cos(a) * wide * random(), y + random() * 0.6, z + sin(a) * wide * random(), cos(a) * o, (0.5 + random()) * power * 0.9, sin(a) * o, 0.2 + random() * 0.2, 1.5 + random() * 1.4, 2.2, tone[i & 3]); }
  }
  sparks(x, y, z, n, power, color) { for (let i = 0; i < n * this.share; i++) { const a = random() * 2 * PI, e = random() * PI - PI / 3; this.emit(BIT.spark, x, y, z, cos(a) * cos(e) * power, sin(e) * power, sin(a) * cos(e) * power, 0.35 + random() * 0.5, 0.4 + random() * 0.4, 3, color); } }

  /* ───────── 화면에 튄 물방울·속도선·얼음 번쩍 ───────── */
  addLens() {
    this.lens = { wet: 0, ice: 0, rush: 0, cold: 0, flash: 0, age: 9 };
    const u = this.lensU = { uFrame: { value: null }, uWet: { value: 0 }, uAge: { value: 9 }, uIce: { value: 0 }, uRush: { value: 0 }, uCold: { value: 0 }, uFlash: { value: 0 }, uTime: this.time, uView: { value: new THREE.Vector4(390, 844, 0, 0) }, uSeed: { value: 0 }, uBend: { value: 0 } };
    this.lensScene = new THREE.Scene(); this.lensCamera = new THREE.Camera(); const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const vertexShader = "varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }";
    // uView: 화면 폭·높이, 위쪽 가림, 아래쪽 가림(px)
    const film = new THREE.Mesh(g, this.film = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader,
      fragmentShader: `uniform float uIce, uRush, uCold, uFlash, uTime; uniform vec4 uView; varying vec2 vUv;
float hash(float n){ return fract(sin(n) * 43758.5); }
void main(){ float band = uView.y - uView.z - uView.w; vec2 p = (vUv * uView.xy - vec2(uView.x * .5, uView.w + band * .5)) / (vec2(uView.x, band) * .5);
  float r = length(p * vec2(.92, .86)); float edge = smoothstep(.62, 1.35, r); vec3 c = vec3(0.); float a = 0.;
  a = edge * .78 * uCold; c = vec3(.02, .03, .12) * a;                          // 서늘한 가장자리
  float g = atan(p.y - .2, p.x), k = floor((g + 3.1416) * 13.), h = hash(k + floor(uTime * 15.) * 7.); float l = smoothstep(.78, 1., h) * smoothstep(.55 + h * .3, 1.35, r) * uRush; c = mix(c, vec3(1.), l * .55); a = mix(a, 1., l * .55); // 속도선
  float n = .6 * hash(floor(g * 17.) + 3.) + .4 * hash(floor(g * 43.) + 9.), f = smoothstep(1.02 - n * .22, 1.5, r) * uIce * .8; vec3 ice = mix(vec3(.55, .85, 1.), vec3(1.), n); c = c * (1. - f) + ice * f * .85; a = a * (1. - f) + f * .7; c += vec3(.35, .7, 1.) * uIce * .06; // 얼음
  c = mix(c, vec3(1.), uFlash); a = mix(a, 1., uFlash); gl_FragColor = vec4(c, a); }`,
    })); film.frustumCulled = false; film.renderOrder = 1; this.filmMesh = film;
    const drops = new THREE.Mesh(g, this.dropMat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthTest: false, depthWrite: false, vertexShader,
      // 굴절: 방금 그린 화면을 물방울 모양대로 비틀어 다시 보여 준다
      fragmentShader: `uniform sampler2D uFrame; uniform float uWet, uAge, uSeed, uBend; uniform vec4 uView; varying vec2 vUv;
vec3 hash3(vec2 p){ vec3 q = vec3(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)), dot(p, vec2(419.2, 371.9))); return fract(sin(q + uSeed) * 43758.5453); }
float edge;
vec3 layer(vec2 p, float cell, float keep){ vec2 q = p / cell; vec2 id = floor(q); vec3 best = vec3(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 i = id + vec2(float(x), float(y)); vec3 h = hash3(i); if (h.z > keep * edge) continue;
    float run = max(0., uAge - .25 - h.x * .8) * (.25 + h.y) * step(.45, h.y) * 1.3; vec2 c = i + .5 + (h.xy - .5) * .7; c.y -= run; float rad = (.14 + .24 * h.z / keep) * (1. - smoothstep(.5 + h.x * .6, 1.3 + h.x * .5, uAge)) * smoothstep(0., .07, uAge - h.x * .05);
    vec2 d = (q - c) / vec2(1., 1. + min(.8, run * .8)); d *= 1. + .10 * sin(atan(d.y, d.x) * 2. + h.x * 6.3); float l = length(d); if (l < rad) { float z = sqrt(1. - (l / rad) * (l / rad)); best = vec3(d / rad, z); }
    float w = rad * .45; if (run > .05 && abs(q.x - c.x) < w && q.y > c.y && q.y < c.y + run * .8 && best.z == 0.) best = vec3((q.x - c.x) / w * .7, 0., .35); }
  return best; }
void main(){ vec2 px = vUv * uView.xy; float band = uView.y - uView.z - uView.w; vec2 m = (px - vec2(uView.x * .5, uView.w + band * .42)) / vec2(uView.x * .5, band * .5);
  edge = smoothstep(.35, 1.1, length(m)); // 가운데의 나는 가리지 않는다
  vec3 d = layer(px, 96., .60); if (d.z == 0.) d = layer(px + 37., 44., .42); if (d.z == 0.) d = layer(px + 11., 20., .22); if (d.z == 0.) discard;
  float rim = 1. - d.z, shine = .9 * smoothstep(.26, .10, length(d.xy - vec2(-.38, .45))) + .35 * smoothstep(.25, .05, length(d.xy - vec2(.4, -.5)));
  vec3 bg = mix(vec3(.55, .80, .96), texture2D(uFrame, clamp(vUv - d.xy * vec2(.05, .025) * (.5 + rim), 0., 1.)).rgb, uBend); vec3 c = bg * (1.12 - .5 * rim * rim) + vec3(.05, .11, .17) * (1. - rim) + shine;
  gl_FragColor = vec4(c, uWet * mix(.55 + .4 * rim, 1., uBend)); }`,
    })); drops.frustumCulled = false; this.drops = drops; this.lensScene.add(film, drops);
  }
  /** 내 화면에 물이 튄다 */
  wetLens() { this.lens.wet = 1; this.lens.age = 0; this.lensU.uSeed.value = floor(random() * 50); }

  /** 본 장면을 그린 뒤 화면 위에 덧그린다. → 그리기 횟수 */
  drawLens(renderer, w, h, top, bottom, rich) {
    const L = this.lens, u = this.lensU; this.drops.visible = L.wet > 0.01; this.filmMesh.visible = L.cold + L.ice + L.rush + L.flash > 0.01; if (!this.drops.visible && !this.filmMesh.visible) return 0;
    u.uView.value.set(w, h, top, bottom); u.uWet.value = L.wet; u.uAge.value = L.age; u.uIce.value = L.ice; u.uRush.value = L.rush; u.uCold.value = L.cold; u.uFlash.value = L.flash; u.uBend.value = rich && this.drops.visible ? 1 : 0;
    if (u.uBend.value) {
      const W = renderer.domElement.width, H = renderer.domElement.height; if (!this.frame || this.frame.image.width !== W || this.frame.image.height !== H) { this.frame?.dispose(); this.frame = u.uFrame.value = new THREE.FramebufferTexture(W, H); this.frame.minFilter = this.frame.magFilter = THREE.LinearFilter; }
      renderer.copyFramebufferToTexture(this.frame);
    }
    renderer.autoClear = false; renderer.render(this.lensScene, this.lensCamera); renderer.autoClear = true; return (this.drops.visible ? 1 : 0) + (this.filmMesh.visible ? 1 : 0);
  }
  dropFrame() { this.frame?.dispose(); this.frame = this.lensU.uFrame.value = null; }

  setQuality(q) { this.share = [0.4, 0.75, 1][q]; }
  clear() { for (const set of [this.bit, this.mark]) { set.aFrom.array.fill(-99); set.aFrom.needsUpdate = true; } this.crown.array.fill(-99); this.crown.needsUpdate = true; this.flying.length = 0; Object.assign(this.lens, { wet: 0, ice: 0, rush: 0, cold: 0, flash: 0, age: 9 }); }

  /** real: 타격 멈춤과 상관없이 흐르는 진짜 시간 */
  update(dt, real) {
    this.time.value += dt; const L = this.lens; L.age += real; if (L.age > 1.2) L.wet = max(0, L.wet - real * 1.8); L.ice *= exp(-3.6 * real); L.flash *= exp(-20 * real);
    let n = 0;
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i], was = f.t; f.t += dt; const u = min(1, f.t / f.sec), p = this._p.lerpVectors(f.from, f.to, u); p.y += f.high * 4 * u * (1 - u);
      if (f.trail === undefined || f.t - f.trail > 0.03) { f.trail = f.t; if (this.share > 0.5 || f.big > 1) this.emit(BIT.water, p.x, p.y, p.z, 0, 0, 0, 0.2 * f.big, 0.25, 4, 0xbfeaff); }
      if (u >= 1) { this.flying.splice(i, 1); f.land(f); continue; }
      const s = f.big * (0.9 + 0.5 * u), wob = 1 + 0.12 * sin(f.t * 40); this._e.set(f.t * 9 + f.spin, f.spin, f.t * 6);
      this.balls.setMatrixAt(n, this._m.compose(p, this._q.setFromEuler(this._e), this._s.set(s * wob, s / wob, s * wob))); this.balls.setColorAt(n, this._c.set(f.hue)); n++;
    }
    this.balls.count = n; this.balls.visible = n > 0; if (n) { this.balls.instanceMatrix.needsUpdate = true; this.balls.instanceColor.needsUpdate = true; }
    if (this.fresh) { this.fresh = false; for (const k in this.bit) this.bit[k].needsUpdate = true; }
  }
}
