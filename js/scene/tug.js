// 줄다리기 장면 진행: 자리 배치, 줄의 움직임, 당기는 몸짓, 넘어지기, 응원단, 시상식.
// scene.js가 'tug-*' 모드일 때 update()를 부른다. 캐릭터는 달리기와 같은 것(characters.js)을 그대로 쓴다.
//
// scene.tug.setMatch({a:{members,name}, b:{members,name}, crowd, view, me})  ← setMode('tug-match') 앞뒤 어느 쪽이든 된다
// update()의 tug에 t(당기기 시작 뒤 초)를 함께 주면 '영차' 박자가 소리와 정확히 맞는다(없으면 스스로 잰다)
// scene.tug.cheer(power)          구경 중 탭
// scene.tug.showPodium({first, second, third, names:[1등, 2등, 3등 팀 이름]}, stage 0..3)
import { CHAR_SCALE, KIT, REFEREE } from "./characters.js";
import { K, POSE_N, approach, cadence, idlePose, mixPose, reachHand, relaxed, runPose, smooth, writePose } from "./pose.js";
import { CHEERS, KEYS, crowdPose, losePose, seated, winPose } from "./tug-poses.js";
import { FIELD, ROPE_N, STAGE, TEAM_COLOR, TugField, WIN_X } from "./tug-field.js";
import { TugCamera } from "./tug-camera.js";

const { sin, cos, abs, min, max, exp, atan2, hypot, floor, ceil, sqrt, PI } = Math;
const GAP = 1.3, STEP = 0.64; // 리본에서 맨 앞사람까지, 사람 사이 간격(m)
const ROPE_Y = 0.78; // 잡았을 때 줄 높이
const SIDE = 0.27; // 줄에서 옆으로 떨어져 선 거리
const HEAVE = 1.55; // 영차! 간격(초). js/games/tug.js의 HEAVE_MS와 같게
const FULL_RATE = 9; // 이만큼(초당 연타) 누르면 온 힘
const RUN_IN = 1.45; // 자리로 달려오는 시간(초)
const STRIDE = 32;
const SEAT = { x: 0.5, y: 2.75, z: 8.7 }; // 구경하는 내 눈의 자리
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const frac = (v) => v - floor(v);
const lerp = (a, b, k) => a + (b - a) * k;

export class Tug {
  constructor(scene, ch, fx, tags, world, director) {
    Object.assign(this, { ch, fx, tags, world, director });
    this.field = new TugField(scene, world);
    this.camera = director.tug = new TugCamera(this);
    this.goal = new Float32Array(POSE_N); this.mix = new Float32Array(POSE_N);
    this.ready = this.field.load((models) => { ch.addMegaphone(models.megaphone); this.onModels?.(); });
    this.players = []; this.crowd = []; this.mode = ""; this.view = "watch"; this.me = -1; this.match = null;
    this.podiumHalf = [3, 3, 3]; this.podium = null; this.stage = 0; this.lobbyWide = 5; this.seat = SEAT;
    this.resetMotion();
  }

  resetMotion() {
    this.t = 0; this.phase = "ready"; this.pos = 0; this.over = -1; this.winner = "a"; this.how = "time"; this.fresh = true; this.skipIntro = false; this.snapped = false;
    this.ribbonX = this.ribbonV = 0; this.wave = this.waveV = 0; // 줄 위치, 영차에 따른 출렁임
    this.power = [0, 0]; this.beat = [0, 0]; this.pullT = 0; this.surge = 0; this.lift = [0, 0]; this.drop = 0; this.tension = 0; this.twang = 0;
    this.jolt = 0; this.joltSide = 1; this.taps = 0; this.myJump = 0; this.handHit = 0; this.handUp = 0; this.handBeat = 0; this.dustTimer = 0;
    this.field.clearMarks(); this.camera.reset();
  }

  /* ───────── 배치 ───────── */
  setMatch({ a, b, crowd = [], view = "watch", me = -1 }) {
    this.match = { a: a.members.slice(), b: b.members.slice(), crowd: crowd.filter((i) => i !== me || view !== "watch") };
    this.view = view; this.me = me; this.resetMotion();
    this.field.dressHands(this.ch.looks[me] ?? this.ch.looks[0]);
    if (this.mode === "tug-match") this.stageMatch();
  }

  /** 장면을 바꾼다. next가 'tug-…'이 아니면 정리하고 비운다 */
  setMode(next) {
    const tug = next.startsWith("tug"), { field, ch } = this;
    field.group.visible = tug; this.world.dogs.visible = !tug;
    if (this.mode && this.mode !== next) for (let i = 0; i < ch.kit.length; i++) ch.dress(i, 0);
    this.mode = tug ? next : ""; this.tags.only = null; ch.medal.visible = false;
    field.stage.visible = next === "tug-podium"; field.play.visible = tug && next !== "tug-podium"; field.hands.forEach((h) => { h.visible = false; });
    if (!tug) return;
    if (next === "tug-match") { if (this.match) this.stageMatch(); } else this.resetMotion();
    if (next === "tug-podium") { this.podium = null; this.stage = 0; }
  }

