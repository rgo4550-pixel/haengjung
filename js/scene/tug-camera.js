// 줄다리기 카메라: 출전 선수(내 팀 뒤 비스듬히), 1인칭 관람, 모임, 시상식
import * as THREE from "../vendor/three.module.min.js";
import { smooth } from "./pose.js";
import { FIELD, STAGE } from "./tug-field.js";

const { sin, cos, tan, atan2, atan, abs, min, max, exp, PI } = Math;

export class TugCamera {
  constructor(tug) {
    this.tug = tug;
    this.box = []; // 화면에 꼭 담을 점들 [x, y, z]
    this.eye = new THREE.Vector3(); this.center = new THREE.Vector3();
    this.zoom = 0; this.zoomHold = 0; this.calm = 3; this.lookX = 0; this.lead = 0;
  }
  reset() { this.zoom = 0; this.zoomHold = 0; this.calm = 3.5; this.lookX = 0; this.lead = 0; }

  aim(d, dt) {
    const mode = d.mode;
    if (mode === "tug-lobby") return this.lobby(d);
    if (mode === "tug-podium") return this.podium(d);
    return this.tug.view === "watch" ? this.watch(d, dt) : this.play(d);
  }

  /**
   * 바라보는 방향(yaw, pitch)과 초점거리를 정하면, box의 점이 모두 화면 띠 안에 들어오는 가장 가까운 자리를 구한다.
   * pad = 좌우·위·아래로 비워 둘 비율(0~1)
   */
  fit(d, yaw, pitch, focal, padX, padTop, padBottom) {
    const cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch);
    const tx = ((d.w / 2) * (1 - padX)) / focal, top = ((d.band / 2) * (1 - padTop)) / focal, low = ((d.band / 2) * (1 - padBottom)) / focal;
    let A = -1e9, B = 1e9, C = -1e9, D = 1e9;
    for (const [x, y, z] of this.box) {
      const right = x * cy - z * sy, flat = x * -sy - z * cy; // 오른쪽, 앞쪽(수평)
      const ahead = flat * cp - y * sp, up = flat * sp + y * cp;
      A = max(A, right - tx * ahead); B = min(B, right + tx * ahead);
      C = max(C, up - top * ahead); D = min(D, up + low * ahead);
    }
    const back = min((B - A) / (2 * tx), (D - C) / (top + low)); // 카메라의 앞뒤 자리(음수 = 뒤로)
    const right = (A + B) / 2, up = (C + top * back + D - low * back) / 2;
    const flat = back * cp + up * sp, y = up * cp - back * sp;
    d.goalPos.set(FIELD.x + right * cy - flat * sy, y, FIELD.z - right * sy - flat * cy);
    d.goalLook.set(d.goalPos.x - sy * cp * 10, y - sp * 10, d.goalPos.z - cy * cp * 10); d.goalFocal = focal;
  }

  span(from, to, low, high, depth) { for (const x of [from, to]) for (const z of [-depth, depth]) this.box.push([x, low, z], [x, high, z]); }

  /** 출전: 내 어깨 뒤 낮은 곳. 줄이 화면을 비스듬히 가로질러 상대까지 이어진다 */
  play(d) {
    const T = this.tug, s = T.view === "a" ? -1 : 1, unit = d.w / 390, box = this.box; box.length = 0;
    const over = T.over, far = T.back(T.view === "a" ? "b" : "a"), rib = T.ribbonX;
    let turn = 0.78, pitch = 0.36, focal = 400 * unit;
    if (T.phase !== "over") {
      const push = smooth(0.45, 0.95, abs(T.pos)), start = smooth(0, 2.4, T.t), mine = rib + T.myGrip, foe = rib - s * min(abs(far), 3.4);
      box.push([mine + s * 1.1, 0.05, 0.75], [mine + s * 1.65, 1.5, 0.6], [mine + s * 0.6, 2.45, 0], [rib - s * 0.3, 0.4, 0.3], [foe, 0.2, 0.5], [foe, 1.9, -0.5]);
      turn = 0.92 - 0.1 * start + 0.03 * sin(d.t * 0.5); pitch = 0.3; focal = (350 + 25 * push - 45 * T.dragged) * unit; // 끌려갈 때는 화면이 확 넓어진다
    } else {
      const win = T.winner === "a" ? -1 : 1, show = T.how === "ko" ? smooth(1.7, 2.5, over) : smooth(0.6, 1.3, over), wide = 0.35 * smooth(4.6, 5.8, over);
      // 진 팀이 넘어지는 모습 → 이긴 팀의 환호 → 모두
      const L = T.crowdBox("lose"), W = T.crowdBox("win"), mix = (a, b, k) => a + (b - a) * k;
      const l = mix(mix(L[0], W[0], show), min(L[0], W[0]), wide), r = mix(mix(L[1], W[1], show), max(L[1], W[1]), wide);
      const room = max(0, 4.2 - (r - l)) / 2; // 두세 명뿐이어도 너무 다가가지 않는다
      this.span(l - 0.9 - room, r + 0.9 + room, 0, 2.5, 1.1);
      turn = mix(0.62, 0.3, show) * (s === win ? 1 : 0.9); pitch = 0.32; focal *= 1.05;
    }
    this.fit(d, s * turn, pitch, focal, 0.07, 0.17, 0.06);
    return T.phase === "over" ? (over < 0.8 ? 8 : 3.5) : T.t < 0.1 ? 50 : 7;
  }

  /** 관람: 응원석에 앉은 내 눈. 고개를 돌려 줄을 따라가고, 숨 막히는 순간에는 잠깐 당겨 본다 */
  watch(d, dt) {
    const T = this.tug, t = d.t, unit = d.w / 390, seat = T.seat, tense = max(smooth(0.5, 0.85, abs(T.pos)), T.surge);
    // 조용할 때 가끔 옆 친구를 돌아본다
    this.calm -= dt; let glance = 0;
    if (T.phase === "pull") { const u = t % 9; glance = tense < 0.6 && u > 7.6 ? sin(((u - 7.6) / 1.4) * PI) * (floorOdd(t / 9) ? 1 : -1) : 0; }
    else if (T.phase !== "over") glance = sin(min(1, T.t / 3) * PI * 2) * 0.9; // 들어서며 응원석을 둘러본다
    if (T.phase === "pull" && tense > 0.75 && this.zoomHold <= -2.4) this.zoomHold = 1.7;
    this.zoomHold -= dt; this.zoom += ((this.zoomHold > 0 ? 1 : 0) - this.zoom) * (1 - exp(-5 * dt));

    const far = T.reach, span = min(6.3, max(4.4, far + 0.35)); // 팀이 작으면 가까이 본 것처럼
    let goal = T.ribbonX * 0.75, look = 0.95, wide = span;
    if (T.phase === "over") {
      const k = T.how === "ko" ? smooth(1.7, 2.6, T.over) : smooth(0.5, 1.2, T.over), L = T.crowdBox("lose"), W = T.crowdBox("win"), end = smooth(4.8, 5.8, T.over);
      const c = (L[0] + L[1]) / 2 + ((W[0] + W[1]) / 2 - (L[0] + L[1]) / 2) * k; goal = c * (1 - end); wide = 3.2 + (span - 3.2) * end; wide = max(wide, min(5, (L[1] - L[0]) / 2 + 0.5)); look = 0.75 + 0.25 * k;
    } else wide = span * (1 - 0.42 * this.zoom);
    this.lookX += (goal - this.lookX) * (1 - exp(-4 * dt));

    const jump = d.calm ? 0 : T.myJump, sway = d.calm ? 0 : 1; // 응원하면 나도 들썩인다
    const ex = seat.x + sway * (0.05 * sin(t * 0.9) + 0.02 * sin(t * 2.3)), ey = seat.y + sway * 0.035 * sin(t * 1.7) + jump * 0.12, ez = seat.z + sway * 0.03 * sin(t * 1.1);
    const dist = Math.hypot(this.lookX - ex, ez), yaw = atan2(ex - this.lookX, ez) + sway * (0.012 * sin(t * 1.3) + 0.008 * sin(t * 3.1)) + glance * 0.42;
    const pitch = atan((ey - look) / dist) + sway * (0.008 * sin(t * 1.9) + 0.006 * sin(t * 4.3)) - 0.02 - abs(glance) * 0.03;
    d.goalPos.set(FIELD.x + ex, ey, FIELD.z + ez);
    d.goalLook.set(d.goalPos.x - sin(yaw) * 10, ey - tan(pitch) * 10, d.goalPos.z - cos(yaw) * 10);
    d.goalFocal = min(760 * unit, ((d.w / 2) * dist) / wide);
    return 9;
  }

  lobby(d) {
    const n = this.tug.lobbyWide, u = d.t * 0.17, unit = d.w / 390;
    const yaw = 0.34 * sin(u), near = 0.5 + 0.5 * cos(u * 1.6);
    this.box.length = 0; this.span(-n * (0.55 + 0.25 * near), n * (0.55 + 0.25 * near), 0.2, 2.4, 1.6);
    this.fit(d, yaw, 0.2 + 0.08 * near, 430 * unit, 0.02, 1, 0); // 사람들을 화면 가운데 아래쪽에
    return 2.5;
  }

  podium(d) {
    const s = d.stage, t = d.stageT, unit = d.w / 390, box = this.box; box.length = 0;
    if (s < 1 || s > 3) { this.span(-4.6, 4.6, 0, 4.6, 2); this.fit(d, sin(d.t * 0.25) * 0.25, 0.14, 520 * unit, 0.02, 0.1, 0.05); return 2; }
    const p = 3 - s, h = STAGE.h[p], half = this.tug.podiumHalf[p], wide = smooth(2.2, 4.6, t), W = half + (4.7 - half) * wide;
    // 발표된 팀을 가까이 잡았다가 뒤로 빠진다
    box.push([-W, h * (1 - wide), STAGE.z[p] + 1], [W, h * (1 - wide), STAGE.z[p] + 1], [-W, h + 2.5 + (s === 3 ? 0.4 : 0), STAGE.z[p]], [W, h + 2.5, STAGE.z[p]]);
    this.fit(d, sin(t * 0.4 + s) * 0.3, s === 1 ? 0.12 : 0.24 - 0.06 * wide, 950 * unit, 0.05, 0.08, 0.06);
    return t < 0.8 ? 5.5 : 2.6;
  }
}
const floorOdd = (v) => Math.floor(v) % 2 === 1;
