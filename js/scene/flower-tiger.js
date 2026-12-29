// 술래 호랑이: 뼈 26개를 매 프레임 계산해 한 덩어리 모델을 움직인다(그리기 1번 + 그림자 1번).
// 모델은 발밑이 원점, 앞이 +z, 키 약 8.6m. 몸짓은 "목표값으로 튕기듯 다가가기"로 이어져 어느 순간에 바뀌어도 매끄럽다.
import * as THREE from "../vendor/three.module.min.js";
import { smooth } from "./pose.js";

const { sin, cos, abs, min, max, exp, floor, PI } = Math;

// 뼈: [이름, 부모, 관절 위치]. 순서는 모델에 적힌 번호와 같다(바꾸지 않는다)
const RIG = [
  ["root", -1, 0, 2.2, 0], ["torso", 0, 0, 2.4, 0], ["head", 1, 0, 4.75, 0], ["jaw", 2, 0, 5.55, 0.55],
  ["earL", 2, 1.2, 7.45, -0.1], ["earR", 2, -1.2, 7.45, -0.1], ["lidL", 2, 0.82, 6.55, 1.36], ["lidR", 2, -0.82, 6.55, 1.36],
  ["pupL", 2, 0.82, 6.55, 1.36], ["pupR", 2, -0.82, 6.55, 1.36], ["browL", 2, 0.8, 7.42, 1.75], ["browR", 2, -0.8, 7.42, 1.75],
  ["armL", 1, 1.3, 4.15, 0], ["foreL", 12, 2.4, 2.95, 0.1], ["armR", 1, -1.3, 4.15, 0], ["foreR", 14, -2.4, 2.95, 0.1],
  ["legL", 0, 0.82, 2, 0], ["footL", 16, 0.88, 0.5, -0.1], ["legR", 0, -0.82, 2, 0], ["footR", 18, -0.88, 0.5, -0.1],
  ...Array.from({ length: 6 }, (_, i) => [`tail${i}`, i ? 19 + i : 0, 0, 2.15, -1.25 - 0.68 * i]),
];
const N = RIG.length;
const HAND = { x: 3.0, y: 1.34, z: 0.43 }; // 처음 자세에서 앞발 가운데(왼쪽)

// 앞발을 둘 곳 [x, y, z, 팔꿈치 방향 x, y, z]. 몸통 기준, 왼손. 오른손은 x를 뒤집는다
const REACH = {
  rest: [2.7, 1.75, 0.9, 1, -0.2, -0.6],
  cover: [1.0, 5.95, 2.2, 1, 0.45, -0.1],
  claw: [3.0, 5.7, 1.7, 0.7, -0.8, -0.3],
  hip: [1.75, 2.95, 0.75, 1, 0.1, -0.5],
  shade: [1.35, 7.35, 2.3, 1, 0.3, 0.1],
  wind: [2.6, 6.6, -1.4, 0.8, 0.3, -0.6],
  fling: [1.5, 4.2, 3.2, 0.6, -0.4, -0.3],
  up: [2.3, 7.3, 0.7, 0.8, -0.2, -0.3],
  clap: [0.35, 4.6, 2.75, 1, -0.3, -0.2],
  wave: [3.0, 6.7, 0.9, 0.9, -0.5, -0.2],
};

const SKIN_GLSL = /* glsl */ `
uniform float uSize;
uniform vec4 uBone[${N * 3}]; attribute vec4 aSkin;
vec4 row(int b, int r){ return uBone[b * 3 + r]; }
void skin(inout vec3 p, inout vec3 n){
  int a = int(aSkin.x + .5), b = int(aSkin.y + .5); float w = aSkin.z / 255.;
  vec4 x = mix(row(a, 0), row(b, 0), w), y = mix(row(a, 1), row(b, 1), w), z = mix(row(a, 2), row(b, 2), w);
  vec4 q = vec4(p * uSize, 1.); p = vec3(dot(x, q), dot(y, q), dot(z, q));
  n = normalize(vec3(dot(x.xyz, n), dot(y.xyz, n), dot(z.xyz, n)));
}`;

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _m = new THREE.Matrix4();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _inv = new THREE.Quaternion();

