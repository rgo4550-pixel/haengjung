// 관리자 화면의 달리기왕 칸: 모으기 → 달리기 → 시상식.
import { MAX_PLAYERS } from "../config.js";
import { button, el, put, seconds } from "../ui/kit.js";
import { podium } from "../ui/results.js";
import { createMainButton, createPeople, joinCard, lobbyRows } from "./kit.js";

export const runStatus = ({ state, elapsed, snapshot }) => {
  if (state.phase === "racing") return elapsed < 0 ? "곧 출발" : `달리는 중, ${snapshot?.finish.size ?? 0}명 도착`;
  return state.phase === "ceremony" ? "시상식" : "모으는 중";
};

export function createRunPanel({ net, dialog }) {
  const node = el("div", "adm-panel");
  const main = el("section", "adm-box adm-main");
  const phase = el("h2", "adm-phase");
  phase.setAttribute("aria-live", "polite");
  const big = el("p", "adm-big");
  const bigValue = el("span", "", "0"), bigUnit = el("small", "", "명");
  big.append(bigValue, bigUnit);
  const note = el("p", "adm-note");
  const bar = el("div", "adm-bar");
  const fill = el("i");
  bar.append(fill);
  const go = createMainButton(dialog.run);
  const stop = button("text-btn danger", "지금 끝내기", () => dialog.ask("지금 경기를 끝낼까요?", "아직 달리는 사람은 지금 위치 순서대로 순위가 정해져요.", "끝내기", () => net.adminFinishNow()));
  main.append(phase, big, bar, note, go.node, stop);
  const join = joinCard();
  const people = createPeople({ dialog, kick: (idx) => net.adminKick(idx), clearAll: () => net.adminClearAll() });
  const stand = el("div", "adm-podium"); // 끝나면 1·2·3등 시상대
  let standKey = "";
  node.append(main, join, stand, people.node);

  function drawStand(ranking) {
    stand.hidden = !ranking?.length;
    const top = (ranking ?? []).slice(0, 3).map((p) => ({ idx: p.idx, name: p.name, text: seconds(p.finishMs) }));
    const key = JSON.stringify(top);
    if (key === standKey) return;
    standKey = key;
    stand.replaceChildren(...(top.length ? [podium(top)] : []));
  }

  function update({ state, players, online, snapshot, ranking, elapsed, connected }) {
    const racing = state.phase === "racing", lobby = state.phase === "lobby";
    const entrants = state.entrants?.length ?? 0;
    join.hidden = !lobby;
    bar.hidden = stop.hidden = !racing;
    go.node.hidden = racing;
    if (lobby) {
      put(phase, "모인 사람");
      put(bigValue, String(online.size));
      put(bigUnit, "명");
      const gone = players.length - online.size;
      put(note, !online.size ? "한 명 이상 들어오면 시작할 수 있어요." : gone ? `연결이 끊긴 ${gone}명은 이번 판에서 빠져요.` : `최대 ${MAX_PLAYERS}명까지 들어올 수 있어요.`);
      go.set({ key: "lobby", text: "시작", action: () => net.adminStart(), enabled: online.size > 0 && connected });
    } else if (racing) {
      const done = snapshot?.finish.size ?? 0;
      put(phase, elapsed < 0 ? "곧 출발해요" : "달리는 중");
      put(bigValue, elapsed < 0 ? String(Math.ceil(-elapsed / 1000)) : (elapsed / 1000).toFixed(1));
      put(bigUnit, "초");
      put(note, `${entrants}명 중 ${done}명이 들어왔어요. 꼴찌까지 들어오면 시상식이 저절로 열려요.`);
      fill.style.transform = `scaleX(${entrants ? done / entrants : 0})`;
    } else {
      put(phase, "경기가 끝났어요");
      put(bigValue, String(ranking?.length || entrants));
      put(bigUnit, "명 완주");
      put(note, "참가자 화면에서 시상식과 순위표가 나오고 있어요. 다 보고 나면 누르세요.");
      go.set({ key: "ceremony", text: "다시 하기", action: () => net.adminLobby(), enabled: connected });
    }
    drawStand(state.phase === "ceremony" ? ranking : null);
    people.update({
      heading: lobby ? `참가자 ${players.length}명` : racing ? "지금 순위" : "최종 순위",
      rows: lobby ? lobbyRows(players, online) : state.phase === "ceremony" && ranking
        ? ranking.map((p, i) => ({ idx: p.idx, name: p.name, no: i + 1, text: seconds(p.finishMs) }))
        : leaders({ state, players, online, snapshot }),
      canClear: lobby && players.length > 0,
    });
  }
  return { node, update };
}

/** 경기 중 앞선 열 명 */
function leaders({ state, players, online, snapshot }) {
  const names = new Map(players.map((p) => [p.idx, p.name]));
  const x = snapshot?.x, finish = snapshot?.finish;
  const time = (idx) => finish?.get(idx) ?? Infinity;
  return [...(state.entrants ?? [])]
    .sort((a, b) => (time(a) === time(b) ? (x ? x[b] - x[a] : a - b) : time(a) - time(b)))
    .slice(0, 10)
    .map((idx, i) => ({ idx, name: names.get(idx) ?? "나간 선수", no: i + 1, off: !online.has(idx), text: finish?.has(idx) ? seconds(finish.get(idx)) : x ? `${Math.max(0, Math.floor(x[idx]))}m` : "" }));
}
