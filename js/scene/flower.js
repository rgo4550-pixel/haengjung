// 무궁화 꽃이 피었습니다 장면 진행: 술래의 외침과 눈빛, 95명의 살금살금·얼음·물벼락, 도착, 분위기.
// scene.js가 'flower-lobby' | 'flower-play' 모드일 때 update()를 부른다. 'flower-podium'은 달리기왕의 시상대를 그대로 쓰고 술래와 나무만 뒤에 선다.
//
// scene.flower.setPlayers({ids, me, view:'me'|'watch'})   ← setMode 앞뒤 어느 쪽이든 된다
// scene.flower.caught(idx, {from, to}, {delay})  부른 뒤 0.35초 안에 맞고 2초 안에 다시 선다. 맞기 전까지는 from에 서 있다
// scene.flower.arrive(idx, place)   scene.flower.safe()
// 추가(선택): scene.flower.ready → 모델을 다 받으면 풀리는 Promise(처음 flower 모드로 바꿀 때 받기 시작한다). scene.flower.prepare() 미리 받기
//            update()의 flower.it.said(외친 정도)가 있으면 박자가 뜸 들이기와 정확히 맞는다. flower.t는 쓰지 않는다
import * as THREE from "../vendor/three.module.min.js";
import { GOAL_M } from "../games/flower-rules.js";
import { MAX_PLAYERS } from "../config.js";
import { CHAR_SCALE } from "./characters.js";
import { K, POSE_N, approach, cadence, cheerPose, idlePose, mixPose, readyPose, relaxed, runPose, smooth, writePose } from "./pose.js";
import { crowdPose } from "./tug-poses.js";
import { FlowerCamera, LOBBY_Z } from "./flower-camera.js";
import { FlowerField, GOAL_Z, HALF, START_Z, TIGER_Z } from "./flower-field.js";
import { BIT, Splash } from "./flower-splash.js";
import { UP_AT, freezePose, hitPose, skidPose, slapPose, sneakPose } from "./flower-poses.js";
import { Tiger } from "./flower-tiger.js";

const { sin, cos, abs, min, max, exp, sqrt, ceil, floor, atan2, random, PI } = Math;
const N = MAX_PLAYERS, STRIDE = 32;
const RUN = 0, HIT = 1, ARRIVE = 2, DONE = 3; // 한 사람의 상태
const FLY = 0.34; // 물풍선이 날아가는 시간(초)
const SLAP = 0.34, TOUCH = 0.62; // 도착: 술래 다리까지 달려가는 시간, 손이 닿는 순간
const lerp = (a, b, k) => a + (b - a) * k;

export class Flower {
  constructor(scene, ch, fx, tags, world, director) {
    Object.assign(this, { scene, ch, fx, tags, world, director });
    this.field = new FlowerField(scene, world); this.camera = director.flower = new FlowerCamera(this);
    this.goal = new Float32Array(POSE_N); this.mixed = new Float32Array(POSE_N);
    const f32 = () => new Float32Array(N);
    this.x = f32(); this.lat = f32(); this.latV = f32(); this.home = f32(); this.back = f32(); this.speed = f32(); this.phase = f32(); this.yaw = f32();
    this.state = new Uint8Array(N); this.at = f32(); this.from = f32(); this.to = f32(); this.kind = new Uint8Array(N); this.wet = f32(); this.shade = new Int8Array(N); this.still = f32(); this.skid = f32(); this.drop = f32(); this.place = new Int16Array(N); this.landed = new Uint8Array(N);
    this.ids = []; this.me = -1; this.view = "me"; this.mode = ""; this.lobbyRows = 1; this.gaze = new THREE.Vector3(0, 0, START_Z); this.gazeGoal = new THREE.Vector3(0, 0, START_Z); this.pack = { mid: START_Z, front: START_Z, x: 0, fx: 0 };
    this._v = new THREE.Vector3(); this.quality = 1; this.resetRound();
  }

  /** 처음 부를 때만 모델을 받고 효과를 만든다 */
  prepare() {
    if (this.ready) return this.ready;
    this.splash = new Splash(this.field.group); this.splash.setQuality(this.quality);
    return (this.ready = this.field.build().then(({ models, tiger }) => {
      if (this.world.gone) return;
      this.tiger = new Tiger(this.field.group, models, tiger, this.world.sun); this.tiger.group.position.set(0, 0, TIGER_Z); this.tiger.setQuality(this.quality); this.field.setQuality(this.quality); this.onModels?.();
    }).catch((e) => { console.warn("무궁화 마당 모델을 받지 못했어요", e); }));
  }

