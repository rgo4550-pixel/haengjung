// 무궁화 꽃이 피었습니다의 마당: 흐드러진 무궁화나무, 만국기, 담장, 바닥 선, 분위기(따뜻함 ↔ 서늘함)와 술래의 눈빛.
// 이 게임에 처음 들어올 때 한 번만 만들고, 나가면 숨긴다. 달리기·줄다리기만 하는 휴대폰에서는 아무것도 받지 않는다.
import * as THREE from "../vendor/three.module.min.js";
import { GOAL_M } from "../games/flower-rules.js";
import { Builder, FONT, canvasTexture, mat, seeded } from "./geo.js";
import { loadProps } from "./props.js";
import { PODIUM } from "./world.js";

export const GOAL_Z = PODIUM.z; // 도착선. 시상대도 같은 자리에 선다
export const START_Z = GOAL_Z + GOAL_M;
export const TIGER_Z = GOAL_Z - 5.2, TREE_Z = GOAL_Z - 9.6;
export const HALF = 9.5; // 선수들이 서는 폭의 절반
const SIDE = 13; // 만국기 기둥
const MODELS = new URL("../../assets/models/", import.meta.url).href;
const { abs, sin, cos, PI, max, min, exp, sqrt } = Math;

/** 낮의 따뜻한 빛과, 술래가 돌아본 순간의 서늘한 빛 */
const MOOD = {
  warm: { top: 0x3b9cf2, low: 0xc9ebff, fog: 0xffe6cc, sun: 0xffe3b4, sunI: 2.5, sky: 0xfff2f0, ground: 0xf3c6a2, hemiI: 2.15, cloud: 0xffffff },
  cold: { top: 0x101a44, low: 0x4f62a8, fog: 0x35457f, sun: 0xa9c2ff, sunI: 1.35, sky: 0x8ea6ea, ground: 0x3a3f70, hemiI: 1.45, cloud: 0x5f70ad },
};
const col = (hex) => new THREE.Color(hex);

/** 와이파이가 잠깐 끊겨도 몇 번 더 받아 본다 */
async function again(get, left = 4) {
  try { return await get(); } catch (e) { if (!left) throw e; await new Promise((r) => setTimeout(r, 1500)); return again(get, left - 1); }
}

