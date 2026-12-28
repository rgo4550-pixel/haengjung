// 머리 위 이름표. 이름을 그림 한 장에 모아 두고 보이는 몇 명만 한 번에 그린다.
import * as THREE from "../vendor/three.module.min.js";
import { MAX_PLAYERS } from "../config.js";
import { FONT, roundRect } from "./geo.js";

const CELL_W = 256, CELL_H = 64, COLS = 4, ROWS = 25, SHOW = 14; // 마지막 줄은 순위 배지
const BADGE = 96;

export class Tags {
  constructor(scene, characters) {
    this.ch = characters;
    this.canvas = document.createElement("canvas");
    this.canvas.width = CELL_W * COLS; this.canvas.height = CELL_H * ROWS;
    this.ctx = this.canvas.getContext("2d");
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.generateMipmaps = false; this.tex.minFilter = THREE.LinearFilter; this.tex.colorSpace = THREE.SRGBColorSpace;
    this.names = new Array(MAX_PLAYERS).fill(null);
    this.width = new Float32Array(MAX_PLAYERS); // 알약 모양의 폭(칸 대비)
    this.alpha = new Float32Array(MAX_PLAYERS);
    this.want = new Uint8Array(MAX_PLAYERS);
    this.rankOf = new Uint8Array(MAX_PLAYERS); // 1~3등만 1~3
    this.timer = 0; this.v = new THREE.Vector3();
    this.score = new Float32Array(MAX_PLAYERS);
    this.boxes = new Float32Array(SHOW * 4);
    this.candidates = [];
    this.byScore = (a, b) => this.score[b] - this.score[a];

    const g = new THREE.InstancedBufferGeometry();
    // 사각형 2개: 이름(kind 0), 순위 배지(kind 1)
    const pos = [], uv = [], idx = [];
    for (const kind of [0, 1]) {
      const o = pos.length / 3;
      for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { pos.push(x, y, kind); uv.push(x + 0.5, y); }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(SHOW * 4), 4); // idx, 투명도, 폭, 순위
    this.info.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aInfo", this.info); g.instanceCount = 0;
    this.view = { value: new THREE.Vector2(390, 844) };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uPose: characters.uniforms.uPose, uTex: { value: this.tex }, uView: this.view },
      vertexShader: `uniform highp sampler2D uPose; uniform vec2 uView; attribute vec4 aInfo; varying vec2 vUv; varying float vA;
void main(){ int i = int(aInfo.x + .5); vec4 r = texelFetch(uPose, ivec2(0, i), 0), m = texelFetch(uPose, ivec2(1, i), 0), b = texelFetch(uPose, ivec2(7, i), 0), whole = texelFetch(uPose, ivec2(6, i), 0);
  float lie = sin(whole.y) * 1.1 * m.x; // 누운 사람은 이름표도 머리를 따라간다
  vec4 c = projectionMatrix * viewMatrix * vec4(r.x + sin(r.w) * lie, r.y + (.72 + 1.14 * max(0., cos(whole.y) * cos(whole.z)) + whole.x + b.w * .6) * m.x, r.z + cos(r.w) * lie, 1.);
  bool badge = position.z > .5; float h = clamp(560. / c.w, 19., 27.);
  vec2 px = vec2(position.x * h * 4., position.y * h);
  if (badge) px = vec2(position.x * h * 1.15 - aInfo.z * h * 2. - h * .3, (position.y - .5) * h * 1.15 + h * .5);
  float cell = badge ? ${BADGE}. + aInfo.w - 1. : aInfo.x;
  vec2 q = vec2(mod(cell, ${COLS}.), floor(cell / ${COLS}. + .001));
  vec2 u = badge ? vec2(.375 + uv.x * .25, uv.y) : uv;
  vUv = vec2((q.x + u.x) / ${COLS}., 1. - (q.y + 1. - u.y) / ${ROWS}.);
  vA = badge && aInfo.w < .5 ? 0. : aInfo.y;
  c.xy += px * 2. / uView * c.w; gl_Position = vA > .01 ? c : vec4(2., 2., 2., 1.); }`,
      fragmentShader: "uniform sampler2D uTex; varying vec2 vUv; varying float vA; void main(){ vec4 t = texture2D(uTex, vUv); gl_FragColor = vec4(t.rgb, t.a * vA);\n#include <colorspace_fragment>\n}",
      transparent: true, depthTest: false, depthWrite: false,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 50; scene.add(this.mesh);
    this.me = -1; this.drawBadges();
    this.only = null; // 줄다리기: 이름표를 보일 사람만 고르는 함수
  }

  drawBadges() {
    const c = this.ctx, y = (ROWS - 1) * CELL_H;
    c.clearRect(0, y, CELL_W * COLS, CELL_H);
    ["#ffb300", "#8fa3b8", "#d07a3c"].forEach((col, i) => {
      const x = i * CELL_W + CELL_W / 2;
      c.fillStyle = "#fff"; c.beginPath(); c.arc(x, y + 32, 30, 0, 7); c.fill();
      c.fillStyle = col; c.beginPath(); c.arc(x, y + 32, 25, 0, 7); c.fill();
      c.fillStyle = "#fff"; c.font = `38px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(String(i + 1), x, y + 34);
    });
    this.tex.needsUpdate = true;
  }

  drawName(idx, name, mine) {
    const c = this.ctx, x = (idx % COLS) * CELL_W, y = Math.floor(idx / COLS) * CELL_H;
    c.clearRect(x, y, CELL_W, CELL_H);
    c.textAlign = "center"; c.textBaseline = "middle"; c.font = `36px ${FONT}`;
    const text = mine ? `나 · ${name}` : name, w = Math.min(CELL_W - 8, c.measureText(text).width + 34);
    c.fillStyle = mine ? "#ffe600" : "rgba(52,36,66,.82)";
    c.beginPath(); roundRect(c, x + (CELL_W - w) / 2, y + 7, w, 50, 25); c.fill();
    if (mine) { c.strokeStyle = "#3f2f4f"; c.lineWidth = 5; c.stroke(); }
    c.fillStyle = mine ? "#3f2f4f" : "#fff"; c.fillText(text, x + CELL_W / 2, y + 34, CELL_W - 36);
    this.width[idx] = w / CELL_W;
  }

  /** 바뀐 이름만 다시 그린다. force는 글꼴이 도착했을 때 */
  setRoster(roster, me, force = false) {
    let dirty = false;
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const p = roster.get(i), key = p ? `${i === me ? "*" : ""}${p.name}` : null;
      if (key === this.names[i] && !force) continue;
      this.names[i] = key; if (p) this.drawName(i, String(p.name), i === me); dirty = true;
    }
    this.me = me;
    if (dirty) this.tex.needsUpdate = true;
    if (force) this.drawBadges();
  }

  /** 누구의 이름표를 보일지 고른다: 나 → 1~3등 → 가까운 사람. 서로 겹치면 뺀다 */
  choose(camera, mode, w, h, hidden, ceiling) {
    const { ch, want, score, v, candidates: C } = this, D = ch.data;
    want.fill(0); C.length = 0;
    const max = mode === "podium" ? 4 : mode === "tug-match" ? 5 : mode === "tug-podium" ? 8 : SHOW - 3;
    for (const i of ch.present) {
      const o = i * 32; if (D[o + 4] < 0.3 || i >= MAX_PLAYERS || (this.only && i !== this.me && !this.only(i))) continue;
      const onStep = ch.podiumIdx.indexOf(i) >= 0 && ch.podiumAt[ch.podiumIdx.indexOf(i)] >= 0;
      if (mode === "podium" && !onStep && i !== this.me) continue;
      const lie = Math.sin(D[o + 25]) * 1.1 * D[o + 4];
      v.set(D[o] + Math.sin(D[o + 3]) * lie, D[o + 1] + (mode === "tug-match" ? 1.9 : 2.4), D[o + 2] + Math.cos(D[o + 3]) * lie).applyMatrix4(camera.matrixWorldInverse);
      const dist = -v.z; if (dist < 2.5) continue;
      v.applyMatrix4(camera.projectionMatrix);
      if (Math.abs(v.x) > 0.96 || v.y > ceiling || v.y < hidden) continue;
      score[i] = (i === this.me ? 1e4 : 0) + (onStep ? 5e3 : 0) + (this.rankOf[i] ? 2e3 - this.rankOf[i] : 0) + (this.alpha[i] > 0.5 ? 6 : 0) - dist;
      if (score[i] < -75) continue;
      C.push(i);
      ch.tagX[i] = ((v.x + 1) * w) / 2; ch.tagY[i] = ((1 - v.y) * h) / 2;
    }
    C.sort(this.byScore);
    let n = 0;
    for (const i of C) {
      if (n >= max) break;
      const hw = this.width[i] * 50 + (this.rankOf[i] ? 12 : 0) + 3, x = ch.tagX[i], y = ch.tagY[i];
      let ok = true;
      for (let k = 0; k < n && ok; k++) ok = Math.abs(this.boxes[k * 2] - x) > this.boxes[SHOW * 2 + k] + hw || Math.abs(this.boxes[k * 2 + 1] - y) > 23;
      if (!ok && i !== this.me) continue;
      this.boxes[n * 2] = x; this.boxes[n * 2 + 1] = y; this.boxes[SHOW * 2 + n] = hw; n++; want[i] = 1;
    }
  }

  update(dt, camera, mode, w, h, bottom, top) {
    this.view.value.set(w, h);
    if (mode === "title") { this.mesh.visible = false; return; }
    if ((this.timer -= dt) <= 0) { this.timer = 0.15; this.choose(camera, mode, w, h, -1 + (2 * bottom) / h, 1 - (2 * (top + 26)) / h); }
    const a = this.info.array, L = this.ch.present, mine = this.ch.has(this.me) ? 1 : 0; let n = 0;
    for (let k = 0; k < L.length + mine; k++) { // 내 이름표를 맨 위에 그린다
      const i = k < L.length ? L[k] : this.me; if (k < L.length && i === this.me) continue;
      const t = this.want[i]; this.alpha[i] += (t - this.alpha[i]) * Math.min(1, dt * 12);
      if (this.alpha[i] < 0.03 || n >= SHOW - (i === this.me ? 0 : 1)) continue;
      a[n * 4] = i; a[n * 4 + 1] = this.alpha[i]; a[n * 4 + 2] = this.width[i]; a[n * 4 + 3] = mode === "lobby" ? 0 : this.rankOf[i]; n++;
    }
    this.mesh.geometry.instanceCount = n; this.mesh.visible = n > 0; this.info.needsUpdate = true;
  }
}