  stageMatch() {
    const { ch, match, me, view } = this;
    this.players.length = 0;
    for (const side of [0, 1]) {
      const list = match[side ? "b" : "a"].slice(), n = list.length, at = list.indexOf(me);
      // 나는 뒤에서 둘째, 카메라 쪽 줄에 서서 잘 보인다
      if (at >= 0) { let to = max(0, n - 2); if (to % 2) to = to > 0 && n > 2 ? to - 1 : 0; [list[at], list[to]] = [list[to], list[at]]; }
      list.forEach((idx, k) => {
        const dir = side ? -1 : 1, look = ch.looks[idx], near = k % 2 ? -1 : 1;
        this.players.push({
          idx, side, dir, k, n, look, seed: look.seed, sc: CHAR_SCALE * look.size, z: near * SIDE * (1 + 0.12 * frac(look.seed * 3.3)), turn: near * dir,
          grip: -dir * (GAP + k * STEP), effort: 0.3, slip: 0, x: 0, dug: 0, hit: false,
          feet: [0, 1].map((j) => ({ x: 0, from: 0, to: 0, u: 1, mark: -1, home: (j === (k & 1) ? 0.36 : 0.08) })),
          from: new Float32Array(POSE_N), x0: 0, order: k + side * 2,
        });
        ch.dress(idx, KIT.team, side ? TEAM_COLOR.b : TEAM_COLOR.a);
      });
    }
    this.sideCount = [match.a.length, match.b.length];
    this.reach = GAP + max(...this.sideCount, 1) * STEP;
    this.seatCrowd(match.crowd.filter((i) => !match.a.includes(i) && !match.b.includes(i)), view);
    ch.dress(REFEREE, KIT.referee);
    ch.setPresent([...this.players.map((p) => p.idx), ...this.crowd.map((c) => c.idx), REFEREE]);
    ch.myIdx = view === "watch" ? -1 : me;
    this.tags.only = view === "watch" ? (i) => ch.kit[i] & KIT.team : () => false; // 뛰는 사람에게는 내 이름표만
    this.tags.timer = 0;
  }

  /** 응원단 자리: 건너편 여러 줄(맨 앞은 앉기). 구경할 때는 내 주위에도 앉힌다 */
  seatCrowd(list, view) {
    const { ch } = this, slots = [], half = min(9, max(4.5, this.reach + 1));
    const row = (z, sit, gap, shift) => { for (let k = 0; k <= half / gap; k++) for (const s of k ? [1, -1] : [1]) slots.push({ x: s * k * gap + shift, z, sit }); };
    if (view === "watch") {
      const near = [[-0.62, 6.75, 1], [0.62, 6.65, 1], [1.95, 6.8, 1], [-1.9, 6.7, 1], [-1.75, 7.35, 0], [1.75, 7.3, 0], [3.2, 6.7, 1], [-3.1, 6.8, 1], [-2.9, 7.6, 0], [3.0, 7.7, 0]];
      near.slice(0, ceil(list.length * 0.45)).forEach(([x, z, sit]) => slots.push({ x: SEAT.x + x, z, sit: !!sit, near: true }));
    }
    else { // 내 화면 아래쪽 빈 곳에 앉아 응원하는 친구들
      const s = view === "a" ? 1 : -1;
      for (const [x, z] of [[2.4, 5.6], [3.6, 5.5], [4.8, 5.7], [6.0, 5.6], [3.0, 6.8], [5.4, 6.9]].slice(0, floor(list.length / 5))) slots.push({ x: s * x, z, sit: true, near: true });
    }
    row(-4.5, true, 1.02, 0); row(-5.75, false, 0.98, 0.45); row(-7.0, false, 0.98, 0); row(-8.1, false, 0.98, 0.45); row(-9.0, false, 0.98, 0);
    this.slots = slots; this.crowd = list.map((idx, k) => this.fan(idx, k));
  }
  /** 응원하는 한 사람 (k번째 자리) */
  fan(idx, k) {
    const { ch } = this, s = this.slots[k % this.slots.length], look = ch.looks[idx], seed = look.seed, side = s.x + (frac(seed * 9.1) - 0.5) * 5 < 0 ? 0 : 1;
    const mega = !s.near && !s.sit && (k === 24 || k === 27), stick = !mega && !(s.near && !s.sit) && frac(seed * 5.7) < 0.5;
    ch.dress(idx, mega ? KIT.megaphone : stick ? KIT.stick : 0, side ? TEAM_COLOR.b : TEAM_COLOR.a);
    return { idx, slot: k, look, seed, side, mega, stick, sit: s.sit, near: s.near, x: s.x + (frac(seed * 3.1) - 0.5) * 0.22, z: s.z + (frac(seed * 4.7) - 0.5) * 0.25, power: 0.4 };
  }

  /** 모임: 바닥에 놓인 줄을 가운데 두고 모두 모인다. 나는 앞줄 가운데 */
  stageLobby(seats, me) {
    const { ch } = this, order = seats.slice(), at = order.indexOf(me);
    if (at > 0) { order.splice(at, 1); order.unshift(me); }
    const n = order.length, per = min(13, max(5, ceil(sqrt(n * 2.1)))), gap = 1.12, slots = [];
    // 앞에 앉은 줄은 가운데(나)만 서서 비워 두고, 나머지는 줄 뒤로
    slots.push({ x: 0, z: 1.15, sit: false });
    const front = min(6, floor((n - 1) / 6)); for (let k = 0; k < front; k++) slots.push({ x: (k % 2 ? 1 : -1) * (1.55 + floor(k / 2) * 1.15), z: 1.35, sit: true });
    for (let r = 0; slots.length < n; r++) for (let c = 0; c < per && slots.length < n; c++) slots.push({ x: (ceil(c / 2) * (c % 2 ? 1 : -1) + (r % 2 ? 0.5 : 0)) * gap, z: -1.25 - r * 1.2, sit: false });
    this.lobbyWide = min(8, max(3.2, (per * gap) / 2 + 0.4));
    const old = new Map(this.crowd.map((c) => [c.idx, c]));
    this.crowd = order.map((idx, k) => {
      const look = ch.looks[idx], s = slots[k], was = old.get(idx), j = idx === me ? 0 : 1;
      ch.dress(idx, 0);
      return { idx, look, seed: look.seed, sit: s.sit, tx: s.x + j * (frac(look.seed * 3.1) - 0.5) * 0.3, tz: s.z + j * (frac(look.seed * 4.7) - 0.5) * 0.3, x: was?.x ?? null, z: was?.z ?? 0, spd: 0 };
    });
    this.me = me; ch.myIdx = me; ch.setPresent(order);
  }