  resetRound() {
    this.clock = 0; this.arrivedAt = -1; this.pose = "away"; this.phaseName = "ready"; this.lookT = 0; this.round = 0; this.chill = 0; this.tense = 0; this.stop = 0; this.introT = 0; this.running = false; this.arrivals = 0; this.hitTimer = 0; this.sweep = 0; this.focus = 0; this.ambient = 0; this.fanfare = 0; this.stand = -5.4;
    this.state.fill(RUN); this.speed.fill(0); this.latV.fill(0); this.wet.fill(0); this.still.fill(9); this.skid.fill(0); this.drop.fill(0); this.x.fill(-1); this.yaw.fill(PI); this.landed.fill(0);
    this.splash?.clear(); this.tiger?.reset(); this.camera.reset(); this.paintAll();
  }

  /* ───────── 배치와 장면 바꾸기 ───────── */
  setPlayers({ ids, me = -1, view = "me" }) {
    const key = ids.join(); const same = key === this.key; this.key = key; this.ids = ids.filter((i) => i >= 0 && i < N); this.me = me; this.view = view;
    if (this.mode === "flower-play") { if (!same || !this.laid) this.layout(); this.ch.setPresent(this.ids.slice()); this.ch.myIdx = view === "me" ? me : -1; }
  }

  setMode(next) {
    const on = next.startsWith("flower"), was = this.mode; this.mode = on ? next : "";
    if (!on) { if (was) { this.paintAll(); this.wet.fill(0); this.shade.fill(0); this.field.leave(); this.world.dogs.visible = true; this.splash?.clear(); this.splash?.dropFrame(); this.tags.rankOf.fill(0); } return; }
    this.prepare(); this.field.enter(new Set([this.ch.group, this.field.group, this.world.podium, this.fx.dust, this.fx.ring, this.fx.arrow, this.fx.crown, this.fx.confetti, this.tags.mesh]));
    this.world.dogs.visible = next === "flower-podium"; this.resetRound(); this.laid = false; this.ch.medal.visible = false; this.tags.rankOf.fill(0);
    if (next === "flower-play") { this.layout(); this.ch.setPresent(this.ids.slice()); this.ch.myIdx = this.view === "me" ? this.me : -1; }
  }

  /** 대기실: 접속한 사람이 바뀔 때마다 다시 세운다 */
  refresh(seats, me) {
    if (this.mode === "flower-lobby") { this.ids = seats; this.me = me; this.ch.myIdx = me; this.ch.setPresent(seats.slice()); this.layoutLobby(); }
    else this.ch.setPresent(this.ids.slice());
  }

  layoutLobby() {
    const list = this.ids.slice(), n = list.length, per = min(11, max(4, ceil(sqrt(n * 1.7)))), gap = min(1.6, 17 / per), at = list.indexOf(this.me), front = min(n - 1, 0);
    if (at > 0) [list[at], list[front]] = [list[front], list[at]];
    list.forEach((idx, k) => {
      const row = floor(k / per), c = k % per, inRow = min(per, n - row * per), col = ceil(c / 2) * (c % 2 ? 1 : -1), seed = this.ch.looks[idx].seed;
      this.home[idx] = (col + (inRow % 2 ? 0 : -0.5)) * gap + (row % 2 ? gap * 0.4 : 0) + (seed % 1 - 0.5) * 0.3; this.back[idx] = LOBBY_Z + 1.5 - row * 1.4 - (seed * 3 % 1) * 0.4; if (idx === this.me) { this.home[idx] = 0; this.back[idx] = LOBBY_Z + 2.4; }
      if (this.x[idx] < 0) { this.lat[idx] = this.home[idx]; this.x[idx] = 0; }
    });
    this.lobbyRows = ceil(n / per);
  }

  /** 출발선 뒤 자리. 나는 맨 뒷줄 가운데에 서서 앞이 훤히 보인다 */
  layout() {
    this.laid = true; const list = this.ids.slice(), n = list.length, per = min(12, max(4, ceil(sqrt(n * 1.7)))), gap = min(1.8, (HALF * 2 - 1) / per), rows = ceil(n / per), slot = (rows - 1) * per, at = list.indexOf(this.me);
    if (at >= 0 && slot < n) [list[at], list[slot]] = [list[slot], list[at]];
    list.forEach((idx, k) => {
      const row = floor(k / per), c = k % per, inRow = min(per, n - row * per), col = ceil(c / 2) * (c % 2 ? 1 : -1), seed = this.ch.looks[idx].seed;
      this.home[idx] = max(-HALF, min(HALF, (col + (inRow % 2 ? 0 : -0.5)) * gap + (row % 2 ? gap * 0.45 : 0) + (seed % 1 - 0.5) * 0.4)); this.back[idx] = 0.7 + row * 1.15 + (seed * 3 % 1) * 0.4;
      if (idx === this.me) this.home[idx] = 0; if (this.x[idx] < 0) this.lat[idx] = this.home[idx];
    });
  }

