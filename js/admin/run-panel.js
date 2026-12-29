// 관리자 화면의 달리기왕 칸: 모으기 → 달리기 → 시상식.
import { TRACK_M } from "../config.js";
import { button, el, seconds } from "../ui/kit.js";
import { podium } from "../ui/results.js";
import { createGathering, createPeople, createStage, createTrack, joinCard, leaders, lobbyRows } from "./kit.js";

const STEPS = ["모으기", "달리기", "시상식"];

export const runStatus = ({ state, elapsed, snapshot }) => {
  if (state.phase === "racing") return elapsed < 0 ? "곧 출발" : `${snapshot?.finish.size ?? 0}명 도착`;
  return state.phase === "ceremony" ? "시상식" : "모으는 중";
};

export function createRunPanel({ net, dialog }) {
  const stage = createStage({ steps: STEPS, dialog });
  const gathering = createGathering({ stage, dialog });
  const stop = button("btn quiet danger", "지금 끝내기", () => dialog.ask("지금 경기를 끝낼까요?", "아직 달리는 사람은 지금 위치 순서대로 순위가 정해져요.", "끝내기", () => net.adminFinishNow()));
  stage.addMore(stop);
  const track = createTrack({ goal: TRACK_M, cls: "run" });
  const stand = el("div", "adm-podium"); // 끝나면 1·2·3등 시상대
  stage.body.append(track.node, stand);
  const join = joinCard(dialog.showJoin);
  const people = createPeople({ dialog, kick: (idx) => net.adminKick(idx), clearAll: () => net.adminClearAll() });
  stage.side.append(join, people.node);
  let standKey = "";

  function drawStand(ranking) {
    const top = (ranking ?? []).slice(0, 3).map((p) => ({ idx: p.idx, name: p.name, text: seconds(p.finishMs) }));
    stand.hidden = !top.length;
    const key = JSON.stringify(top);
    if (key === standKey) return;
    standKey = key;
    stand.replaceChildren(...(top.length ? [podium(top)] : []));
  }

  function update(room) {
    const { state, players, online, snapshot, ranking, elapsed, connected } = room;
    const racing = state.phase === "racing", lobby = state.phase === "lobby";
    const entrants = state.entrants ?? [];
    join.hidden = !lobby;
    track.node.hidden = stop.hidden = !racing;
    stop.disabled = !connected;
    drawStand(state.phase === "ceremony" ? ranking : null);
    if (lobby) {
      const say = gathering.update({ ...room, least: 1, start: { text: "시작", hint: `${online.size}명이 함께 달려요`, action: () => net.adminStart() } });
      stage.stats([["모인 사람", online.size, "명"]]);
      stage.show({ step: 0, text: room.gather.called ? "모이는 중이에요" : room.gather.title, say });
      people.update({ heading: `참가자 ${players.length}명`, rows: lobbyRows(players, online), tags: true });
      return;
    }
    gathering.hide();
    if (racing) {
      const done = snapshot?.finish.size ?? 0;
      stage.stats(elapsed < 0 ? [["출발까지", Math.ceil(-elapsed / 1000), "초"]] : [["달린 시간", (elapsed / 1000).toFixed(1), "초"], ["도착", done, `/ ${entrants.length}`]]);
      stage.show({ step: 1, text: elapsed < 0 ? "곧 출발해요" : "달리는 중", live: true, wait: "모두 들어오면 시상식이 저절로 열려요" });
      track.update({ entrants, players, snapshot });
      people.update({ heading: "지금 순위", rows: elapsed < 0 ? [] : leaders(room, seconds), none: "출발하면 앞선 열 명이 나와요" });
    } else {
      stage.stats([]);
      stage.go.set({ key: "ceremony", text: "다시 하기", hint: "결과 화면을 닫고 대기실로 가요", action: () => net.adminLobby(), enabled: connected });
      stage.show({ step: 2, text: "시상식이 나오고 있어요", say: "다른 게임을 하려면 위에서 고르세요." });
      people.update({ heading: "최종 순위", rows: ranking ? ranking.map((p, i) => ({ idx: p.idx, name: p.name, no: i + 1, text: seconds(p.finishMs) })) : leaders(room, seconds) });
    }
  }
  return { node: stage.node, update };
}