  /** 로스터가 바뀌었거나 장면이 바뀌었을 때 */
  refresh(seats, me) {
    if (this.mode === "tug-lobby") this.stageLobby(seats, me);
    else if (this.mode === "tug-podium") { this.me = me; this.seats = seats.slice(); this.stagePodium(); }
    else if (this.mode === "tug-match" && this.match) this.syncCrowd(seats, me);
  }
  /** 경기 도중 나간 응원단은 사라지고 새로 온 사람은 빈자리에 앉는다. 선수는 끝까지 그대로 둔다 */
  syncCrowd(seats, me) {
    const { ch } = this, here = new Set(seats), out = new Set(this.players.map((p) => p.idx));
    this.me = me; ch.myIdx = this.view === "watch" ? -1 : me;
    if (this.view === "watch") out.add(me);
    const kept = this.crowd.filter((c) => here.has(c.idx)), had = new Set(this.crowd.map((c) => c.idx)), taken = new Set(kept.map((c) => c.slot));
    let k = 0;
    for (const idx of seats) if (!had.has(idx) && !out.has(idx)) { while (taken.has(k)) k++; taken.add(k); kept.push(this.fan(idx, k)); }
    this.crowd = kept;
    ch.setPresent([...this.players.map((p) => p.idx), ...kept.map((c) => c.idx), REFEREE]);
  }

  showPodium({ first = [], second = [], third = [], names = [] }, stage) {
    const groups = [first, second, third], key = groups.map((g) => g.join()).join("|");
    this.field.setNames([0, 1, 2].map((i) => (stage >= 3 - i ? String(names[i] ?? "") : ""))); // 발표 전에는 팀 이름을 숨긴다
    if (this.podium?.key !== key) { this.podium = { key, groups }; this.stagePodium(); }
    if (stage !== this.stage) {
      this.stage = stage; this.director.setStage(stage);
      const c = this.medalColor ??= ["#ffc21a", "#d5dde6", "#d98a4b"], ch = this.ch, a = ch.medal.geometry.attributes.aIdx; let n = 0;
      this.crowd.forEach((p) => {
        p.shown = p.place >= 0 && stage >= 3 - p.place;
        if (p.shown && p.since === undefined) p.since = this.t + p.late;
        if (!p.shown) p.since = undefined; else { a.array[n++] = p.idx; ch.setMedal(p.idx, c[p.place]); }
      });
      ch.medal.geometry.instanceCount = n; ch.medal.visible = n > 0; a.needsUpdate = true;
    }
  }

  stagePodium() {
    const { ch } = this, groups = this.podium?.groups ?? [[], [], []], on = new Set(groups.flat()), before = new Map(this.crowd.map((c) => [c.idx, c]));
    this.crowd = [];
    groups.forEach((list, place) => {
      const n = list.length, rows = n > 5 ? 2 : 1, per = ceil(n / rows), gap = min(1.05, (STAGE.half * 2 - 1.5) / max(1, per - 0.5));
      this.podiumHalf[place] = max(2, (per * gap) / 2 + 0.7);
      list.forEach((idx, k) => {
        const row = floor(k / per), inRow = row ? n - per : per, c = k - row * per;
        this.crowd.push({ idx, place, look: ch.looks[idx], seed: ch.looks[idx].seed, x: (c - (inRow - 1) / 2) * gap, y: STAGE.h[place], z: STAGE.z[place] + (rows > 1 ? (row ? -0.42 : 0.42) : 0), late: 0.05 * k, since: before.get(idx)?.since });
        ch.dress(idx, 0);
      });
    });
    // 나머지는 시상대 양옆을 둥글게 에워싼다
    const rest = (this.seats ?? []).filter((i) => !on.has(i)); let k = 0;
    for (let ring = 0; k < rest.length; ring++) {
      const r = 8.1 + ring * 1.25, room = floor((r * 1.75) / 1.15) * 2, m = min(room, rest.length - k);
      for (let c = 0; c < m; c++, k++) {
        const s = c % 2 ? 1 : -1, a = 0.68 + ((c >> 1) / max(1, room / 2 - 1)) * 1.75, idx = rest[k], seed = ch.looks[idx].seed, stick = frac(seed * 5.7) < 0.45;
        this.crowd.push({ idx, place: -1, look: ch.looks[idx], seed, x: s * sin(a) * r, y: 0, z: cos(a) * r, sit: ring === 0 && frac(seed * 2.3) < 0.4 });
        ch.dress(idx, stick ? KIT.stick : 0, stick ? ["#ffd800", "#ff6fa5", "#2f9be8"][idx % 3] : undefined);
      }
    }
    ch.setPresent(this.crowd.map((c) => c.idx)); ch.myIdx = this.me;
    this.tags.only = (i) => this.crowd.some((c) => c.idx === i && c.shown && c.place === 3 - this.stage);
  }

  /* ───────── 매 프레임 ───────── */
  update(dt, state) {
    this.t += dt;
    if (this.mode === "tug-match") this.updateMatch(dt, state ?? {});
    else if (this.mode === "tug-lobby") this.updateLobby(dt);
    else this.updatePodium(dt);
    this.ch.time += dt; this.ch.poseTex.needsUpdate = true;
  }

  updateMatch(dt, s) {
    if (!this.match) return;
    const { players } = this, phase = s.phase ?? "ready";
    if (this.fresh) { this.fresh = false; this.skipIntro = phase === "pull" || phase === "over"; if (this.skipIntro) { this.t = 5; this.lift = [1, 1]; this.pos = s.pos ?? 0; this.ribbonX = -this.pos * WIN_X; } }
    this.pos = s.pos ?? 0;
    if (phase !== this.phase) {
      if (phase === "pull") this.twang = 1;
      if (phase === "over") {
        this.winner = s.winner ?? (this.pos >= 0 ? "a" : "b"); this.how = s.how ?? "time";
        if (!this.snapped) { this.movePlayers(1 / 30, s); this.movePlayers(1 / 30, s); } // 결과부터 보게 된 사람
        for (const p of players) this.remember(p);
        this.snapped = true;
      }
      this.phase = phase;
    }
    this.over = phase === "over" ? s.over ?? 0 : -1;
    if (phase === "pull") {
      this.pullT = s.t ?? this.pullT + dt;
      // 박자마다 번갈아 한 팀이 먼저 영차! 하면 다른 팀이 곧바로 되당긴다
      const u = this.pullT / HEAVE, first = floor(u) % 2;
      this.beat[first] = u; this.beat[1 - first] = u - 0.2;
    }
    for (let left = dt; left > 1e-6; left -= 1 / 60) this.pullRope(min(left, 1 / 60), s);
    if (phase !== "over") this.snapped = true;
    this.layRope(dt);
    this.movePlayers(dt, s);
    this.moveCrowd(dt); this.moveReferee(dt); this.moveHands(dt);
    this.jolt *= exp(-9 * dt); this.myJump += (min(1, this.handBeat) - this.myJump) * (1 - exp(-8 * dt));
  }