  /** 간 거리 → 세계 z. 뒷줄에서 출발한 사람도 15m쯤 가면 실제 거리와 같아진다 */
  worldZ(i, x) { return START_Z - x + this.back[i] * (1 - smooth(0, 16, x)); }

  /** 도착한 사람이 응원하는 자리: 술래 양옆 */
  slot(i) {
    if (i === this.me) return [3.7, GOAL_Z - 1.4];
    const k = this.place[i], s = k % 2 ? 1 : -1, j = k >> 1, c = j % 5, r = floor(j / 5), q = this.ch.looks[i].seed % 1; return [s * (5.3 + c * 1.35 + (r % 2) * 0.5 + q * 0.3), GOAL_Z - 3.4 - r * 1.35 - q * 0.3];
  }

  isDown(i) { return i >= 0 && this.state[i] === HIT && this.at[i] > 0; }

  /* ───────── 사건 ───────── */
  caught(idx, { from, to }, { delay = 0 } = {}) {
    if (this.mode !== "flower-play" || !this.ch.has(idx) || this.state[idx] >= ARRIVE) return;
    const mine = idx === this.me && this.view === "me"; this.recent = this.clock - (this.lastCaught ?? -9) < 0.3 ? (this.recent ?? 0) + 1 : 0; this.lastCaught = this.clock;
    const wait = mine ? FLY : FLY - 0.1 * ((idx * 0.37) % 1); // 한꺼번에 맞아도 다다닥 이어지게
    this.state[idx] = HIT; this.at[idx] = -wait - delay; this.from[idx] = from; this.to[idx] = to; this.landed[idx] = 0; this.kind[idx] = mine ? this.round % 3 : floor(random() * 3); this.speed[idx] = 0; this.x[idx] = from;
    const z = this.worldZ(idx, from), goal = this._v.set(this.lat[idx], 1.25, z); let hand;
    if (this.tiger) { hand = this.tiger.toss(goal); } else hand = new THREE.Vector3(0, 6, TIGER_Z);
    if (mine || this.focus < 0.05) { this.gazeGoal.set(goal.x, 0, goal.z); this.focus = mine ? 0.9 : 0.4; }
    const big = mine ? 1.5 : 1; this.splash.throwBall(hand, goal, wait + delay, 1.5 + (z - TIGER_Z) * 0.04, (f) => this.land(idx, f, mine), big);
  }

  land(idx, ball, mine) {
    if (this.state[idx] !== HIT || this.landed[idx]) return; this.landed[idx] = 1; this.at[idx] = max(0, this.at[idx]);
    const x = this.lat[idx], z = this.worldZ(idx, this.from[idx]), crowd = max(0.4, 1 - this.recent * 0.03);
    this.splash.burst(x, 1.25, z, 0, 1, mine ? 1.5 : 1, ball.hue, crowd); this.wet[idx] = 1; this.tint(idx);
    this.director.thump(mine ? 1 : 0.16 * crowd);
    if (mine) { this.stop = 0.1; this.splash.wetLens(); this.splash.lens.flash = 0.16; this.director.punch(1); this.camera.pushV += 3.4; }
  }

  arrive(idx, place) {
    if (this.mode !== "flower-play" || !this.ch.has(idx) || this.state[idx] >= ARRIVE) return;
    this.state[idx] = ARRIVE; this.at[idx] = 0; this.place[idx] = place > 0 ? place - 1 : this.arrivals; this.arrivals = max(this.arrivals, this.place[idx] + 1); this.landed[idx] = 0; this.drop[idx] = 0;
    this.kind[idx] = this.lat[idx] < 0 ? 1 : 0; this.from[idx] = this.lat[idx]; this.to[idx] = this.worldZ(idx, min(GOAL_M, max(0, this.x[idx])));
    if (idx === this.me && this.view === "me") this.arrivedAt = this.clock;
    if (this.place[idx] < 3) this.tags.rankOf[idx] = this.place[idx] + 1;
  }

