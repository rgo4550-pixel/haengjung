// 줄다리기왕 화면(ui.tug): 대기실, 팀 발표, 대진표, 경기 위쪽 판, 결과, 시상식, 최종 결과.
// 화면 왼쪽은 언제나 a = 청팀(파랑), 오른쪽은 b = 홍팀(빨강)이다. 약속: docs/GAMES.md
import { nextMatch, teamOf } from "../games/tug-rules.js";
import { art, ceremonyNote, ceremonyTitle, el, face, medal, outlined, play, putOutlined, sign, teamFace } from "./kit.js";
import { teamBox } from "./results.js";
import { bracketBoard, matchName } from "./bracket.js";

const nameOf = (roster, idx) => roster.get(idx)?.name ?? "나간 선수";
const teamById = (teams, id) => teams.find((team) => team.id === id) ?? null;
const SIDE = { a: "청팀", b: "홍팀" };
const LAST_MS = 5000; // 이만큼 남으면 시계가 빨개진다

/** 얼굴 + 이름 조각들. 나는 노란색 */
function chips(members, roster, myIdx) {
  const list = el("ul", "chips");
  for (const idx of members) {
    const item = el("li", idx === myIdx ? "me" : "");
    item.append(face(idx), el("span", "", nameOf(roster, idx)));
    list.append(item);
  }
  return list;
}