  /** 줄의 힘 겨루기: 서버의 pos를 부드럽게 따라가며, 두 팀의 영차가 번갈아 줄을 출렁이게 한다 */
  pullRope(dt, s) {
    const pulling = this.phase === "pull", over = this.phase === "over", n = [this.sideCount[0], this.sideCount[1]], rates = s.rates ?? [];
    let hit = 0;
    for (const side of [0, 1]) {
      let sum = 0; for (let k = 0; k < n[side]; k++) sum += rates[(side ? n[0] : 0) + k] || 0;
      const want = pulling ? clamp01(sum / max(1, n[side]) / FULL_RATE) : 0;
      this.power[side] += (want - this.power[side]) * (1 - exp(-4 * dt));
      hit += (side ? 1 : -1) * heave(this.beat[side]) * (0.35 + this.power[side]);
    }
    const w = over ? 4.2 : 5.5, extra = over && this.how === "ko" ? (this.winner === "a" ? -1 : 1) * 0.9 * smooth(0, 0.3, this.over) : 0;
    const goal = -max(-1, min(1, this.pos)) * WIN_X + extra;
    this.ribbonV += (w * w * (goal - this.baseX()) - 1.7 * w * this.ribbonV) * dt; this.ribbonX = this.baseX() + this.ribbonV * dt;
    this.waveV += ((pulling ? 27 * hit : 0) - 46 * this.wave - 5.2 * this.waveV) * dt; this.wave += this.waveV * dt;
    this.base = this.ribbonX; this.ribbonX += this.wave;
    this.speed = this.ribbonV + this.waveV;
    const jerk = clamp01((abs(this.speed) - 0.55) / 1.2); this.surge = max(jerk, this.surge * exp(-1.2 * dt)); this.twang = max(jerk, this.twang * exp(-3 * dt));
    this.tension += ((pulling ? 0.55 + 0.45 * max(...this.power) : this.phase === "count" ? 0.3 : 0) - this.tension) * (1 - exp(-6 * dt));
  }
  baseX() { return this.base ?? 0; }

  /** 줄의 높이(땅에 떨어지면 lift가 0). x는 경기장 좌표 */
  ropeY(x) {
    const s = x - this.ribbonX, u = clamp01((s + GAP) / (2 * GAP)), up = lerp(this.lift[0], this.lift[1], u);
    let y = ROPE_Y;
    if (abs(s) < GAP) {
      const m = 1 - (s / GAP) ** 2;
      y -= m * (0.05 + 0.2 * (1 - this.tension)); // 처짐
      y += m * sin(this.t * 58) * (0.008 * this.tension + 0.035 * this.twang) + sin((s / GAP) * PI) * sin(this.t * 41) * 0.02 * this.twang; // 떨림
    } else {
      const last = GAP + (this.sideCount[s > 0 ? 1 : 0] - 1) * STEP, tail = abs(s) - last - 0.25;
      if (tail > 0) y = lerp(ROPE_Y, 0.06, smooth(0, 0.95, tail)); else y -= 0.035 * (1 - this.tension) * abs(sin(((abs(s) - GAP) / STEP) * PI));
    }
    return max(0.06, 0.06 + (y - 0.06) * up);
  }
  ropeZ(x) {
    const s = x - this.ribbonX, u = clamp01((s + GAP) / (2 * GAP)), loose = 1 - lerp(this.lift[0], this.lift[1], u), last = GAP + (this.sideCount[s > 0 ? 1 : 0] - 1) * STEP;
    const tail = max(0, abs(s) - last - 0.4);
    return loose * (0.2 * sin(s * 1.7 + 1) + 0.1 * sin(s * 3.1)) + (1 - loose) * smooth(0, 1.2, tail) * 0.4 * sin(tail * 2.4) + (abs(s) < GAP ? 0.012 * this.twang * sin(this.t * 47) : 0);
  }

  layRope(dt) {
    const { field, sideCount } = this, over = this.phase === "over";
    for (const side of [0, 1]) {
      const lose = over && (this.winner === "a") !== (side === 0), held = over ? this.over < (this.how === "ko" ? (lose ? 0.2 : 0.16) : 0.25) : this.t > RUN_IN + 0.35 || this.skipIntro;
      this.lift[side] += ((held ? 1 : 0) - this.lift[side]) * (1 - exp(-(over ? 7 : 6) * dt));
    }
    const L = this.ribbonX - (GAP + (max(1, sideCount[0]) - 1) * STEP + 2.6), R = this.ribbonX + GAP + (max(1, sideCount[1]) - 1) * STEP + 2.6;
    for (let i = 0; i < ROPE_N; i++) { const x = lerp(L, R, i / (ROPE_N - 1)); field.points[i].set(x, this.ropeY(x), this.ropeZ(x)); }
    field.shift.value = this.ribbonX;
    const r = field.ribbon, x = this.ribbonX, y = this.ropeY(x), low = clamp01((y - 0.1) / 0.5);
    r.position.set(x, max(0.12, y), this.ropeZ(x)); // 바닥에 떨어지면 옆으로 눕는다
    r.rotation.set(lerp(-1.35, 0.1 * sin(this.t * 3), low), 0, max(-0.7, min(0.7, -this.speed * 0.22)) + 0.06 * sin(this.t * 4.1));
  }

