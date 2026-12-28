// 줄다리기 상태 ↔ 서버에 넣는 모양. 팀·대진표·경기는 JSON 문자열 하나로 넣는다:
// Firebase는 빈 배열과 null을 지워 버리고, 열쇠 이름까지 매번 보내면 데이터가 두 배로 든다.
import { listOf } from "./firebase-admin.js";

export const TUG_LOBBY = { phase: "lobby", round: 0, teams: [], bracket: [], match: null, startAt: 0, result: null, ceremonyAt: 0, stats: [] };

export function packTug(s, v) {
  const packed = {
    v, // 고칠 때마다 +1. 끊겼다 돌아온 옛 관리자 화면이 새 상태를 덮어쓰지 못하게 규칙이 확인한다
    phase: s.phase, round: s.round, startAt: s.startAt, ceremonyAt: s.ceremonyAt,
    teams: JSON.stringify(s.teams.map((t) => [t.id, t.name, t.color, t.members])),
    bracket: JSON.stringify(s.bracket.map((r) => r.map((m) => [m.a, m.b, m.winner, m.how, ...(m.score ?? [])]))),
  };
  const { match: m, result: r } = s;
  if (m) packed.match = JSON.stringify([m.round, m.index, m.a.team, m.a.members, m.b.team, m.b.members]);
  if (r) packed.result = JSON.stringify([r.winner, r.how, r.pos, r.sumA, r.sumB, r.at, r.mvp?.idx, r.mvp?.taps]);
  if (s.stats.length) packed.stats = JSON.stringify(s.stats.map((p) => [p.idx, p.name, p.taps, p.perSec]));
  if (s.phase === "match") packed.entrants = listOf([...m.a.members, ...m.b.members]); // 규칙이 이 사람들의 연타만 받는다
  return packed;
}

export function unpackTug(v) {
  if (!v) return TUG_LOBBY;
  const read = (text) => JSON.parse(text || "[]");
  const [round, index, teamA, a, teamB, b] = read(v.match);
  const [winner, how, pos, sumA, sumB, at, idx, taps] = read(v.result);
  return {
    phase: v.phase, round: v.round || 0, startAt: v.startAt || 0, ceremonyAt: v.ceremonyAt || 0,
    teams: read(v.teams).map(([id, name, color, members]) => ({ id, name, color, members })),
    bracket: read(v.bracket).map((r) => r.map(([a, b, winner, how, ...score]) => ({ a, b, winner, how, ...(score.length && { score }) }))),
    match: v.match ? { round, index, a: { team: teamA, members: a }, b: { team: teamB, members: b } } : null,
    result: v.result ? { winner, how, pos, sumA, sumB, at, mvp: idx == null ? null : { idx, taps } } : null,
    stats: read(v.stats).map(([idx, name, taps, perSec]) => ({ idx, name, taps, perSec })),
  };
}
