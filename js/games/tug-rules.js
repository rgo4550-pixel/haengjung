// 줄다리기 규칙: 팀 나누기, 토너먼트 대진표, 승부 판정. 화면(DOM)과 무관하고 Node에서도 똑같이 동작한다.
// 승부는 "한 사람당 평균 연타 수"로 가린다. 팀 인원이 한두 명 달라도 공평하기 때문이다.
// 값을 바꾼 뒤에는 `node tools/test-tug.mjs`로 확인한다.

/* ───────── 조절하는 값 ───────── */
export const TUG_MS = 20000; // 제한 시간
export const KO_LEAD = 22; // 한 사람당 평균 연타 수가 이만큼 앞서면 시간 전에 끝(완전히 끌려감)
export const TEAM_MAX = 10; // 한 팀 최대 인원
export const MIN_TAP_GAP_MS = 60; // 이보다 촘촘한 연타는 무시(자동 클릭 방지)
const LATE_MS = 1500; // 시간이 끝난 뒤 늦게 도착하는 연타 수를 기다리는 한도
const RATE_MS = 1000; // 지금 힘(초당 연타)을 재는 구간

export const TEAM_LOOKS = [
  ["호랑이", "#ff8a1f"], ["독수리", "#7a5cff"], ["코끼리", "#5b8fb9"], ["토끼", "#ff7fb0"],
  ["거북이", "#2f9e57"], ["사자", "#e0a100"], ["돌고래", "#1ea7d8"], ["다람쥐", "#a8622d"],
  ["부엉이", "#6b5b95"], ["펭귄", "#3b4a66"], ["여우", "#e8562a"], ["판다", "#4a4a4a"],
  ["하마", "#8d6fa8"], ["치타", "#c98a12"], ["고래", "#2f6fd0"], ["병아리", "#d9b400"],
].map(([name, color]) => ({ name, color }));
const TEAMS_MAX = TEAM_LOOKS.length;

/* ───────── 팀 나누기 ─────────
   팀 = {id, name, color, members:[자리 번호]}. 함수는 받은 것을 고치지 않고 새로 만들어 돌려준다. */
export function defaultTeamCount(people) {
  return people < 2 ? 1 : Math.min(TEAMS_MAX, Math.max(2, Math.ceil(people / TEAM_MAX)));
}
export const teamCountRange = (people) => ({ min: defaultTeamCount(people), max: Math.max(1, Math.min(TEAMS_MAX, people)) });

/** 무작위로 고르게 나눈다(인원 차이는 많아야 한 명) */
export function makeTeams(people, count = defaultTeamCount(people.length), random = Math.random) {
  const { min, max } = teamCountRange(people.length);
  const n = Math.min(max, Math.max(min, count));
  const order = [...people];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const teams = TEAM_LOOKS.slice(0, n).map((look, id) => ({ id, ...look, members: [] }));
  order.forEach((idx, i) => teams[i % n].members.push(idx));
  return teams;
}

export const teamOf = (teams, idx) => teams.find((t) => t.members.includes(idx)) ?? null;

/** 한 사람을 다른 팀으로. toId가 null이면 팀에서 뺀다. 자리가 없으면 null */
export function moveMember(teams, idx, toId) {
  const target = teams.find((t) => t.id === toId);
  if (target && !target.members.includes(idx) && target.members.length >= TEAM_MAX) return null;
  return teams.map((t) => {
    const members = t.members.filter((i) => i !== idx);
    if (t.id === toId) members.push(idx);
    return { ...t, members };
  });
}

/** 두 사람을 맞바꾼다 */
export function swapMembers(teams, a, b) {
  return teams.map((t) => ({ ...t, members: t.members.map((i) => (i === a ? b : i === b ? a : i)) }));
}

/* ───────── 토너먼트 ─────────
   대진표 = [[경기, …], …]  첫 줄이 1라운드, 마지막 줄이 결승 한 경기.
   경기 = {a, b, winner, how}  a·b는 팀 id. 아직 안 정해졌으면 null, 부전승 상대는 "bye" */
export function makeBracket(teamIds) {
  let size = 1;
  while (size < teamIds.length) size *= 2;
  if (size < 2) return [];
  // 1번 시드와 2번 시드가 결승에서 만나는 순서. 부전승은 앞 시드에게 고르게 돌아간다
  let seeds = [0];
  while (seeds.length < size) seeds = seeds.flatMap((s) => [s, seeds.length * 2 - 1 - s]);
  const at = (s) => teamIds[s] ?? "bye";
  const rounds = [];
  for (let n = size / 2; n >= 1; n /= 2) rounds.push(Array.from({ length: n }, () => ({ a: null, b: null, winner: null, how: null })));
  rounds[0] = rounds[0].map((_, i) => ({ a: at(seeds[i * 2]), b: at(seeds[i * 2 + 1]), winner: null, how: null }));
  return rounds[0].reduce((br, m, i) => (m.b === "bye" ? setResult(br, 0, i, m.a, "bye") : br), rounds);
}