  /** 넘어지기 직전의 자세를 기억한다 */
  remember(p) {
    const D = this.ch.data, o = p.idx * STRIDE; p.from.set(this.ch.pose[p.idx]);
    p.from[K.armL] = D[o + 16]; p.from[K.abdL] = D[o + 17]; p.from[K.elbL] = D[o + 18]; p.from[K.armR] = D[o + 20]; p.from[K.abdR] = D[o + 21]; p.from[K.elbR] = D[o + 22];
    p.x0 = p.x; p.hit = false;
  }

  movePlayers(dt, s) {
    const { ch, phase, players, t } = this, D = ch.data, rates = s.rates ?? [], n0 = this.sideCount[0], over = phase === "over";
    for (const p of players) {
      const { idx, dir, k, seed, sc, feet } = p, o = idx * STRIDE, pose = ch.pose[idx], goal = this.goal, mine = idx === ch.myIdx;
      const won = over && (this.winner === "a") === (p.side === 0), ko = this.how === "ko";
      const since = over ? this.over - (ko && !won ? 0.035 * k + 0.1 * frac(seed * 2.9) : 0) : -1;
      let yaw = (dir * PI) / 2, z = p.z, grip = 0, x;

      if (over && since >= 0) { // 정해진 장면: 넘어지기, 엉덩방아, 주저앉기, 환호
        const go = won ? winPose(goal, since, seed, ko, p.from, p.order) : losePose(goal, since, seed, ko, p.from, p.order);
        x = p.x0 + dir * go * (won ? 1 : 1.2 - (0.45 * k) / max(1, p.n)) ;
        const settle = smooth(0.3, 1, since); z = p.z * (1 + settle * 1.5) + settle * (frac(seed * 6.1) - 0.5) * 0.7;
        if (won) yaw *= 1 - smooth(1.7, 2.5, since + (ko ? 0 : 1.2)) * (0.75 + 0.3 * frac(seed * 1.9)); else yaw += (frac(seed * 8.3) - 0.5) * 1.1 * smooth(0.2, 1, since);
        pose.set(goal); goal[K.stretch] = 0; pose[K.stretch] = p.from[K.stretch] * (1 - smooth(0, 0.3, since));
        if (!p.hit && pose[K.pelvis] < -0.3) { p.hit = true; this.land(p, x, z, won ? 0.6 : 1); }
      } else if (!over && !this.skipIntro && t < RUN_IN + 0.04 * k) { // 자리로 달려온다
        const u = clamp01((t - 0.03 * k) / RUN_IN), ease = 1 - (1 - u) ** 1.8, far = 5.2;
        x = this.ribbonX + p.grip - dir * 0.3 - dir * far * (1 - ease);
        const v = (far * 1.8 * (1 - u) ** 0.8) / RUN_IN;
        ch.phase[idx] = (ch.phase[idx] + cadence(v, sc) * dt) % 1024; runPose(goal, ch.phase[idx], v, 0, seed);
        relaxed(this.mix, t, seed); mixPose(pose, this.mix, goal, smooth(0.1, 1, v));
        for (const f of feet) { f.x = x; f.u = 1; }
      } else ({ x, grip } = this.strain(dt, p, pose, goal, rates[(p.side ? n0 : 0) + k] || 0, mine, s));

      p.x = x; p.z0 = z;
      D[o] = FIELD.x + x; D[o + 1] = 0; D[o + 2] = FIELD.z + z; D[o + 3] = yaw; D[o + 4] = sc; D[o + 5] = 1; D[o + 24] = 0;
      const blink = frac(t * 0.31 + seed), squeeze = grip * 0.75 * smooth(0.35, 0.8, p.effort) * heave(this.beat[p.side]); // 힘줄 때 눈을 찡그린다
      D[o + 6] = max(blink < 0.035 ? sin((blink / 0.035) * PI) : 0, squeeze);
      writePose(D, o, pose);
      if (grip > 0) for (const h of [1, -1]) { // 두 손을 줄 위에 정확히
        const ahead = h === -p.turn ? 0.115 : -0.115, hx = this.ribbonX + p.grip + dir * ahead * sc, wx = (hx - x) / sc, wz = (this.ropeZ(hx) - z) / sc;
        p.miss = reachHand(D, o, pose, h, -dir * wz, this.ropeY(hx) / sc, dir * wx, grip);
      }
    }
  }