  touch(idx, mine) {
    const s = this.kind[idx] ? -1 : 1, x = s * 1.7, z = TIGER_Z + 1.3, S = this.splash;
    S.petals(x, 1.6, z + 0.3, mine ? 70 : 24, mine ? 6 : 4.5); S.sparks(x, 1.6, z + 0.3, mine ? 34 : 12, mine ? 8 : 5, 0xffd76a); S.emit(BIT.star, x, 1.7, z + 0.5, 0, 0, 0, mine ? 4.2 : 2.8, 0.26, 0, 0xffe37a, 1); S.ring(x, z, mine ? 5 : 3.4, 0.6, 0xffe9a8);
    this.tiger?.startle(); this.field.shake.value = min(1, this.field.shake.value + (mine ? 0.9 : 0.4)); S.petals(0, 11.5, TIGER_Z + 3, mine ? 60 : 16, 2.4, 8);
    if (mine) { this.stop = 0.07; S.lens.flash = 0.16; this.director.thump(0.8); this.camera.pushV += 3; } else this.director.thump(0.12);
  }

  safe() {
    const i = this.me; if (this.mode !== "flower-play" || i < 0 || !this.ch.has(i)) return; const D = this.ch.data, o = i * STRIDE, x = D[o], z = D[o + 2], S = this.splash;
    S.lens.ice = 1; S.ring(x, z, 2.4, 0.5, 0x9fe4ff); for (let k = 0; k < 16; k++) { const a = (k / 16) * 2 * PI; S.emit(BIT.star, x + cos(a) * 0.7, 0.3 + random() * 1.7, z + sin(a) * 0.7, cos(a) * 1.8, 0.6, sin(a) * 1.8, 0.3 + random() * 0.25, 0.5 + random() * 0.3, 0, 0xbdf0ff, 0.95); }
    this.camera.pushV += 1.2;
  }
  punch(power) { const i = this.me; if (i >= 0 && this.speed[i] > 0.5 && this.state[i] === RUN) this.fx.dustAt(this.ch.data[i * STRIDE], 0.12, this.ch.data[i * STRIDE + 2] + 0.25, (random() - 0.5) * 0.9, 0.3 + random() * 0.3 * power, 0.6 + power * 0.6, 0.3 + 0.32 * power); }

  /* ───────── 젖은 색 ───────── */
  tint(i) {
    const k = ceil(this.wet[i] * 5); if (k === this.shade[i]) return; this.shade[i] = k; this.paint(i, k / 5);
  }
  paint(i, k) {
    const L = this.ch.lookData, l = this.ch.looks[i], c = (this._c ??= new THREE.Color()); this.ch.lookTex.needsUpdate = true;
    [l.skin, l.shirt, l.shorts, l.shoes, l.hair, l.accent].forEach((hex, s) => { c.set(hex).multiplyScalar(1 - k * (s === 0 ? 0.08 : 0.42)); c.toArray(L, i * STRIDE + s * 4); });
  }
  paintAll() { for (let i = 0; i < N; i++) if (this.shade[i]) { this.shade[i] = 0; this.paint(i, 0); } }

  /* ───────── 매 프레임 ───────── */
  update(dt, x, v, finish, state) {
    if (this.director.calm) this.splash.lens.flash = 0; this.real = dt; if (this.stop > 0) { this.stop -= dt; dt *= 0.05; } // 타격 순간 잠깐 멈춤
    this.clock += dt; const lobby = this.mode === "flower-lobby", podium = this.mode === "flower-podium", it = state?.it ?? { pose: "away", k: 0 };
    const phase = lobby || podium ? "ready" : state?.phase ?? "ready", waiting = phase === "ready" || phase === "count";
    if (waiting && (this.phaseName === "play" || this.phaseName === "over")) { this.resetRound(); this.tags.rankOf.fill(0); this.layout(); } // 장면을 바꾸지 않고 다음 판을 시작해도 처음부터
    this.phaseName = phase; this.running = this.phaseName === "play"; const counting = this.phaseName === "ready" || this.phaseName === "count";
    this.introT = counting ? this.introT + dt : max(3.4, this.introT);
    this.follow(dt, it, lobby, podium);
    if (podium) return this.effects(dt);
    if (lobby) this.moveLobby(dt); else this.movePlay(dt, x, v, finish);
    this.ch.poseTex.needsUpdate = true; this.measure(); this.effects(dt);
  }

