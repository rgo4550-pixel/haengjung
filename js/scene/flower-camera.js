// 무궁화 꽃이 피었습니다 카메라: 내 뒤(멀 때는 망원으로 호랑이를 크게, 가까워질수록 낮고 넓게), 돌아보는 순간의 당김, 도착, 구경, 대기실.
import * as THREE from "../vendor/three.module.min.js";
import { smooth } from "./pose.js";
import { GOAL_Z, TIGER_Z } from "./flower-field.js";

const { sin, cos, tan, atan, min, max, exp, PI } = Math;
const mix = (a, b, k) => a + (b - a) * k;
const FULL_BAND = 479; // 390x844 화면에서 순위판과 버튼 판 사이의 높이(px)

export class FlowerCamera {
  constructor(flower) { this.flower = flower; this.hero = new THREE.Vector3(); this.heroLook = new THREE.Vector3(); this.reset(); }
  reset() { this.push = 0; this.pushV = 0; this.lead = null; this.x = 0; this.shot = "back"; this.cut = false; this.swing = 0; }

  /** 화면 띠에 맞춘 초점거리(px) */
  unit(d) { return min(d.w / 390, (d.band / FULL_BAND) ** 0.8 * 1.02); }

  /** 돌아보는 순간 확 당긴다 */
  snap() { this.pushV += 5.6; }

  aim(d, dt) {
    const F = this.flower;
    this.pushV += (-this.push * 90 - this.pushV * 13) * min(dt, 1 / 30); this.push += this.pushV * min(dt, 1 / 30);
    if (d.mode === "flower-lobby") return this.lobby(d);
    if (F.arrivedAt >= 0 && F.view === "me" && F.clock - F.arrivedAt < 6.5) return this.finished(d, F.clock - F.arrivedAt);
    const watching = F.view === "watch" || F.arrivedAt >= 0 || !F.ch.has(F.me);
    return watching ? this.watch(d, dt) : this.chase(d, dt);
  }

  /** (x, z)에 선 사람 뒤에서 술래까지 한눈에. 발끝을 화면 아래쪽에 맞춘다 */
  behind(d, x, z, near, extra = 0) {
    const s = this.unit(d), calm = d.calm ? 0 : 1, zoom = 1 + 0.17 * this.push * calm + 0.05 * this.flower.tense * calm;
    const dist = mix(15.5, 7.4, near) + extra, high = mix(5.1, 2.9, near) + extra * 0.25, focal = mix(930, 480, near) * s * zoom, half = d.band / 2;
    const foot = atan(high / dist), low = mix(0.80, 0.86, near) * half, pitch = foot - atan(low / focal);
    const cx = x * mix(0.86, 0.95, near) + 0.35 * sin(d.t * 0.33) * calm;
    d.goalPos.set(cx, high, z + dist);
    // 술래와 내가 함께 가운데로 오도록 살짝 안쪽을 본다
    const ahead = max(8, z - TIGER_Z), aimX = mix(x, 0, 0.62); d.goalLook.set(cx + (aimX - cx) * min(1, (dist + 10) / (dist + ahead)), high - tan(pitch) * (dist + 10), z - 10); d.goalFocal = focal;
  }

  chase(d, dt) {
    const F = this.flower, D = F.ch.data, o = F.me * 32, x = D[o], z = D[o + 2], left = z - TIGER_Z, near = smooth(44, 7, left), t = F.introT;
    this.behind(d, x, z, near, F.isDown(F.me) ? 1.6 : 0);
    if (t < 3.4) { // 술래의 얼굴에서 시작해 들판을 거슬러 내 뒤로
      const k = d.calm ? 1 : smooth(0.9, 3.2, t), s = this.unit(d), a = -0.5 + t * 0.22;
      this.hero.set(sin(a) * 12.5, 3.2, TIGER_Z + cos(a) * 12.5); this.heroLook.set(0, 5.7, TIGER_Z);
      d.goalPos.lerpVectors(this.hero, d.goalPos, k); d.goalPos.y += 5 * sin(k * PI); d.goalLook.lerpVectors(this.heroLook, d.goalLook, k); d.goalFocal = mix(520 * s, d.goalFocal, k); return 14;
    }
    return F.isDown(F.me) ? 7 : 13;
  }