  /** 줄을 잡고 버티는 몸. 발은 땅에 붙어 있고, 당기면 한 발씩 뒤로 딛고, 끌려가면 발뒤꿈치가 밀린다 */
  strain(dt, p, pose, goal, rate, mine, s) {
    const { dir, k, seed, sc, feet, side } = p, { t, phase } = this, pull = phase === "pull" || phase === "over", back = -this.speed * dir;
    const force = clamp01((mine ? max(rate, s.myRate || 0) : rate) / FULL_RATE);
    p.effort += ((pull ? 0.25 + 0.75 * force : phase === "count" ? 0.3 : 0.1) - p.effort) * (1 - exp(-5 * dt));
    const losing = pull ? max(0, -this.pos * dir) : 0;
    p.slip += (clamp01(max(-back - 0.12, 0) / 0.8) * (0.75 + 0.5 * losing) - p.slip) * (1 - exp(-(back < 0 ? 12 : 5) * dt));
    const h = pull ? heave(this.beat[side] - 0.05 * frac(seed * 4.1) - 0.012 * k) : 0, e = p.effort, slip = p.slip, jolt = mine ? this.jolt : 0;
    const grab = this.skipIntro ? 1 : smooth(RUN_IN + 0.04 * k, RUN_IN + 0.5 + 0.04 * k, t), brace = phase === "ready" ? 0.35 : phase === "count" ? 0.6 + 0.05 * sin(t * 3 + seed) : 1;

    relaxed(goal, t, seed);
    const shake = 0.014 * e * sin(t * 39 + seed * 7);
    goal[K.pitch] = (-(0.42 + 0.24 * e + (0.24 + 0.2 * e) * h) + 0.42 * slip + 0.12 * losing - 0.26 * jolt) * brace + shake;
    goal[K.pelvis] = -0.12 - 0.08 * e * brace - 0.05 * h - 0.05 * slip - 0.09 * jolt;
    goal[K.lean] = 0.1 - 0.2 * h * e + 0.38 * slip - 0.12 * jolt + 0.05 * sin(t * 2.2 + seed);
    goal[K.twist] = p.turn * (0.4 + 0.1 * h); goal[K.headYaw] = -p.turn * 0.3 + 0.06 * sin(t * 1.3 + seed);
    goal[K.headPitch] = 0.16 + 0.32 * e * brace - 0.25 * h - 0.2 * slip + shake * 2;
    goal[K.roll] = p.turn * -0.04 + 0.2 * jolt * this.joltSide; goal[K.stretch] = 0.4 * grab; goal[K.tail] = 0.3 * h + 0.3 * slip + 0.4 * jolt;
    if (grab < 1) mixPose(goal, KEYS.crouch, goal, grab);
    approach(pose, goal, mine ? 34 : 18, dt);

    const x = this.ribbonX + p.grip - dir * sc * (0.3 + 0.05 * h - 0.1 * slip + 0.09 * jolt) * lerp(0.9, 1, grab);
    if (h > 0.6 && !p.heaved) this.fx.dustAt(FIELD.x + x + dir * 0.45, 0.1, FIELD.z + p.z, dir * 0.7, 0.35, 0.15 * p.turn, 0.35 + 0.35 * e); // 영차! 발을 박을 때 흙이 튄다
    p.heaved = h > 0.6;
    // 발 디디기
    for (let j = 0; j < 2; j++) {
      const f = feet[j], other = feet[1 - j], home = (f.home + 0.12 * slip) * sc * brace;
      if (f.u < 1) {
        f.u = min(1, f.u + dt / 0.2); f.x = lerp(f.from, f.to, smooth(0, 1, f.u));
        if (f.u === 1 && back > 0.4 && phase === "pull") this.fx.dustAt(FIELD.x + f.x, 0.08, FIELD.z + p.z, dir * 0.5, 0.18, 0.1, 0.3);
      } else {
        const off = (f.x - x) * dir - home; // + 발이 너무 앞에 남음, - 몸이 발을 앞질러 끌려감
        if (off > 0.3 * sc && other.u >= 1) { f.from = f.x; f.to = x + dir * (home - 0.16 * sc); f.u = 0; f.mark = -1; }
        else if (off < -0.05 * sc) {
          if (slip > 0.12 || off < -0.2 * sc) { f.x = x + dir * (home - 0.05 * sc); this.plough(dt, p, f, j, slip); } // 끌린다
        } else f.mark = -1;
        if (abs(off) > 0.75 * sc) f.x = x + dir * home;
      }
      const at = ((f.x - x) * dir) / sc, up = f.u < 1 ? sin(f.u * PI) : 0;
      pose[j ? K.footRz : K.footLz] = at; pose[j ? K.footRy : K.footLy] = 0.11 * up; pose[j ? K.footRp : K.footLp] = -0.4 * clamp01(slip * 1.4) - 0.12 * e * brace + 0.3 * up;
    }
    return { x, grip: grab };
  }

  /** 발뒤꿈치가 모래를 가르며 끌린다: 자국 + 흙먼지 */
  plough(dt, p, f, j, slip) {
    const { field, fx } = this, z = p.z + (j ? -1 : 1) * -p.dir * 0.1 * p.sc;
    if (abs(this.speed) > 0.1) { if (f.mark < 0) f.mark = field.newMark(f.x, z); field.dragMark(f.mark, f.x); }
    p.dug += dt * (0.4 + slip) * min(2, abs(this.speed));
    if (p.dug > 0.06) { p.dug = 0; fx.dustAt(FIELD.x + f.x + p.dir * 0.12, 0.1, FIELD.z + z, p.dir * (0.4 + 0.5 * slip), 0.3 + 0.4 * Math.random(), (Math.random() - 0.5) * 0.6, 0.3 + 0.4 * slip); }
  }

  /** 쿵! 몸이 땅에 닿는 순간 */
  land(p, x, z, big) {
    if (this.over > 2.5) return;
    const { fx } = this; this.director.thump(0.3 * big);
    for (let i = 0; i < 5; i++) { const a = i * 1.26 + p.seed; fx.dustAt(FIELD.x + x + p.dir * 0.4, 0.12, FIELD.z + z, cos(a) * 0.8, 0.25 + 0.3 * Math.random(), sin(a) * 0.8, 0.45 + 0.35 * big); }
  }