  /** 술래와 분위기 */
  follow(dt, it, lobby, podium) {
    const pose = this.running ? it.pose : "away", over = this.phaseName === "over";
    if (pose !== this.pose) {
      if (pose === "turn" || (pose === "look" && this.pose !== "turn")) { this.round++; this.lookT = 0; if (this.running) { this.camera.snap(); this.splash.petals(0, 9, TIGER_Z - 1, 46, 7, 5); this.field.shake.value = this.field.blow = 1; } this.sweep = random() < 0.5 ? 1 : -1; }
      this.pose = pose;
    }
    const facing = pose === "turn" || pose === "look"; if (facing) this.lookT += dt;
    this.chill += ((facing ? 1 : 0) - this.chill) * (1 - exp(-(facing ? 26 : 5.5) * dt)); this.tense += ((facing ? min(1, this.lookT) : 0) - this.tense) * (1 - exp(-5 * dt));
    this.field.setMood(this.chill * (podium ? 0 : 1)); this.splash.lens.cold = this.chill * 0.9; this.splash.lens.rush = this.running && this.view === "me" && this.me >= 0 && this.state[this.me] === RUN && !facing ? smooth(1.25, 2, this.speed[this.me]) * 0.55 : 0; if (this.director.calm) this.splash.lens.rush = 0;

    // 눈길: 들판을 천천히 훑는다. 누가 걸리면 그 사람에게 꽂힌다
    this.focus = max(0, this.focus - dt);
    if (this.focus <= 0) { const u = this.lookT * 1.5; this.gazeGoal.set(this.sweep * 7.5 * cos(u * 1.35 + 0.35), 0, lerp(this.pack.mid, this.pack.front, 0.5 + 0.5 * sin(u * 0.9))); }
    this.gaze.lerp(this.gazeGoal, 1 - exp(-(this.focus > 0 ? 24 : 7) * dt));
    if (!this.tiger) return;
    if (podium) { // 시상식: 한 사람씩 크게 잡는 동안은 화면 밖에 있다가, 카메라가 물러나면 옆으로 껑충 들어와 손뼉 친다
      const d = this.director, close = d.stage === 1 || d.stage === 2 || (d.stage === 3 && d.stageT < 2.2); this.stand += ((close ? -12 : -5.4) - this.stand) * (1 - exp(-2.6 * dt)); this.tiger.group.position.set(this.stand, 0, TIGER_Z - 1.2);
    } else this.tiger.group.position.set(0, 0, TIGER_Z);
    const intro = !lobby && !podium && (this.phaseName === "ready" || (this.phaseName === "count" && this.introT < 1.5));
    const mood = podium || over ? "cheer" : lobby || intro ? "idle" : pose === "away" ? (this.pose0 === "idle" ? "back" : "chant") : pose; this.pose0 = lobby || intro ? "idle" : this.introT < 2.2 && !this.running ? this.pose0 : "";
    const said = it.said ?? (pose === "away" ? it.k : 0), out = this.tiger.update(dt, mood, this.running && !facing ? said : 0, this.gaze);
    if (out.beat >= 0) { const s = out.beat % 2 ? -1 : 1; this.splash.ring(s * 0.9, TIGER_Z - 0.8, out.beat === 9 ? 6 : 4, 0.5, 0xffe2b0, 0.6); this.splash.petals(0, 12, TIGER_Z + 2, out.beat === 9 ? 14 : 5, 1.5, 9); this.field.shake.value = max(this.field.shake.value, 0.22); }
    if (out.thump) {
      this.director.thump(this.running ? 0.85 : 0.3); this.splash.ring(0, TIGER_Z + 0.4, 12, 0.6, 0xffffff, 0.8); this.splash.ring(0, TIGER_Z + 0.4, 7, 0.45, 0xffd9a0, 0.9); this.field.shake.value = 1;
      for (let i = 0; i < 26; i++) { const a = (i / 26) * 2 * PI; this.splash.emit(BIT.mist, cos(a) * 1.8, 0.35, TIGER_Z + sin(a) * 1.6, cos(a) * 9, 1.1, sin(a) * 9, 1.5 + random(), 0.7, 0, 0xe8c9a4, 0.9); }
    }
    this.field.setGaze(this.tiger.eyes, this.gaze, this.tiger.glow * (podium ? 0 : 1)); this.field.beamAt.wide.value = this.focus > 0 ? 1.7 : 2.7;
  }

  moveLobby(dt) {
    const { ch } = this, t = this.clock;
    for (const i of ch.present) {
      const look = ch.looks[i]; this.lat[i] += (this.home[i] - this.lat[i]) * (1 - exp(-4 * dt)); if (i % 5 === 2) crowdPose(this.goal, t, look.seed, 0.9, i % 6); else idlePose(this.goal, t, look.seed);
      approach(ch.pose[i], this.goal, 10, dt); this.write(i, this.lat[i], 0, this.back[i], -this.lat[i] * 0.03, ch.pose[i], CHAR_SCALE * look.size);
    }
  }

