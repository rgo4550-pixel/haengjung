// 줄다리기 대회의 진행(심판). 실제 서버(tug.js)와 체험판(tug-demo.js)이 같은 코드를 쓴다.
// 상태를 새로 만들어 io.publish로 넘기면 모두에게 한꺼번에 전해진다. 규칙 계산은 js/games/tug-rules.js.
import { START_LEAD_MS } from "../config.js";
import { TUG_MS, TEAM_MAX, makeTeams, makeBracket, setResult, nextMatch, createMatch, encodeTug } from "../games/tug-rules.js";
import { netError } from "./util.js";
import { TUG_LOBBY } from "./tug-codec.js";

const CEREMONY_LEAD_MS = 1500; // 모든 휴대폰이 같은 순간에 시상식을 시작하도록 잠깐 뒤로 잡는다

const shuffled = (list) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
/** 대진표에 남길 점수 = 한 사람 평균 연타 [a, b]. 소수 첫째 자리까지, 그걸로 똑같아 보이면 둘째 자리까지 */
function scoreOf({ sumA, sumB }, { a, b }) {
  const averages = [sumA / Math.max(1, a.members.length), sumB / Math.max(1, b.members.length)];
  const [x, y] = averages.map((n) => Number(n.toFixed(1)));
  return x === y ? averages.map((n) => Number(n.toFixed(2))) : [x, y];
}
const playersOf = (match) => [...match.a.members, ...match.b.members];

/**
 * io: {
 *   state()                       지금 상태
 *   tally()                       지금까지의 연타 기록 [[자리, 이름, 횟수, 당긴 시간ms], …]
 *   now()                         서버 시각
 *   online() → [자리]             접속 중인 사람
 *   nameOf(자리)
 *   publish(상태, {tally, shot, fresh}) → Promise   fresh면 지난 경기의 연타·중계를 지운다
 *   relay(문자열)                 줄 위치 중계
 *   settle() → Promise            밀린 소식을 모두 받을 때까지 기다림
 *   replay()                      모아 둔 연타를 feed로 다시 넣어 준다
 * }
 */
