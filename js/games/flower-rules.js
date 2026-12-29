// 무궁화 꽃이 피었습니다의 규칙: 술래의 시각표, 연타 → 속도 → 위치, 걸림, 순위. 화면과 무관하고 Node에서도 똑같이 동작한다.
// 값을 바꾼 뒤에는 `node tools/test-flower.mjs`로 난이도를 확인하세요.
//
// makeCalls(seed) → [{from, say, turn, look, until, style}]   출발 뒤 ms. from~turn 외침, turn~look 돌아보는 순간(봐줌), look~until 노려봄
// itAt(calls, t) → {pose:'away'|'turn'|'look'|'back', k:0..1, i, call}
// createSneaker(calls) / tap(s, t) / advance(s, t) → 그동안 일어난 일 [{type:'caught'|'safe'|'bonus'|'finish', t, …}]
// rankFlower(list) → [{idx, name, x, finishMs|null, caught}] 순위대로
export const GOAL_M = 60; // 출발선에서 술래까지
export const FLOWER_MS = 150000; // 제한 시간
export const HURRY_MS = 20000; // 마지막 이만큼은 외침이 빨라진다
const KNOCK_M = [8, 7, 6, 5, 4]; // 걸리면 뒤로 날아가는 거리. 여러 번 걸린 사람은 조금 봐준다
export const knockOf = (caught) => KNOCK_M[Math.min(caught, KNOCK_M.length - 1)];
export const DOWN_MS = 2000; // 넘어져 있는 시간

const TOP_SPEED = 1.95; // 넘을 수 없는 속도(m/s)
const BOOST = 0.95; // 연타 한 번의 힘(m/s)
const FRICTION = 2; // 손을 떼면 1초에 이만큼 느려진다. 빠를수록 오래 미끄러진다
const STILL = 0.15; // 이보다 느리면 멈춘 것으로 본다
const START_BONUS = 1; // 두 번 연속 잘 멈춘 뒤 받는 출발 속도
const TURN_MS = 300; // 돌아보는 동안은 봐준다
const BACK_MS = 350; // 다시 나무로 돌아서는 동작(외침이 시작된 뒤)
const MIN_TAP_GAP_MS = 60;
const STEP_MS = 10;
const LATE_TAP_MS = 120; // 늦게 온 터치도 누른 시각 그대로 계산하려고 확정을 이만큼 미룬다

/** 씨앗이 같으면 어느 휴대폰에서나 같은 차례로 나오는 0..1 */
function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 외치는 방식. say 길이(ms), odds [초반, 후반] 나올 확률의 무게. 바로 앞과 같은 방식은 다시 나오지 않는다 */
const STYLES = {
  slow: { say: [4600, 6000], odds: [3, 2] }, //   무~궁~화~ 꽃~이~
  normal: { say: [2900, 3700], odds: [4, 2] },
  fast: { say: [1800, 2300], odds: [2, 4] },
  flash: { say: [1250, 1500], odds: [0.6, 3] }, // 순식간에
  hold: { say: [2900, 4200], odds: [1.5, 3] }, //  '피었습니……' 뜸 들이다 '다!'
  rush: { say: [2700, 3700], odds: [1.5, 3] }, //  '무~궁~화~ 꽃~이~' 하다가 '피었습니다!'를 휘리릭
};
const HURRY = ["fast", "flash", "rush"]; // 마지막 20초

export function makeCalls(seed) {
  const roll = dice(seed), between = ([a, b]) => a + (b - a) * roll();
  const calls = [];
  for (let from = 0; from < FLOWER_MS;) {
    const late = Math.min(1, from / (FLOWER_MS * 0.6)), hurry = from > FLOWER_MS - HURRY_MS;
    let style = "normal"; // 첫 외침은 익히는 차례
    if (calls.length) {
      const before = calls[calls.length - 1].style;
      const pool = Object.keys(STYLES).filter((k) => k !== before && (!hurry || HURRY.includes(k)));
      const weight = (k) => STYLES[k].odds[0] + (STYLES[k].odds[1] - STYLES[k].odds[0]) * late;
      let pick = roll() * pool.reduce((sum, k) => sum + weight(k), 0);
      style = pool.find((k) => (pick -= weight(k)) < 0) ?? pool[pool.length - 1];
    }
    const say = Math.round(between(STYLES[style].say));
    const turn = from + say, look = turn + TURN_MS;
    const until = Math.round(look + between(hurry ? [900, 1300] : [1100, 2300]));
    calls.push({ from, say, turn, look, until, style });
    from = until;
  }
  return calls;
}

/** 외침 시간의 p(0..1)만큼 지났을 때 몇 글자나 말했는지(0..1). 소리도 이 곡선을 따른다 */
export function saidAt(style, p) {
  if (style === "hold") return p < 0.6 ? (p / 0.6) * 0.9 : p < 0.92 ? 0.9 : 0.9 + ((p - 0.92) / 0.08) * 0.1; // 아홉 글자, 뜸, '다'
  if (style === "rush") return p < 0.72 ? (p / 0.72) * 0.5 : 0.5 + ((p - 0.72) / 0.28) * 0.5; // 다섯 글자는 느리게, 다섯 글자는 휘리릭
  return p;
}