  movePlay(dt, X, V, finish) {
    const { ch, state, at, lat, latV, home, speed } = this, L = ch.present, t = this.clock, facing = this.pose === "turn" || this.pose === "look", me = this.me, n = L.length, view = this.director, over = this.phaseName === "over";
    // 서로 비켜서기. 내 뒤로는 길을 터 준다
    for (let a = 0; a < n; a++) {
      const i = L[a]; if (state[i] !== RUN) continue; const zi = this.worldZ(i, max(0, this.x[i])); let push = 0; const moving = min(1, speed[i] * 1.4);
      for (let b = 0; b < n; b++) { if (a === b) continue; const j = L[b]; if (state[j] >= ARRIVE) continue; const dz = abs(zi - this.worldZ(j, max(0, this.x[j]))); if (dz > 1.2) continue; const dl = lat[i] - lat[j], g = 1.0 - abs(dl); if (g > 0) push += (dl > 0 || (dl === 0 && i > j) ? g : -g) * (1 - dz / 1.2); }
      if (i !== me && me >= 0 && this.view === "me" && ch.here[me] && state[me] < ARRIVE) { const dz = zi - this.worldZ(me, max(0, this.x[me])); if (dz > 0.2 && dz < 11) { const dl = lat[i] - lat[me], g = 1.75 - abs(dl); if (g > 0) push += (dl < 0 || (dl === 0 && i % 2) ? -g : g) * 1.4; } }
      const want = max(-2.4, min(2.4, push * (i === me ? 0.8 : 4) + (home[i] - lat[i]) * 0.5)) * moving; latV[i] += (want - latV[i]) * (1 - exp(-7 * dt));
    }
    for (let a = 0; a < n; a++) {
      const i = L[a], look = ch.looks[i], seed = look.seed, pose = ch.pose[i], mine = i === me && this.view === "me", done = finish?.has(i); let wx = lat[i], wy = 0, wz, yaw = PI, scale = CHAR_SCALE * look.size, out = pose, spin = 0;
      if (done && state[i] < ARRIVE) { // 도착 소식만 온 사람(새로고침 등)은 바로 응원 자리에
        this.drop[i] += dt; if (this.x[i] < 0 || this.drop[i] > 0.5) { this.place[i] = this.arrivals++; state[i] = DONE; at[i] = 9; if (mine) this.arrivedAt = t - 99; }
      }
      if (state[i] === RUN) {
        const goal = X && X[i] >= 0 ? min(GOAL_M, X[i]) : 0, before = this.x[i], sp = V ? V[i] || 0 : 0; let now;
        if (before < 0) now = goal;
        else if (goal < before - 1.5) { this.drop[i] += dt; now = this.drop[i] > 0.3 ? goal : before; } // 곧 caught()가 온다. 안 오면 그 자리로
        else if (goal > before + 9) now = goal;
        else { if (!done) this.drop[i] = 0; const guess = before + sp * dt; now = max(before, guess + (goal - guess) * (1 - exp(-9 * dt))); }
        const dz = this.worldZ(i, now) - this.worldZ(i, max(0, before)), real = dt > 0 && before >= 0 && abs(dz) < 2 ? max(0, -dz / dt) : 0; this.x[i] = now; const old = speed[i]; speed[i] += (real - speed[i]) * (1 - exp(-13 * dt));
        lat[i] = max(-HALF - 1, min(HALF + 1, lat[i] + latV[i] * dt)); wx = lat[i]; wz = this.worldZ(i, now);
        const s = speed[i], slowing = dt > 0 && (old - s) / dt > 0.9 && s > 0.25; this.skid[i] += ((slowing || (facing && s > 0.25) ? 1 : 0) - this.skid[i]) * (1 - exp(-(facing ? 20 : 9) * dt)); this.still[i] = s < 0.2 ? this.still[i] + dt : 0;
        if (over) crowdPose(this.goal, t, seed, 0.4, 1 + (i % 3)); else if (!this.running) (i % 4 && this.phaseName === "count" ? readyPose : idlePose)(this.goal, t, seed); else if (facing) freezePose(this.goal, i * 3 + this.round * 7, max(0, min(this.still[i], this.lookT)), seed); else { relaxed(this.goal, t, seed); this.goal[K.pelvis] = -0.12; this.goal[K.lean] = 0.35; this.goal[K.armL] = -0.9; this.goal[K.armR] = -0.7; this.goal[K.elbL] = this.goal[K.elbR] = -1.2; this.goal[K.headPitch] = -0.35; this.goal[K.pelvis] += 0.03 * sin(t * 7 + seed); }
        approach(pose, this.goal, facing ? 26 : 12, dt); const w = smooth(0.12, 0.7, s) * (1 - this.skid[i] * 0.9);
        if (w > 0.01) { this.phase[i] = (this.phase[i] + cadence(max(0.7, s), scale) * dt) % 1024; sneakPose(this.goal, this.phase[i], s, seed); mixPose(this.mixed, pose, this.goal, w); out = this.mixed; }
        const sk = this.skid[i] * smooth(0.2, 0.7, s); if (sk > 0.02) { skidPose(this.goal, t, seed, 1); mixPose(this.mixed, out, this.goal, sk); out = this.mixed; if (random() < dt * (mine ? 34 : facing ? 9 : 4)) this.fx.dustAt(wx + (random() - 0.5) * 0.5, 0.1, wz - 0.25, (random() - 0.5) * 0.9, 0.35, -0.7, 0.42 + 0.3 * random()); }
        yaw = PI - max(-0.5, min(0.5, latV[i] / max(1.4, s))) * min(1, s); if (facing && !mine) yaw += 0.5 * sin(seed * 9);
      } else if (state[i] === HIT) {
        at[i] += dt; const b = hitPose(this.goal, this.kind[i], at[i], seed), u = at[i], keep = u < 0 ? 0.35 : 1; if (keep < 1) { approach(pose, this.goal, 24, dt); } else pose.set(this.goal);
        const from = this.worldZ(i, this.from[i]), to = this.worldZ(i, this.to[i]), fly = max(2.6, to - from); // 출발선 근처라도 조금은 날아간다
        wz = from + fly * b.go; if (fly > to - from) wz = lerp(wz, to, smooth(1.3, UP_AT, u)); wy = b.up; spin = b.spin; this.x[i] = this.to[i]; if (u > 0.02 && u < 0.6 && random() < dt * 40) this.splash.emit(BIT.water, wx, 0.9 + wy, wz, (random() - 0.5) * 2, 1, -1, 0.16, 0.5, 13, 0x8fd2ff);
        if (u > 0.5 && this.landed[i] === 1) { this.landed[i] = 2; for (let k = 0; k < 4; k++) this.fx.dustAt(wx + (random() - 0.5), 0.15, wz, (random() - 0.5) * 2, 0.5, 1, 0.6); if (mine) this.director.thump(0.5); }
        if (u > 1.06 && u < 1.42 && random() < dt * (mine ? 160 : 45) * this.splash.share) { const q = random() * 2 * PI; this.splash.emit(BIT.water, wx + cos(q) * 0.3, 1.0 + random() * 0.6, wz + sin(q) * 0.3, cos(q) * 4.5, 1.5 + random() * 2.5, sin(q) * 4.5, 0.1 + random() * 0.09, 0.5, 13, 0xaee0ff); }
        if (u > 1.7) { state[i] = RUN; speed[i] = 0; this.still[i] = 0; this.drop[i] = 0; this.x[i] = this.to[i]; }
      } else { // 도착: 술래에게 달려가 치고, 옆자리로 가서 환호
        const was = at[i]; at[i] += dt; const u = at[i], s = this.kind[i] ? -1 : 1, tx = s * 2.1, tz = TIGER_Z + 2.4, [sx, sz] = this.slot(i);
        if (state[i] === DONE || u > 2.1) { state[i] = DONE; lat[i] = wx = sx; wz = sz; yaw = mine ? 0.15 : -sx * 0.045 + 0.25 * sin(seed); if (mine) cheerPose(this.goal, t, seed, 1.15); else crowdPose(this.goal, t, seed, facing ? 0.35 : 1, i % 6); approach(pose, this.goal, 12, dt); }
        else if (u < SLAP) { const k = u / SLAP; wx = lerp(this.from[i], tx, k); wz = lerp(this.to[i], tz, k); this.phase[i] += dt * 3.2; runPose(pose, this.phase[i], 6, 0, seed); yaw = atan2(tx - this.from[i], tz - this.to[i]); }
        else if (u < TOUCH + 0.18) { wx = tx; wz = tz; slapPose(pose, (u - SLAP) / (TOUCH - SLAP) * 0.62, seed); yaw = PI + s * 0.35; if (was < TOUCH && u >= TOUCH) this.touch(i, mine); }
        else { const k = smooth(TOUCH + 0.18, 1.9, u); wx = lerp(tx, sx, k); wz = lerp(tz, sz, k); wy = 0; this.phase[i] += dt * 2.6; runPose(pose, this.phase[i], 4.5, 2, seed); yaw = k > 0.92 ? lerp(atan2(sx - tx, sz - tz), 0, (k - 0.92) / 0.08) : atan2(sx - tx, sz - tz); }
      }
      if (this.wet[i] > 0) { this.wet[i] = max(0, this.wet[i] - dt / 6); this.tint(i); if (this.wet[i] > 0.45 && random() < dt * 6) this.splash.emit(BIT.water, wx + (random() - 0.5) * 0.5, 1 + random() * 0.5, wz, 0, 0, 0, 0.09, 0.45, 12, 0x9fd8ff); }
      if (facing && state[i] === RUN && this.still[i] > 0.5 && random() < dt * (mine ? 2.2 : 0.5)) this.splash.emit(BIT.water, wx + (random() - 0.5) * 0.5, 1.85, wz + 0.1, (random() - 0.5) * 1.6, 1.6, 0.8, 0.13, 0.5, 9, 0xc4ecff); // 식은땀
      if (!mine) { const dx = wx - view.pos.x, dy = 1.4 - view.pos.y, dzz = wz - view.pos.z, d = sqrt(dx * dx + dy * dy + dzz * dzz); scale *= smooth(2.2, 4.4, d) * min(1.35, max(1, (34 * d) / (view.focal * 2.1))); }
      const turn = state[i] === HIT ? 1 : 1 - exp(-12 * dt); let dy = yaw - this.yaw[i]; dy -= 2 * PI * Math.round(dy / (2 * PI)); this.yaw[i] += dy * turn; this.write(i, wx, wy, wz, this.yaw[i] + spin, out, scale);
    }
  }