export function setResult(bracket, round, index, winner, how, score) {
  const next = bracket.map((r) => r.map((m) => ({ ...m })));
  Object.assign(next[round][index], { winner, how }, score && { score }); // score: 한 사람 평균 연타 [a, b]
  const up = next[round + 1]?.[Math.floor(index / 2)];
  if (up) up[index % 2 ? "b" : "a"] = winner;
  return next;
}

/** 다음에 할 경기 {round, index, a, b}. 다 끝났으면 null */
export function nextMatch(bracket) {
  for (let round = 0; round < bracket.length; round++) {
    const index = bracket[round].findIndex((m) => m.winner === null);
    if (index >= 0) return { round, index, a: bracket[round][index].a, b: bracket[round][index].b };
  }
  return null;
}

export function roundName(bracket, round) {
  const left = bracket.length - round;
  return left === 1 ? "결승" : left === 2 ? "준결승" : `${2 ** left}강`;
}

/** 등수 [{id, place}]. 3·4위전은 없어서 준결승에서 진 두 팀은 공동 3등, 그 아래도 같은 라운드 탈락은 같은 등수 */
export function standings(bracket) {
  const list = [];
  for (let round = bracket.length - 1; round >= 0; round--) {
    const place = 2 ** (bracket.length - 1 - round) + 1;
    for (const m of bracket[round]) {
      if (m.winner === null || m.b === "bye") continue; // 빈자리 부전승만 건너뛴다(상대가 모두 끊긴 부전승은 등수에 넣는다)
      if (round === bracket.length - 1) list.push({ id: m.winner, place: 1 });
      list.push({ id: m.winner === m.a ? m.b : m.a, place });
    }
  }
  return list;
}

/* ───────── 한 경기 ───────── */
/** 휴대폰 한 대의 연타 세기 */
export function createTapper({ n = 0 } = {}) {
  return { n, lastTap: -Infinity };
}
export function tapTug(tapper, tMs) {
  if (!(tMs >= 0) || tMs > TUG_MS || tMs - tapper.lastTap < MIN_TAP_GAP_MS) return false;
  tapper.lastTap = tMs;
  tapper.n++;
  return true;
}

/** 줄의 위치 -1..1. +이면 a팀(왼쪽)이 끌어오는 중, ±1이면 완전히 끌려간 것 */
const ropeAt = (avgA, avgB) => Math.max(-1, Math.min(1, (avgA - avgB) / KO_LEAD));

/** 심판(관리자 화면에서 돈다). a, b는 출발할 때 접속해 있던 선수의 자리 번호 */
export function createMatch({ a, b }) {
  const players = new Map([...a, ...b].map((idx) => [idx, { n: 0, t: 0, trail: [] }]));
  const sum = (side) => side.reduce((s, idx) => s + players.get(idx).n, 0);
  const avg = (side) => (side.length ? sum(side) / side.length : 0);
  let lastLead = "a";

  return {
    a, b,
    /** 선수 한 명의 소식: 지금까지 누른 횟수 n, 잰 시각 t */
    push(idx, { n, t }) {
      const p = players.get(idx);
      if (!p || t < p.t || n < p.n) return;
      p.n = n; p.t = t;
      p.trail.push([t, n]);
      while (p.trail.length > 2 && t - p.trail[1][0] >= RATE_MS) p.trail.shift();
    },
    /** t = 출발 뒤 ms. winner가 정해지면 경기 끝 */
    tick(t) {
      const pos = ropeAt(avg(a), avg(b));
      if (pos) lastLead = pos > 0 ? "a" : "b";
      let winner = null, how = null;
      if (Math.abs(pos) >= 1) [winner, how] = [lastLead, "ko"];
      else if (t >= TUG_MS) {
        const all = [...players.values()].every((p) => p.t >= TUG_MS);
        if (all || t >= TUG_MS + LATE_MS) [winner, how] = [lastLead, "time"]; // 똑같으면 마지막에 앞서던 팀
      }
      return { t, pos, sumA: sum(a), sumB: sum(b), rates: [...a, ...b].map((idx) => rateOf(players.get(idx), t)), winner, how };
    },
    taps: () => new Map([...players].map(([idx, p]) => [idx, p.n])),
  };
}

/** 지금 초당 연타 수. 소식이 끊기면 0으로 */
function rateOf({ trail }, t) {
  if (trail.length < 2 || t - trail.at(-1)[0] > RATE_MS) return 0;
  const [t0, n0] = trail[0], [t1, n1] = trail.at(-1);
  return t1 > t0 ? ((n1 - n0) / (t1 - t0)) * 1000 : 0;
}

/* ───────── 중계 문자열 ─────────
   "판|시각|줄위치×1000|a합|b합|선수별 힘" 힘은 초당 연타×2를 한 글자(0~z)로. a팀 다음 b팀 순서 */
export function encodeTug(round, s) {
  const force = s.rates.map((r) => Math.min(35, Math.round(r * 2)).toString(36)).join("");
  return [round, Math.max(0, Math.round(s.t)), Math.round(s.pos * 1000), s.sumA, s.sumB, force].join("|");
}
export function decodeTug(text) {
  const [round, t, pos, sumA, sumB, force = ""] = text.split("|");
  return { round: +round, t: +t, pos: pos / 1000, sumA: +sumA, sumB: +sumB, rates: [...force].map((c) => parseInt(c, 36) / 2) };
}