/** 한 값을 용수철처럼 목표로 보낸다 */
class Spring {
  constructor(v = 0, stiff = 120, damp = 14) { this.v = v; this.u = 0; this.goal = v; this.k = stiff; this.d = damp; }
  step(dt) { this.u += ((this.goal - this.v) * this.k - this.u * this.d) * dt; this.v += this.u * dt; return this.v; }
}

export class Tiger {
  constructor(parent, models, map, sun) {
    this.bones = RIG.map(([, up, x, y, z]) => ({
      up, at: new THREE.Vector3(x, y, z), rx: 0, ry: 0, rz: 0, off: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1), quat: null, world: new THREE.Matrix4(),
    }));
    this.is = Object.fromEntries(RIG.map(([name], i) => [name, this.bones[i]]));
    this.rows = Array.from({ length: N * 3 }, () => new THREE.Vector4());
    const uBone = { value: this.rows }, uSize = { value: models.tiger.userData.size };

    const m = new THREE.MeshLambertMaterial({ map });
    m.onBeforeCompile = (s) => {
      s.uniforms.uBone = uBone; s.uniforms.uSize = uSize; s.uniforms.uRim = this.rim;
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${SKIN_GLSL}`)
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal = normal, posed = position;\nskin(posed, objectNormal);")
        .replace("#include <begin_vertex>", "vec3 transformed = posed;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uRim;").replace("#include <emissivemap_fragment>",
        "float rim = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 2.4);\ntotalEmissiveRadiance += (diffuseColor.rgb * .7 + .15) * rim * uRim;");
    };
    this.rim = { value: new THREE.Color(0.6, 0.5, 0.42) };
    this.group = new THREE.Group(); parent.add(this.group);
    this.mesh = new THREE.Mesh(models.tiger, m); this.mesh.frustumCulled = false; this.group.add(this.mesh);
    this.shadow = new THREE.Mesh(models.tiger, new THREE.ShaderMaterial({
      uniforms: { uBone, uSize, uSun: { value: sun } },
      vertexShader: `${SKIN_GLSL}\nuniform vec3 uSun; void main(){ vec3 p = position, n = normal; skin(p, n); vec4 w = modelMatrix * vec4(p, 1.);
        w.xz -= uSun.xz / uSun.y * max(w.y, 0.); w.y = .03; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: "void main(){ gl_FragColor = vec4(.16, .06, .16, .34); }",
      transparent: true, depthWrite: false,
      stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp,
    }));
    this.shadow.frustumCulled = false; this.shadow.renderOrder = 6; this.group.add(this.shadow);

    this.hands = [1, -1].map((side) => ({
      side, pos: new THREE.Vector3(HAND.x * side, HAND.y, HAND.z), vel: new THREE.Vector3(), pole: new THREE.Vector3(side, 0, -0.3),
      act: "", at: 0, aim: new THREE.Vector3(), upper: this.is[side > 0 ? "armL" : "armR"], fore: this.is[side > 0 ? "foreL" : "foreR"], world: new THREE.Vector3(),
    }));
    for (const h of this.hands) { h.upper.quat = new THREE.Quaternion(); h.fore.quat = new THREE.Quaternion(); }
    this.squash = new Spring(1, 260, 15); this.yaw = PI; this.headYaw = 0; this.eyes = [new THREE.Vector3(), new THREE.Vector3()];
    this.tail = Array.from({ length: 6 }, () => ({ x: 0, y: 0 }));
    this.gaze = new THREE.Vector3(0, 0, 30); // 노려보는 곳(세계 좌표)
    this.v = { lean: 0, nod: 0, jaw: 0, lid: 0, brow: 0, ear: 0, pupil: 1, sway: 0, hop: 0, roll: 0, peek: 0 };
    this.reset();
  }

  reset() { this.t = 0; this.pose = "away"; this.since = 9; this.glow = 0; this.nextHand = 0; this.startled = 9; this.landed = true; this.beat = -1; this.beatAge = 9; this.said = 0; this.pace = 3; this.stuck = 0; for (const h of this.hands) h.act = ""; }
  setQuality(q) { this.shadow.visible = q > 0; }

  /** 물풍선을 던지고 그 사람을 가리킨다. at: 세계 좌표 → 풍선이 나오는 자리 */
  toss(at) {
    const h = this.hands[at.x > this.group.position.x + 1 ? 0 : at.x < this.group.position.x - 1 ? 1 : (this.nextHand ^= 1)];
    h.act = "toss"; h.at = 0; h.aim.copy(at); this.squash.u -= 1.2;
    return h.world;
  }
  startle() { this.startled = 0; this.squash.u += 5; }

  ease(name, goal, rate, dt) { this.v[name] += (goal - this.v[name]) * (1 - exp(-rate * dt)); }

  /**
   * mood: 'chant' 나무를 보고 외침 | 'turn' | 'look' | 'back' | 'idle' 대기실 | 'cheer' 시상식
   * said: 외친 정도 0..1. 돌려주는 값: { beat: 이번 프레임에 새로 난 글자 번호(-1이면 없음), thump: 쿵 내려앉음 }
   */
  update(dt, mood, said, look) {
    const v = this.v, is = this.is, out = { beat: -1, thump: false };
    if (mood !== this.pose) { this.pose = mood; this.since = 0; if (mood === "turn") { this.landed = false; this.squash.u += 6; } }
    this.since += dt; this.t += dt; this.beatAge += dt; this.startled += dt;
    const t = this.t, s = this.since, facing = mood === "turn" || mood === "look", chant = mood === "chant" || mood === "back";

    // 글자마다 박자
    if (chant && said > 0) {
      const b = min(9, floor(said * 10));
      if (b !== this.beat) { this.beat = b; this.beatAge = 0; out.beat = b; this.squash.u -= b === 9 ? 0.5 : 1.7; }
    } else this.beat = -1;
    this.listen(dt, chant ? said : 0);
    const lazy = chant ? 1 - smooth(2, 3, this.pace) : 0, wild = chant ? smooth(4, 6.8, this.pace) : 0, stuck = this.stuck; // 느긋하게, 휘리릭, 뜸 들이기
    const peek = smooth(0.32, 0.46, stuck) * (1 - smooth(0.8, 0.92, stuck)), twitch = stuck > 0.1 ? max(0, sin(stuck * 26)) * (sin(stuck * 8.3) > 0 ? 1 : 0) : 0;
    const side = this.beat % 2 ? 1 : -1, tap = exp(-this.beatAge * (5 + this.pace)) * (stuck > 0.1 ? 0 : 1), coil = mood === "chant" ? smooth(0.84, 0.99, said) : 0;

    // 몸 돌리기. 돌아볼 때는 휙 지나쳤다가 되돌아온다
    if (mood === "turn" || (mood === "look" && s < 0.6)) {
      const u = mood === "turn" ? s : s + 0.3;
      this.yaw = (PI + 0.22) * exp(-12 * u) * cos(13.5 * u);
      v.hop = u < 0.24 ? 0.9 * sin((u / 0.24) * PI) : 0;
      if (u >= 0.22 && !this.landed) { this.landed = true; out.thump = true; this.squash.v = 0.8; this.squash.u = -2; }
    } else if (facing || mood === "idle" || mood === "cheer") { this.yaw += (0 - this.yaw) * (1 - exp(-8 * dt)); v.hop = 0; }
    else { const u = mood === "back" ? s : 9; this.yaw = PI * smooth(0, 0.42, u) + 0.22 * coil; v.hop = u < 0.42 ? 0.35 * abs(sin((u / 0.42) * PI * 2)) : 0.3 * wild * abs(sin(t * 19)); }
    if (this.startled < 0.45) v.hop = max(v.hop, 1.1 * sin((this.startled / 0.45) * PI));
    if (mood === "cheer") v.hop = 0.55 * abs(sin(t * 5.2));

    const shock = this.startled < 0.9 ? 1 - smooth(0.55, 0.9, this.startled) : 0, roar = mood === "turn" || (mood === "look" && s < 0.55) ? 1 : 0;
    const wary = facing ? 1 : 0;
    this.ease("lean", chant ? 0.13 + 0.1 * coil + 0.03 * tap - 0.05 * lazy : roar ? 0.2 : facing ? 0.1 + 0.03 * sin(t * 2) : 0.02 * sin(t * 1.9), roar ? 22 : 10, dt);
    this.ease("nod", chant ? 0.2 - 0.17 * tap + 0.12 * coil + 0.05 * wild * sin(t * 44) : roar ? -0.06 : facing ? 0.14 : 0.04 * sin(t * 1.4), 12, dt);
    this.ease("roll", chant ? (stuck > 0.1 ? 0.03 : side * (0.1 + 0.12 * lazy)) * (1 - coil) : mood === "idle" ? 0.12 * sin(t * 1.1) : mood === "cheer" ? 0.12 * sin(t * 5.2) : 0, chant ? 9 - 5.5 * lazy + 12 * wild : 9, dt);
    this.ease("jaw", shock ? 0.4 : roar ? 0.55 : mood === "cheer" ? 0.35 : mood === "idle" ? 0.16 + 0.05 * sin(t * 2.4) : facing ? 0.1 : 0.06 + 0.46 * tap, roar ? 30 : 14, dt);
    const blink = facing ? 0 : smooth(0.95, 0.97, (t * 0.27) % 1) * (1 - smooth(0.985, 1, (t * 0.27) % 1));
    this.ease("lid", shock ? -0.5 : roar ? -0.15 : facing ? 1.0 : mood === "cheer" ? 0.25 : blink * 1.7, 18, dt);
    this.ease("brow", shock ? -0.7 : facing ? 1 : mood === "cheer" ? -0.5 : -0.15, 16, dt);
    this.ease("ear", shock ? 0.4 : roar ? -0.5 : facing ? -0.25 : 0.12 * sin(t * 2.2) * (1 - wild) + 0.25 * tap + 0.7 * twitch, stuck > 0.1 ? 40 : 14, dt);
    this.ease("pupil", shock || roar ? 0.62 : facing ? 0.72 : 1, 14, dt);
    this.glow += ((facing && s > (mood === "turn" ? 0.08 : 0) ? 1 : 0) - this.glow) * (1 - exp(-(facing ? 22 : 9) * dt));

    // 눈길: 들판을 훑다가, 걸린 사람이 있으면 그쪽을 본다
    let hy = 0;
    if (facing) hy = max(-0.75, min(0.75, Math.atan2(look.x - this.group.position.x, look.z - this.group.position.z)));
    else if (mood === "idle") hy = 0.4 * sin(t * 0.6);
    this.ease("peek", chant ? peek : 0, 20, dt);
    this.headYaw += (hy - this.headYaw) * (1 - exp(-(facing ? 13 : 7) * dt));

    this.squash.goal = 1 - 0.05 * coil; this.squash.step(min(dt, 1 / 40)); const q = max(0.72, min(1.25, this.squash.v));
    const breath = 0.012 * sin(t * 2.4);
    is.root.ry = 0; is.root.off.set(0, v.hop - (1 - q) * 1.6, 0); is.root.rz = 0;
    is.torso.rx = v.lean; is.torso.rz = v.roll * 0.5 + 0.15 * wild * sin(t * 29 + 1.3); is.torso.ry = this.headYaw * 0.3 + v.peek * 0.35 + (chant ? 0.24 * wild * sin(t * 29) + side * 0.1 * lazy * (1 - coil) : 0); is.torso.scale.set(1 + (1 - q) * 0.5, q + breath, 1 + (1 - q) * 0.5);
    is.head.rx = v.nod - v.lean * 0.5; is.head.ry = this.headYaw * 0.7 + v.peek * 1.0; is.head.rz = v.roll; is.head.scale.setScalar(1.02 + (q - 1) * 0.25);
    is.jaw.rx = v.jaw;
    for (const [k, L] of [[1, "L"], [-1, "R"]]) {
      is["ear" + L].rz = -k * (v.ear * 0.6); is["ear" + L].rx = -v.ear * 0.3 + (facing ? 0.05 * sin(t * 31 + k) * smooth(0.8, 0, s) : 0);
      is["lid" + L].rx = -1.12 + v.lid * 1.05; is["lid" + L].rz = -k * 0.24 * max(0, v.brow);
      is["pup" + L].ry = 0.16 * sin(t * 2.1) * wary * 0.5 + (this.headYaw - is.head.ry) * 0.4; is["pup" + L].rx = -0.05; is["pup" + L].scale.set(v.pupil, v.pupil, 1);
      const b = is["brow" + L]; b.rz = k * 0.5 * v.brow; b.off.set(-k * 0.06 * v.brow, -0.3 * v.brow, 0.1); b.scale.set(1.08, 1.15, 1.1);
      // 다리: 뛰면 접히고, 박자마다 한 발씩 땅을 두드린다
      const beatUp = chant && this.beat >= 0 && k === side ? smooth(0, 0.35, this.beatAge) * (1 - coil) : 0;
      is["leg" + L].rx = -v.hop * 0.35 * k - beatUp * 0.05; is["leg" + L].rz = facing ? k * 0.12 : 0; is["leg" + L].off.set(0, max(0, -is.root.off.y) * 0.72 , 0);
      is["leg" + L].scale.set(1, max(0.7, 1 + min(0, is.root.off.y) * 0.32), 1);
      is["foot" + L].rx = v.hop > 0.05 ? 0.5 * min(1, v.hop) : -0.34 * beatUp; is["foot" + L].off.set(0, max(0, -is.root.off.y) * 0.05, 0);
    }
    this.moveTail(dt, t, tap, side, facing, coil, roar, mood, lazy, wild, twitch);
    this.moveHands(dt, t, mood, s, roar, shock, tap);
    this.solve();
    return out;
  }

  /** 외침을 듣는다. pace: 지금 1초에 몇 글자, stuck: 말을 멈춘 지 몇 초. 귀에 들린 만큼만 쓰므로 어떤 외침인지 미리 새지 않는다 */
  listen(dt, said) {
    const step = said - this.said; this.said = said;
    if (said <= 0 || step < 0) { this.pace = 3; this.stuck = 0; return; }
    if (step > 0) { this.stuck = 0; this.pace += (min(9, (step * 10) / max(dt, 1e-3)) - this.pace) * (1 - exp(-7 * dt)); } else if (dt > 0) this.stuck += dt;
  }

  moveTail(dt, t, tap, side, facing, coil, roar, mood, lazy, wild, twitch) {
    for (let i = 0; i < 6; i++) {
      const b = this.is[`tail${i}`], c = this.tail[i], lag = i * 0.42;
      let up = i === 0 ? 0.1 : 0.3, wag = 0.16 * sin(t * 2.2 - lag);
      if (mood === "chant" || mood === "back") { wag = side * (0.3 * (1 - tap) - 0.12) * (1 - coil) + 0.05 * sin(t * 3 - lag) + 0.22 * lazy * sin(t * 1.9 - lag) + 0.55 * wild * sin(t * 24 - lag * 2); if (this.stuck > 0.1) wag = i > 3 ? 0.7 * twitch : 0; up += coil * 0.16; }
      else if (roar) { up = i === 0 ? 1.0 : 0.12; wag = 0.1 * sin(t * 40 + i); }
      else if (facing) { up = i === 0 ? 0.8 : 0.26; wag = 0.24 * sin(t * 4.6 - lag); }
      else if (mood === "cheer") wag = 0.3 * sin(t * 7 - lag);
      const k = 1 - exp(-(11 - i) * dt);
      c.x += (up - c.x) * k; c.y += (wag - c.y) * k; b.rx = c.x; b.ry = c.y + (i < 3 ? 0.36 : 0.1); // 등의 글씨를 가리지 않게 옆으로 뺀다
    }
  }

  moveHands(dt, t, mood, s, roar, shock, tap) {
    const v = this.v;
    for (const h of this.hands) {
      const left = h.side > 0; let goal = REACH.rest, stiff = 190, damp = 21, jx = 0, jy = 0;
      if (h.act === "toss") {
        h.at += dt; goal = h.at < 0.07 ? REACH.wind : REACH.fling; stiff = 900; damp = 42;
        if (h.at > 0.75) h.act = "";
      } else if (shock) { goal = REACH.up; jy = 0.25 * sin(t * 34 + h.side); stiff = 420; }
      else if (roar) { goal = REACH.claw; jy = 0.12 * sin(t * 38 + h.side); stiff = 620; damp = 34; }
      else if (mood === "chant" || mood === "back") { goal = REACH.cover; jy = -0.12 * tap; jx = v.peek * 0.7 * (left ? 0 : 1); stiff = 230; }
      else if (mood === "look") goal = left ? REACH.hip : REACH.shade;
      else if (mood === "idle") { goal = left ? REACH.hip : REACH.wave; if (!left) { jx = 0.75 * sin(t * 6.5); jy = 0.2 * cos(t * 13); } }
      else if (mood === "cheer") { goal = REACH.clap; jx = 0.55 * abs(sin(t * 7.8)); }
      _a.set(goal[0] * h.side + jx * h.side, goal[1] + jy, goal[2]);
      if (h.act === "toss" && h.at >= 0.07) { // 던진 손으로 그 사람을 가리킨다
        _b.copy(h.aim).sub(this.group.position); const c = cos(-this.yaw), n = sin(-this.yaw), x = _b.x * c + _b.z * n, z = _b.z * c - _b.x * n;
        _b.set(x - h.side * 1.3, 1.2 - 4.15, z).normalize(); _a.set(h.side * 1.3, 4.35, 0.1).addScaledVector(_b, 3.3);
      }
      const steps = dt > 0.02 ? 3 : 1, e = dt / steps;
      for (let i = 0; i < steps; i++) { h.vel.addScaledVector(_b.copy(_a).sub(h.pos), stiff * e).multiplyScalar(exp(-damp * e)); h.pos.addScaledVector(h.vel, e); }
      h.pole.lerp(_b.set(goal[3] * h.side, goal[4], goal[5]), 1 - exp(-14 * dt));
      this.bend(h);
    }
  }

  /** 어깨·팔꿈치 두 마디가 앞발을 목표에 갖다 대게 한다(몸통 좌표) */
  bend(h) {
    const S = h.upper.at, E = h.fore.at, U = S.distanceTo(E), hand = _d.set(HAND.x * h.side, HAND.y, HAND.z), F = E.distanceTo(hand);
    const to = _a.copy(h.pos).sub(S), far = min((U + F) * 0.995, max(0.8, to.length())); to.normalize();
    const a = (U * U + far * far - F * F) / (2 * far), lift = Math.sqrt(max(0, U * U - a * a));
    const side = _b.copy(h.pole).addScaledVector(to, -h.pole.dot(to)).normalize();
    const elbow = _c.copy(S).addScaledVector(to, a).addScaledVector(side, lift);
    const d0 = new THREE.Vector3().subVectors(E, S).normalize(), d1 = new THREE.Vector3().subVectors(elbow, S).normalize();
    h.upper.quat.setFromUnitVectors(d0, d1);
    const f0 = hand.sub(E).normalize(), f1 = to.multiplyScalar(far).add(S).sub(elbow).normalize();
    h.fore.quat.setFromUnitVectors(f0, f1).premultiply(_inv.copy(h.upper.quat).invert()); // 위팔 기준으로
  }

  solve() {
    for (let i = 0; i < N; i++) {
      const b = this.bones[i];
      if (b.quat) _q.copy(b.quat); else _q.setFromEuler(_e.set(b.rx, b.ry, b.rz));
      _m.compose(_p.copy(b.at).add(b.off), _q, b.scale); // 관절을 축으로 돌고 늘어난다
      _s.copy(b.at).negate(); _m.multiply(new THREE.Matrix4().makeTranslation(_s.x, _s.y, _s.z));
      if (b.up >= 0) b.world.multiplyMatrices(this.bones[b.up].world, _m); else b.world.copy(_m);
      const e = b.world.elements, r = i * 3;
      for (let k = 0; k < 3; k++) this.rows[r + k].set(e[k], e[4 + k], e[8 + k], e[12 + k]);
    }
    this.group.rotation.y = this.yaw; this.group.updateMatrixWorld();
    const M = this.group.matrixWorld;
    [this.is.pupL, this.is.pupR].forEach((b, k) => this.eyes[k].set(k ? -0.8 : 0.8, 6.5, 2.1).applyMatrix4(b.world).applyMatrix4(M));
    for (const h of this.hands) h.world.set(HAND.x * h.side, HAND.y, HAND.z).applyMatrix4(h.fore.world).applyMatrix4(M);
  }
}
