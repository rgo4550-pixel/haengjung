// 먼지, 내 선수 표시(고리+화살표), 1등 왕관, 시상식 꽃가루
import * as THREE from "../vendor/three.module.min.js";
import { Builder, mat } from "./geo.js";
import { crownGeometry } from "./models.js";
import { PODIUM } from "./world.js";

const DUST = 110, CONFETTI = 260;

export class Effects {
  constructor(scene, ch) {
    this.ch = ch; this.time = { value: 0 };

    // 먼지: 인스턴스마다 [x, y, z, 태어난 시각], 크기는 따로
    const quad = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
    g.index = quad.index; g.setAttribute("position", quad.attributes.position);
    this.dustBorn = new THREE.InstancedBufferAttribute(new Float32Array(DUST * 4).fill(-99), 4);
    this.dustDir = new THREE.InstancedBufferAttribute(new Float32Array(DUST * 4), 4);
    g.setAttribute("aBorn", this.dustBorn); g.setAttribute("aDir", this.dustDir); g.instanceCount = DUST;
    this.dust = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uTime: this.time }, transparent: true, depthWrite: false,
      vertexShader: `uniform float uTime; attribute vec4 aBorn, aDir; varying vec2 vP; varying float vA;
void main(){ float t = (uTime - aBorn.w) / .55; vP = position.xy * 2.; vA = (t >= 0. && t < 1.) ? (1. - t) * (1. - t) : 0.;
  vec3 c = aBorn.xyz + aDir.xyz * (1. - (1. - t) * (1. - t)); vec4 v = viewMatrix * vec4(c, 1.); v.xy += position.xy * aDir.w * (.5 + t * 1.5);
  gl_Position = vA > 0. ? projectionMatrix * v : vec4(2., 2., 2., 1.); }`,
      fragmentShader: "varying vec2 vP; varying float vA; void main(){ float d = 1. - smoothstep(.55, 1., length(vP)); gl_FragColor = vec4(1., .86, .74, d * vA * .8); }",
    }));
    this.dust.frustumCulled = false; this.dust.renderOrder = 20; scene.add(this.dust);
    this.next = 0; this.timer = 0;

    // 내 자리 고리와 화살표
    const ring = new THREE.RingGeometry(0.78, 0.92, 32); ring.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: 0xffe600, transparent: true, opacity: 0.9, depthWrite: false }));
    this.ring.renderOrder = 7;
    const a = new Builder();
    a.add(new THREE.ConeGeometry(0.34, 0.52, 4), { color: 0xffe600, m: mat(0, 0.26, 0, Math.PI, Math.PI / 4), flat: true });
    this.arrow = new THREE.Mesh(a.build(), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x8a6a00 }));
    this.crown = new THREE.Mesh(crownGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x6b3d00 }));
    scene.add(this.ring, this.arrow, this.crown);
    this.leader = -1;

    // 1등 발표 때 쏟아지는 꽃가루
    const piece = new THREE.PlaneGeometry(0.16, 0.1), cg = new THREE.InstancedBufferGeometry();
    cg.index = piece.index; cg.setAttribute("position", piece.attributes.position);
    const seed = new Float32Array(CONFETTI * 4), col = new Float32Array(CONFETTI * 3), c = new THREE.Color();
    const cols = [0xff4f4f, 0xffd21f, 0x3aa0ff, 0x5ccf5c, 0xff8fc0, 0xffffff, 0xa77be8];
    for (let i = 0; i < CONFETTI; i++) {
      seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4); c.set(cols[i % 7]).toArray(col, i * 3);
    }
    cg.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 4)); cg.setAttribute("aCol", new THREE.InstancedBufferAttribute(col, 3));
    cg.instanceCount = CONFETTI;
    this.confettiAge = { value: 0 };
    this.confetti = new THREE.Mesh(cg, new THREE.ShaderMaterial({
      uniforms: { uAge: this.confettiAge }, side: THREE.DoubleSide,
      vertexShader: `uniform float uAge; attribute vec4 aSeed; attribute vec3 aCol; varying vec3 vC;
void main(){ float t = uAge * (.75 + aSeed.w * .5) + aSeed.y * 5.; float fall = mod(t * 1.7, 9.5);
  float a = t * (3. + aSeed.z * 5.), b = t * (2. + aSeed.x * 4.); vec3 p = position;
  p.yz = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.yz; p.xy = mat2(cos(b), sin(b), -sin(b), cos(b)) * p.xy;
  p += vec3((aSeed.x - .5) * 11. + sin(t * 1.6) * .5, 9.5 - fall, (aSeed.z - .5) * 8. + 1.5 + cos(t * 1.3) * .4);
  vC = aCol * (.75 + .25 * abs(cos(a))); float on = step(aSeed.y * 1.6, uAge);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p * vec3(1.), 1.) * on; }`,
      fragmentShader: "varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.);\n#include <colorspace_fragment>\n}",
    }));
    this.confetti.position.set(0, 0, PODIUM.z); this.confetti.frustumCulled = false; this.confetti.visible = false; scene.add(this.confetti);
  }

  puff(i, power) {
    const D = this.ch.data, o = i * 32, k = this.next; this.next = (k + 1) % DUST;
    this.dustBorn.setXYZW(k, D[o] + (Math.random() - 0.5) * 0.35, 0.12, D[o + 2] + 0.25, this.time.value);
    this.dustDir.setXYZW(k, (Math.random() - 0.5) * 0.9, 0.2 + Math.random() * 0.35 * power, 0.5 + power * 0.8, 0.28 + 0.4 * power);
    this.dustBorn.needsUpdate = this.dustDir.needsUpdate = true;
  }

  /** 아무 곳에나 먼지 한 뭉치: 위치, 퍼지는 방향, 크기 */
  dustAt(x, y, z, dx, dy, dz, size) {
    const k = this.next; this.next = (k + 1) % DUST;
    this.dustBorn.setXYZW(k, x, y, z, this.time.value); this.dustDir.setXYZW(k, dx, dy, dz, size);
    this.dustBorn.needsUpdate = this.dustDir.needsUpdate = true;
  }

  punch(power) { const me = this.ch.myIdx; if (me >= 0 && this.ch.speed[me] > 0.8 && !this.ch.arrived[me]) this.puff(me, 0.35 + power * 0.65); }

  setConfetti(on, x = 0, z = PODIUM.z) { this.confetti.visible = on; this.confettiAge.value = 0; this.confetti.position.set(x, 0, z); }

  /** 이름표(화면에서 약 30px) 바로 위의 높이(m) */
  above(o, view) {
    const D = this.ch.data, dx = D[o] - view.pos.x, dy = 1.5 - view.pos.y, dz = D[o + 2] - view.pos.z;
    return 1.9 * D[o + 4] + (31 * Math.hypot(dx, dy, dz)) / view.focal;
  }

  update(dt, mode, view) {
    const t = (this.time.value += dt), ch = this.ch, D = ch.data, me = ch.myIdx, racing = mode === "race" || mode === "watch";
    if (this.confetti.visible) this.confettiAge.value += dt;

    if (racing && (this.timer -= dt) <= 0 && ch.present.length) { // 빨리 달리는 사람 발밑 먼지
      this.timer = 0.035;
      const i = ch.present[Math.floor(Math.random() * ch.present.length)];
      if (ch.speed[i] > 4 && !ch.arrived[i]) this.puff(i, 0.3);
    }

    const showMe = me >= 0 && mode !== "title" && mode !== "podium" && mode !== "tug-podium" && ch.has(me);
    this.ring.visible = this.arrow.visible = showMe;
    if (showMe) {
      const o = me * 32, s = D[o + 4], lift = this.above(o, view), lie = Math.sin(D[o + 25]) * 1.1 * s, pulse = 1 + 0.07 * Math.sin(t * 6);
      this.ring.position.set(D[o], 0.05, D[o + 2]); this.ring.scale.set(s * pulse * 0.85, 1, s * pulse * 0.85);
      this.arrow.position.set(D[o] + Math.sin(D[o + 3]) * lie, D[o + 31] * s + lift - 1.14 * s * (1 - Math.max(0, Math.cos(D[o + 25]) * Math.cos(D[o + 26]))) + 0.08 * Math.sin(t * 5), D[o + 2] + Math.cos(D[o + 3]) * lie); this.arrow.rotation.y = t * 2.4; this.arrow.scale.setScalar((lift - 1.9 * s) * 0.78); // 화면에서 늘 13px쯤
    }
    const king = mode === "podium" ? (ch.podiumAt[0] >= 0 ? ch.podiumIdx[0] : -1) : racing ? this.leader : -1;
    this.crown.visible = king >= 0 && ch.has(king);
    if (king === me) this.arrow.visible = false; // 내가 1등이면 화살표 자리에 왕관
    if (this.crown.visible) {
      const o = king * 32, s = D[o + 4], podium = mode === "podium";
      const y = podium ? D[o + 1] + (1.72 + D[o + 31]) * s : this.above(o, view) + D[o + 31] * s; // 경기 중에는 이름표 위
      this.crown.position.set(D[o], y, D[o + 2]);
      this.crown.rotation.y = t * 1.6; this.crown.scale.setScalar(s * (podium ? 1.15 : 0.85));
    }
  }
}
