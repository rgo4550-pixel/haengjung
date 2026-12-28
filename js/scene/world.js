// 운동회 날의 행정초 운동장: 트랙, 학교, 나무, 만국기, 천막, 응원단, 결승 아치, 시상대
// 달리는 방향은 -z. 출발선 z=0, 결승선 z=-200.
import * as THREE from "../vendor/three.module.min.js";
import { TRACK_M } from "../config.js";
import { loadProps } from "./props.js";
import { Builder, FONT, canvasTexture, lathe, mat, roundRect, seeded } from "./geo.js";

export const PODIUM = { z: -262, x: [0, -2.15, 2.15], h: [1.7, 1.2, 0.8] }; // 1등, 2등, 3등
export const TRACK_HALF = 8;
const FINISH = -TRACK_M, FRONT = 24, BACK = -240;
const SCHOOL_Z = -300;
const LOGO = { purple: 0x3f2f4f, red: 0xc8352b, green: 0x549b3d, yellow: 0xffe600 };
const SKY = { top: 0x2f9bea, low: 0xcdeeff };

export class World {
  constructor(scene) {
    this.scene = scene;
    this.time = { value: 0 };
    this.textures = [];
    this.dogs = new THREE.Group(); scene.add(this.dogs);
    this.thin = []; // 저사양 모드에서 절반만 그리는 것들(관중, 나무, 잔디, 풍선)
    this.quality = 1;
    scene.fog = new THREE.Fog(SKY.low, 90, 520);
    this.addLight(); this.addSky(); this.addGround(); this.addSchool(); this.addFinish();
    this.addNature(); this.addFestival();
    // 모델을 못 받아도 게임은 되도록, 실패하면 직접 만든 나무만 심는다
    this.ready = loadProps(new URL("../../assets/models/props.glb", import.meta.url)).catch(() => null)
      .then((models) => { if (!this.gone) this.addProps(models); });
    this.addFlags(); this.addSpectators(); this.addPodium();
  }

  addLight() {
    this.sun = new THREE.Vector3(0.6, 1, 0.42).normalize();
    const sun = new THREE.DirectionalLight(0xfff0d2, 2.35); sun.position.copy(this.sun);
    this.scene.add(sun, new THREE.HemisphereLight(0xeef6ff, 0xe8cbb0, 2.35));
  }

  tex(w, h, draw, opt) { const t = canvasTexture(w, h, draw, opt); this.textures.push(t); return t; }
  mesh(geo, mat, order = 0) {
    const m = new THREE.Mesh(geo, mat); m.renderOrder = order; m.matrixAutoUpdate = false; this.scene.add(m); return m;
  }
  solid(builder) { return this.mesh(builder.build(), this.paint ??= new THREE.MeshLambertMaterial({ vertexColors: true })); }

  /**
   * 같은 물건을 여러 곳에 놓는다. spots: [{m: 행렬, color?}], 트랙을 따라 몇 토막으로 나눠
   * 카메라 뒤쪽 토막은 통째로 그리지 않는다. extra(geometry, 토막)로 인스턴스 속성을 더할 수 있다.
   */
  scatter(geometry, material, spots, chunks = 1, extra = null, parent = this.scene) {
    const c = new THREE.Color();
    spots.sort((a, b) => b.m.elements[14] - a.m.elements[14]);
    for (let k = 0; k < chunks; k++) {
      const part = spots.slice(Math.floor((k * spots.length) / chunks), Math.floor(((k + 1) * spots.length) / chunks));
      if (!part.length) continue;
      part.push(...part.splice(0).sort((a, b) => order(spots.indexOf(a)) - order(spots.indexOf(b)))); // 앞에서부터 일부만 그려도 고르게 남는 순서
      let g = geometry;
      if (extra) { g = new THREE.BufferGeometry(); g.index = geometry.index; for (const n in geometry.attributes) g.setAttribute(n, geometry.attributes[n]); extra(g, part); }
      const inst = new THREE.InstancedMesh(g, material, part.length);
      part.forEach((s, i) => { inst.setMatrixAt(i, s.m); if (s.color !== undefined) inst.setColorAt(i, c.set(s.color)); });
      inst.computeBoundingSphere(); inst.boundingSphere.radius += 1.5;
      parent.add(inst);
      if (part.length > 6 && parent === this.scene) { this.thin.push({ inst, full: part.length, z: inst.boundingSphere.center.z }); }
    }
  }

  setQuality(q) { this.quality = q; }

  /** 화질과 거리에 따라 덜 그린다: 2는 전부, 1은 먼 토막만 절반, 0은 가까이 절반·멀리 1/4 */
  thinOut(eye) {
    for (const { inst, full, z } of this.thin) {
      const away = Math.abs(z - eye.z) > (this.quality === 2 ? 85 : 50), share = this.quality === 2 ? 1 : this.quality === 1 ? (away ? 0.5 : 1) : away ? 0.25 : 0.5;
      inst.count = Math.ceil(full * share);
    }
  }