export function createTugHost(io) {
  const { state } = io;
  let referee = null; // {round, key, match}
  let closing = false;

  // ── 심판 ──
  /** 상태가 바뀌거나 이 화면이 진행을 맡게 됐을 때. 새로고침한 관리자 화면은 여기서 경기를 되살린다 */
  function refresh(active = true) {
    const s = state();
    if (!active || s.phase !== "match") { referee = null; return; }
    const key = `${s.round}:${playersOf(s.match)}`;
    if (referee?.key === key) return;
    referee = { key, round: s.round, match: createMatch({ a: s.match.a.members, b: s.match.b.members }) };
    io.replay();
  }

  function feed(idx, { r, n, t }) {
    if (referee?.round === r) referee.match.push(idx, { n, t });
  }

  const elapsed = () => io.now() - state().startAt;

  function tick() {
    const t = elapsed();
    if (!referee || closing || t < 0) return;
    const shot = referee.match.tick(t);
    io.relay(encodeTug(referee.round, shot));
    if (shot.winner) closeMatch();
  }

  /** 승부가 났다. 밀린 소식을 모두 받은 뒤 한 번 더 확인하고 끝낸다 */
  async function closeMatch() {
    const { round } = referee;
    closing = true;
    try {
      await io.settle();
      if (referee?.round !== round) return;
      const shot = referee.match.tick(elapsed());
      if (shot.winner) await publishResult(shot);
    } catch (e) {
      console.warn("마무리를 다시 시도합니다", e);
    } finally { closing = false; }
  }

  function publishResult(shot) {
    const s = state(), { match } = s;
    const taps = [...referee.match.taps()];
    const best = taps.reduce((top, p) => (p[1] > (top?.[1] ?? 0) ? p : top), null);
    const winner = match[shot.winner].team;
    const tally = new Map(io.tally().map((row) => [row[0], row]));
    for (const [idx, n] of taps) {
      const [, , before, ms] = tally.get(idx) ?? [idx, "", 0, 0];
      tally.set(idx, [idx, io.nameOf(idx), before + n, ms + Math.min(TUG_MS, Math.round(shot.t))]);
    }
    return io.publish({
      ...s, phase: "result",
      bracket: setResult(s.bracket, match.round, match.index, winner, shot.how, scoreOf(shot, match)),
      result: {
        winner: shot.winner, how: shot.how, pos: Math.round(shot.pos * 1000) / 1000, sumA: shot.sumA, sumB: shot.sumB, at: Math.round(io.now()),
        mvp: best && { idx: best[0], taps: best[1] },
      },
    }, { tally: [...tally.values()], shot: encodeTug(s.round, shot) });
  }

  // ── 단추 ──
  const notDuringMatch = () => { if (state().phase === "match") throw netError("already-racing"); };
  const toTeams = (teams) => io.publish({ ...TUG_LOBBY, phase: "teams", round: state().round, teams }, { tally: [], fresh: true });

  async function adminMakeTeams(count) {
    notDuringMatch();
    const people = io.online();
    if (people.length < 2) throw netError("no-players");
    await toTeams(makeTeams(people, count));
  }

  /** 팀을 손으로 고친다. 대회 중에는 사람만 옮길 수 있고(다음 경기부터 반영), 팀 수가 바뀌면 대진표를 다시 만든다 */
  async function adminSetTeams(teams) {
    const s = state();
    const all = teams.flatMap((t) => t.members);
    if (new Set(all).size !== all.length || teams.some((t) => t.members.length > TEAM_MAX)) throw netError("bad-teams");
    const sameTeams = teams.map((t) => t.id).sort().join() === s.teams.map((t) => t.id).sort().join();
    const started = s.phase === "match" || s.phase === "result" || s.phase === "ceremony";
    if (s.bracket.length && sameTeams) return io.publish({ ...s, teams });
    if (started) throw netError("already-started");
    await toTeams(teams);
  }

  async function adminOpenBracket(order = shuffled) {
    const s = state();
    if (s.phase !== "teams" && s.phase !== "bracket") throw netError("not-ready");
    const ids = s.teams.filter((t) => t.members.length).map((t) => t.id);
    if (ids.length < 2) throw netError("one-team");
    await io.publish({ ...s, phase: "bracket", bracket: makeBracket(order(ids)) }, { tally: [], fresh: true });
  }

  /** 다음 경기. 한 팀이 통째로 없으면 상대가 부전승하고 그다음 경기로. 남은 경기가 없으면 시상식 */
  async function adminStartMatch() {
    notDuringMatch();
    const s = state();
    if (s.phase !== "bracket" && s.phase !== "result") throw netError("not-ready");
    const here = new Set(io.online());
    if (!nextMatch(s.bracket)) throw netError("finished");
    if (!s.teams.some((team) => team.members.some((idx) => here.has(idx)))) throw netError("no-players");
    const side = (id) => ({ team: id, members: s.teams.find((team) => team.id === id).members.filter((idx) => here.has(idx)) });
    let { bracket } = s;
    for (let next; (next = nextMatch(bracket));) {
      const a = side(next.a), b = side(next.b);
      if (a.members.length && b.members.length) {
        await io.publish({
          ...s, phase: "match", bracket, round: s.round + 1, startAt: Math.round(io.now()) + START_LEAD_MS,
          match: { round: next.round, index: next.index, a, b }, result: null,
        }, { fresh: true });
        return;
      }
      bracket = setResult(bracket, next.round, next.index, a.members.length ? next.a : next.b, "bye");
    }
    await openCeremony({ ...s, bracket });
  }

  /** 기다리지 않고 지금 앞선 팀의 승리로. 아직 출발 전이면 경기를 취소한다 */
  async function adminFinishNow() {
    const s = state();
    if (s.phase !== "match") return;
    if (elapsed() < 0) return io.publish({ ...s, phase: "bracket", match: null, startAt: 0 }, { fresh: true });
    refresh();
    const now = referee.match.tick(elapsed());
    const { winner, how } = now.winner ? now : referee.match.tick(Infinity);
    await publishResult({ ...now, winner, how });
  }

  function openCeremony(s) {
    const stats = io.tally()
      .map(([idx, name, taps, ms]) => ({ idx, name, taps, perSec: ms ? Math.round((taps / ms) * 10000) / 10 : 0 }))
      .sort((p, q) => q.taps - p.taps);
    return io.publish({ ...s, phase: "ceremony", match: null, result: null, startAt: 0, ceremonyAt: Math.round(io.now()) + CEREMONY_LEAD_MS, stats });
  }
  async function adminCeremony() {
    notDuringMatch();
    if (!state().bracket.length) throw netError("not-ready");
    await openCeremony(state());
  }

  const lobbyState = () => ({ ...TUG_LOBBY, round: state().round });
  const adminLobby = () => io.publish(lobbyState(), { tally: [], fresh: true });

  /** 내보낼 사람을 뺀 상태. 고칠 것이 없으면 null */
  function without(idx) {
    const s = state();
    if (!s.teams.some((t) => t.members.includes(idx))) return null;
    const drop = (list) => list.filter((i) => i !== idx);
    const side = (x) => ({ ...x, members: drop(x.members) });
    return { ...s, teams: s.teams.map(side), match: s.match && { ...s.match, a: side(s.match.a), b: side(s.match.b) } };
  }

  return {
    refresh, feed, tick, without, lobbyState,
    actions: { adminMakeTeams, adminSetTeams, adminOpenBracket, adminStartMatch, adminFinishNow, adminCeremony, adminLobby },
  };
}
