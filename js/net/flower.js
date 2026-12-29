// 무궁화 꽃이 피었습니다의 통신. 자리·접속은 firebase.js, 관리자 공통은 firebase-admin.js, 진행표는 flower-host.js.
//  /rooms/flower/state  {phase, round, startAt, seed, entrants:",0,3,", ceremonyAt, ranking:JSON문자열}
//  /rooms/flower/snap   전원 모습 문자열
//  /rooms/flower/prog   {r:판, x, v, t, a:걸린 횟수, f:도착 기록}
import { PROGRESS_HZ, START_LEAD_MS } from "../config.js";
import { FLOWER_MS } from "../games/flower-rules.js";
import { netError, sleep, within } from "./util.js";
import { createRoom } from "./firebase.js";
import { createAdmin, listOf } from "./firebase-admin.js";
import { FLOWER_LOBBY, createFlowerSheet, decodeFlower, encodeFlower } from "./flower-host.js";

const BASE = "rooms/flower";
const CEREMONY_LEAD_MS = 1500;
const RELAY_MS = 390; // 살금살금 걷는 게임이라 초당 두세 번이면 충분하다. 데이터가 절반으로 준다

export function createFlowerNet(link, events, storage) {
  const { emit, on } = events;
  let state = FLOWER_LOBBY;
  emit("state", state);

  const room = createRoom(link, events, storage, {
    base: BASE,
    claimKey: "hj-claim-flower",
    holds: (idx) => state.phase !== "lobby" && state.entrants.includes(idx),
    onState(v) {
      state = v ? {
        phase: v.phase, round: v.round || 0, startAt: v.startAt || 0, seed: v.seed || 0, ceremonyAt: v.ceremonyAt || 0,
        entrants: (v.entrants || "").split(",").filter(Boolean).map(Number),
      } : FLOWER_LOBBY;
      room.emitRoster();
      if (state.phase === "ceremony") emit("ranking", JSON.parse(v.ranking || "[]").map(([idx, name, f, x, caught]) => ({ idx, name, finishMs: f < 0 ? null : f, x, caught })));
      else events.forget("ranking");
      emit("state", state);
    },
    onSnap(text) {
      if (text) emit("snapshot", decodeFlower(text));
      else events.forget("snapshot");
    },
  });

  // ── 내 모습 보내기 ──
  let lastSent = 0, waiting = 0, finalRound = null;
  const playing = (round) => room.me && state.phase === "racing" && state.round === round && state.entrants.includes(room.me.idx);
  const report = ({ x, v, t, caught, finishMs }) => link.write(`${BASE}/prog/${room.me.pid}`, {
    r: state.round, x: Math.round(x * 1000) / 1000, v: Math.round(v * 100) / 100, t: Math.round(t), a: caught, ...(finishMs != null && { f: Math.round(finishMs) }),
  });
  /** 도착했거나 시간이 끝난 마지막 모습은 꼭 전한다 */
  async function deliverFinal(round, last) {
    while (playing(round)) {
      try { return await report(last); } catch { await sleep(500); }
    }
  }
  function sendProgress(p) {
    const { round } = state;
    if (!playing(round) || finalRound === round) return;
    if (p.finishMs != null || p.t >= FLOWER_MS) {
      finalRound = round;
      deliverFinal(round, { ...p, t: Math.min(p.t, FLOWER_MS) });
      return;
    }
    const now = Date.now();
    if (!link.connected || p.t <= 0 || waiting >= 2 || now - lastSent < 1000 / PROGRESS_HZ) return;
    lastSent = now;
    waiting++;
    report(p).catch(() => {}).finally(() => { waiting--; });
  }

  const admin = createAdmin(room, events, (desk) => createReferee(desk, events, () => state));
  return { on, serverNow: link.serverNow, join: room.join, resume: room.resume, leave: room.leave, sendProgress, ...admin };
}

function createReferee(desk, events, state) {
  const { room, lead, update, catchUp } = desk;
  const { serverNow } = room.link;
  const elapsed = () => serverNow() - state().startAt;
  let sheet = null, closing = false, relayedAt = 0, relayed = "";

  function refresh() {
    const s = state();
    if (!desk.leader || s.phase !== "racing") { sheet = null; return; }
    if (sheet?.round === s.round) return;
    sheet = createFlowerSheet(s);
    const shot = events.last("snapshot");
    if (shot?.round === s.round) sheet.resumeFrom(shot);
    desk.replay();
  }
  function feed(idx, p) {
    if (sheet && p.r === sheet.round) sheet.push(idx, { x: p.x, t: p.t, caught: p.a ?? 0, finishMs: p.f ?? null });
  }
  function tick() {
    const t = elapsed();
    if (!sheet || closing || t < 0) return;
    const { snapshot, done } = sheet.tick(t);
    const text = encodeFlower(snapshot), body = text.slice(7); // 앞 일곱 글자는 판과 시각
    // 모두 멈춰 있으면 바뀐 것이 없으니 쉰다. 그래도 2초에 한 번은 보낸다
    if (t - relayedAt >= (body === relayed ? 2000 : RELAY_MS) || t < relayedAt) { relayedAt = t; relayed = body; desk.relay(text); }
    if (done) close();
  }
  /** 밀린 소식을 모두 받은 뒤 한 번 더 확인하고 끝낸다 */
  async function close() {
    const { round } = sheet;
    closing = true;
    try {
      await catchUp();
      if (sheet?.round === round && sheet.tick(elapsed()).done) await publish();
    } catch (e) { console.warn("마무리를 다시 시도합니다", e); } finally { closing = false; }
  }
  function publish() {
    const ranking = sheet.ranking((idx) => room.slots.get(idx)?.n ?? "?");
    return update({
      "state/phase": "ceremony",
      "state/ceremonyAt": serverNow() + CEREMONY_LEAD_MS,
      "state/ranking": JSON.stringify(ranking.map((r) => [r.idx, r.name, r.finishMs ?? -1, Math.round(r.x * 10) / 10, r.caught])),
      snap: encodeFlower(sheet.tick(elapsed()).snapshot),
    });
  }

  async function adminStart() {
    await lead();
    if (state().phase === "racing") throw netError("already-racing");
    const entrants = desk.onlineSeats();
    if (!entrants.length) throw netError("no-players");
    await update({
      state: { phase: "racing", round: state().round + 1, startAt: serverNow() + START_LEAD_MS, seed: Math.floor(Math.random() * 1e9), entrants: listOf(entrants) },
      prog: null, snap: null,
    });
  }
  async function adminFinishNow() {
    await lead();
    if (state().phase !== "racing") return;
    if (elapsed() < 0) return adminLobby();
    await within((async () => { while (!sheet) await sleep(50); })());
    await publish();
  }
  async function adminLobby() {
    await lead();
    await update({ state: { phase: "lobby", round: state().round }, prog: null, snap: null });
    desk.tidy().catch(() => {});
  }
  return {
    refresh, feed, tick,
    canTidy: () => state().phase !== "racing",
    kickPatch(idx) {
      sheet?.remove(idx);
      return state().phase === "racing" ? { "state/entrants": listOf(state().entrants.filter((i) => i !== idx)) } : {};
    },
    clearedState: () => ({ phase: "lobby", round: state().round + 1 }),
    actions: { adminStart, adminFinishNow, adminLobby },
  };
}
