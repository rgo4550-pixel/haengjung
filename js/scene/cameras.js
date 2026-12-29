// 카메라 감독: 화면 모드마다 카메라의 위치·시선·화각을 정한다
import * as THREE from "../vendor/three.module.min.js";
import { TRACK_M } from "../config.js";
import { smooth } from "./pose.js";
import { PODIUM } from "./world.js";

const { sin, cos, tan, atan, min, max, exp, PI } = Math;

export class Director {
  constructor(ch) {
    this.ch = ch; this.camera = new THREE.PerspectiveCamera(50, 0.5, 0.3, 1500);
    this.pos = new THREE.Vector3(0, 6, 12); this.look = new THREE.Vector3();
    this.goalPos = new THREE.Vector3(); this.goalLook = new THREE.Vector3();
    this.t = 0; this.cut = true; this.mode = "title";
    this.kick = 0; this.quake = 0; this.speed = 0; this.stage = 0; this.stageT = 0;
    this.intro = 0; this.calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.w = this.h = 1; this.top = this.bottom = this.wantTop = this.wantBottom = 0;
    this.focal = this.goalFocal = 540; // 초점거리(px). 클수록 망원
    this.gap = 14; this.turn = 0; this.lead = false; this.hold = 0; this.chased = false; this.mine = false;
    this.bins = new Uint8Array(12); // 앞사람까지 거리를 5m 칸으로 센 것
  }

  resize(w, h) { this.w = w; this.h = h; }
  /** 순위판(top)과 버튼 판(bottom)에 가려지는 높이. 그 사이 빈 띠를 화면으로 삼는다 */
  setBand(top, bottom) { this.wantTop = top; this.wantBottom = bottom; }
  get band() { return max(120, this.h - this.top - this.bottom); }
  /** 버튼 판 위쪽 전체를 기준으로 한 세로 화각 → 초점거리 */
  set goalFov(deg) { this.goalFocal = max(80, this.h - this.bottom) / 2 / tan((deg * PI) / 360); }

  setMode(mode) {
    // 대기실 → 경기만 부드럽게 이어지고 나머지는 장면 전환
    this.cut = !(this.mode === "lobby" && (mode === "race" || mode === "watch"));
    this.celebrate = this.mode === "race" && mode === "watch" && this.chased; // 완주 직후에는 내 모습을 먼저 보여 준다
    this.mode = mode; this.t = 0; this.intro = mode === "race" ? 1 : 0;
    this.chased = false; this.lead = false; this.turn = 0; this.hold = 0; this.gap = 10;
  }

  setStage(stage) { if (stage !== this.stage) { this.stage = stage; this.stageT = 0; } }
  punch(p) { if (!this.calm) this.kick = min(1, this.kick + 0.35 + 0.5 * p); }

  /** 땅이 쿵 울림 (0~1) */
  thump(p) { if (!this.calm) this.quake = min(1, this.quake + p); }

  update(dt) {
    this.t += dt; this.stageT += dt; this.kick *= exp(-9 * dt); this.quake *= exp(-5 * dt);
    const soft = this.cut ? 1 : 1 - exp(-7 * dt);
    this.top += (this.wantTop - this.top) * soft; this.bottom += (this.wantBottom - this.bottom) * soft;
    let rate = 4;
    if (this.mode === "title") this.title();
    else if (this.mode === "lobby") this.lobby();
    else if (this.mode === "podium") rate = this.flower?.podium(this) ?? this.podium(); // 무궁화 꽃이 피었습니다는 술래까지 담는다
    else if (this.tug && this.mode.startsWith("tug")) rate = this.tug.aim(this, dt); // tug-camera.js
    else if (this.flower && this.mode.startsWith("flower")) rate = this.flower.aim(this, dt); // flower-camera.js
    else {
      const me = this.ch.myIdx, mine = me >= 0 && this.ch.has(me), done = mine && this.ch.order[me] >= 0;
      if (done && (this.mode === "race" || (this.celebrate && this.t < 7.5))) {
        if (this.chased) { this.chased = false; this.cut = true; this.t = 0; }
        rate = this.finished();
      } else if (this.mode === "race" && mine) { this.chased = true; rate = this.chase(dt, me); }
      else { if (this.celebrate && this.t >= 7.5) { this.celebrate = false; this.cut = true; } rate = this.watch(); }
    }
    const k = this.cut ? 1 : 1 - exp(-rate * dt);
    this.pos.lerp(this.goalPos, k); this.look.lerp(this.goalLook, k); this.focal += (this.goalFocal - this.focal) * k; this.cut = false;

    const c = this.camera, shake = this.kick * 0.05 + this.quake * 0.12, band = this.band;
    c.position.copy(this.pos);
    c.position.x += sin(this.t * 71) * shake; c.position.y += sin(this.t * 83 + 1) * shake;
    c.lookAt(this.look);
    c.aspect = this.w / band; c.fov = (atan(band / 2 / (this.focal * (1 + this.kick * 0.03))) * 360) / PI;
    c.setViewOffset(this.w, band, 0, -this.top, this.w, this.h); // 안에서 투영 행렬도 새로 계산한다
    c.updateMatrixWorld();
  }