  /** 응원단: 저마다 다른 응원, 줄이 출렁이면 함께 들썩이고, 가끔 파도타기 */
  moveCrowd(dt) {
    const { ch, t, phase, over } = this, D = ch.data, goal = this.goal, tense = max(abs(this.pos) * 0.7, this.surge), wave = ((t * 7) % 70) - 18;
    for (const c of this.crowd) {
      const { idx, look, seed } = c, o = idx * STRIDE, pose = ch.pose[idx], sc = CHAR_SCALE * look.size;
      const won = over >= 0 && (this.winner === "a") === (c.side === 0), lead = this.pos * (c.side ? -1 : 1);
      const want = over >= 0 ? (won ? 1.2 : 0.25) : phase === "pull" ? 0.45 + 0.5 * tense + 0.25 * max(0, lead) : 0.35;
      c.power += (want - c.power) * (1 - exp(-3 * dt));
      const turn = floor(t / (5 + 4 * frac(seed * 1.7)) + seed), pick = frac(turn * 0.618 + seed * 3.7);
      let kind = c.mega ? 6 : c.stick ? [0, 5, 4, 3, 5, 4][floor(pick * 6)] : [1, 0, 2, 3, 1, 4][floor(pick * 6)];
      if (over >= 0 && won && kind === 1) kind = 0;
      if (over >= 0 && !won && over > 0.8 && !c.mega) kind = 1;
      crowdPose(goal, t, seed, c.power, kind);
      const calm = clamp01(0.85 - c.power * 1.3); if (calm > 0 && !c.mega) { relaxed(this.mix, t, seed); mixPose(goal, goal, this.mix, calm); }
      const up = over < 0 && phase !== "count" && !c.near ? exp(-(((c.x - wave) / 1.3) ** 2)) : 0; // 파도타기
      if (up > 0.02) { mixPose(goal, goal, KEYS.leap, up * 0.9); goal[K.hop] *= 0.5; }
      const rise = c.near && c.sit ? 0 : c.sit ? (over >= 0 && won ? smooth(0.2, 0.7, over) : up * 0.8) : 1;
      if (rise < 1) { this.mix.set(goal); seated(this.mix); mixPose(goal, this.mix, goal, rise); }
      const look0 = atan2(this.ribbonX * 0.8 - c.x, -c.z), yaw = look0; goal[K.headYaw] += 0.2 * sin(t * 0.7 + seed);
      approach(pose, goal, 12, dt);
      D[o] = FIELD.x + c.x; D[o + 1] = 0; D[o + 2] = FIELD.z + c.z; D[o + 3] = yaw; D[o + 4] = sc; D[o + 5] = 1; D[o + 24] = 0;
      const blink = frac(t * 0.31 + seed); D[o + 6] = blink < 0.035 ? sin((blink / 0.035) * PI) : 0;
      writePose(D, o, pose);
    }
  }

  /** 심판: 줄 건너편에서 리본을 따라 옆걸음, 끝나면 이긴 쪽 깃발을 번쩍 */
  moveReferee(dt) {
    const { ch, t, phase, over } = this, D = ch.data, o = REFEREE * STRIDE, g = this.goal, pose = ch.pose[REFEREE], look = ch.looks[REFEREE];
    this.refX = (this.refX ?? 0) + (this.ribbonX * 0.8 - (this.refX ?? 0)) * (1 - exp(-2.2 * dt));
    relaxed(g, t, look.seed); g[K.lean] = 0.18; g[K.abdL] = g[K.abdR] = 0.35; g[K.headYaw] = 0; g[K.headPitch] = 0.15;
    const move = clamp01(abs(this.ribbonX * 0.8 - this.refX) * 2); g[K.footLy] = 0.08 * move * max(0, sin(t * 12)); g[K.footRy] = 0.08 * move * max(0, -sin(t * 12));
    if (phase === "ready" || phase === "count") { g[K.armL] = g[K.armR] = phase === "count" ? -1.5 : -0.3; g[K.elbL] = g[K.elbR] = -0.1; g[K.abdL] = g[K.abdR] = phase === "count" ? 0.05 : 0.35; g[K.lean] = 0.05; } // 준비!
    else if (phase === "pull" && t < 99 && this.twang > 0.6 && this.power[0] + this.power[1] < 0.3) { g[K.armL] = g[K.armR] = -2.9; } // 시작!
    else if (over >= 0) { const a = this.winner === "a"; g[a ? K.armR : K.armL] = -2.95; g[a ? K.elbR : K.elbL] = -0.05; g[a ? K.abdR : K.abdL] = 0.15 + 0.12 * sin(t * 7); g[K.lean] = 0; g[K.hop] = 0.06 * abs(sin(t * 5)); }
    approach(pose, g, 12, dt);
    D[o] = FIELD.x + this.refX; D[o + 1] = 0; D[o + 2] = FIELD.z - 2.75; D[o + 3] = 0; D[o + 4] = CHAR_SCALE * look.size; D[o + 5] = 1; D[o + 6] = 0; D[o + 24] = 0;
    writePose(D, o, pose);
  }

  /** 구경 중 탭 */
  cheer(power = 0.6) { this.handBeat = min(1.4, this.handBeat + 0.3 + 0.3 * power); this.handHit = 1; this.handTurn = (this.handTurn ?? 0) + 1; }

  /** 1인칭 내 손: 평소에는 화면 아래에서 까딱까딱, 탭하면 막대를 '팡' 부딪친다. 신이 날수록 높이 든다 */
  moveHands(dt) {
    const { field, director: d, t } = this, on = this.view === "watch";
    field.hands.forEach((h) => { h.visible = on; }); if (!on) return;
    this.handHit *= exp(-11 * dt); this.handBeat *= exp(-1.1 * dt);
    const excited = min(1, this.handBeat), win = this.over >= 0 && this.over < 6 ? 0.45 : 0, up = max(excited, win);
    this.handUp += (up - this.handUp) * (1 - exp(-7 * dt));
    const c = d.camera, far = 1.5, tall = (d.band / 2 / d.focal) * far, wide = (d.w / 2 / d.focal) * far, size = tall * 0.62; // 줌을 해도 화면에서 같은 크기
    const beat = sin(t * 3.1), swing = this.handUp * sin(t * 6.2) * 0.16, hit = this.handHit;
    field.hands.forEach((h, k) => {
      const s = k ? 1 : -1, x = s * wide * lerp(0.74, 0.17, hit) + swing * wide, y = -tall * (0.99 - 0.36 * this.handUp - 0.1 * hit) + 0.02 * tall * beat * s;
      h.position.set(x, y, -far).applyMatrix4(c.matrixWorld).sub(field.group.position);
      h.quaternion.copy(c.quaternion); h.rotateZ(-s * lerp(-0.34 + 0.05 * beat, 0.1, hit) - swing * 1.4); h.rotateX(-0.22 - 0.2 * hit); h.scale.setScalar(size);
    });
  }