  addSky() {
    const dome = this.mesh(new THREE.SphereGeometry(700, 20, 12), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: { top: { value: new THREE.Color(SKY.top) }, low: { value: new THREE.Color(SKY.low) }, sun: { value: this.sun } },
      vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); }",
      fragmentShader: `uniform vec3 top, low, sun; varying vec3 d; void main(){ vec3 n = normalize(d);
        vec3 c = mix(low, top, smoothstep(.02, .62, n.y)); float s = max(dot(n, sun), 0.);
        c += vec3(1., .9, .65) * (pow(s, 7.) * .22 + pow(s, 260.) * .9); gl_FragColor = vec4(c, 1.); #include <colorspace_fragment>
      }`.replace("#include", "\n#include").replace("_fragment>", "_fragment>\n"),
    }), -30);
    dome.frustumCulled = false;

    // 뭉게구름
    const b = new Builder(), r = seeded(5);
    for (const [x, y, s] of [[0, 0, 1], [1.1, -0.15, 0.72], [-1.15, -0.2, 0.68], [0.45, 0.42, 0.7], [-0.5, 0.3, 0.62], [1.9, -0.35, 0.42], [-1.9, -0.36, 0.4]]) {
      b.add(new THREE.SphereGeometry(s, 8, 5), { m: mat(x, y, 0, 0, 0, 0, 1, 0.78, 0.7), shade: (a, h) => 0.86 + 0.14 * Math.min(1, Math.max(0, h + 0.6)) });
    }
    const n = 17, clouds = new THREE.InstancedMesh(b.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.2, d = 430 + r() * 120, s = 15 + r() * 20;
      clouds.setMatrixAt(i, mat(Math.sin(a) * d, 85 + r() * 130, -120 + Math.cos(a) * d, 0, a + Math.PI, 0, s * (1 + r() * 0.5), s * 0.8, s));
    }
    clouds.frustumCulled = false; clouds.renderOrder = -29; this.clouds = clouds; this.scene.add(clouds);
  }

  addGround() {
    // 바닥은 겹쳐 그리는 순서만으로 쌓는다(깊이 기록 안 함) → 멀리서도 깜빡이지 않는다
    const flat = (w, l, x, z, material, order) => {
      const g = new THREE.PlaneGeometry(w, l); g.rotateX(-Math.PI / 2); g.translate(x, 0, z);
      return this.mesh(g, material, order);
    };
    const layer = (opt) => new THREE.MeshLambertMaterial({ depthWrite: false, ...opt });
    const r = seeded(11);
    const speckle = (ctx, w, h, n, colors, lo, hi) => {
      for (let i = 0; i < n; i++) { ctx.fillStyle = colors[i % colors.length]; const s = lo + r() * (hi - lo); ctx.beginPath(); ctx.arc(r() * w, r() * h, s / 2, 0, 7); ctx.fill(); }
    };
    const grass = this.tex(256, 256, (c, w, h) => {
      c.fillStyle = "#7cc84a"; c.fillRect(0, 0, w, h); c.fillStyle = "#70bd42"; c.fillRect(0, 0, w, h / 2);
      speckle(c, w, h, 900, ["rgba(50,120,30,.22)", "rgba(215,245,130,.25)"], 1, 4);
    }, { repeat: true });
    grass.repeat.set(1, 1); this.grassTex = grass;
    const sand = this.tex(256, 256, (c, w, h) => {
      c.fillStyle = "#eccb94"; c.fillRect(0, 0, w, h);
      speckle(c, w, h, 700, ["rgba(170,115,60,.16)", "rgba(255,245,215,.4)"], 1, 5);
    }, { repeat: true });
    this.sandTex = sand;
    const scaleUv = (m, sx, sz) => {
      const p = m.geometry.attributes.position, uv = m.geometry.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / sx, p.getZ(i) / sz);
      return m;
    };
    scaleUv(flat(1300, 1300, 0, -110, layer({ color: 0x8fd15c }), -20), 60, 60);
    scaleUv(flat(76, 330, 0, -128, layer({ map: sand }), -19), 9, 9);
    scaleUv(flat(11, 262, 14, -108, layer({ map: grass }), -18), 10, 14);
    scaleUv(flat(11, 262, -14, -108, layer({ map: grass }), -18), 10, 14);
    scaleUv(flat(120, 40, 0, 46, layer({ map: grass }), -18), 10, 14);

    // 우레탄 트랙 10레인
    const lanes = 10, track = this.tex(1024, 512, (c, w, h) => {
      c.fillStyle = "#d2573c"; c.fillRect(0, 0, w, h);
      for (let i = 0; i < lanes; i += 2) { c.fillStyle = "rgba(255,150,95,.13)"; c.fillRect((i * w) / lanes, 0, w / lanes, h); }
      speckle(c, w, h, 2600, ["rgba(110,28,20,.14)", "rgba(255,190,150,.16)"], 1, 5);
      c.fillStyle = "#fff8ee";
      for (let i = 0; i <= lanes; i++) c.fillRect(Math.min(w - 6, Math.max(0, (i * w) / lanes - 3)), 0, 6, h);
    }, { repeat: true, aniso: 8 });
    const len = FRONT - BACK, t = flat(TRACK_HALF * 2, len, 0, (FRONT + BACK) / 2, layer({ map: track }), -17);
    const uv = t.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (len / 8));

    // 바닥 글씨와 선: 그림 한 장을 나눠 쓴다
    const rows = ["START", "50m", "100m", "150m", "FINISH", "check"];
    const marks = this.tex(1024, 1024, (c, w) => {
      c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#fffaf0";
      rows.forEach((s, i) => {
        const y = i * 170;
        if (s === "check") {
          for (let k = 0; k < 32; k++) for (let j = 0; j < 4; j++) { c.fillStyle = (k + j) % 2 ? "#2b2230" : "#ffffff"; c.fillRect(k * 32, y + 2 + j * 32, 32, 32); }
          c.fillStyle = "#fffaf0"; c.fillRect(0, y + 140, w, 30);
        } else { c.font = `150px ${FONT}`; c.fillText(s, w / 2, y + 92); }
      });
    }, { aniso: 8 });
    const pos = [], uvs = [], idx = [];
    const quad = (w, l, x, z, v0, v1, u0 = 0, u1 = 1) => {
      const o = pos.length / 3;
      pos.push(x - w / 2, 0, z + l / 2, x + w / 2, 0, z + l / 2, x + w / 2, 0, z - l / 2, x - w / 2, 0, z - l / 2);
      uvs.push(u0, 1 - v1, u1, 1 - v1, u1, 1 - v0, u0, 1 - v0); idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
    const row = (i) => [(i * 170 + 4) / 1024, (i * 170 + 166) / 1024], W = TRACK_HALF * 2;
    const solidRow = [(5 * 170 + 146) / 1024, (5 * 170 + 164) / 1024];
    quad(W, 0.35, 0, 0, ...solidRow);
    quad(12, 2.4, 0, -3, ...row(0));
    for (const m of [50, 100, 150]) { quad(W, 0.18, 0, -m, ...solidRow); quad(12, 3, 0, -m - 2.6, ...row(m / 50)); }
    for (let m = 10; m < TRACK_M; m += 10) if (m % 50) for (const s of [1, -1]) quad(0.9, 0.16, s * 7.55, -m, ...solidRow);
    quad(W, 1.8, 0, FINISH, (5 * 170 + 2) / 1024, (5 * 170 + 130) / 1024);
    quad(14, 3, 0, FINISH + 4.2, ...row(4));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx);
    this.mesh(g, new THREE.MeshBasicMaterial({ map: marks, transparent: true, depthWrite: false, color: 0xf6f0ea }), -16);
  }

  addSchool() {
    const b = new Builder(), cream = 0xfff1d6, brick = 0xd9704a, z = SCHOOL_Z;
    b.box(0, 0, z, 84, 17, 12, cream);
    b.box(0, 17, z, 86, 0.9, 13.6, 0xfffaf0); b.box(0, 17.9, z, 82, 0.8, 10, 0xc9b79a);
    b.box(0, 0, z + 0.4, 85, 1.4, 12.6, 0xb9a48a);
    for (const x of [-42, 42]) b.box(x, 0, z + 0.6, 7, 18.6, 13.4, brick);
    b.box(0, 0, z + 1.6, 17, 21.5, 13, brick); // 가운데 시계탑
    b.box(0, 21.5, z + 1.6, 18, 1, 14, 0xfffaf0);
    b.add(new THREE.ConeGeometry(9.5, 5.5, 4), { color: LOGO.purple, m: mat(0, 25.2, z + 1.6, 0, Math.PI / 4), flat: true });
    b.pole(0, 27.5, z + 1.6, 0.12, 6, 0xf4f4f4);
    b.box(0, 0, z + 9.6, 14, 0.5, 5, 0xe8dcc6); b.box(0, 5, z + 9.8, 15, 0.8, 5.4, 0xfffaf0); // 현관
    for (const x of [-6.3, 6.3]) b.box(x, 0, z + 11.6, 0.9, 5, 0.9, 0xfffaf0);
    // 층마다 난간 띠
    for (const y of [4.6, 8.7, 12.8]) for (const x of [-24, 24]) b.box(x, y, z + 6.2, 30.5, 0.35, 0.7, 0xffffff);
    // 화단
    for (const x of [-26, 26]) { b.box(x, 0, z + 10.5, 28, 0.6, 3, 0xb5654a); b.box(x, 0.6, z + 10.5, 27, 1, 2.2, 0x4f9b3c); }
    this.solid(b);

    const wall = this.tex(1024, 512, (c, w, h) => {
      c.fillStyle = "#fff1d6"; c.fillRect(0, 0, w, h);
      for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) {
        const x = 14 + i * 170, y = 14 + j * 126;
        c.fillStyle = "#fffdf7"; c.fillRect(x - 7, y - 7, 158, 92);
        const g = c.createLinearGradient(x, y, x + 60, y + 84); g.addColorStop(0, "#9fdcf7"); g.addColorStop(1, "#3f86bb");
        c.fillStyle = g; c.fillRect(x, y, 144, 78);
        c.fillStyle = "rgba(255,255,255,.35)"; c.beginPath(); c.moveTo(x + 14, y + 78); c.lineTo(x + 50, y); c.lineTo(x + 74, y); c.lineTo(x + 38, y + 78); c.fill();
        if ((i * 7 + j * 3) % 5 < 2) { c.fillStyle = ["#ffe9a8", "#ffd0c2"][(i + j) % 2]; c.fillRect(x + 100, y, 44, 78); }
        c.fillStyle = "#fffdf7"; for (const k of [46, 96]) c.fillRect(x + k, y, 6, 78); c.fillRect(x, y + 26, 144, 5);
      }
    });
    const plane = (tex, w, h, x, y, zz) => {
      const g = new THREE.PlaneGeometry(w, h); g.translate(x, y, zz);
      return g;
    };
    const walls = new THREE.MeshLambertMaterial({ map: wall });
    this.mesh(plane(wall, 29.5, 16.2, -23.8, 9, z + 6.05), walls); this.mesh(plane(wall, 29.5, 16.2, 23.8, 9, z + 6.05), walls);

    const emblem = new Image();
    // 가운데 시계탑: 시계 → 작은 학교 로고 → 창문 → 현관 위 학교 이름판
    const front = this.tex(1024, 1280, (c) => {
      c.save(); c.scale(2, 2);
      c.fillStyle = "#d9704a"; c.fillRect(0, 0, 512, 640);
      c.strokeStyle = "rgba(255,225,200,.18)"; c.lineWidth = 2;
      for (let y = 0; y < 640; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(512, y); c.stroke(); }
      const raised = (on) => { c.shadowColor = on ? "rgba(70,25,10,.45)" : "transparent"; c.shadowBlur = on ? 10 : 0; c.shadowOffsetY = on ? 8 : 0; };
      const cx = 256, cy = 92;
      raised(true); c.fillStyle = "#3f2f4f"; c.beginPath(); c.arc(cx, cy, 68, 0, 7); c.fill(); raised(false);
      c.fillStyle = "#fffaf0"; c.beginPath(); c.arc(cx, cy, 60, 0, 7); c.fill();
      c.lineCap = "round"; c.strokeStyle = "#3f2f4f";
      const line = (a, from, to, t) => { c.lineWidth = t; c.beginPath(); c.moveTo(cx + Math.sin(a) * from, cy - Math.cos(a) * from); c.lineTo(cx + Math.sin(a) * to, cy - Math.cos(a) * to); c.stroke(); };
      for (let k = 0; k < 12; k++) line((k * Math.PI) / 6, 44, 51, k % 3 ? 3 : 6);
      line((10 + 10 / 60) * Math.PI / 6, 0, 26, 8);
      c.strokeStyle = "#c8352b"; line(Math.PI / 3, 0, 39, 5);
      if (emblem.complete && emblem.naturalWidth) {
        raised(true); c.fillStyle = "#fffaf0"; c.beginPath(); c.arc(cx, 226, 45, 0, 7); c.fill(); raised(false);
        c.drawImage(emblem, cx - 41, 226 - 41, 82, 82);
      }
      for (const x of [62, 198, 334]) {
        c.fillStyle = "#fffaf0"; c.fillRect(x - 6, 294, 128, 86);
        const g = c.createLinearGradient(x, 300, x + 50, 374); g.addColorStop(0, "#9fdcf7"); g.addColorStop(1, "#3f86bb");
        c.fillStyle = g; c.fillRect(x, 300, 116, 74);
        c.fillStyle = "#fffaf0"; c.fillRect(x + 55, 300, 6, 74); c.fillRect(x, 324, 116, 5);
      }
      raised(true); c.fillStyle = "#fffaf0"; c.beginPath(); roundRect(c, 136, 400, 240, 48, 8); c.fill(); raised(false);
      c.fillStyle = "#3f2f4f"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `34px ${FONT}`; c.fillText("행정초등학교", cx, 425);
      c.fillStyle = "#5b3524"; c.fillRect(136, 556, 240, 84); c.fillStyle = "#9fdcf7"; for (const x of [148, 206, 264, 322]) c.fillRect(x, 566, 44, 74);
      c.restore();
    }, { aniso: 8 });
    emblem.onload = () => front.redraw(); emblem.src = new URL("../../assets/emblem.webp", import.meta.url).href;
    this.mesh(plane(front, 17, 21.3, 0, 10.7, z + 8.15), new THREE.MeshLambertMaterial({ map: front }));
  }

  addFinish() {
    // 바람 넣은 결승 아치
    const b = new Builder(), z = FINISH, X = 10.2, red = 0xf0463c, yellow = 0xffd21f;
    const ring = (x, y, len, axis, color, r = 1.05) => b.add(new THREE.CylinderGeometry(r, r, len, 14, 1), { color, m: mat(x, y, z, 0, 0, axis ? Math.PI / 2 : 0) });
    for (const s of [1, -1]) {
      for (let k = 0; k < 4; k++) ring(s * X, 1.05 + k * 2.1, 2.1, 0, k % 2 ? yellow : red);
      b.add(new THREE.SphereGeometry(1.05, 14, 8), { color: red, m: mat(s * X, 8.9, z) });
      ring(s * (X - 0.4), 0.3, 1, 0, LOGO.purple, 1.35);
    }
    ring(0, 8.95, X * 2, 1, red);
    this.solid(b);
    const board = this.tex(1024, 256, (c, w, h) => {
      c.fillStyle = "#3f2f4f"; c.beginPath(); roundRect(c, 4, 4, w - 8, h - 8, 44); c.fill();
      c.lineWidth = 12; c.strokeStyle = "#ffe600"; c.beginPath(); roundRect(c, 14, 14, w - 28, h - 28, 36); c.stroke();
      c.textAlign = "center"; c.textBaseline = "middle";
      c.fillStyle = "#ffffff"; c.font = `58px ${FONT}`; c.fillText("행정초등학교", w / 2, 66);
      c.fillStyle = "#ffe600"; c.font = `132px ${FONT}`; c.fillText("FINISH", w / 2, 166);
      for (const x of [150, 874]) for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { c.fillStyle = (i + j) % 2 ? "#2b2230" : "#fff"; c.fillRect(x - 60 + i * 24, 78 + j * 24, 24, 24); }
    }, { aniso: 8 });
    const m = new THREE.MeshBasicMaterial({ map: board, transparent: true, alphaTest: 0.5 });
    for (const s of [1, -1]) { const g = new THREE.PlaneGeometry(14, 3.5); if (s < 0) g.rotateY(Math.PI); g.translate(0, 9, z + s * 1.12); this.mesh(g, m); }
  }

  addNature() {
    const r = seeded(23);
    // 먼 산과 아파트
    const h = new Builder();
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + r() * 0.15, d = 330 + r() * 70, s = 55 + r() * 45;
      h.add(new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), { color: [0x6fb558, 0x5da65c, 0x86c25e][i % 3], m: mat(Math.sin(a) * d, -2, -110 + Math.cos(a) * d, 0, r() * 3, 0, s * 1.3, s * (0.3 + r() * 0.24), s), flat: true });
    }
    const apt = [0xfbe3cf, 0xdfeaf6, 0xf7d9d5, 0xe9e2f5];
    for (let i = 0; i < 9; i++) {
      const x = -96 + i * 24 + r() * 6, H = 30 + r() * 26, z = 120 + r() * 30, col = apt[i % 4];
      h.box(x, 0, z, 15, H, 9, col); h.box(x, H, z, 5, 3, 5, 0xc9c3d3);
      for (let y = 4; y < H - 2; y += 4) h.box(x, y, z - 4.4, 12.5, 1.7, 0.5, 0x7fb4d6);
    }
    this.solid(h);

    // 잔디 포기와 꽃
    const g = new Builder();
    for (let i = 0; i < 4; i++) g.add(new THREE.ConeGeometry(0.07, 0.34, 3, 1, true), { color: 0x5aaa35, m: mat(Math.sin(i * 1.7) * 0.13, 0.16, Math.cos(i * 1.7) * 0.13, Math.cos(i * 1.7) * 0.35, i, -Math.sin(i * 1.7) * 0.35) });
    this.scatter(g.build(), this.paint, Array.from({ length: 240 }, (_, i) => (
      { m: mat((i % 2 ? 1 : -1) * (8.6 + r() * 1.6), 0, 18 - r() * 250, 0, r() * 6, 0, 0.7 + r() * 0.9) })), 2);
  }

  /** 받아 온 모델로 나무, 매점, 관람석, 자동차, 강아지를 놓는다 */
  addProps(models) {
    const r = seeded(23), spots = [];
    for (let z = 34; z > -285; z -= 13) for (const s of [1, -1]) spots.push([s * (25 + r() * 4), z + r() * 4, 0.9 + r() * 0.5]);
    for (let z = 40; z > -300; z -= 21) for (const s of [1, -1]) spots.push([s * (35 + r() * 9), z + r() * 6, 1.2 + r() * 0.5]);
    for (let x = -56; x <= 56; x += 8) if (Math.abs(x) > 8) spots.push([x + r() * 3, 54 + r() * 8, 1.1 + r() * 0.6]);
    const greens = [0x62bd3b, 0x7acb45, 0x4da343, 0x97d24e, 0x3f9a4c], pinks = [0xffa3c4, 0xffbcd3], pine = [0x3f9a55, 0x2f8a55];
    // 둥근 나무는 직접 만든 모양, 나머지는 Kenney 모델. 네 가지를 섞어 심는다
    const round = roundTree(r);
    const kinds = [round, models?.oak ?? round, models?.forest ?? round, models?.pine ?? round];
    const groups = kinds.map(() => []);
    spots.forEach(([x, z, s], i) => {
      const k = [0, 1, 2, 1, 3, 0, 1, 2][i % 8], blossom = i % 5 === 2 && k < 3;
      const list = k === 3 && models ? pine : blossom ? pinks : greens;
      groups[k].push({ m: mat(x, 0, z, 0, r() * 6, 0, s, s * (0.9 + r() * 0.25), s), color: list[Math.floor(r() * list.length)] });
    });
    groups.forEach((list, k) => this.scatter(kinds[k], this.paint, list, 2));
    if (!models) return;
    this.models = models;
    const at = (x, z, yaw, s = 1) => ({ m: mat(x, 0, z, 0, yaw, 0, s) }), slot = (row, s) => 6 - row * 17 - (s > 0 ? 0 : 7);
    const inward = (s) => (-s * Math.PI) / 2; // 트랙을 바라보는 방향
    const place = (name, list, parent) => this.scatter(models[name], this.paint, list, 1, null, parent);
    place("hotdog", [at(17.6, slot(1, 1), inward(1)), at(-17.6, slot(4, -1), inward(-1)), at(17.6, slot(7, 1), inward(1))]);
    place("booth", [at(-16.8, slot(1, -1), inward(-1), 1.1), at(16.8, slot(4, 1), inward(1), 1.1)]);
    place("market", [at(-17, slot(7, -1), 0, 1.15)]);
    place("stand", [1, -1].flatMap((s) => [10, 11].map((row) => at(s * 18.5, slot(row, s) + (s > 0 ? 0 : 3.5), inward(s), 1.15))));
    place("car", [at(-31, -281, 0.5), { ...at(33, -279, -0.7), color: 0xffffff }]);
    place("pug", [at(9.6, -9, -1.8, 1.1)]);
    place("shiba", [at(-6.2, PODIUM.z + 4.6, 0.6, 1.15)], this.dogs); // 시상대 옆 강아지들. 줄다리기장에서는 응원석에 앉는다
    place("pug", [at(6.3, PODIUM.z + 4.2, -0.5, 1.15)], this.dogs);
  }

  addFestival() {
    const b = new Builder(), r = seeded(31);
    // 트랙 흰 턱과 고깔
    for (const s of [1, -1]) {
      b.box(s * (TRACK_HALF + 0.13), 0, (FRONT + BACK) / 2, 0.22, 0.1, FRONT - BACK, 0xffffff);
      for (let m = 0; m <= TRACK_M; m += 10) {
        const c = m % 50 ? 0xff7a2b : LOGO.yellow;
        b.add(new THREE.ConeGeometry(0.24, 0.72, 8), { color: c, m: mat(s * 8.75, 0.38, -m) });
        b.add(new THREE.CylinderGeometry(0.135, 0.18, 0.16, 8, 1, true), { color: 0xffffff, m: mat(s * 8.75, 0.42, -m) });
        b.box(s * 8.75, 0, -m, 0.52, 0.06, 0.52, c);
      }
      // 응원석 줄
      for (let z = 12; z >= -196; z -= 8) b.pole(s * 10.3, 0, z, 0.06, 1.05, 0xffffff, 5);
      b.box(s * 10.3, 0.92, -92, 0.05, 0.07, 208, s > 0 ? 0x2f7de1 : 0xf0463c);
    }
    // 천막
    const roof = [0xffffff, 0x3a8bea, 0xf0564a, 0xffffff, 0x45b36b, 0xffc93a];
    const taken = new Set(["1:1", "1:-1", "4:1", "4:-1", "7:1", "7:-1", "10:1", "10:-1", "11:1", "11:-1"]); // 모델이 들어갈 칸 (addProps)
    let k = 0;
    for (let z = 6, row = 0; z > -196; z -= 17, row++) for (const s of [1, -1]) {
      if (taken.has(`${row}:${s}`)) continue;
      const x = s * 18.2, zz = z + (s > 0 ? 0 : -7), col = roof[k++ % roof.length];
      for (const dx of [-2.4, 2.4]) for (const dz of [-3.6, 3.6]) b.pole(x + dx, 0, zz + dz, 0.07, 2.7, 0xe9edf2, 5);
      b.add(new THREE.CylinderGeometry(0.5, 4.75, 1.7, 4, 1), { color: col, m: mat(x, 3.5, zz, 0, Math.PI / 4, 0).premultiply(new THREE.Matrix4().makeTranslation(-x, 0, -zz)).premultiply(new THREE.Matrix4().makeScale(0.78, 1, 1.14)).premultiply(new THREE.Matrix4().makeTranslation(x, 0, zz)), flat: true });
      b.box(x, 2.45, zz, 5.3, 0.32, 7.7, col === 0xffffff ? 0xffd9d2 : 0xffffff);
      b.box(x, 0.72, zz, 1.3, 0.08, 5.6, 0xfff3da); b.box(x, 0, zz, 1.1, 0.72, 5.2, 0xd8b184);
    }
    // 청군·백군 박
    for (const [x, z, col, dark] of [[-14.2, -36, 0x2f7de1, 0xffffff], [14.2, -58, 0xffffff, 0xf0463c], [14.2, -132, 0x2f7de1, 0xffffff], [-14.2, -112, 0xffffff, 0xf0463c]]) {
      b.pole(x, 0, z, 0.13, 8.4, 0xdfe5ec, 8);
      b.add(new THREE.SphereGeometry(1.5, 14, 9), { color: col, m: mat(x, 9.2, z) });
      b.add(new THREE.CylinderGeometry(1.53, 1.53, 0.4, 16, 1, true), { color: dark, m: mat(x, 9.2, z) });
      for (let i = 0; i < 7; i++) { const a = i * 0.9; b.box(x + Math.sin(a) * 0.9, 6.2 + (i % 3) * 0.3, z + Math.cos(a) * 0.9, 0.12, 1.9, 0.03, [LOGO.yellow, 0xff8fc0, 0x6fd3ff][i % 3], a); }
    }
    // 축구 골대, 스피커
    for (const s of [1, -1]) { b.pole(s * 11.5, 0, 14, 0.09, 3.4, 0x596173); b.box(s * 11.5, 3.2, 14, 1, 1.7, 0.9, 0x39405a); b.add(new THREE.CylinderGeometry(0.33, 0.33, 0.1, 12), { color: 0xaab4c8, m: mat(s * 11.5, 4.2, 13.5, Math.PI / 2) }); }
    // 출발 쪽 정문
    for (const s of [1, -1]) { b.box(s * 7.5, 0, 38, 2.2, 5.2, 2.2, 0xd9704a); b.box(s * 7.5, 5.2, 38, 2.7, 0.5, 2.7, 0xfffaf0); b.box(s * 21, 0, 38, 24, 1.8, 0.8, 0xf3dcb8); b.box(s * 21, 1.8, 38, 24.4, 0.3, 1.1, 0xfffaf0); }
    b.add(new THREE.TorusGeometry(7.6, 0.28, 6, 22, Math.PI), { color: LOGO.green, m: mat(0, 5.4, 38, 0, 0, 0, 1, 0.42, 1) });
    this.solid(b);

    const gate = this.tex(1024, 192, (c, w, h) => {
      c.fillStyle = "#ffe600"; c.fillRect(0, 0, w, h); c.fillStyle = "#c8352b"; c.fillRect(0, 0, w, 14); c.fillRect(0, h - 14, w, 14);
      c.fillStyle = "#3f2f4f"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `124px ${FONT}`; c.fillText("행정초 오락실", w / 2, h / 2 + 6);
    });
    const banner = new THREE.PlaneGeometry(13, 2.4); banner.rotateY(Math.PI); banner.translate(0, 6.6, 36.8);
    this.mesh(banner, new THREE.MeshBasicMaterial({ map: gate }));

    // 풍선
    const ball = new Builder();
    ball.add(new THREE.SphereGeometry(0.42, 8, 6), { m: mat(0, 0, 0, 0, 0, 0, 1, 1.18, 1), shade: (x, y) => 0.85 + 0.3 * Math.max(0, y) });
    ball.add(new THREE.CylinderGeometry(0.012, 0.012, 3.2, 3, 1, true), { color: 0xffffff, m: mat(0, -2.1, 0) });
    const spots = [];
    for (let z = 2; z > -200; z -= 17) for (const s of [1, -1]) for (let i = 0; i < 3; i++) spots.push([s * (15.6 + r() * 0.9), 4.4 + r() * 1.5, z + (s > 0 ? 4 : -3) + r() * 1.2]);
    for (const s of [1, -1]) for (let i = 0; i < 9; i++) spots.push([s * (10.2 + (r() - 0.5) * 2.2), 10.8 + r() * 1.9, FINISH + (r() - 0.5) * 1.4]);
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat ph = instanceMatrix[3].z * 3. + instanceMatrix[3].y * 5.; float up = smoothstep(-3.6, 0., position.y);\ntransformed += vec3(sin(uTime * 1.3 + ph) * .28, sin(uTime * 1.9 + ph) * .1, cos(uTime * 1.1 + ph) * .2) * up;");
    };
    const cols = [0xff5a5a, 0xffd23f, 0x4aa8ff, 0x6fd36a, 0xff8fc0, 0xffffff, 0xa77be8];
    this.scatter(ball.build(), material, spots.map(([x, y, z], i) => ({ m: mat(x, y, z), color: cols[i % cols.length] })), 2);
  }

  addFlags() {
    // 만국기: 그림 한 장(4x4칸) + 바람에 펄럭이는 인스턴스
    const flags = this.tex(512, 384, drawFlags, { aniso: 4 });
    const g = new THREE.PlaneGeometry(0.96, 0.66, 3, 1); g.translate(0, -0.35, 0);
    const material = new THREE.MeshLambertMaterial({ map: flags, side: THREE.DoubleSide });
    material.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime; attribute float aFlag;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv = (vec2(mod(aFlag, 4.), 3. - floor(aFlag / 4.)) + uv * .96 + .02) / 4.;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z;\ntransformed.z += (sin(uTime * 4. + ph + position.x * 4.) * .09 + sin(uTime * 1.7 + ph) * .18) * -position.y * 1.6;");
    };
    const spots = [], b = new Builder(), line = new Builder(), H = 14.5, X = 13.4;
    const rope = (x0, z0, x1, z1, h, sag, n) => {
      let px = x0, py = h, pz = z0;
      for (let i = 1; i <= n; i++) {
        const u = i / n, x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u, y = h - sag * 4 * u * (1 - u);
        const len = Math.hypot(x - px, y - py, z - pz), yaw = Math.atan2(-(z - pz), x - px), tilt = Math.asin((y - py) / len);
        line.add(new THREE.CylinderGeometry(0.022, 0.022, len, 3, 1, true), { color: 0xffffff, m: mat((x + px) / 2, (y + py) / 2, (z + pz) / 2, 0, yaw, tilt + Math.PI / 2) });
        spots.push({ m: mat((x + px) / 2, (y + py) / 2, (z + pz) / 2, 0, yaw, tilt * 0.6), flag: (spots.length * 5) % 16 });
        px = x; py = y; pz = z;
      }
    };
    let flip = 1;
    for (let z = 4; z >= -184; z -= 23.5) {
      for (const s of [1, -1]) { b.pole(s * X, 0, z, 0.12, H + 0.3, 0xf2f4f7, 6); b.add(new THREE.SphereGeometry(0.24, 8, 6), { color: 0xffc21a, m: mat(s * X, H + 0.4, z) }); }
      rope(-X, z, X, z, H, 2.1, 22);
      if (z > -180) rope(flip * X, z, -flip * X, z - 23.5, H, 2.8, 28);
      flip = -flip;
    }
    rope(-26, -246, 0, SCHOOL_Z + 9, 15.5, 3, 34); rope(26, -246, 0, SCHOOL_Z + 9, 15.5, 3, 34);
    for (const s of [1, -1]) b.pole(s * 26, 0, -246, 0.14, 15.7, 0xf2f4f7, 6);
    spots.push({ m: mat(1.85, 33.4, SCHOOL_Z + 1.6, 0, 0, 0, 3.6), flag: 0 }); // 학교 국기 게양대 (0번 칸 = 태극기)
    this.solid(b); const lines = new THREE.Mesh(line.build(), this.paint);
    this.ropes = new THREE.Group(); this.scene.add(this.ropes); this.ropes.add(lines);
    this.scatter(g, material, spots, 3, (geo, part) =>
      geo.setAttribute("aFlag", new THREE.InstancedBufferAttribute(Float32Array.from(part, (p) => p.flag), 1)), this.ropes);
  }

  addSpectators() {
    // 응원하는 관중: 한 사람 100면 이하, 콩콩 뛰는 동작은 GPU에서
    const b = new Builder(), skin = 0xffd9b8;
    b.add(lathe([[0.17, 0], [0.2, 0.36]], 6), { color: 0x37415f });
    b.add(lathe([[0.001, 0.3], [0.23, 0.34], [0.2, 0.62], [0.07, 0.74]], 6), {});
    b.add(new THREE.SphereGeometry(0.34, 7, 5), { color: skin, m: mat(0, 1.02, 0) });
    b.add(new THREE.SphereGeometry(0.38, 8, 3, 0, Math.PI * 2, 0, Math.PI * 0.5), { color: 0x3a2822, m: mat(0, 1.05, -0.04, -0.4) });
    for (const s of [1, -1]) {
      b.add(new THREE.CylinderGeometry(0.055, 0.065, 0.5, 4, 1, true), { m: mat(s * 0.36, 0.84, 0, 0, 0, -s * 0.5) });
      b.add(new THREE.SphereGeometry(0.085, 4, 3), { color: skin, m: mat(s * 0.5, 1.1, 0) });
      b.add(new THREE.SphereGeometry(0.048, 4, 2), { color: 0x2a1d26, m: mat(s * 0.12, 1.0, 0.31) });
    }
    const geo = this.fanGeometry = b.build();
    // 흰 부분(옷·소매)만 사람마다 다른 색
    const col = geo.attributes.color, cloth = new Float32Array(col.count);
    for (let i = 0; i < col.count; i++) cloth[i] = col.getX(i) > 0.99 && col.getY(i) > 0.99 ? 1 : 0;
    geo.setAttribute("aCloth", new THREE.BufferAttribute(cloth, 1));
    const material = this.fanMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime; attribute float aCloth; attribute vec3 aTint;")
        .replace("#include <color_vertex>", "#include <color_vertex>\nvColor.rgb *= mix(vec3(1.), aTint, aCloth);")
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          float ph = instanceMatrix[3].z * 2.3 + instanceMatrix[3].x * 1.7, hop = abs(sin(uTime * 4.2 + ph));
          transformed.y += hop * .22; transformed.x += sin(uTime * 4.2 + ph) * .1 * position.y;`);
    };
    const r = seeded(77), spots = [];
    for (let z = 9; z > -196; z -= 1.9) for (const s of [1, -1]) if (r() < 0.62) spots.push([s * (11 + r() * 1.9), z + r() * 1.1, s]);
    const cols = [0xff6b5e, 0x4aa8ff, 0xffd23f, 0x6fcf6a, 0xffffff, 0xff9ec4, 0xffa64a, 0x9a7be0];
    const people = spots.map(([x, z, s]) => ({
      m: mat(x, 0, z, 0, (-s * Math.PI) / 2 + (r() - 0.5) * 0.9, 0, 0.95 + r() * 0.35),
      tint: r() < 0.45 ? (s > 0 ? 0x4aa8ff : 0xff6b5e) : cols[Math.floor(r() * cols.length)],
    }));
    this.audience(people, 3);
  }

  /** 관중을 세운다. people: [{m: 행렬, tint: 옷 색}] */
  audience(people, chunks, parent = this.scene) {
    const c = new THREE.Color();
    this.scatter(this.fanGeometry, this.fanMaterial, people, chunks, (g, part) => {
      const tint = new Float32Array(part.length * 3); part.forEach((p, i) => c.set(p.tint).toArray(tint, i * 3));
      g.setAttribute("aTint", new THREE.InstancedBufferAttribute(tint, 3));
    }, parent);
  }

  addPodium() {
    const group = this.podium = new THREE.Group(); group.visible = false; this.scene.add(group);
    const b = new Builder(), z = PODIUM.z, cols = [0xffd34d, 0xe7edf4, 0xf0a873];
    b.add(new THREE.CylinderGeometry(4.9, 5.1, 0.22, 36), { color: 0xc8352b, m: mat(0, 0.11, z) });
    b.add(new THREE.CylinderGeometry(4.55, 4.55, 0.06, 36), { color: 0xe35146, m: mat(0, 0.25, z) });
    PODIUM.x.forEach((x, i) => {
      b.box(x, 0, z, 2.1, PODIUM.h[i] - 0.14, 2, 0xfffaf0);
      b.box(x, PODIUM.h[i] - 0.16, z, 2.24, 0.16, 2.14, cols[i]);
    });
    group.add(new THREE.Mesh(b.build(), this.paint));
    const plate = this.tex(768, 256, (c) => {
      ["#ffb800", "#9fb0c2", "#d98245"].forEach((col, i) => {
        c.fillStyle = col; c.beginPath(); c.arc(128 + i * 256, 128, 104, 0, 7); c.fill();
        c.strokeStyle = "rgba(255,255,255,.65)"; c.lineWidth = 9; c.beginPath(); c.arc(128 + i * 256, 128, 88, 0, 7); c.stroke();
        c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `150px ${FONT}`; c.fillText(String(i + 1), 128 + i * 256, 138);
      });
    });
    const plates = new THREE.MeshBasicMaterial({ map: plate, transparent: true });
    PODIUM.x.forEach((x, i) => {
      const s = Math.min(1.15, PODIUM.h[i] - 0.18), g = new THREE.PlaneGeometry(s, s), uv = g.attributes.uv;
      for (let k = 0; k < 4; k++) uv.setX(k, (i + uv.getX(k)) / 3);
      const m = new THREE.Mesh(g, plates); m.position.set(x, (PODIUM.h[i] - 0.14) / 2 + 0.03, z + 1.015); group.add(m);
    });
    // 1등 뒤에서 도는 햇살
    const rays = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uShow: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: "varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: `uniform float uTime, uShow; varying vec2 p; void main(){ float r = length(p), a = atan(p.y, p.x);
        float ray = smoothstep(-.15, .15, sin(a * 11. + uTime * .7)); gl_FragColor = vec4(1., .9, .45, (ray * .5 + .22) * (1. - smoothstep(.1, 1., r)) * uShow); }`,
    }));
    rays.position.set(0, 3, z - 1.6); rays.renderOrder = 7; group.add(rays); this.rays = rays;
  }

  /** 글꼴을 다 받은 뒤 간판 글씨를 다시 그린다 */
  redrawText() { for (const t of this.textures) t.redraw(); }

  update(dt, eye) {
    this.thinOut(eye);
    this.ropes.visible = eye.y < 9.5; // 카메라가 만국기 줄보다 높이 오르면 시야를 가리므로 숨긴다
    this.time.value = (this.time.value + dt) % 3600;
    this.clouds.rotation.y += dt * 0.002;
  }
}

const order = (i) => [0, 2, 1, 3][i % 4];

/** 잎이 몽글몽글한 나무. 잎은 흰색에 가깝게 두고 나무마다 색을 곱한다 */
function roundTree(r) {
  const b = new Builder();
  b.add(new THREE.CylinderGeometry(0.2, 0.34, 2.6, 6, 1, true), { color: 0x9a6240, m: mat(0, 1.3, 0) });
  for (const [x, y, z, s] of [[0, 4.3, 0, 1.75], [1.05, 3.5, 0.3, 1.2], [-1.0, 3.6, -0.25, 1.25], [0.15, 3.4, 1.0, 1.1], [0, 5.5, -0.1, 1.1]]) {
    b.add(new THREE.IcosahedronGeometry(s, 1), { m: mat(x, y, z, r() * 3, r() * 3), flat: true, shade: (a, h) => 0.66 + 0.4 * Math.min(1, Math.max(0, (h - 2.4) / 3.8)) });
  }
  return b.build();
}

function drawFlags(c) {
  const W = 128, H = 96;
  const bands = (x, y, cols, vertical) => cols.forEach((col, i) => {
    c.fillStyle = col; const n = cols.length;
    if (vertical) c.fillRect(x + (i * W) / n, y, W / n + 1, H); else c.fillRect(x, y + (i * H) / n, W, H / n + 1);
  });
  const cross = (x, y, bg, a, b) => {
    c.fillStyle = bg; c.fillRect(x, y, W, H);
    for (const [col, t] of [[a, 26], [b, 13]]) if (col) { c.fillStyle = col; c.fillRect(x + 44 - t / 2, y, t, H); c.fillRect(x, y + 48 - t / 2, W, t); }
  };
  const disc = (x, y, bg, col, r) => { c.fillStyle = bg; c.fillRect(x, y, W, H); c.fillStyle = col; c.beginPath(); c.arc(x + 64, y + 48, r, 0, 7); c.fill(); };
  const korea = (x, y) => {
    disc(x, y, "#fff", "#cd2e3a", 23);
    c.save(); c.translate(x + 64, y + 48); c.rotate(0.588);
    c.fillStyle = "#0047a0"; c.beginPath(); c.arc(0, 0, 23, 0, Math.PI); c.fill();
    c.beginPath(); c.arc(11.5, 0, 11.5, 0, 7); c.fill();
    c.fillStyle = "#cd2e3a"; c.beginPath(); c.arc(-11.5, 0, 11.5, 0, 7); c.fill(); c.restore();
    c.fillStyle = "#111"; // 건곤감리: 1=이어진 줄, 0=끊어진 줄 (바깥→안)
    for (const [dx, dy, a, rows] of [[-38, -25.3, -0.98, [1, 1, 1]], [38, 25.3, -0.98, [0, 0, 0]], [38, -25.3, 0.98, [0, 1, 0]], [-38, 25.3, 0.98, [1, 0, 1]]]) {
      c.save(); c.translate(x + 64 + dx, y + 48 + dy); c.rotate(a);
      rows.forEach((full, i) => { const yy = -7 + i * 5.6; if (full) c.fillRect(-10, yy, 20, 3.8); else { c.fillRect(-10, yy, 9, 3.8); c.fillRect(1, yy, 9, 3.8); } });
      c.restore();
    }
  };
  const list = [
    korea, (x, y) => bands(x, y, ["#0055a4", "#fff", "#ef4135"], 1), (x, y) => bands(x, y, ["#111", "#dd1111", "#ffce00"]), (x, y) => cross(x, y, "#006aa7", "#fecc00"),
    (x, y) => disc(x, y, "#fff", "#d5203a", 27), (x, y) => bands(x, y, ["#009246", "#fff", "#ce2b37"], 1), (x, y) => cross(x, y, "#c8102e", "#fff"), (x, y) => bands(x, y, ["#ae1c28", "#fff", "#21468b"]),
    korea, (x, y) => bands(x, y, ["#111", "#fdda24", "#ef3340"], 1), (x, y) => cross(x, y, "#fff", "#003580"), (x, y) => bands(x, y, ["#0057b7", "#ffd700"]),
    (x, y) => cross(x, y, "#ba0c2f", "#fff", "#00205b"), (x, y) => bands(x, y, ["#169b62", "#fff", "#ff883e"], 1), (x, y) => bands(x, y, ["#ed2939", "#fff", "#ed2939"]), (x, y) => disc(x, y, "#006a4e", "#f42a41", 27),
  ];
  list.forEach((draw, i) => { const x = (i % 4) * W, y = Math.floor(i / 4) * H; c.save(); c.beginPath(); c.rect(x, y, W, H); c.clip(); draw(x, y); c.restore(); });
}