  /**
   * 기준 선수(x, z)와 거기서 gap만큼 떨어진 무리를 빈 띠 안에 함께 담는다.
   * angle 0 = 뒤에서 앞을, PI = 앞에서 뒤를 본다. 무리가 멀수록 멀리·높이서 망원으로 당겨 본다.
   */
  frame(x, z, angle, gap, dist, height, focal) {
    const half = this.band / 2, reach = atan(half / focal), foot = atan((half * 0.62) / focal);
    let H = height, near, far;
    for (let i = 0; i < 6; i++) { // 위아래 폭이 넘치면 높이를 낮춘다
      near = atan(H / dist); far = atan((H - 3.2) / (dist + gap));
      if (near - far <= foot + reach * 0.8) break;
      H *= 0.88;
    }
    const pitch = max(near - reach * 0.88, min(near - foot, far + reach * 0.8));
    const dx = -sin(angle), dz = -cos(angle);
    this.goalPos.set(x - dx * dist, H, z - dz * dist);
    this.goalLook.set(x, H - tan(pitch) * dist, z);
    this.goalFocal = focal;
  }

  title() {
    const s = sin(this.t * 0.16);
    this.goalPos.set(2.2 + s * 2.2, 1.9, PODIUM.z + 33); this.goalLook.set(-s * 0.8, 4.3, PODIUM.z); this.goalFov = 50;
  }

  lobby() {
    const n = max(1, this.ch.present.length), rows = Math.ceil(n / 10), deep = rows * 1.75, u = this.t * 0.2;
    const wide = min(6, 1 + n * 0.12);
    // 앞에서 얼굴을 보며 좌우로, 가까이·멀리 천천히 훑는다
    const near = 0.5 + 0.5 * cos(u * 1.7);
    this.goalPos.set(sin(u) * wide, 3.1 + deep * 0.14 + (1 - near) * 2, -7.6 - (1 - near) * (3 + deep * 0.3));
    this.goalLook.set(sin(u) * wide * 0.72, 1.75, 1 + deep * 0.22); this.goalFov = 48;
  }

  /** 60m 안에서 앞(dir 1)·뒤(dir -1) 무리의 80%가 들어오는 거리. 아무도 없으면 0 */
  spread(me, dir) {
    const ch = this.ch, bins = this.bins, my = ch.pz[me]; let n = 0;
    bins.fill(0);
    for (const i of ch.present) {
      const d = (ch.pz[i] - my) * dir;
      if (i !== me && d > 0.3 && d < 60) { bins[(d / 5) | 0]++; n++; }
    }
    if (!n) return 0;
    let k = 0, sum = 0;
    while (k < 12 && (sum += bins[k]) < n * 0.8) k++;
    return (k + 1) * 5;
  }

