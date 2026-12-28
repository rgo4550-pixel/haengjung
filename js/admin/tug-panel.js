// 관리자 화면의 줄다리기왕 칸: 모으기 → 팀 나누기 → 대진표 → 경기 → 시상식. 맨 위 큰 단추가 언제나 '다음에 할 일'이다.
import { TUG_MS, defaultTeamCount, nextMatch, standings, teamCountRange } from "../games/tug-rules.js";
import { matchCards } from "../ui/results.js";
import { bracketBoard, matchName } from "../ui/bracket.js";
import { button, el, put, teamFace } from "../ui/kit.js";
import { createMainButton, createPeople, joinCard, lobbyRows } from "./kit.js";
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
  const node = el("div", "adm-panel tug-panel");
  const main = el("section", "adm-box adm-main");
  const steps = el("ol", "steps");
  const stepItems = STEPS.map((text) => el("li", "", text));
  steps.append(...stepItems);
  const phase = el("h2", "adm-phase");
  phase.setAttribute("aria-live", "polite");
  const big = el("p", "adm-big");
  const bigValue = el("span"), bigUnit = el("small", "", "명");
  big.append(bigValue, bigUnit);
  const versus = el("div", "adm-versus");
  const note = el("p", "adm-note");
  const go = createMainButton(dialog.run);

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

  const again = el("div", "adm-more");
  const shuffle = button("btn quiet", "다시 섞기", () => dialog.ask("팀을 다시 섞을까요?", "지금 팀과 손으로 옮긴 내용이 사라지고, 새 팀이 모두에게 바로 보여요.", "다시 섞기", () => net.adminMakeTeams(teamCount())));
  const redraw = button("btn quiet", "대진표 다시 뽑기", () => dialog.run(() => net.adminOpenBracket()));
  const finish = button("btn quiet", "지금 끝내기", () => dialog.ask("지금 경기를 끝낼까요?", "지금 앞서 있는 팀이 이겨요.", "끝내기", () => net.adminFinishNow()));
  const quit = button("text-btn danger", "대회 그만두고 처음으로", () => dialog.ask("대회를 그만둘까요?", "팀과 대진표, 지금까지의 결과가 모두 사라져요.", "그만두기", () => net.adminLobby()));
  again.append(shuffle, redraw, finish);
  main.append(steps, phase, big, versus, note, counter, go.node, again, quit);

  const join = joinCard();
  const list = createPeople({ dialog, kick: (idx) => net.adminKick(idx), clearAll: () => net.adminClearAll() });

  const teamBox = el("details", "adm-box adm-teams");
  const teamTitle = el("summary", "", "팀");
  const editor = createTeamEditor({ dialog, save: (teams) => net.adminSetTeams(teams), kick: (idx) => net.adminKick(idx) });
  teamBox.append(teamTitle, editor.node);

  const bracketBox = el("section", "adm-box adm-bracket");
  const bracketTitle = el("h3", "", "대진표");
  bracketBox.append(bracketTitle);
  let board = null, boardKey = "", scores = null;
  node.append(main, bracketBox, teamBox, join, list.node);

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

  let lastPhase = "";
  function update({ state, players, online, snapshot, elapsed, connected }) {
    const { phase: now, teams, bracket, match, result } = state;
    const next = bracket.length ? nextMatch(bracket) : null;
    const lobby = now === "lobby";
    if (now !== lastPhase) {
      if (lobby) wanted = null;
      if (now !== "result" || lastPhase !== "match") editor.reset();
      teamBox.open = now === "teams";
      lastPhase = now;
    }
    people = online.size;
    stepItems.forEach((item, i) => {
      item.classList.toggle("on", i === STEP_OF[now]);
      item.classList.toggle("done", i < STEP_OF[now]);
      if (i === STEP_OF[now]) item.setAttribute("aria-current", "step"); else item.removeAttribute("aria-current");
    });
    join.hidden = !lobby;
    big.hidden = !lobby && now !== "match";
    counter.hidden = !lobby && now !== "teams";
    if (!counter.hidden) drawCounter();
    shuffle.hidden = now !== "teams";
    // 한 경기라도 치른 뒤에는 대진표를 다시 뽑을 수 없다(기록이 지워지므로)
    redraw.hidden = now !== "bracket" || bracket.some((round) => round.some((m) => m.winner !== null && m.how !== "bye"));
    finish.hidden = now !== "match";
    again.hidden = shuffle.hidden && redraw.hidden && finish.hidden;
    quit.hidden = lobby || now === "match" || now === "ceremony";
    go.node.hidden = now === "match";
    shuffle.disabled = redraw.disabled = finish.disabled = !connected;

    if (lobby) {
      put(phase, "모인 사람");
      put(bigValue, String(people));
      put(bigUnit, "명");
      put(note, people < 2 ? "두 명 이상 들어오면 팀을 나눌 수 있어요." : "다 모이면 팀 수를 정하고 나누세요. 나눈 뒤에도 고칠 수 있어요.");
      go.set({ key: "lobby", text: "팀 나누기", hint: "팀 발표가 모두에게 바로 보여요", action: () => net.adminMakeTeams(teamCount()), enabled: people >= 2 && connected });
      drawVersus(teams, null);
    } else if (now === "teams") {
      const used = teams.filter((team) => team.members.length).length;
      put(phase, "팀을 확인하세요");
      put(note, "팀 칸에서 사람을 옮길 수 있어요. 팀 수를 바꾸려면 숫자를 고르고 '다시 섞기'를 누르세요.");
      go.set({ key: "teams", text: "대진표 뽑기", hint: `${used}팀이 토너먼트로 겨뤄요`, action: () => net.adminOpenBracket(), enabled: used >= 2 && connected });
      drawVersus(teams, null);
    } else if (now === "bracket" || now === "result") {
      if (now === "result") {
        put(phase, `${teamById(teams, match[result.winner].team)?.name} 팀 승리`);
        put(note, `한 사람 평균: 청팀 ${average(result.sumA, match.a)}번, 홍팀 ${average(result.sumB, match.b)}번. 휴대폰에서 결과를 다 보면 다음으로 넘기세요.`);
        drawVersus(teams, { a: match.a.team, b: match.b.team }, result.winner);
      } else {
        put(phase, next ? `다음 경기: ${matchName(bracket, next)}` : "모든 경기가 끝났어요");
        put(note, "출전하는 팀이 준비되면 시작하세요. 누르면 4초쯤 뒤에 3, 2, 1이 끝나고 출발해요.");
        drawVersus(teams, next);
      }
      if (next) go.set({ key: `go${next.round}-${next.index}`, text: now === "bracket" ? "경기 시작" : "다음 경기 시작", hint: `${matchName(bracket, next)}: ${pairText(teams, next)}`, action: () => net.adminStartMatch(), enabled: connected });
      else go.set({ key: "end", text: "시상식 열기", hint: "3등부터 차례로 발표해요", action: () => net.adminCeremony(), enabled: connected });
    } else if (now === "match") {
      const left = Math.max(0, TUG_MS - Math.max(0, elapsed));
      put(phase, `${matchName(bracket, match)}${elapsed < 0 ? " 곧 시작해요" : ""}`);
      put(bigValue, elapsed < 0 ? String(Math.ceil(-elapsed / 1000)) : (left / 1000).toFixed(1));
      put(bigUnit, elapsed < 0 ? "초 뒤 출발" : "초 남음");
      put(note, "끝나면 결과가 저절로 나와요.");
      drawVersus(teams, { a: match.a.team, b: match.b.team });
      live.bar.hidden = false;
      put(live.a, `평균 ${average(snapshot?.sumA ?? 0, match.a)}번`);
      put(live.b, `평균 ${average(snapshot?.sumB ?? 0, match.b)}번`);
      live.dot.style.left = `${50 - (snapshot?.pos ?? 0) * 46}%`;
    } else {
      const champion = teamById(teams, standings(bracket)[0]?.id);
      put(phase, `${champion?.name ?? ""} 팀 우승!`);
      put(note, "참가자 화면에서 시상식과 결과가 나오고 있어요. 다 보고 나면 누르세요. 누르면 결과 화면이 닫혀요.");
      go.set({ key: "ceremony", text: "다시 하기", hint: "대기실로 돌아가 새 팀을 짜요", action: () => net.adminLobby(), enabled: connected });
      drawVersus(teams, null);
    }

    drawBoard(state);
    node.classList.toggle("teaming", now === "teams"); // 넓은 화면: 왼쪽 진행, 오른쪽 팀
    teamBox.hidden = lobby || now === "ceremony";
    if (!teamBox.hidden) {
      editor.update({ teams, players, online, hint: now === "teams" ? "이름을 누른 다음 옮길 팀을 누르세요. 다른 사람을 누르면 서로 바뀌어요." : "지금 옮기면 다음 경기부터 반영돼요." });
      const loose = editor.looseCount();
      put(teamTitle, `팀 ${teams.length}개${loose ? `, 팀 없는 사람 ${loose}명` : ""}`);
      teamTitle.classList.toggle("alert", loose > 0);
    }
    list.node.hidden = !lobby && now !== "ceremony";
    if (lobby) list.update({ heading: `참가자 ${players.length}명`, rows: lobbyRows(players, online), canClear: players.length > 0 });
    else if (now === "ceremony") list.update({ heading: "연타왕", rows: (state.stats ?? []).map((p, i) => ({ idx: p.idx, name: p.name, no: i + 1, text: `${p.taps}번` })), canClear: false });
  }
  return { node, update };
}
