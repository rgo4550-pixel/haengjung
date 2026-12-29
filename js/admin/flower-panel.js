// 관리자 화면의 무궁화 꽃이 피었습니다 칸: 모으기 → 경기 → 시상식. 술래의 지금 모습은 시각표(makeCalls)로 안다.
import { FLOWER_MS, GOAL_M, HURRY_MS, itAt, makeCalls } from "../games/flower-rules.js";
import { button, el, face, put, seconds, teamFace } from "../ui/kit.js";
import { podium } from "../ui/results.js";
import { createGathering, createPeople, createStage, createTrack, joinCard, leaders, lobbyRows } from "./kit.js";

const STEPS = ["모으기", "경기", "시상식"];
const CHANT = [..."무궁화꽃이피었습니다"];
const howFar = (p) => (Number.isFinite(p.finishMs) ? seconds(p.finishMs) : `${Math.max(0, Math.floor(p.x))}m`);

export const flowerStatus = ({ state, elapsed, snapshot }) => {
  if (state.phase === "racing") return elapsed < 0 ? "곧 시작" : `${snapshot?.finish.size ?? 0}명 도착`;
  return state.phase === "ceremony" ? "시상식" : "모으는 중";
};

export function createFlowerPanel({ net, dialog }) {
  const stage = createStage({ steps: STEPS, dialog });
  const gathering = createGathering({ stage, dialog });
  const stop = button("btn quiet danger", "지금 끝내기", () => dialog.ask("지금 경기를 끝낼까요?", "아직 도착하지 못한 사람은 지금까지 간 거리로 순위가 정해져요.", "끝내기", () => net.adminFinishNow()));
  stage.addMore(stop);

  // 술래가 지금 하는 일
  const tagger = el("div", "adm-tagger");
  const doing = el("strong");
  const chant = el("p");
  chant.setAttribute("aria-hidden", "true");
  const letters = CHANT.map((letter) => el("i", "", letter));
  chant.append(...letters);
  tagger.append(doing, chant);
  const track = createTrack({ goal: GOAL_M, cls: "flower", end: teamFace({ id: 0, color: "#ff9d2e" }) }); // 오른쪽 끝의 술래는 팀 얼굴의 호랑이

  // 끝난 뒤: 시상대와 얼음왕
  const stand = el("div", "adm-podium");
  const ice = el("div", "adm-ice");
  stage.body.append(tagger, track.node, stand, ice);
  const join = joinCard(dialog.showJoin);
  const people = createPeople({ dialog, kick: (idx) => net.adminKick(idx), clearAll: () => net.adminClearAll() });
  stage.side.append(join, people.node);

  let calls = null, seed = null, endKey = "";
  function drawTagger(state, elapsed) {
    if (state.seed !== seed) { seed = state.seed; calls = makeCalls(seed); }
    const it = itAt(calls, elapsed), over = elapsed >= FLOWER_MS;
    const looking = !over && elapsed >= 0 && (it.pose === "turn" || it.pose === "look");
    tagger.classList.toggle("look", looking);
    put(doing, over ? "시간 끝!" : elapsed < 0 ? "준비!" : looking ? "돌아봤다!" : "외치는 중");
    const lit = over || elapsed < 0 ? 0 : Math.ceil(it.said * CHANT.length);
    letters.forEach((letter, i) => letter.classList.toggle("on", i < lit));
  }
  function drawEnd(ranking) {
    stand.hidden = ice.hidden = !ranking?.length;
    const key = JSON.stringify(ranking ?? []);
    if (key === endKey) return;
    endKey = key;
    stand.replaceChildren();
    ice.replaceChildren();
    if (!ranking?.length) return;
    stand.append(podium(ranking.slice(0, 3).map((p) => ({ idx: p.idx, name: p.name, text: howFar(p) }))));
    const king = ranking.find((p) => !p.caught); // 한 번도 안 걸린 사람 중 가장 앞선 사람
    if (king) ice.append(face(king.idx), el("small", "", "얼음왕"), el("strong", "", king.name), el("span", "", "한 번도 안 걸렸어요"));
    else ice.append(el("small", "", "얼음왕"), el("span", "", "이번에는 없어요. 모두 한 번씩 걸렸어요"));
  }

  function update(room) {
    const { state, players, online, snapshot, ranking, elapsed, connected } = room;
    const racing = state.phase === "racing", lobby = state.phase === "lobby";
    const entrants = state.entrants ?? [];
    join.hidden = !lobby;
    tagger.hidden = track.node.hidden = stop.hidden = !racing;
    stop.disabled = !connected;
    drawEnd(state.phase === "ceremony" ? ranking : null);
    stage.main.classList.toggle("ended", !stand.hidden);
    if (lobby) {
      const say = gathering.update({ ...room, least: 1, start: { text: "시작", hint: `${online.size}명이 함께 해요`, action: () => net.adminStart() } });
      stage.stats([["모인 사람", online.size, "명"]]);
      stage.show({ step: 0, text: room.gather.called ? "모이는 중이에요" : room.gather.title, say });
      people.update({ heading: `참가자 ${players.length}명`, rows: lobbyRows(players, online), tags: true });
      return;
    }
    gathering.hide();
    if (racing) {
      const left = Math.ceil(Math.max(0, FLOWER_MS - Math.max(0, elapsed)) / 1000);
      const hits = snapshot?.caught ? entrants.reduce((sum, idx) => sum + snapshot.caught[idx], 0) : 0;
      stage.stats(elapsed < 0 ? [["출발까지", Math.ceil(-elapsed / 1000), "초"]] : [
        ["남은 시간", `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`, "", left * 1000 <= HURRY_MS],
        ["도착", snapshot?.finish.size ?? 0, `/ ${entrants.length}`],
        ["걸린 횟수", hits, "번"],
      ]);
      stage.show({ step: 1, text: "", live: true, wait: "모두 도착하거나 시간이 끝나면 시상식이 저절로 열려요" });
      drawTagger(state, elapsed);
      track.update({ entrants, players, snapshot });
      people.update({ heading: "지금 순위", rows: elapsed < 0 ? [] : leaders(room, seconds), none: "출발하면 앞선 열 명이 나와요" });
    } else {
      stage.stats([]);
      stage.go.set({ key: "ceremony", text: "다시 하기", hint: "결과 화면을 닫고 대기실로 가요", action: () => net.adminLobby(), enabled: connected });
      stage.show({ step: 2, text: "시상식이 나오고 있어요", say: "다른 게임을 하려면 위에서 고르세요." });
      people.update({ heading: "최종 순위", rows: ranking ? ranking.map((p, i) => ({ idx: p.idx, name: p.name, no: i + 1, text: `${howFar(p)}${p.caught ? `, ${p.caught}번 걸림` : ""}` })) : leaders(room, seconds) });
    }
  }
  return { node: stage.node, update };
}