  updateLobby(dt) {
    const { ch, t } = this, D = ch.data;
    this.sideCount = [6, 6]; this.lift = [0, 0]; this.ribbonX = this.base = 0; this.speed = 0; this.layRopeFlat();
    this.crowd.forEach((c) => {
      const { idx, look, seed } = c, o = idx * STRIDE, pose = ch.pose[idx], goal = this.goal, sc = CHAR_SCALE * look.size;
      if (c.x === null) { c.x = c.tx; c.z = c.tz; }
      const dx = c.tx - c.x, dz = c.tz - c.z, far = hypot(dx, dz), v = far > 0.02 ? min(3.4, far * 4) : 0; // 사람이 늘어 자리가 바뀌면 걸어간다
      if (v) { c.x += (dx / far) * min(far, v * dt); c.z += (dz / far) * min(far, v * dt); }
      c.spd += (v - c.spd) * (1 - exp(-8 * dt));
      const pick = frac(floor(t / 6 + seed) * 0.618 + seed * 2.1);
      if (pick < 0.62) idlePose(goal, t, seed); else crowdPose(goal, t, seed, 0.5, floor(pick * 97) % (CHEERS - 1));
      if (c.sit) seated(goal);
      approach(pose, goal, 9, dt);
      const w = smooth(0.2, 1.1, c.spd); let out = pose;
      if (w > 0) { ch.phase[idx] = (ch.phase[idx] + cadence(c.spd, sc) * dt) % 1024; runPose(goal, ch.phase[idx], c.spd, 0, seed); mixPose(this.mix, pose, goal, w); out = this.mix; }
      const want = w > 0.3 ? atan2(dx, dz) : -c.x * 0.05; let turn = want - ch.yaw[idx]; turn -= round2pi(turn); ch.yaw[idx] += turn * (1 - exp(-7 * dt));
      D[o] = FIELD.x + c.x; D[o + 1] = 0; D[o + 2] = FIELD.z + c.z; D[o + 3] = ch.yaw[idx]; D[o + 4] = sc; D[o + 5] = 1; D[o + 24] = 0;
      const blink = frac(t * 0.31 + seed); D[o + 6] = blink < 0.035 ? sin((blink / 0.035) * PI) : 0;
      writePose(D, o, out);
    });
  }
  layRopeFlat() { this.tension = this.twang = 0; this.layRope(0); }

  updatePodium(dt) {
    const { ch, t } = this, D = ch.data;
    for (const c of this.crowd) {
      const { idx, look, seed } = c, o = idx * STRIDE, pose = ch.pose[idx], goal = this.goal; let sc = CHAR_SCALE * look.size, y = c.y, squash = 1, yaw = 0;
      if (c.place >= 0) { // 하늘에서 뛰어내려 단 위에
        const u = c.shown ? t - c.since : -1, fall = max(0, 1 - max(0, u) / 0.42);
        if (u < 0) sc = 0; else {
          y += fall * fall * 7; if (u > 0.42 && u < 0.9) squash = 1 - 0.3 * sin((u - 0.42) * 6.5) * exp(-(u - 0.42) * 5);
          if (!c.landed && u > 0.42) { c.landed = true; this.fx.dustAt(FIELD.x + c.x, y + 0.1, FIELD.z + c.z + 0.3, 0, 0.3, 0.4, 0.5); }
        }
        crowdPose(goal, t, seed, c.place ? 0.85 : 1.1, [0, 3, 0, 4, 5, 2][floor(frac(seed * 5.3) * 6)]);
      } else {
        yaw = atan2(-c.x, 1.5 - c.z); crowdPose(goal, t, seed, this.stage ? 0.9 : 0.5, floor(frac(floor(t / 5 + seed) * 0.618 + seed) * (CHEERS - 1)));
        if (c.sit) seated(goal);
      }
      approach(pose, goal, 11, dt);
      D[o] = FIELD.x + c.x; D[o + 1] = y; D[o + 2] = FIELD.z + c.z; D[o + 3] = yaw; D[o + 4] = sc; D[o + 5] = squash; D[o + 24] = 0;
      const blink = frac(t * 0.31 + seed); D[o + 6] = blink < 0.035 ? sin((blink / 0.035) * PI) : 0;
      writePose(D, o, pose);
    }
  }

  /** 내 연타: 누를 때마다 내 캐릭터가 좌우로 번갈아 홱 당긴다 */
  punch(power) {
    this.jolt = min(1.25, this.jolt + 0.6 + 0.4 * power); this.joltSide *= -1;
    const p = this.mine;
    if (p && ++this.taps % 3 === 0) this.fx.dustAt(FIELD.x + p.x + p.dir * 0.4, 0.1, FIELD.z + p.z, p.dir * 0.6, 0.3, 0.4, 0.4);
  }

  /* ───────── 카메라가 묻는 것 ───────── */
  get mine() { return this.players.find((p) => p.idx === this.me); }
  /** 내가 줄을 잡은 자리(리본 기준) */
  get myGrip() { return this.mine?.grip ?? 0; }
  /** 내가 끌려가는 정도 0~1 */
  get dragged() { return this.mine?.slip ?? 0; }
  /** 팀 맨 뒷사람의 자리(리본 기준) */
  back(side) { const n = this.sideCount[side === "a" ? 0 : 1]; return (side === "a" ? -1 : 1) * (GAP + max(0, n - 1) * STEP + 0.75); }
  /** 끝난 뒤 진 팀 또는 이긴 팀이 있는 좌우 범위 [왼쪽, 오른쪽] */
  crowdBox(kind) {
    let l = 1e9, r = -1e9;
    for (const p of this.players) if (((this.winner === "a") === (p.side === 0)) === (kind === "win")) { l = min(l, p.x); r = max(r, p.x); }
    return l > r ? [-2, 2] : [l, r];
  }
}

/** 영차 한 번의 힘(0~1). u는 박자(1마다 한 번) */
function heave(u) {
  u = frac(u);
  return smooth(0, 0.075, u) * (1 - smooth(0.17, 0.4, u)) + 0.5 * smooth(0.5, 0.57, u) * (1 - smooth(0.63, 0.82, u)); // 영~차! (작게 한 번 더)
}
const round2pi = (a) => Math.round(a / (2 * PI)) * 2 * PI;
