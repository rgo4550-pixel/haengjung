// 관리자 화면의 줄다리기왕 칸: 모으기 → 팀 나누기 → 대진표 → 경기 → 시상식. 큰 단추가 언제나 '다음에 할 일'이다.
import { TUG_MS, defaultTeamCount, nextMatch, standings, teamCountRange } from "../games/tug-rules.js";
import { matchCards } from "../ui/results.js";
import { bracketBoard, matchName } from "../ui/bracket.js";
import { button, el, medal, put, teamFace } from "../ui/kit.js";
import { createGathering, createPeople, createStage, joinCard, lobbyRows } from "./kit.js";
import { createTeamEditor } from "./team-editor.js";

const STEPS = ["모으기", "팀 나누기", "대진표", "경기", "시상식"];
const STEP_OF = { lobby: 0, teams: 1, bracket: 2, match: 3, result: 3, ceremony: 4 };

const teamById = (teams, id) => teams.find((team) => team.id === id);
const pairText = (teams, m) => `${teamById(teams, m.a)?.name} 대 ${teamById(teams, m.b)?.name}`;

export const tugStatus = ({ state, elapsed }) => {
  const { phase, bracket, teams } = state;
  if (phase === "teams") return `${teams.length}팀 확인 중`;
  if (phase === "bracket") return "대진표";
  if (phase === "match") return elapsed < 0 ? "곧 시작" : `${matchName(bracket, state.match)} 중`;
  if (phase === "result") return "경기 결과";
  return phase === "ceremony" ? "시상식" : "모으는 중";
};

