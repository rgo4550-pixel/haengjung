// 달리기왕의 통신. 자리·접속은 firebase.js, 관리자 공통은 firebase-admin.js, 진행표는 aggregator.js.
//  /game/state  {phase, round, startAt, entrants:",0,3,7,", ceremonyAt, ranking:JSON문자열}
//  /game/snap   전원 위치 문자열(codec.js)
//  /game/prog   {r:판, x, v, t, f:완주 기록}
import { MAX_PLAYERS, PROGRESS_HZ, START_LEAD_MS, TRACK_M } from "../config.js";
import { netError, sleep, within } from "./util.js";
import { encodeSnapshot, decodeSnapshot } from "./codec.js";
import { createAggregator } from "./aggregator.js";
import { createRoom } from "./firebase.js";
import { createAdmin, listOf } from "./firebase-admin.js";

const CEREMONY_LEAD_MS = 1500; // 모든 휴대폰이 같은 순간에 시상식을 시작하도록 잠깐 뒤로 잡는다
const LOBBY = { phase: "lobby", round: 0, startAt: 0, entrants: [], ceremonyAt: 0 };

export function createRunNet(link, events, storage) {
  const { emit, on } = events;
  let state = LOBBY;
  emit("state", state);

  const room = createRoom(link, events, storage, {
    base: "game",
    claimKey: "hj-claim",
    holds: (idx) => state.phase !== "lobby" && state.entrants.includes(idx),
    onState(v) {
      state = v
        ? {
            phase: v.phase, round: v.round, startAt: v.startAt || 0, ceremonyAt: v.ceremonyAt || 0,
            entrants: (v.entrants || "").split(",").filter(Boolean).map(Number),
          }
        : LOBBY;
      room.emitRoster();
      if (state.phase === "ceremony") emit("ranking", JSON.parse(v.ranking || "[]").map(([idx, name, finishMs]) => ({ idx, name, finishMs })));
      else events.forget("ranking");
      emit("state", state);
    },
    onSnap(text) {
      if (text) emit("snapshot", decodeSnapshot(text, TRACK_M));
      else events.forget("snapshot");
    },
  });

  // ── 내 위치 보내기 ──
  let lastSent = 0;
  let waiting = 0; // 아직 확인받지 못한 전송 수
  let finishRound = null; // 완주 기록을 보내는 중이거나 보낸 판

  async function deliverFinish(round, finishMs) {
    const f = Math.round(finishMs);
    while (room.me && state.phase === "racing" && state.round === round) {
      try {
        await link.write("game/prog/" + room.me.pid, { r: round, x: TRACK_M, v: 0, t: f, f });
        return;
      } catch { await sleep(700); }
    }
  }

  function sendProgress({ x, v, t, finishMs }) {
    if (!room.me || state.phase !== "racing" || !state.entrants.includes(room.me.idx)) return;
    if (finishMs != null) {
      if (finishRound === state.round) return;
      finishRound = state.round;
      deliverFinish(state.round, finishMs);
      return;
    }
    const now = Date.now();
    if (!link.connected || t <= 0 || waiting >= 2 || now - lastSent < 1000 / PROGRESS_HZ) return;
    lastSent = now;
    waiting++;
    const r2 = (n) => Math.round(n * 100) / 100;
    link.write("game/prog/" + room.me.pid, { r: state.round, x: r2(x), v: r2(v), t: Math.round(t) })
      .catch(() => {}) // 막 끝난 판에 보낸 것 등. 다음 위치가 곧 다시 간다
      .finally(() => { waiting--; });
  }

  const admin = createAdmin(room, events, (desk) => createRunReferee(desk, events, () => state));
  return { on, serverNow: link.serverNow, join: room.join, resume: room.resume, leave: room.leave, sendProgress, ...admin };
}

/** 달리기 심판: 전원 위치를 모아 중계하고, 모두 들어오면 순위를 확정한다 */
function createRunReferee(desk, events, state) {
  const { room, lead, update, catchUp } = desk;
  const { serverNow } = room.link;
  const elapsed = () => serverNow() - state().startAt;
  const lobbyState = (round) => ({ phase: "lobby", round });
  let agg = null;
  let closing = false;

  function refresh() {
    const s = state();
    if (!desk.leader || s.phase !== "racing") { agg = null; return; }
    if (agg?.round === s.round) return;
    agg = createAggregator(s);
    const shot = events.last("snapshot");
    if (shot?.round === s.round) agg.resumeFrom(shot);
    desk.replay();
  }

  function feed(idx, p) {
    if (agg && p.r === agg.round) agg.push(idx, { x: p.x, v: p.v, t: p.t, finishMs: p.f ?? null });
  }

  function tick() {
    const t = elapsed();
    if (!agg || closing || t < 0) return;
    const { snapshot, done } = agg.tick(t, Date.now());
    desk.relay(encodeSnapshot(snapshot));
    if (done) closeRace();
  }

  /** 전원 완주. 서버에 다녀와서(밀린 소식을 모두 받은 뒤) 한 번 더 확인하고 끝낸다 */
  async function closeRace() {
    const { round } = agg;
    closing = true;
    try {
      await catchUp();
      if (agg?.round === round && agg.tick(elapsed(), Date.now()).done) await publishRanking();
    } catch (e) {
      console.warn("마무리를 다시 시도합니다", e);
    } finally { closing = false; }
  }

  function publishRanking() {
    const ranking = agg.ranking((idx) => room.slots.get(idx)?.n ?? "?");
    const x = new Float32Array(MAX_PLAYERS).fill(-1);
    const finish = new Map(ranking.map((r) => [r.idx, r.finishMs]));
    for (const idx of finish.keys()) x[idx] = 0;
    return update({
      "state/phase": "ceremony",
      "state/ceremonyAt": serverNow() + CEREMONY_LEAD_MS,
      "state/ranking": JSON.stringify(ranking.map((r) => [r.idx, r.name, r.finishMs])),
      snap: encodeSnapshot({ round: agg.round, t: elapsed(), x, finish }),
    });
  }

  async function adminStart() {
    await lead();
    if (state().phase === "racing") throw netError("already-racing");
    const entrants = desk.onlineSeats();
    if (!entrants.length) throw netError("no-players");
    await update({
      state: { phase: "racing", round: state().round + 1, startAt: serverNow() + START_LEAD_MS, entrants: listOf(entrants) },
      prog: null,
      snap: null,
    });
  }

  /** 기다리지 않고 지금 순위로 마무리. 아직 달리는 사람은 예상 기록으로 */
  async function adminFinishNow() {
    await lead();
    if (state().phase !== "racing") return;
    if (elapsed() < 0) return adminLobby();
    await within((async () => { while (!agg) await sleep(50); })());
    await publishRanking();
  }

  async function adminLobby() {
    await lead();
    await update({ state: lobbyState(state().round), prog: null, snap: null });
    desk.tidy().catch(() => {});
  }

  return {
    refresh, feed, tick,
    canTidy: () => state().phase !== "racing",
    kickPatch(idx) {
      agg?.remove(idx);
      return state().phase === "racing" ? { "state/entrants": listOf(state().entrants.filter((i) => i !== idx)) } : {};
    },
    clearedState: () => lobbyState(state().round + 1),
    actions: { adminStart, adminFinishNow, adminLobby },
  };
}