export class FlowerField {
  constructor(scene, world) {
    this.scene = scene; this.world = world; this.time = { value: 0 }; this.calmTime = { value: 0 };
    this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group);
    this.shake = { value: 0 }; this.gust = { value: 0 }; this.chill = { value: 0 }; this.quality = 1; this.hidden = []; this.blow = 0;
    for (const m of Object.values(MOOD)) for (const k of ["top", "low", "fog", "sun", "sky", "ground", "cloud"]) m[k] = col(m[k]);
  }

  /** 처음 한 번: 모델과 그림을 받아 마당을 짓는다 */
  build() {
    return (this.ready ??= (async () => {
      const image = (name) => new THREE.TextureLoader().loadAsync(MODELS + name).then((t) => {
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.flipY = true; return t;
      });
      this.addGround(); this.addWall(); this.addStreet(); this.addEyes(); // 모델 없이도 되는 것부터
      const [models, tiger, props, bloom, flags] = await Promise.all([again(() => loadProps(MODELS + "flower.glb")), ...["tiger", "props", "bloom", "flags"].map((n) => again(() => image(`flower_${n}.webp`)))]);
      this.addTree(models, props, bloom); this.addTrunkShade(); this.addFlags(flags);
      return { models, tiger };
    })());
  }

  add(geometry, material, order = 0) { const m = new THREE.Mesh(geometry, material); m.renderOrder = order; this.group.add(m); return m; }

  /* ───────── 바닥 ───────── */
  addGround() {
    const { grassTex, sandTex } = this.world, long = GOAL_M + 74, mid = (START_Z + 24 + (TREE_Z - 26)) / 2;
    const flat = (w, l, x, z, map, size, order, color = 0xffffff) => {
      const g = new THREE.PlaneGeometry(w, l); g.rotateX(-PI / 2); g.translate(x, 0, z);
      const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / size, p.getZ(i) / size);
      return this.add(g, new THREE.MeshLambertMaterial({ map, color, depthWrite: false }), order);
    };
    flat(150, long + 40, 0, mid, grassTex, 9, -15, 0xeaf5d8);
    flat(26, long, 0, mid, sandTex, 7, -14, 0xffe9d2);

    // 그늘과 발길에 다져진 자국, 나무 아래 아롱진 그림자. 부드러운 그림 한 장
    const r = seeded(41), z0 = START_Z + 14, z1 = TREE_Z - 14, span = z0 - z1, paint = canvasTexture(256, 1024, (c, w, h) => {
      const X = (x) => (x / 34 + 0.5) * w, Z = (z) => ((z0 - z) / span) * h, blob = (x, z, rx, rz, color) => {
        c.save(); c.translate(X(x), Z(z)); c.scale((rx / 34) * w, (rz / span) * h); const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, color); g.addColorStop(1, color.replace(/[\d.]+\)$/, "0)")); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, 7); c.fill(); c.restore();
      };
      for (let i = 0; i < 26; i++) blob((r() - 0.5) * 20, START_Z - r() * GOAL_M, 2 + r() * 4, 3 + r() * 7, i % 2 ? "rgba(150,88,46,.10)" : "rgba(255,248,226,.16)");
      for (const s of [1, -1]) for (let i = 0; i < 30; i++) blob(s * (12.7 + r() * 0.8), z0 - r() * span, 1 + r(), 2 + r() * 2, "rgba(112,150,60,.30)");
      blob(-1, TREE_Z + 1, 17, 14, "rgba(70,24,70,.42)"); blob(0, TREE_Z + 1, 8, 7, "rgba(70,24,70,.30)");
      for (let i = 0; i < 46; i++) { const a = r() * 7, d = sqrt(r()) * 13; blob(cos(a) * d, TREE_Z + 2 + sin(a) * d * 0.85, 0.5 + r() * 0.9, 0.5 + r() * 0.9, i % 3 ? "rgba(255,232,190,.42)" : "rgba(255,170,205,.36)"); }
    }, { mip: false });
    const wash = new THREE.PlaneGeometry(34, span); wash.rotateX(-PI / 2); wash.translate(0, 0, (z0 + z1) / 2);
    this.add(wash, new THREE.MeshLambertMaterial({ map: paint, transparent: true, depthWrite: false }), -13);

    // 분필 선과 거리 숫자
    const words = ["출발", ...Array.from({ length: Math.ceil(GOAL_M / 10) - 1 }, (_, i) => `${(i + 1) * 10}m`)];
    const chalk = this.chalk = canvasTexture(1024, 1024, (c) => {
      c.fillStyle = "#fffdf6"; c.textAlign = "center"; c.textBaseline = "middle";
      words.forEach((s, i) => { c.font = `150px ${FONT}`; c.fillText(s, 256 + (i % 2) * 512, 100 + (i >> 1) * 190); });
      c.fillRect(0, 960, 1024, 40);
      c.globalCompositeOperation = "destination-out"; const q = seeded(8); // 분필 가루처럼 군데군데 지운다
      for (let i = 0; i < 2600; i++) { c.globalAlpha = q() * 0.55; c.beginPath(); c.arc(q() * 1024, q() * 1024, 1 + q() * 3.4, 0, 7); c.fill(); }
      c.globalAlpha = 1; c.globalCompositeOperation = "source-over";
    }, { aniso: 8 });
    const pos = [], uv = [], idx = [], line = [0.02, 0.98, 1 - 995 / 1024, 1 - 965 / 1024];
    const quad = (pts, [u0, u1, v0, v1]) => { const o = pos.length / 3; for (const [x, z] of pts) pos.push(x, 0, z); uv.push(u0, v0, u1, v0, u1, v1, u0, v1); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    const bar = (x, z, w, l, at) => quad([[x - w / 2, z + l / 2], [x + w / 2, z + l / 2], [x + w / 2, z - l / 2], [x - w / 2, z - l / 2]], at);
    const word = (i) => { const x = (i % 2) * 0.5, y = 1 - (100 + (i >> 1) * 190) / 1024; return [x + 0.02, x + 0.48, y - 0.085, y + 0.085]; };
    bar(0, START_Z, 23, 0.42, line); bar(0, START_Z + 2.4, 8, 3, word(0));
    for (let m = 10; m < GOAL_M; m += 10) { bar(0, START_Z - m, 23, 0.16, line); for (const s of [1, -1]) bar(s * 9.7, START_Z - m + 1.25, 5, 1.9, word(m / 10)); }
    for (let i = 0; i < 40; i++) { // 술래를 둘러싼 동그라미
      const a = (i / 40) * 2 * PI, b = ((i + 1) / 40) * 2 * PI, R = 5.6, W = 0.36, P = (t, q) => [sin(t) * q, TIGER_Z + cos(t) * q];
      quad([P(a, R + W), P(b, R + W), P(b, R), P(a, R)], [i / 40, (i + 1) / 40, line[2], line[3]]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    this.add(g, new THREE.MeshLambertMaterial({ map: chalk, transparent: true, depthWrite: false }), -12);

    // 떨어진 꽃잎
    const petals = new Builder(), tones = [0xff8fc4, 0xffb3d9, 0xffe3f0, 0xe7b0f2];
    for (let i = 0; i < 330; i++) {
      const near = r() < 0.62, a = r() * 7, d = sqrt(r()) * 14, x = near ? cos(a) * d : (r() - 0.5) * 24, z = near ? TREE_Z + 3 + sin(a) * d : START_Z + 6 - r() * (GOAL_M + 6), s = 0.13 + r() * 0.13;
      petals.add(new THREE.CircleGeometry(1, 6), { color: tones[i % 4], m: mat(x, 0, z, -PI / 2, 0, r() * 6, s, s * 0.66, 1) });
    }
    this.add(petals.build(), new THREE.MeshLambertMaterial({ vertexColors: true, depthWrite: false }), -11);
  }

  /* ───────── 기와 담장 ───────── */
  addWall() {
    const b = new Builder(), R = 21, n = 17, from = -1.32, step = 2.64 / n, len = 2 * R * Math.tan(step / 2) + 0.04;
    for (let i = 0; i < n; i++) {
      const a = from + (i + 0.5) * step, x = sin(a) * R, z = TREE_Z + 5 - cos(a) * R, o = mat(x, 0, z, 0, -a);
      const put = (g, color, x1, y1, z1, rx = 0, rz = 0, opt = {}) => b.add(g, { color, m: new THREE.Matrix4().multiplyMatrices(o, mat(x1, y1, z1, rx, 0, rz)), ...opt });
      put(new THREE.BoxGeometry(len, 0.9, 0.9), 0xb39a86, 0, 0.45, 0); put(new THREE.BoxGeometry(len, 1.75, 0.7), 0xfff3dd, 0, 1.75, 0);
      for (let k = 0; k < 4; k++) put(new THREE.BoxGeometry(len / 4 - 0.12, 0.3, 0.08), [0xc9705a, 0xd98a6a, 0xb9604f][(i + k) % 3], (k - 1.5) * (len / 4), 1.15 + (k % 2) * 0.42, 0.36);
      put(new THREE.CylinderGeometry(0.42, 0.98, 0.62, 4, 1).rotateY(PI / 4).scale(len / 1.386, 1, 1), 0x4a5570, 0, 2.93, 0, 0, 0, { flat: true });
      put(new THREE.CylinderGeometry(0.17, 0.17, len, 6), 0x39435c, 0, 3.3, 0, 0, PI / 2);
      for (let k = 0; k < 6; k++) for (const s of [1, -1]) put(new THREE.CylinderGeometry(0.085, 0.085, 0.78, 5, 1, true), 0x5e6b88, (k - 2.5) * (len / 6), 2.99, s * 0.42, s * 0.9);
    }
    this.add(b.build(), this.world.paint);
  }

  /* ───────── 만국기와 울타리 ───────── */
  /** 줄은 모두 9m보다 높거나 술래 뒤쪽 옆에 있어서, 어디서 보아도 술래 얼굴을 가리지 않는다 */
  addStreet() {
    const b = new Builder(), r = seeded(17), span = 15, n = Math.ceil((GOAL_M + 10) / span), H = 12.6, spots = [], A = new THREE.Vector3(), B = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), turn = new THREE.Matrix4();
    const poleZ = (i) => START_Z + 8 - i * span;
    /** 줄 하나. 매달린 국기는 늘 선수 쪽(앞)에서 바로 보이게 건다 */
    const rope = (x0, y0, z0, x1, y1, z1, sag, size = 1) => {
      const count = Math.round(Math.hypot(x1 - x0, z1 - z0) / (1.85 * size)), at = (u, v) => v.set(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - sag * 4 * u * (1 - u), z0 + (z1 - z0) * u);
      for (let k = 0; k < count; k++) {
        at(k / count, A); at((k + 1) / count, B); const len = A.distanceTo(B), x = (A.x + B.x) / 2, y = (A.y + B.y) / 2, z = (A.z + B.z) / 2;
        b.add(new THREE.CylinderGeometry(0.028, 0.028, len, 3, 1, true), { color: 0xffffff, m: turn.lookAt(A, B, up).clone().setPosition(x, y, z).multiply(mat(0, 0, 0, PI / 2)) });
        const l = A.x < B.x ? A : B, e = l === A ? B : A, side = abs(l.x - e.x) < 0.01; // 옆줄은 운동장 안쪽을 본다
        const yaw = side ? (x < 0 ? PI / 2 : -PI / 2) : Math.atan2(l.z - e.z, e.x - l.x);
        spots.push({ m: mat(x, y - 0.03, z, 0, yaw, side ? 0 : Math.asin((e.y - l.y) / len) * 0.7, size), flag: spots.length % 8 ? 1 + ((spots.length * 7) % 23) : 0 }); // 여덟 장마다 태극기
      }
    };
    for (const s of [1, -1]) {
      for (let i = 0; i <= n; i++) {
        const z = poleZ(i); b.pole(s * SIDE, 0, z, 0.13, H + 0.2, 0xf4f6fa, 7); b.pole(s * SIDE, 0, z, 0.26, 0.4, 0x3f8ef0, 7); b.add(new THREE.SphereGeometry(0.27, 8, 6), { color: 0xffc21a, m: mat(s * SIDE, H + 0.35, z) });
        if (i < n) rope(s * SIDE, H, z, s * SIDE, H, z - span, 1.1);
      }
      rope(s * 6.6, 11, TREE_Z + 7.2, s * SIDE, 10, poleZ(n - 1), 1.1); rope(s * 3.4, 15.6, TREE_Z + 7.2, s * SIDE, H, poleZ(n - 3), 1.4); // 나무에서 부챗살처럼
      rope(s * 5.4, 9.8, TREE_Z + 3, s * 15.5, 8.2, TREE_Z + 1, 1.3); rope(s * 7, 7.6, TREE_Z + 0.5, s * 15.5, 6, TREE_Z - 1, 0.9); b.pole(s * 15.5, 0, TREE_Z + 1, 0.13, 8.4, 0xf4f6fa, 7); // 나무 양옆
      for (let i = 0, z = START_Z + 9; i < Math.ceil((GOAL_M + 14) / 7.5); i++, z -= 7.5) { // 낮은 울타리
        for (const y of [0.42, 0.86]) b.box(s * (SIDE + 0.05), y, z - 3.75, 0.07, 0.1, 7.5, 0xb98a58);
        for (let k = 0; k < 9; k++) b.add(new THREE.CylinderGeometry(0.05, 0.06, 1.15 + r() * 0.2, 4, 1), { color: k % 2 ? 0xd6a86e : 0xc4935a, m: mat(s * SIDE, 0.58, z - (k + 0.5) * (7.5 / 9), r() * 0.12, 0, r() * 0.12) });
      }
    }
    this.add(b.build(), this.world.paint); this.flagSpots = spots;

    // 울타리 너머 응원하는 아이들과 나무
    const people = [], tints = [0xff6b5e, 0x4aa8ff, 0xffd23f, 0x6fcf6a, 0xffffff, 0xff9ec4, 0xffa64a, 0x9a7be0];
    for (const s of [1, -1]) for (let z = START_Z + 2; z > GOAL_Z + 3; z -= 2.5) if (r() < 0.72) people.push({ m: mat(s * (SIDE + 1 + r() * 1.3), 0, z + r(), 0, -s * (1.1 + r() * 0.5), 0, 1.1 + r() * 0.35), tint: tints[Math.floor(r() * 8)] });
    this.world.audience(people, 2, this.group); this.crowds = this.group.children.slice(-2);
    this.world.ready.then(() => {
      const M = this.world.models; if (!M || this.world.gone) return;
      const trees = [[], []], greens = [0x86c94f, 0x6dbb4b, 0xa6d45a, 0xffb0cf];
      for (const s of [1, -1]) for (let z = START_Z + 14, i = 0; z > TREE_Z - 22; z -= 9, i++) trees[i % 2].push({ m: mat(s * (19 + r() * 6), 0, z + r() * 4, 0, r() * 6, 0, 1.25 + r() * 0.6), color: greens[Math.floor(r() * 4)] });
      this.world.scatter(M.oak, this.world.paint, trees[0], 1, null, this.group); this.world.scatter(M.forest, this.world.paint, trees[1], 1, null, this.group);
    });
  }

  /** 국기 그림(6x4칸)을 줄에 단다. 살랑이다가, 술래가 휙 돌면 바람을 맞아 확 젖혀진다 */
  addFlags(map) {
    const g = new THREE.PlaneGeometry(1.44, 1.08, 4, 2).translate(0, -0.54, 0), spots = this.flagSpots; map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
    g.setAttribute("aFlag", new THREE.InstancedBufferAttribute(Float32Array.from(spots, (p) => p.flag), 1));
    const material = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
    material.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.calmTime; s.uniforms.uReal = this.time; s.uniforms.uGust = this.gust;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime, uReal, uGust; attribute float aFlag; varying float vFold;")
        .replace("#include <uv_vertex>", "vMapUv = (vec2(mod(aFlag, 6.), 3. - floor(aFlag / 6.)) + uv * .97 + .015) / vec2(6., 4.);")
        .replace("#include <begin_vertex>", `vec3 transformed = position; vec3 o = instanceMatrix[3].xyz; float ph = o.x * 1.3 + o.z * .9, hang = -position.y;
          vec3 wind = normalize(vec3(sign(o.x) * .9, 0., 1.) * mat3(instanceMatrix)); // 술래 쪽에서 불어오는 바람
          float a = .16 * sin(uTime * 1.9 + ph) + uGust * (1.25 + .3 * sin(uReal * 23. + ph)), fold = sin(uTime * 4.2 + ph + position.x * 3.6) * .10 + sin(uReal * 27. + ph + position.x * 5.) * .13 * uGust;
          transformed.y = -hang * cos(a); transformed += wind * hang * sin(a); transformed.z += fold * hang; vFold = 1. + fold * 1.1 * hang;`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vFold;").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= vFold;");
    };
    const m = new THREE.InstancedMesh(g, material, spots.length); spots.forEach((p, i) => m.setMatrixAt(i, p.m)); m.frustumCulled = false; this.group.add(m);
  }

  /** 빛 번짐 사각형들을 한 번에. spots: [x, y, z, 크기] */
  addGlow(spots, color) {
    const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute("position", q.attributes.position);
    const at = new THREE.InstancedBufferAttribute(new Float32Array(spots.flat()), 4); g.setAttribute("aAt", at); g.instanceCount = spots.length;
    const m = this.add(g, new THREE.ShaderMaterial({
      uniforms: { uPower: { value: 0 }, uColor: { value: color } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: "attribute vec4 aAt; varying vec2 p; void main(){ p = position.xy * 2.; vec4 v = modelViewMatrix * vec4(aAt.xyz, 1.); v.xy += position.xy * aAt.w * 2.; v.z += .6; gl_Position = projectionMatrix * v; }",
      fragmentShader: "uniform float uPower; uniform vec3 uColor; varying vec2 p; void main(){ float d = max(0., 1. - length(p)); gl_FragColor = vec4(uColor * d * d * uPower, 1.); }",
    }), 32);
    m.frustumCulled = false; m.userData.at = at; return m;
  }

  /* ───────── 무궁화나무 ───────── */
  addTree(models, props, bloom) {
    const wood = new THREE.MeshLambertMaterial({ map: props });
    const trunk = this.add(models.trunk, wood); trunk.position.set(0, 0, TREE_Z); trunk.scale.setScalar(models.trunk.userData.size); trunk.updateMatrix();

    // 꽃구름 덩어리들. [x, y, z, 반지름] 술래 머리 위로는 높게 비워 둔다
    const puffs = [[0, 17.6, 0, 4.6], [5.2, 16.2, 0.6, 4.1], [-5.3, 16.4, 0.4, 4.2], [9.2, 13.6, 0.8, 3.5], [-9.4, 13.4, 0.6, 3.6], [3.2, 14.4, 3.6, 3.7], [-3.4, 14.7, 3.6, 3.7], [7.2, 13.2, 4, 3.1], [-7.2, 13.1, 4.1, 3.1], [0, 14.6, 4.6, 3.3], [11.6, 11.6, 0, 2.5], [-11.8, 11.3, 0, 2.6], [0.4, 20.6, -0.6, 3.1], [4.4, 13.6, -4.4, 3.8], [-4.4, 13.6, -4.4, 3.8], [10.2, 10.6, 2.8, 2.1], [-10.4, 10.3, 2.8, 2.1]];
    const core = new Builder();
    for (const [x, y, z, R] of puffs) core.add(new THREE.IcosahedronGeometry(R * 0.9, 1), { m: mat(x, y, z, x, y, z, 1, 0.86, 1), color: 0x5c9a45, shade: (a, h) => 0.5 + 0.5 * min(1, max(0, (h - 9.5) / 9)) });
    const inner = this.add(core.build(), this.world.paint); inner.position.z = TREE_Z;

    const r = seeded(63), at = [], nor = [], info = [], v = new THREE.Vector3(), n = new THREE.Vector3();
    for (let tries = 0; tries < 60000 && at.length < 1500 * 3; tries++) {
      const [x, y, z, R] = puffs[Math.floor(r() * puffs.length)]; if (r() > (R * R) / 21) continue;
      n.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); if (n.lengthSq() > 1 || n.lengthSq() < 0.01) continue; n.normalize();
      if (n.z < -0.35) continue; // 뒤쪽은 보이지 않는다
      v.set(x + n.x * R, y + n.y * R * 0.88, z + n.z * R);
      if (puffs.some(([a, b, c, Q]) => Math.hypot(v.x - a, (v.y - b) / 0.88, v.z - c) < Q * 0.9 - 0.05)) continue;
      const leaf = r() < 0.34; at.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z);
      info.push(leaf ? 1.5 + r() * 0.8 : 1.25 + r() * 0.75, leaf ? 3 : [0, 0, 1, 2, 0, 1][Math.floor(r() * 6)], r() * 6.28, 0.62 + 0.38 * min(1, max(0, (v.y - 9) / 10)) + (r() - 0.5) * 0.12);
    }
    const g = new THREE.InstancedBufferGeometry(), I = (list, k) => new THREE.InstancedBufferAttribute(new Float32Array(list), k);
    g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0, 0, 0, -0.2], 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0.5, 0.5], 2)); g.setIndex([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]);
    g.setAttribute("aAt", I(at, 3)); g.setAttribute("aNor", I(nor, 3)); g.setAttribute("aInfo", I(info, 4)); this.bloomMax = at.length / 3; g.instanceCount = this.bloomMax;
    const m = new THREE.MeshLambertMaterial({ map: bloom, alphaTest: 0.5, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.calmTime; s.uniforms.uShake = this.shake;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime, uShake; attribute vec3 aAt, aNor; attribute vec4 aInfo; varying float vShade;")
        .replace("#include <uv_vertex>", "vMapUv = (uv + vec2(mod(aInfo.y, 2.), 1. - floor(aInfo.y / 2.))) * .5; vShade = aInfo.w;")
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal = normalize(aNor + vec3(0., .35, 0.));")
        .replace("#include <begin_vertex>", `vec3 f = normalize(aNor + vec3(0., .1, .45)), sx = normalize(cross(vec3(0., 1., .01), f)), sy = cross(f, sx);
          float c = cos(aInfo.z), n = sin(aInfo.z); vec2 q = mat2(c, n, -n, c) * position.xy * aInfo.x;
          vec3 transformed = aAt + sx * q.x + sy * q.y + f * position.z * aInfo.x;
          float ph = aAt.x * .35 + aAt.z * .3; transformed += vec3(sin(uTime * 1.2 + ph), sin(uTime * 1.7 + ph * 1.7) * .6, cos(uTime + ph)) * .13
            + vec3(sin(uTime * 38. + aInfo.z * 3.), cos(uTime * 43. + aInfo.z), 0.) * uShake * .34;`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vShade;")
        .replace("#include <lights_fragment_begin>", "normal = normalize(vNormal);\n#include <lights_fragment_begin>")
        .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= vShade;");
    };
    this.blooms = this.add(g, m); this.blooms.position.z = TREE_Z; this.blooms.frustumCulled = false;
  }

  /** 나무 밑동의 둥근 그늘 */
  addTrunkShade() {
    const m = this.add(new THREE.PlaneGeometry(8, 8).rotateX(-PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexShader: "varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "varying vec2 p; void main(){ gl_FragColor = vec4(.16, .05, .14, .42 * (1. - smoothstep(.2, 1., length(p)))); }",
    }), -10); m.position.set(-0.4, 0.02, TREE_Z - 0.2);
  }

  /* ───────── 술래의 눈빛 ───────── */
  addEyes() {
    this.eyeGlow = this.addGlow([[0, 0, 0, 1], [0, 0, 0, 1]], new THREE.Color(1, 0.72, 0.18)); this.eyeGlow.renderOrder = 34;
    // 눈에서 바닥까지 이어지는 빛기둥(한쪽 끝은 눈, 다른 끝은 바닥의 둥근 빛)
    const seg = 12, pos = [], idx = []; // x: 가운데에서 옆으로(-1..1), y: 눈(0)에서 바닥(1)까지
    for (let i = 0; i <= seg; i++) for (const x of [-1, 0, 1]) pos.push(x, i / seg, 0);
    for (let i = 0; i < seg; i++) for (const k of [0, 1]) { const a = i * 3 + k; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    this.beamAt = { from: { value: new THREE.Vector3() }, to: { value: new THREE.Vector3() }, power: { value: 0 }, wide: { value: 3 } };
    const u = { uFrom: this.beamAt.from, uTo: this.beamAt.to, uPower: this.beamAt.power, uWide: this.beamAt.wide };
    this.beam = this.add(g, new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `uniform vec3 uFrom, uTo; uniform float uWide; varying float vK, vE; void main(){ float k = position.y; vK = k; vE = position.x;
        vec4 a = viewMatrix * vec4(uFrom, 1.), b = viewMatrix * vec4(uTo, 1.); a.z = min(a.z, -1.); b.z = min(b.z, -1.); vec4 v = mix(a, b, k);
        vec2 d = normalize(b.xy / -b.z - a.xy / -a.z + 1e-4); v.xy += vec2(-d.y, d.x) * position.x * mix(.5, uWide * 1.1, k); gl_Position = projectionMatrix * v; }`,
      fragmentShader: "uniform float uPower; varying float vK, vE; void main(){ float e = 1. - abs(vE); gl_FragColor = vec4(vec3(1., .74, .26) * e * e * (3. - 2. * e) * (.16 + .5 * (1. - vK) * (1. - vK)) * (1. - smoothstep(.72, 1., vK)) * uPower, 1.); }",
    }), 33);
    const disc = new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2);
    this.pool = this.add(disc, new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: "uniform vec3 uTo; uniform float uWide; varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(uTo + vec3(p.x, .04, p.y * 1.5) * uWide * 1.15, 1.); }",
      fragmentShader: "uniform float uPower; varying vec2 p; void main(){ float d = length(p); gl_FragColor = vec4(vec3(1., .78, .34) * (.42 * (1. - smoothstep(.55, 1., d)) + .3 * smoothstep(.62, .8, d) * (1. - smoothstep(.82, .95, d))) * uPower, 1.); }",
    }), 8);
    this.beam.frustumCulled = this.pool.frustumCulled = false;
  }

  /** 눈빛의 시작(두 눈)과 비추는 곳, 세기 0..1 */
  setGaze(eyes, to, power) {
    this.beam.visible = this.pool.visible = power > 0.02; this.eyeGlow.visible = power > 0.02; if (power <= 0.02) return;
    const a = this.eyeGlow.userData.at; eyes.forEach((e, k) => a.setXYZW(k, e.x, e.y, e.z, 1.25 + 0.15 * sin(this.time.value * 9 + k))); a.needsUpdate = true;
    this.beamAt.from.value.addVectors(eyes[0], eyes[1]).multiplyScalar(0.5); this.beamAt.to.value.copy(to); this.beamAt.power.value = power; this.eyeGlow.material.uniforms.uPower.value = power * 1.25;
  }

  /* ───────── 들어오고 나가기 ───────── */
  /** 달리기 운동장의 물건을 숨기고, 하늘·학교·먼 산과 넓은 잔디만 남긴다 */
  enter(keep) {
    if (this.inside) return; this.inside = true; this.group.visible = true;
    const w = this.world, sphere = new THREE.Sphere();
    const stays = (o) => {
      if (o.isLight || o.isGroup || keep.has(o) || o === w.clouds || o.renderOrder === -30) return true;
      if (!o.isMesh || o.isInstancedMesh || !o.geometry.attributes.position || o.material.isShaderMaterial) return false;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); sphere.copy(o.geometry.boundingSphere);
      return sphere.radius > 250 || sphere.center.z < -285;
    };
    this.stays = stays; this.seen = 0; this.sweep();
    this.lights ??= { sun: this.scene.children.find((o) => o.isDirectionalLight), hemi: this.scene.children.find((o) => o.isHemisphereLight) };
    const { sun, hemi } = this.lights, dome = this.dome ??= this.scene.children.find((o) => o.renderOrder === -30).material.uniforms, fog = this.scene.fog;
    this.saved = { sun: sun.color.clone(), sunI: sun.intensity, sky: hemi.color.clone(), ground: hemi.groundColor.clone(), hemiI: hemi.intensity, top: dome.top.value.clone(), low: dome.low.value.clone(), fog: fog.color.clone(), near: fog.near, far: fog.far, cloud: w.clouds.material.color.clone() };
    fog.near = 78; fog.far = 330; this.setMood(0);
  }
  /** 늦게 도착한 물건도 숨긴다 */
  sweep() {
    const list = this.scene.children; if (list.length === this.seen) return; this.seen = list.length;
    for (const o of list) if (o.visible && !this.stays(o)) { o.visible = false; this.hidden.push(o); }
    for (const o of this.world.ropes.children) if (o.visible) { o.visible = false; this.hidden.push(o); }
  }
  leave() {
    if (!this.inside) return; this.inside = false; this.group.visible = false;
    for (const o of this.hidden) o.visible = true; this.hidden.length = 0;
    const s = this.saved, { sun, hemi } = this.lights, fog = this.scene.fog;
    sun.color.copy(s.sun); sun.intensity = s.sunI; hemi.color.copy(s.sky); hemi.groundColor.copy(s.ground); hemi.intensity = s.hemiI;
    this.dome.top.value.copy(s.top); this.dome.low.value.copy(s.low); fog.color.copy(s.fog); fog.near = s.near; fog.far = s.far; this.world.clouds.material.color.copy(s.cloud);
  }

  /** 0 = 따뜻한 잔치, 1 = 서늘한 정적 */
  setMood(k) {
    const a = MOOD.warm, b = MOOD.cold, { sun, hemi } = this.lights, mix = (c, key) => c.copy(a[key]).lerp(b[key], k);
    this.chill.value = k; mix(sun.color, "sun"); sun.intensity = a.sunI + (b.sunI - a.sunI) * k; mix(hemi.color, "sky"); mix(hemi.groundColor, "ground"); hemi.intensity = a.hemiI + (b.hemiI - a.hemiI) * k;
    mix(this.dome.top.value, "top"); mix(this.dome.low.value, "low"); mix(this.scene.fog.color, "fog"); mix(this.world.clouds.material.color, "cloud");
  }

  setQuality(q) {
    this.quality = q;
    if (this.blooms) this.blooms.geometry.instanceCount = Math.floor(this.bloomMax * [0.62, 0.85, 1][q]);
    for (const c of this.crowds ?? []) { c.userData.full ??= c.count; c.count = Math.ceil(c.userData.full * [0.4, 0.7, 1][q]); }
  }

  update(dt, still) {
    this.sweep(); this.time.value += dt; this.shake.value *= exp(-3.2 * dt); this.blow *= exp(-2.1 * dt); this.gust.value += (this.blow - this.gust.value) * (1 - exp(-20 * dt));
    this.calmTime.value += dt * (1 - 0.9 * still) + dt * this.shake.value * 0.9; // 노려보는 동안에는 바람도 멈춘다
  }
}