  /** 도착한 나: 환호하는 얼굴 뒤로 커다란 술래 */
  finished(d, t) {
    const F = this.flower, D = F.ch.data, o = F.me * 32, x = D[o], z = D[o + 2], s = this.unit(d), u = smooth(2.2, 6, t);
    if (t < 0.75) { this.behind(d, x, z, 1); return 12; }
    d.goalPos.set(x * 1.12 + 0.6 + 0.6 * sin(t * 0.7), 1.7 + u * 1.2, z + 6.6 + u * 3.5); d.goalLook.set(x * mix(0.62, 0.45, u), mix(3.0, 3.8, u), z - 2); d.goalFocal = 420 * s; return t < 1.4 ? 7 : 4;
  }

  /** 구경: 무리 뒤에서 보다가, 돌아본 순간엔 얼어붙은 얼굴들 앞으로 */
  watch(d, dt) {
    const F = this.flower, t = d.t, s = this.unit(d), P = F.pack, look = F.pose === "look", k = 1 - exp(-1.5 * dt);
    if (this.lead === null) { this.lead = P.mid; this.x = P.x; } this.lead += (P.mid - this.lead) * k; this.x += (P.x - this.x) * k;
    const want = F.running && look && F.lookT > 0.5 && F.round % 2 === 1 && !d.calm ? "front" : "back";
    if (want !== this.shot) { this.shot = want; d.cut = true; this.swing = 0; this.frontZ = P.front; } this.swing += dt;
    if (this.shot === "front") { // 맨 앞사람들 코앞에서
      const side = F.round % 4 === 1 ? 1 : -1, z = this.frontZ; d.goalPos.set(P.fx * 0.6 + side * (2.4 - this.swing * 0.6), 3.3, max(TIGER_Z + 5, z - 8.5)); d.goalLook.set(P.fx * 0.8, 1.5, z + 2.5); d.goalFocal = 500 * s; return 6;
    }
    const near = smooth(44, 9, this.lead - TIGER_Z);
    if (!F.running) { d.goalPos.set(4.6 * sin(t * 0.2), 4.4, GOAL_Z + 15); d.goalLook.set(0, 4.6, TIGER_Z); d.goalFocal = 440 * s; return 3; }
    this.behind(d, this.x * 0.6 + 3.2 * sin(t * 0.18), this.lead + 5, near * 0.8, 3.5); d.goalPos.y += 1.7; return 4;
  }

  /** 시상식(이 게임일 때만). 한 사람씩 크게 잡는 건 달리기와 같고, 물러날 때 옆에서 손뼉 치는 술래까지 온몸을 담는다 */
  podium(d) {
    if (!this.flower.mode) return undefined;
    const rate = d.podium(), wide = d.stage === 3 ? smooth(2.4, 5.4, d.stageT) : d.stage >= 1 ? 0 : 1; if (!wide) return rate;
    const s = min(d.w / 390, d.band / 560), a = 0.1 * sin(d.t * 0.4); // 폭이 좁아도 시상대와 술래가 함께 들어온다
    d.goalPos.lerp(this.hero.set(-1.6 + sin(a) * 19, 4.2, GOAL_Z + cos(a) * 19), wide); d.goalLook.lerp(this.heroLook.set(-1.7, 4.3, GOAL_Z - 3), wide); d.goalFocal = mix(d.goalFocal, 590 * s, wide); return rate;
  }

  lobby(d) {
    const s = this.unit(d), t = d.t, n = max(1, this.flower.lobbyRows), near = 0.5 + 0.5 * cos(t * 0.24), a = 0.2 * sin(t * 0.19), R = 11.5 + n * 0.4 + (1 - near) * 2.5;
    const front = GOAL_Z + 6.5; d.goalPos.set(sin(a) * R, 2.7 + (1 - near) * 1.4, front + cos(a) * R); d.goalLook.set(sin(a) * 1.2, 5.6 + (1 - near) * 0.7, front - 6); d.goalFocal = 480 * s; return 2.4;
  }
}
export const LOBBY_Z = GOAL_Z + 6.5;