  chase(dt, me) {
    const ch = this.ch, D = ch.data, x = D[me * 32], z = D[me * 32 + 2], my = ch.pz[me], unit = this.w / 390;
    const front = this.spread(me, 1), back = this.spread(me, -1);
    // 앞에 아무도 없고 뒤에 무리가 있으면 앞에서 돌아본다. 너무 자주 바뀌지 않게 3초는 유지한다
    this.hold -= dt;
    const lead = my > 12 && !front && back > 0;
    if (lead !== this.lead && this.hold <= 0) { this.lead = lead; this.hold = 3; }
    this.turn += (this.lead ? dt : -dt) / 1.3; this.turn = min(1, max(0, this.turn));
    const want = max(9, this.lead ? back : front);
    this.gap += (want - this.gap) * (1 - exp(-1.4 * dt));
    this.speed += (ch.speed[me] - this.speed) * (1 - exp(-3 * dt));
    const far = smooth(12, 52, this.gap), fast = smooth(2, 10, this.speed), turn = smooth(0, 1, this.turn);
    // 3,2,1 동안 앞모습에서 뒤로 돌아간다
    if (this.intro > 0) this.intro = my > 1 ? max(0, this.intro - dt * 1.5) : max(0, 1 - this.t / 2.6);
    const e = smooth(0, 1, this.intro);
    const angle = (0.15 + sin(this.t * 0.35) * 0.05) * (1 - far * 0.7) + max(e * 2.75, turn * 2.98);
    const dist = (8.6 + fast * 0.7 + far * 15) * (1 - 0.3 * e), height = (6 + far * 7.5) * (1 - 0.6 * e) * (1 - 0.18 * turn * (1 - far));
    this.frame(x * 0.9, z, angle, this.gap, dist, height, unit * (555 - fast * 65 + far * 250) * (1 - 0.1 * e));
    return this.intro > 0 && this.t < 0.6 ? 6 : 16;
  }

  /** 내가 완주한 뒤: 환호하는 내 앞모습과 뒤이어 들어오는 사람들 */
  finished() {
    const D = this.ch.data, o = this.ch.myIdx * 32, x = D[o], z = D[o + 2], u = smooth(2.5, 7, this.t), s = sin(this.t * 0.3);
    this.goalPos.set(x * (1 - u) + 1.6 + s * 0.8 + u * 0.9, 2.3 + u * 3.6, z - 6.2 - u * 5.5);
    this.goalLook.set(x * (1 - u) * 0.8, 1.5 + u * 0.9, z + 3 + u * 7); this.goalFov = 54;
    return 7;
  }

  /** 구경: 선두에서 꼴찌까지 훑고, 결승선에 사람이 들어오면 그 앞을 지킨다 */
  watch() {
    const ch = this.ch; let lead = 0, last = TRACK_M, running = 0;
    for (const i of ch.present) { if (ch.order[i] >= 0) continue; running++; const p = max(0, ch.pz[i]); if (p > lead) lead = p; if (p < last) last = p; }
    const done = ch.finished > 0;
    if (!running) lead = last = TRACK_M + 4; else if (done) lead = max(lead, TRACK_M);
    const sweep = smooth(-0.8, 0.8, cos(this.t * 0.42)); // 양 끝에서 잠시 머문다
    const at = last + (lead - last) * sweep, near = done ? smooth(TRACK_M - 45, TRACK_M - 5, at) : 0, side = sin(this.t * 0.21);
    // 달리는 사람들 앞에서 뒤돌아본다. 뒤에 남은 무리까지의 거리에 맞춰 화면을 넓힌다
    const gap = min(40, max(14, at - last)), far = smooth(14, 40, gap);
    this.frame(side * 1.6, -(at + near * 3), PI + side * 0.2, gap, 11 + near * 3 + far * 5, 6 + near * 1.4 + far * 3, (this.w / 390) * (520 + far * 120));
    return this.t < 1 ? 5 : 3.5;
  }

  podium() {
    const s = this.stage, t = this.stageT, z = PODIUM.z;
    if (s === 0 || s > 3) { const u = this.t * 0.25; this.goalPos.set(sin(u) * 3, 3.4, z + 14.5); this.goalLook.set(0, 2.2, z); this.goalFov = 48; return 2; }
    const p = 3 - s, x = PODIUM.x[p], h = PODIUM.h[p], wide = smooth(2.4, 5.4, t); // 얼굴을 크게 잡았다가 뒤로 빠진다
    const orbit = s === 3 ? sin(t * 0.35) * wide * 2.6 : (p === 1 ? -1 : 1) * 1.1 * (1 - wide * 0.4);
    this.goalPos.set(x * (1 - wide * 0.6) + orbit, h + 1.1 + wide * 0.9, z + 5.6 + wide * (s === 3 ? 12 : 3.6));
    this.goalLook.set(x * (1 - wide * (s === 3 ? 1 : 0.45)), h + 1.15 - wide * 0.1, z); this.goalFov = 46;
    return t < 0.8 ? 5.5 : 3;
  }
}