  write(i, x, y, z, yaw, pose, scale) {
    const D = this.ch.data, o = i * STRIDE, seed = this.ch.looks[i].seed; D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = yaw; D[o + 4] = scale; D[o + 5] = 1; const wide = this.state[i] === HIT && this.at[i] < 0.6; const blink = (this.clock * 0.31 + seed) % 1; D[o + 6] = wide ? 0 : this.state[i] === HIT ? 0.75 : blink < 0.035 ? sin((blink / 0.035) * PI) : 0; D[o + 24] = 0; writePose(D, o, pose);
  }

  /** 아직 못 간 사람들이 어디쯤인지(카메라·눈길용) */
  measure() {
    const zs = (this.zs ??= []), D = this.ch.data; zs.length = 0; let sum = 0;
    for (const i of this.ch.present) if (this.state[i] < ARRIVE) { const z = D[i * STRIDE + 2]; zs.push(z); sum += D[i * STRIDE]; }
    const P = this.pack; if (!zs.length) { P.mid = P.front = GOAL_Z; P.x = P.fx = 0; return; } zs.sort((a, b) => a - b); P.mid = zs[zs.length >> 1]; P.front = zs[floor(zs.length * 0.2)]; P.x = sum / zs.length; // 앞에서 5분의 1쯤 되는 사람
    let fx = 0, n = 0; for (const i of this.ch.present) if (this.state[i] < ARRIVE && abs(D[i * STRIDE + 2] - P.front) < 3) { fx += D[i * STRIDE]; n++; } P.fx = fx / max(1, n);
  }