export function createTugUI({ stage, open, isOpen, onLeave, lobby, closeHowto }) {
  // ---------- 대기실 ----------
  const showLobby = (data) => lobby({ label: "지금 모인 사람", hint: "관리자가 팀을 나누면 시작해요" }, data);

  // ---------- 팀 발표 ----------
  const opened = new Set(); // 눌러서 펼쳐 본 팀
  let shownTeam; // 지금 크게 보여 주는 내 팀 번호(없으면 null)
  function showTeams({ teams, roster, myIdx }) {
    const mine = teamOf(teams, myIdx);
    const again = isOpen("tug-teams") && shownTeam === (mine?.id ?? null); // 다른 사람만 옮겨졌을 때는 조용히 고친다
    const before = again ? document.querySelector(".team-list")?.scrollTop : 0;
    shownTeam = mine?.id ?? null;
    if (!again) opened.clear();
    const node = el("section", again ? "still" : "");
    node.style.setProperty("--team", mine?.color ?? "#6a5a78");
    const hero = el("div", "team-hero");
    if (mine) {
      const badge = el("div", "team-sign");
      const words = el("div");
      words.append(outlined("span", "team-lead", "우리 팀은"), sign("strong", mine.name, { tone: "gold" }));
      badge.append(teamFace(mine, "big"), words);
      hero.append(badge, chips([myIdx, ...mine.members.filter((idx) => idx !== myIdx)], roster, myIdx));
    } else {
      hero.append(sign("strong", "아직 팀이 없어요", { cls: "team-no" }), el("p", "team-none", "관리자가 팀에 넣어 줄 수 있어요. 팀이 없으면 응원석에서 경기를 봐요."));
    }
    const sheet = el("div", "team-sheet");
    const list = el("ul", "team-list");
    list.dataset.scroll = "";
    list.tabIndex = 0;
    list.setAttribute("aria-label", "모든 팀");
    for (const team of teams) {
      const row = el("li");
      const box = teamBox({ team, roster, myIdx });
      box.open = again && opened.has(team.id);
      box.addEventListener("toggle", () => opened[box.open ? "add" : "delete"](team.id));
      row.append(box);
      list.append(row);
    }
    const listHead = el("h2", "", `모두 ${teams.length}팀`);
    listHead.append(el("small", "", "누르면 팀원이 나와요"));
    sheet.append(listHead, list);
    node.append(hero, sheet);
    open("tug-teams", node);
    if (before) list.scrollTop = before;
  }

  // ---------- 대진표 ----------
  let boardKey = "";
  function showBracket({ teams, bracket, next = nextMatch(bracket), myTeam }) {
    const key = JSON.stringify([teams.map((team) => team.id), bracket, myTeam]);
    if (isOpen("tug-bracket") && key === boardKey) return;
    boardKey = key;
    const people = teams.filter((team) => bracket[0]?.some((m) => m.a === team.id || m.b === team.id)).length;
    const node = el("section", people <= 4 ? "roomy" : ""); // 팀이 적으면 크게
    node.append(sign("h2", "대진표"));
    const card = el("div", "next-card");
    if (next) {
      const versus = el("div", "versus");
      for (const side of ["a", "b"]) {
        const team = teamById(teams, next[side]);
        const half = el("div", `half ${side}`);
        half.append(teamFace(team), el("strong", "", team?.name ?? "?"), el("small", "", SIDE[side]));
        versus.append(half);
      }
      versus.append(outlined("b", "vs", "VS"));
      const inNext = myTeam !== null && (next.a === myTeam || next.b === myTeam);
      const lost = bracket.some((round) => round.some((m) => m.winner !== null && m.how !== "bye" && m.winner !== myTeam && (m.a === myTeam || m.b === myTeam)));
      const say = myTeam === null ? "응원석에서 함께 봐요" : inNext ? "우리 팀 차례예요! 손을 풀어 주세요" : lost ? "우리 팀 경기는 끝났어요. 함께 응원해요" : "우리 팀은 아직이에요. 먼저 응원해요";
      card.classList.toggle("mine", inNext);
      card.append(el("h3", "", `다음 경기: ${matchName(bracket, next)}`), versus, el("p", "next-say", say));
    } else {
      const champion = teamById(teams, bracket.at(-1)?.[0].winner);
      const words = el("div", "champion");
      words.append(art("trophy"), el("strong", "", `${champion?.name ?? ""} 팀 우승!`));
      card.append(words, el("p", "next-say", "곧 시상식이 열려요"));
    }
    const { node: board, start, stop } = bracketBoard({ teams, bracket, next, myTeam });
    node.append(card, board);
    open("tug-bracket", node);
    start();
    onLeave(stop);
  }

  // ---------- 경기 ----------
  let hud = null;
  function plate(side, team, mine) {
    const node = el("div", `plate ${side}`);
    const words = el("div");
    words.append(el("small", "", SIDE[side]), el("strong", "", team?.name ?? ""));
    node.append(teamFace(team), words);
    if (mine) node.append(el("span", "ours", "우리 팀"));
    return node;
  }
  function gauge() {
    const node = el("div", "gauge");
    node.setAttribute("role", "img");
    node.setAttribute("aria-label", "줄이 끌려간 정도");
    const rope = el("div", "rope");
    const knot = el("div", "knot");
    rope.append(knot);
    node.append(el("i", "zone a"), el("i", "zone b"), rope, el("i", "line"), el("span", "goal a", "승리"), el("span", "goal b", "승리"));
    return { node, rope };
  }
  function showMatch({ match, teams, myIdx, title, role }) {
    closeHowto();
    const node = el("section", role === "watch" ? "watching" : `mine-${role}`);
    const top = el("div", "tug-hud hud");
    const clock = el("div", "tug-clock");
    const left = outlined("strong", "", "20");
    clock.append(left);
    const { node: bar, rope } = gauge();
    const score = el("div", "score");
    const side = (s) => {
      const box = el("p", `avg ${s}`);
      const value = el("b", "", "0.0");
      const sum = el("small", "", "총 0번");
      box.append(value, sum);
      return { box, value, sum };
    };
    const a = side("a"), b = side("b");
    score.append(a.box, el("span", "avg-label", "한 사람 평균"), b.box);
    top.append(el("p", "tug-round", title), plate("a", teamById(teams, match.a.team), role === "a"), clock, plate("b", teamById(teams, match.b.team), role === "b"), bar, score);
    const mine = role === "watch" ? el("p", "tug-note", "응원석에서 보고 있어요") : el("p", "tug-note my");
    const count = el("b", "", "0");
    if (role !== "watch") mine.append("내가 누른 횟수 ", count);
    node.append(top, mine, el("i", "edge"));
    open("tug-match", node);
    stage.classList.add("tapping");
    hud = { node, left, rope, a, b, count, clock, width: 0, x: NaN, sec: -1, avgA: -1, avgB: -1, sumA: -1, sumB: -1, taps: -1 };
  }

  const allTaps = (sum) => `총 ${sum}번`;
  // 매 프레임 불린다. 값이 바뀐 글자만 건드린다
  function updateMatch({ left, pos, sumA, sumB, avgA, avgB, myTaps }) {
    if (!hud || !isOpen("tug-match")) return;
    const h = hud;
    const sec = Math.ceil(left / 1000);
    if (sec !== h.sec) {
      h.sec = sec;
      putOutlined(h.left, sec ? String(sec) : "끝!");
      const last = left <= LAST_MS && left > 0;
      h.node.classList.toggle("last", last);
      if (last) play(h.clock, [{ transform: "scale(1.45)" }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.2,1.4,.4,1)" });
    }
    if (!h.width) h.width = h.rope.parentElement.clientWidth;
    const x = Math.round(-pos * h.width * 0.4 * 2) / 2; // +면 청팀(왼쪽)이 끌어오는 중
    if (x !== h.x) {
      h.x = x;
      h.rope.style.transform = `translateX(${x}px)`;
      const lead = Math.abs(pos) < 0.03 ? "" : pos > 0 ? "a" : "b";
      if (h.node.dataset.lead !== lead) h.node.dataset.lead = lead;
      h.node.classList.toggle("danger", Math.abs(pos) > 0.7);
    }
    const tenA = Math.round(avgA * 10), tenB = Math.round(avgB * 10);
    if (tenA !== h.avgA) { h.avgA = tenA; h.a.value.textContent = (tenA / 10).toFixed(1); }
    if (tenB !== h.avgB) { h.avgB = tenB; h.b.value.textContent = (tenB / 10).toFixed(1); }
    if (sumA !== h.sumA) { h.sumA = sumA; h.a.sum.textContent = allTaps(sumA); }
    if (sumB !== h.sumB) { h.sumB = sumB; h.b.sum.textContent = allTaps(sumB); }
    if (myTaps !== h.taps) { h.taps = myTaps; h.count.textContent = String(myTaps); }
  }

  // ---------- 결과 ----------
  function showResult({ match, result, teams, roster, role }) {
    const winner = teamById(teams, match[result.winner].team);
    const won = role === result.winner;
    const node = el("section", role === "watch" ? "" : won ? "won" : "lost");
    const shout = role === "watch" ? `${SIDE[result.winner]} 승리!` : won ? "이겼어요!" : "아쉬워요!";
    const card = el("div", `result-card ${result.winner}`);
    card.dataset.cover = "";
    card.setAttribute("role", "status");
    const head = el("div", "result-head");
    const words = el("div");
    const how = { ko: "줄을 완전히 끌어왔어요", bye: "상대 팀이 없어 이겼어요", time: "20초 동안 더 많이 눌렀어요" }[result.how];
    words.append(el("strong", "", `${winner?.name ?? ""} 팀 승리`), el("span", "", how));
    head.append(teamFace(winner, "big"), words);
    card.append(head);
    if (result.how !== "bye") {
      const compare = el("dl", "compare");
      const avg = { a: result.sumA / Math.max(1, match.a.members.length), b: result.sumB / Math.max(1, match.b.members.length) };
      const most = Math.max(avg.a, avg.b, 0.1);
      for (const side of ["a", "b"]) {
        const line = el("div", side);
        const bar = el("dd", "bar");
        const fill = el("i");
        fill.style.width = `${(avg[side] / most) * 100}%`;
        bar.append(fill);
        line.append(el("dt", "", teamById(teams, match[side].team)?.name ?? SIDE[side]), bar, el("dd", "num", avg[side].toFixed(1)));
        compare.append(line);
      }
      card.append(el("p", "compare-title", "한 사람 평균 연타"), compare);
      if (result.mvp) {
        const best = el("p", "mvp");
        best.append(face(result.mvp.idx), el("span", "", "최고 연타"), el("b", "", nameOf(roster, result.mvp.idx)), el("span", "", `${result.mvp.taps}번`));
        card.append(best);
      }
    }
    node.append(sign("strong", shout, { tone: node.className === "lost" ? "cool" : "gold", size: "huge", cls: "shout" }), card);
    open("tug-result", node);
  }

  // ---------- 시상식 ----------
  function showCeremony(stageNo, entry, { mine = false } = {}) {
    let node = document.querySelector(".s-tug-ceremony");
    if (!node) {
      node = el("section");
      node.append(ceremonyTitle(), el("div", "cere-slot"));
      node.lastChild.setAttribute("aria-live", "polite");
      open("tug-ceremony", node);
    }
    const slot = node.querySelector(".cere-slot");
    if (!stageNo) return slot.replaceChildren(ceremonyNote("3등 팀부터 발표할게요"));
    const place = 4 - stageNo;
    if (!entry) return slot.replaceChildren(ceremonyNote(`이번 대회는 ${place}등 팀이 없어요`));
    const { teams, roster } = entry;
    const card = el("div", `winner team-winner w${place}${mine ? " is-me" : ""}`);
    const head = el("div", "team-winner-head");
    const words = el("div", "winner-words");
    words.append(el("span", "winner-place", place === 1 ? "1등, 줄다리기\u00a0왕" : teams.length > 1 ? `공동 ${place}등` : `${place}등`), el("strong", "winner-name", teams.map((team) => team.name).join("\n")));
    head.append(medal(place), words, ...teams.map((team) => teamFace(team)));
    card.append(head);
    const people = el("div", "winner-teams");
    for (const team of teams) {
      const group = el("p", "winner-people");
      for (const idx of team.members) group.append(el("span", "", nameOf(roster, idx)));
      people.append(group);
    }
    card.append(people);
    if (mine) card.append(el("p", "winner-me", place === 1 ? "축하해요! 우리 팀이 줄다리기 왕" : "축하해요! 우리 팀이 시상대에 올랐어요"));
    slot.replaceChildren(card);
  }

  return { showLobby, showTeams, showBracket, showMatch, updateMatch, showResult, showCeremony };
}