export function createTugPanel({ net, dialog }) {
  const stage = createStage({ steps: STEPS, dialog });
  stage.node.classList.add("tug-panel");
  const gathering = createGathering({ stage, dialog });
  const versus = el("div", "adm-versus");
  const places = el("ol", "adm-places"); // 끝나면 1·2·3등 팀

  // 팀 수 고르기
  const counter = el("div", "counter");
  const fewer = button("", "−", () => choose(-1)), more = button("", "+", () => choose(1));
  fewer.setAttribute("aria-label", "팀 줄이기");
  more.setAttribute("aria-label", "팀 늘리기");
  const countText = el("b"), countNote = el("small");
  const countWords = el("p");
  countWords.append(countText, countNote);
  counter.append(fewer, countWords, more);
  let wanted = null; // 관리자가 고른 팀 수. 고르기 전에는 인원에 맞춰 저절로
  let people = 0;
  const teamCount = () => {
    const { min, max } = teamCountRange(people);
    return Math.min(max, Math.max(min, wanted ?? defaultTeamCount(people)));
  };
  function choose(step) {
    const { min, max } = teamCountRange(people);
    wanted = Math.min(max, Math.max(min, teamCount() + step));
    drawCounter();
  }
  function drawCounter() {
    const n = teamCount(), { min, max } = teamCountRange(people);
    const low = Math.floor(people / n), high = Math.ceil(people / n);
    put(countText, `${n}팀`);
    put(countNote, people < 2 ? "두 명부터 나눌 수 있어요" : `한 팀에 ${low === high ? low : `${low}~${high}`}명`);
    fewer.disabled = n <= min;
    more.disabled = n >= max;
  }

  const shuffle = button("btn quiet", "다시 섞기", () => dialog.ask("팀을 다시 섞을까요?", "지금 팀과 손으로 옮긴 내용이 사라지고, 새 팀이 모두에게 바로 보여요.", "다시 섞기", () => net.adminMakeTeams(teamCount())));
  const redraw = button("btn quiet", "대진표 다시 뽑기", () => dialog.run(() => net.adminOpenBracket()));
  const finish = button("btn quiet danger", "지금 끝내기", () => dialog.ask("지금 경기를 끝낼까요?", "지금 앞서 있는 팀이 이겨요.", "끝내기", () => net.adminFinishNow()));
  const quit = button("text-btn danger", "대회 그만두고 처음으로", () => dialog.ask("대회를 그만둘까요?", "팀과 대진표, 지금까지의 결과가 모두 사라져요.", "그만두기", () => net.adminLobby()));
  counter.append(shuffle); // 팀 수를 바꾸면 바로 옆에서 다시 섞는다
  stage.body.append(versus, places, counter);
  stage.addMore(redraw, finish);
  stage.addApart(quit);

  const join = joinCard(dialog.showJoin);
  const list = createPeople({ dialog, kick: (idx) => net.adminKick(idx), clearAll: () => net.adminClearAll() });

  const teamBox = el("details", "adm-box adm-teams");
  const teamTitle = el("summary", "", "팀");
  const editor = createTeamEditor({ dialog, save: (teams) => net.adminSetTeams(teams), kick: (idx) => net.adminKick(idx) });
  teamBox.append(teamTitle, editor.node);

  const bracketBox = el("section", "adm-box adm-bracket");
  bracketBox.append(el("h3", "", "대진표"));
  stage.side.append(bracketBox, teamBox, join, list.node);
  let board = null, boardKey = "", scores = null;

  function drawBoard({ teams, bracket, phase: now }) {
    bracketBox.hidden = !bracket.length;
    const key = JSON.stringify([teams.map((team) => team.id), bracket, now === "match", now === "ceremony"]);
    if (key === boardKey) return;
    boardKey = key;
    board?.stop();
    board?.node.remove();
    board = null;
    if (!bracket.length) return;
    board = bracketBoard({ teams, bracket, next: nextMatch(bracket), playing: now === "match" });
    board.node.style.height = `${bracket[0].flatMap((m) => [m.a, m.b]).filter((id) => id !== "bye").length * 50 + 60}px`;
    bracketBox.append(board.node);
    board.start();
    scores?.remove();
    scores = now === "ceremony" ? matchCards({ teams, bracket }) : null; // 끝나면 경기마다 점수도
    if (scores) bracketBox.append(scores);
  }

  /** 청팀 대 홍팀. 경기 중에는 평균 연타와 줄 위치도 */
  let versusKey = "", live = null;
  function drawVersus(teams, pair, winner = null) {
    versus.hidden = !pair;
    const key = JSON.stringify([pair && [pair.a, pair.b], winner]);
    if (key === versusKey) return;
    versusKey = key;
    versus.replaceChildren();
    if (!pair) return;
    live = {};
    for (const side of ["a", "b"]) {
      const team = teamById(teams, pair[side]);
      const half = el("div", `adm-half ${side}${winner === side ? " won" : winner ? " beaten" : ""}`);
      const words = el("div");
      const avg = el("small", "", side === "a" ? "청팀" : "홍팀");
      words.append(el("strong", "", team?.name ?? "?"), avg);
      half.append(teamFace(team), words);
      versus.append(half);
      live[side] = avg;
    }
    const bar = el("div", "adm-rope");
    live.dot = el("i");
    bar.append(live.dot);
    versus.append(bar);
    live.bar = bar;
    bar.hidden = true;
  }
  const average = (sum, side) => (sum / Math.max(1, side.members.length)).toFixed(1);

  /** 1·2·3등 팀. 공동 3등이면 네 줄 */
  let placesKey = "";
  function drawPlaces(teams, bracket) {
    const top = bracket ? standings(bracket).filter((row) => row.place <= 3) : [];
    places.hidden = !top.length;
    const key = JSON.stringify(top);
    if (key === placesKey) return;
    placesKey = key;
    places.replaceChildren(...top.map(({ id, place }) => {
      const team = teamById(teams, id), item = el("li", `p${place}`);
      item.append(medal(place), teamFace(team), el("strong", "", `${team?.name ?? "?"} 팀`));
      return item;
    }));
  }

  let lastPhase = "";
  function update(room) {
    const { state, players, online, snapshot, elapsed, connected } = room;
    const { phase: now, teams, bracket, match, result } = state;
    const next = bracket.length ? nextMatch(bracket) : null;
    const lobby = now === "lobby", step = STEP_OF[now];
    if (now !== lastPhase) {
      if (lobby) wanted = null;
      if (now !== "result" || lastPhase !== "match") editor.reset();
      teamBox.open = now === "teams";
      lastPhase = now;
    }
    people = online.size;
    join.hidden = !lobby;
    counter.hidden = !lobby && now !== "teams";
    if (!counter.hidden) drawCounter();
    shuffle.hidden = now !== "teams";
    // 한 경기라도 치른 뒤에는 대진표를 다시 뽑을 수 없다(기록이 지워지므로)
    redraw.hidden = now !== "bracket" || bracket.some((round) => round.some((m) => m.winner !== null && m.how !== "bye"));
    finish.hidden = now !== "match";
    quit.hidden = lobby || now === "match" || now === "ceremony";
    shuffle.disabled = redraw.disabled = finish.disabled = !connected;
    if (!lobby) gathering.hide();
    drawPlaces(teams, now === "ceremony" ? bracket : null);

    if (lobby) {
      const say = gathering.update({ ...room, least: 2, start: { text: "팀 나누기", hint: "나눈 뒤에도 고칠 수 있어요", action: () => net.adminMakeTeams(teamCount()) } });
      stage.stats([["모인 사람", people, "명"]]);
      drawVersus(teams, null);
      stage.show({ step, text: room.gather.called ? "모이는 중이에요" : room.gather.title, say });
    } else if (now === "teams") {
      const used = teams.filter((team) => team.members.length).length;
      stage.go.set({ key: "teams", text: "대진표 뽑기", hint: `${used}팀이 토너먼트로 겨뤄요`, action: () => net.adminOpenBracket(), enabled: used >= 2 && connected });
      stage.stats([]);
      drawVersus(teams, null);
      stage.show({ step, text: "팀을 확인하세요", say: "지금 모두의 휴대폰에 팀이 보여요." });
    } else if (now === "bracket" || now === "result") {
      if (next) stage.go.set({ key: `go${next.round}-${next.index}`, text: now === "bracket" ? "경기 시작" : "다음 경기 시작", hint: `${matchName(bracket, next)}: ${pairText(teams, next)}`, action: () => net.adminStartMatch(), enabled: connected });
      else stage.go.set({ key: "end", text: "시상식 열기", hint: "3등부터 차례로 발표해요", action: () => net.adminCeremony(), enabled: connected });
      if (now === "result") {
        stage.stats([["청팀 평균", average(result.sumA, match.a), "번"], ["홍팀 평균", average(result.sumB, match.b), "번"]]);
        drawVersus(teams, { a: match.a.team, b: match.b.team }, result.winner);
        stage.show({ step, text: `${teamById(teams, match[result.winner].team)?.name} 팀이 이겼어요!`, say: "휴대폰에서 결과를 다 보면 넘기세요." });
      } else {
        stage.stats([]);
        drawVersus(teams, next);
        stage.show({ step, text: next ? `다음 경기: ${matchName(bracket, next)}` : "모든 경기가 끝났어요", say: "누르면 3, 2, 1을 세고 출발해요." });
      }
    } else if (now === "match") {
      const left = Math.max(0, TUG_MS - Math.max(0, elapsed));
      stage.stats([elapsed < 0 ? ["출발까지", Math.ceil(-elapsed / 1000), "초"] : ["남은 시간", (left / 1000).toFixed(1), "초", left <= 5000]]);
      drawVersus(teams, { a: match.a.team, b: match.b.team });
      live.bar.hidden = false;
      put(live.a, `평균 ${average(snapshot?.sumA ?? 0, match.a)}번`);
      put(live.b, `평균 ${average(snapshot?.sumB ?? 0, match.b)}번`);
      live.dot.style.left = `${50 - (snapshot?.pos ?? 0) * 46}%`;
      stage.show({ step, text: matchName(bracket, match), live: true, wait: "끝나면 결과가 저절로 나와요" });
    } else {
      stage.go.set({ key: "ceremony", text: "다시 하기", hint: "결과 화면을 닫고 새 팀을 짜요", action: () => net.adminLobby(), enabled: connected });
      stage.stats([]);
      drawVersus(teams, null);
      stage.show({ step, text: "시상식이 나오고 있어요", say: "다른 게임을 하려면 위에서 고르세요." });
    }

    drawBoard(state);
    stage.node.classList.toggle("teaming", now === "teams"); // 넓은 화면: 왼쪽 진행, 오른쪽 팀
    teamBox.hidden = lobby || now === "ceremony";
    if (!teamBox.hidden) {
      editor.update({ teams, players, online, hint: now === "teams" ? "옮길 사람을 누르고, 갈 팀을 누르세요." : "지금 옮기면 다음 경기부터 반영돼요." });
      const loose = editor.looseCount();
      put(teamTitle, `팀 ${teams.length}개${loose ? `, 팀 없는 사람 ${loose}명` : ""}`);
      teamTitle.classList.toggle("alert", loose > 0);
    }
    list.node.hidden = !lobby && now !== "ceremony";
    if (lobby) list.update({ heading: `참가자 ${players.length}명`, rows: lobbyRows(players, online), tags: true });
    else if (now === "ceremony") list.update({ heading: "연타왕", rows: (state.stats ?? []).map((p, i) => ({ idx: p.idx, name: p.name, no: i + 1, text: `${p.taps}번` })) });
  }
  return { node: stage.node, update };
}