  effects(dt) {
    if ((this.ambient -= dt) <= 0) { // 늘 흩날리는 꽃잎
      this.ambient = 0.055 / max(0.4, this.splash.share); const eye = this.director.pos, near = random() < 0.4, x = (random() - 0.5) * (near ? 12 : 22), z = near ? eye.z - 5 - random() * 14 : TIGER_Z - 6 + random() * 26, slow = 1 - 0.7 * this.chill;
      this.splash.emit(BIT.petal, x, near ? 4 + random() * 4 : 10 + random() * 6, z, 0.9 * slow, -0.4, 1.4 * slow, 0.15 + random() * 0.15, 4.5, 0.55 * slow, [0xff9fcb, 0xffc4e0, 0xffe9f3, 0xe9b6f3][floor(random() * 4)]);
    }
    if (this.mode !== "flower-play" && (this.fanfare -= dt) <= 0) { this.fanfare = 1.6; this.splash.petals(0, 13, TIGER_Z + 2, 22, 2, 9); }
    this.splash.update(dt, this.real); this.field.update(dt, this.chill);
  }

  /** 운동장(world)이 돌린 시계를 되돌려, 노려보는 동안 구경꾼도 얼어붙게 한다 */
  hold(before) { if (this.mode === "flower-play" && this.chill > 0.5) this.world.time.value = before; }
  overlay(renderer, w, h, top, bottom) { return this.mode && this.splash ? this.splash.drawLens(renderer, w, h, top, bottom, this.quality > 0) : 0; }
  setQuality(q) { this.quality = q; this.splash?.setQuality(q); this.tiger?.setQuality(q); this.field.setQuality(q); }
}
