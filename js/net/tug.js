// 줄다리기의 통신. 자리·접속은 firebase.js, 관리자 공통은 firebase-admin.js, 대회 진행은 tug-host.js.
//  /rooms/tug/state  tug-codec.js의 모양. 언제나 통째로 한 번에 바꾼다
//  /rooms/tug/snap   "판|시각|줄위치|a합|b합|선수별 힘" (tug-rules.js의 encodeTug)
//  /rooms/tug/prog   {r:판, t:출발 뒤 ms, n:누른 횟수}
//  /rooms/tug/memo   대회 연타 기록(시상식 전까지 관리자만 본다)
import { PROGRESS_HZ } from "../config.js";
import { TUG_MS, decodeTug } from "../games/tug-rules.js";
import { netError, sleep, isDenied } from "./util.js";
import { createRoom } from "./firebase.js";
import { createAdmin } from "./firebase-admin.js";
import { createTugHost } from "./tug-host.js";
import { TUG_LOBBY, packTug, unpackTug } from "./tug-codec.js";

export function createTugNet(link, events, storage) {
  const { emit, on } = events;
  let state = TUG_LOBBY;
  let version = 0;
  emit("state", state);

  const room = createRoom(link, events, storage, {
    base: "rooms/tug",
    claimKey: "hj-claim-tug",
    holds: (idx) => state.phase !== "lobby" && state.teams.some((t) => t.members.includes(idx)),
    onState(v) {
      state = unpackTug(v);
      version = v?.v || 0;
      room.emitRoster();
      emit("state", state);
    },
    onSnap(text) {
      if (text) emit("snapshot", decodeTug(text));
      else events.forget("snapshot");
    },
  });

  // ── 내 연타 보내기 ──
  let lastSent = 0;
  let waiting = 0;
  let finalRound = null; // 마지막 값을 보낸 판
  const playing = (round) => room.me && state.phase === "match" && state.round === round
    && (state.match.a.members.includes(room.me.idx) || state.match.b.members.includes(room.me.idx));
  const report = (n, t) => link.write("rooms/tug/prog/" + room.me.pid, { r: state.round, t: Math.round(t), n });

  async function deliverFinal(round, n) {
    while (playing(round)) {
      try { return await report(n, TUG_MS); } catch { await sleep(300); }
    }
  }

  function sendTaps({ n, t }) {
    if (!playing(state.round) || finalRound === state.round) return;
    if (t >= TUG_MS) {
      finalRound = state.round;
      deliverFinal(state.round, n);
      return;
    }
    const now = Date.now();
    if (!link.connected || t <= 0 || waiting >= 2 || now - lastSent < 1000 / PROGRESS_HZ) return;
    lastSent = now;
    waiting++;
    report(n, t).catch(() => {}).finally(() => { waiting--; });
  }

  // ── 관리자 ──
  const admin = createAdmin(room, events, (desk) => {
    async function publish(next, { tally, shot, fresh } = {}) {
      const patch = { state: packTug(next, version + 1) };
      if (tally) patch.memo = JSON.stringify(tally);
      if (fresh) patch.prog = patch.snap = null;
      if (shot) patch.snap = shot;
      try {
        await desk.update(patch);
      } catch (e) { throw isDenied(e) ? netError("stale", e) : e; } // 다른 관리자 화면이 먼저 바꿈
    }
    const host = createTugHost({
      state: () => state,
      tally: () => JSON.parse(desk.memo || "[]"),
      now: link.serverNow,
      online: desk.onlineSeats,
      nameOf: (idx) => room.slots.get(idx)?.n ?? "?",
      publish,
      relay: desk.relay,
      settle: desk.catchUp,
      replay: desk.replay,
    });
    const actions = {};
    for (const [name, run] of Object.entries(host.actions)) {
      actions[name] = async (...args) => { await desk.lead(); return run(...args); };
    }
    return {
      refresh: () => host.refresh(desk.leader),
      feed: host.feed,
      tick: host.tick,
      canTidy: () => state.phase === "lobby",
      kickPatch(idx) {
        const next = host.without(idx);
        return next ? { state: packTug(next, version + 1) } : {};
      },
      clearedState: () => packTug({ ...TUG_LOBBY, round: state.round + 1 }, version + 1),
      actions: {
        ...actions,
        async adminLobby() { await actions.adminLobby(); desk.tidy().catch(() => {}); },
        adminOpenBracket: () => actions.adminOpenBracket(), // 단추의 click 이벤트가 인자로 들어오지 않게
      },
    };
  });

  return { on, serverNow: link.serverNow, join: room.join, resume: room.resume, leave: room.leave, sendTaps, ...admin };
}