export function callAt(calls, t) {
  let i = 0;
  while (i + 1 < calls.length && calls[i + 1].from <= t) i++;
  return i;
}

/** 술래의 지금 모습. k: 외친 정도(뜸 들이면 0.9에서 멈춤) 또는 동작의 진행 */
export function itAt(calls, t) {
  const i = callAt(calls, Math.max(0, t)), call = calls[i];
  const past = Math.max(0, t) - call.from;
  if (t < call.turn) {
    const said = saidAt(call.style, past / call.say);
    return { pose: i > 0 && past < BACK_MS ? "back" : "away", k: i > 0 && past < BACK_MS ? past / BACK_MS : Math.min(1, said), said: Math.min(1, said), i, call };
  }
  if (t < call.look) return { pose: "turn", k: (t - call.turn) / TURN_MS, said: 1, i, call };
  return { pose: "look", k: Math.min(1, (t - call.look) / (call.until - call.look)), said: 1, i, call };
}

/* ───────── 한 사람의 움직임 ───────── */
// x 간 거리, v 속도, down 이 시각까지 넘어져 있음, caught 걸린 횟수, streak 연속으로 잘 멈춘 횟수, moved 이번 외침에 간 거리
const fresh = () => ({ x: 0, v: 0, t: 0, down: 0, caught: 0, streak: 0, moved: 0, stopAt: 0, i: 0, finishMs: null });

export function createSneaker(calls, saved = null) {
  const base = { ...fresh(), ...saved };
  return { calls, base, taps: [], lastTap: -Infinity, ...base };
}

/** 받아들인 연타면 true. 노려보는 중에 누르면 받아들이고, 그래서 걸린다 */
export function tap(s, t) {
  if (s.finishMs !== null || !(t >= 0) || t >= FLOWER_MS || t < s.down || t - s.lastTap < MIN_TAP_GAP_MS) return false;
  s.lastTap = t;
  s.taps.push(Math.max(t, s.base.t));
  return true;
}

function step(s, taps, calls, happened) {
  const t = s.t, end = t + STEP_MS;
  let i = s.i;
  while (i + 1 < calls.length && calls[i + 1].from <= t) i++;
  if (i !== s.i) { // 새 외침. 잘 멈췄으면 이어서 센다
    if (t >= s.down && s.moved > 0.8) {
      s.streak++;
      happened?.push({ type: "safe", t, streak: s.streak, close: calls[s.i].look - s.stopAt < 260 });
      if (s.streak % 2 === 0) { s.v = START_BONUS; happened?.push({ type: "bonus", t }); }
    }
    s.i = i;
    s.moved = 0;
  }
  const call = calls[i];
  while (taps.length && taps[0] < end) {
    taps.shift();
    if (t >= s.down) s.v += BOOST * Math.max(0, 1 - s.v / TOP_SPEED);
  }
  if (s.v > 0) {
    const v = Math.max(0, s.v - (FRICTION * STEP_MS) / 1000), dx = ((s.v + v) / 2) * (STEP_MS / 1000);
    s.x += dx; s.moved += dx; s.v = v;
    if (v < STILL && t < call.look) s.stopAt = end;
  }
  if (s.x >= GOAL_M) {
    s.x = GOAL_M; s.v = 0; s.finishMs = end;
    happened?.push({ type: "finish", t: end });
  } else if (end > call.look && end <= call.until && s.v > STILL && end >= s.down) {
    const from = s.x;
    Object.assign(s, { x: Math.max(0, from - knockOf(s.caught)), v: 0, caught: s.caught + 1, streak: 0, moved: 0, down: Math.max(end + DOWN_MS, call.until) });
    happened?.push({ type: "caught", t: end, from, to: s.x });
  }
  s.t = end;
}

function run(s, to, taps, calls, happened) {
  const last = Math.min(to, FLOWER_MS);
  while (s.finishMs === null && s.t + STEP_MS <= last) step(s, taps, calls, happened);
}

/** 출발 뒤 t(ms)까지. 돌려주는 일들은 확정된 것이라 다시 바뀌지 않는다 */
export function advance(s, t) {
  const happened = [];
  if (!(t > s.t) && t < FLOWER_MS + LATE_TAP_MS) return happened;
  run(s.base, t - LATE_TAP_MS, s.taps, s.calls, happened);
  const now = { ...s.base };
  run(now, t, [...s.taps], s.calls, null);
  Object.assign(s, now);
  return happened;
}

export const speedRatio = (v) => Math.min(1, Math.max(0, v / (TOP_SPEED * 0.8)));

/** 이론상 가장 빠른 도착(ms). 이보다 빠른 기록은 받지 않는다 */
export const minFinish = (calls) => {
  let x = 0;
  for (const c of calls) {
    const gone = ((c.look - c.from) / 1000) * TOP_SPEED;
    if (x + gone >= GOAL_M) return c.from + ((GOAL_M - x) / TOP_SPEED) * 1000;
    x += gone;
  }
  return FLOWER_MS;
};

/** 도착한 순서, 그다음 간 거리, 같으면 덜 걸린 사람 */
export const rankFlower = (list) => [...list].sort((a, b) =>
  (a.finishMs ?? 1e9) - (b.finishMs ?? 1e9) || b.x - a.x || a.caught - b.caught || a.idx - b.idx);
