// 최종 결과 화면. 위에서 아래로 내려가며 본다: 하늘의 우승 무대 → 대진표 → 경기 결과 → 팀 → 연타왕(달리기는 시상대 → 순위).
// 맨 아래 띠에는 언제나 내 결과가 있다. 카드(matchCards)는 관리자 화면도 함께 쓴다. 겉모습: css/results.css
import { matchName } from "./bracket.js";
import { roundName, teamOf } from "../games/tug-rules.js";
import { art, button, draw, el, face, medal, put, reduced, seconds, sign, teamFace } from "./kit.js";

const SHOWN = 8; // 대진표에 그리는 팀 수. 더 많으면 8강부터 그린다
// 아이콘: Phosphor Icons (MIT) caret-down (bold)
const ICON_DOWN = '<path fill="currentColor" d="M216.49,104.49l-80,80a12,12,0,0,1-17,0l-80-80a12,12,0,0,1,17-17L128,159l71.51-71.52a12,12,0,0,1,17,17Z"/>';
const nameOf = (roster, idx) => roster.get(idx)?.name ?? "나간 친구";
const isBye = (m) => m.a === "bye" || m.b === "bye";

/** 팀 한 줄. 누르면 팀원이 자기 모습으로 나온다. right: 오른쪽 글자, mark: 왼쪽 표시 */
export function teamBox({ team, roster, myIdx, mark, right = "" }) {
  const mine = team.members.includes(myIdx);
  const node = el("details", `fin-team${mine ? " mine" : ""}`);
  const head = el("summary");
  const words = el("span", "fin-team-words");
  words.append(el("strong", "", team.name), el("small", "", mine ? "우리 팀" : `${team.members.length}명`));
  if (mark) head.append(mark);
  head.append(teamFace(team), words, el("b", "", right), draw("fin-caret", "0 0 256 256", ICON_DOWN));
  const people = el("ul");
  for (const idx of team.members) {
    const one = el("li", idx === myIdx ? "me" : "");
    one.append(body(idx), el("span", "", nameOf(roster, idx)));
    people.append(one);
  }
  node.append(head, people);
  return node;
}
/** 온몸 그림: crew.webp에 자리 번호 순서대로 10명씩 */
function body(idx) {
  const node = el("i", "crew");
  node.style.backgroundPosition = `${((idx % 10) / 9) * 100}% ${(Math.floor(idx / 10) / 9) * 100}%`;
  return node;
}
/** 팀 색을 흰 바탕에서도 읽히게 어둡게 */
function deep(color) {
  const n = parseInt(color.slice(1), 16);
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c * 0.72)).join(",")})`;
}
/** 한 사람 평균 연타. 반올림해서 같아지면 소수 한 자리까지 보여 이긴 쪽이 드러나게 한다 */
function scoreText({ score }) {
  if (!score) return null;
  const whole = score.map((v) => String(Math.round(v)));
  return whole[0] === whole[1] ? score.map((v) => v.toFixed(1)) : whole;
}
/** 0에서 올라가는 숫자 */
function countUp(node, text) {
  const goal = Number(text), digits = text.split(".")[1]?.length ?? 0;
  if (reduced.matches || !goal) return;
  const start = performance.now() + 250;
  put(node, (0).toFixed(digits));
  const step = (now) => {
    const k = Math.min(1, Math.max(0, (now - start) / 800));
    put(node, k === 1 ? text : (goal * (1 - (1 - k) ** 3)).toFixed(digits));
    if (k < 1 && node.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** 경기 결과 카드들. 결승이 맨 위 */
export function matchCards({ teams, bracket, myTeam = null }) {
  const node = el("div", "fin-matches");
  const byId = new Map(teams.map((team) => [team.id, team]));
  for (let r = bracket.length - 1; r >= 0; r--) {
    const played = bracket[r].map((m, index) => ({ m, index })).filter(({ m }) => m.winner !== null && !isBye(m));
    if (!played.length) continue;
    node.append(el("h4", "fin-round", roundName(bracket, r)));
    for (const { m, index } of played) {
      const card = el("div", `fin-match${m.a === myTeam || m.b === myTeam ? " mine" : ""}`);
      card.setAttribute("aria-label", matchName(bracket, { round: r, index }));
      const text = scoreText(m);
      const score = el("p", `fin-score${text?.[0].includes(".") ? " fine" : ""}`);
      const side = (id, i) => {
        const team = byId.get(id), won = m.winner === id;
        const plate = el("div", `fin-side ${i ? "b" : "a"} ${won ? "won" : "lost"}`);
        if (won) plate.style.backgroundColor = team?.color;
        plate.append(teamFace(team), el("strong", "", team?.name ?? "?"));
        const number = el("b", won ? "won" : "lost", text?.[i]);
        if (won && team) number.style.color = deep(team.color);
        if (text) score.append(number);
        return plate;
      };
      const a = side(m.a, 0), b = side(m.b, 1);
      if (text) score.insertBefore(el("i", "", ":"), score.lastChild);
      else score.append(el("small", "", m.how === "bye" ? "부전승" : "경기 끝"));
      card.append(a, score, b);
      if (m.how === "ko") card.append(el("span", "fin-ko", "완전히 끌어옴!"));
      else if (text && text[0] === text[1]) card.append(el("span", "fin-ko close", "아슬아슬하게 이겼어요"));
      node.append(card);
    }
  }
  return node;
}

/** 아래에서 위로 올라가는 대진표. {node, paint} — 화면에 넣은 뒤 paint를 부른다 */
function climb({ teams, bracket, myTeam }) {
  const node = el("div", "fin-climb");
  node.setAttribute("role", "img");
  const byId = new Map(teams.map((team) => [team.id, team]));
  const rounds = bracket.slice(-Math.log2(SHOWN)); // 8강부터
  const leaves = [];
  const firsts = rounds[0].map((m) => [m.a, m.b].filter((id) => id !== "bye" && id !== null).map((id) => leaves.push(id) - 1));
  const champion = rounds.at(-1)[0].winner;
  const beaten = new Set(rounds.flat().filter((m) => m.winner !== null && !isBye(m)).map((m) => (m.winner === m.a ? m.b : m.a)));
  node.setAttribute("aria-label", `대진표. ${byId.get(champion)?.name ?? ""} 팀 우승`);
  let shown = 0;

  function paint() {
    const width = node.clientWidth;
    if (!width || width === shown) return;
    const first = !shown;
    shown = width;
    node.replaceChildren();
    const size = leaves.length <= 2 ? { face: 74, bar: 50, font: 36, gap: 22 } : leaves.length <= 4 ? { face: 56, bar: 38, font: 25, gap: 22 } : { face: 38, bar: 30, font: 18, gap: innerHeight > 700 ? 19 : 15 };
    const col = Math.min(width / leaves.length, 124), left = (width - col * leaves.length) / 2;
    const levels = rounds.length;
    const barTop = (r) => size.gap + (levels - 1 - r) * (size.bar + size.gap);
    const leafTop = barTop(0) + size.bar + 14;
    node.style.height = `${leafTop + size.face + 28 + (leaves.includes(myTeam) ? 18 : 0)}px`;
    node.style.setProperty("--bar", `${size.bar}px`);
    node.style.setProperty("--font", `${size.font}px`);
    const leafX = (k) => left + col * (k + 0.5);
    const lines = { plain: "", strong: "" };
    const wire = (x0, y0, x1, y1, id, r) => {
      const bend = Math.min(9, Math.abs(x1 - x0) / 2), way = Math.sign(x1 - x0), mid = (y0 + y1) / 2;
      const path = bend < 1 ? `M${x0} ${y0}V${y1}` : `M${x0} ${y0}V${mid + bend}Q${x0} ${mid} ${x0 + way * bend} ${mid}H${x1 - way * bend}Q${x1} ${mid} ${x1} ${mid - bend}V${y1}`;
      if (id === null) lines.plain += `<path d="${path}"/>`;
      else {
        lines.strong += `<path d="${path}" stroke="#2a1e38" stroke-width="10" pathLength="1" style="--at:${r}"/>`;
        lines.strong += `<path d="${path}" stroke="${byId.get(id)?.color}" stroke-width="6" pathLength="1" style="--at:${r}"/>`;
      }
    };
    const add = (item, x, y) => {
      item.style.left = `${x}px`;
      item.style.top = `${y}px`;
      node.append(item);
    };

    // 자리마다 이긴 팀이 나오는 곳 {x, y, center}. 부전승은 점수판 없이 그대로 올라간다
    let exits = leaves.map((id, k) => ({ id, x: leafX(k), y: leafTop, center: leafX(k) }));
    rounds.forEach((round, r) => {
      exits = round.map((m, i) => {
        const from = r ? [exits[i * 2], exits[i * 2 + 1]] : firsts[i].map((k) => exits[k]);
        if (from.length === 1) return from[0];
        const center = (from[0].center + from[1].center) / 2;
        const apart = from[1].center - from[0].center;
        const final = r === levels - 1;
        const half = Math.min(r ? size.font * 1.25 + (final ? 8 : 0) : apart / 2, 64); // 가운데에서 점수까지
        const top = barTop(r), text = scoreText(m);
        const bar = el("p", `fin-score climb${final ? " final" : ""}${text?.[0].includes(".") ? " fine" : ""}`);
        bar.style.width = `${half * 2 + Math.min(col, size.font * 2.1 + 8)}px`;
        bar.style.setProperty("--at", r);
        [m.a, m.b].forEach((id, side) => {
          const won = id === m.winner, x = center + (side ? half : -half);
          wire(from[side].x, from[side].y, x, top + size.bar, won ? id : null, r);
          const number = el("b", won ? "won" : "lost", text?.[side] ?? (won ? "승" : "패"));
          if (won) number.style.color = deep(byId.get(id)?.color ?? "#3f2f4f");
          bar.append(number);
          if (final && text && first) countUp(number, text[side]);
        });
        bar.insertBefore(el("i", "", ":"), bar.lastChild);
        add(bar, center, top);
        return { id: m.winner, x: center + (m.winner === m.a ? -half : half), y: top, center };
      });
    });
    wire(exits[0].x, exits[0].y, width / 2, -12, champion, levels); // 결승 승자는 무대로
    const svg = draw("fin-wires", `0 0 ${width} ${node.clientHeight}`, `<g stroke="#8fa9bb" stroke-width="3">${lines.plain}</g>${lines.strong}`);
    node.prepend(svg);

    leaves.forEach((id, k) => {
      const team = byId.get(id);
      const leaf = el("div", `fin-leaf${beaten.has(id) ? " lost" : ""}${id === myTeam ? " mine" : ""}`);
      leaf.style.width = `${col}px`;
      const icon = teamFace(team);
      icon.style.width = icon.style.height = `${size.face}px`;
      leaf.append(icon, el("strong", "", team?.name ?? "?"));
      if (id === myTeam) leaf.append(el("small", "", "우리 팀"));
      add(leaf, leafX(k), leafTop);
    });
  }
  return { node, paint };
}

/** 시상대 위의 세 사람. people: [{idx, name, text}] */
export function podium(people) {
  const node = el("div", "fin-podium");
  const ground = el("div", "fin-podium-ground");
  ground.append(art("podium"));
  node.append(ground);
  people.slice(0, 3).forEach(({ idx, name, text }, i) => {
    const one = el("div", `fin-star p${i + 1}`);
    one.setAttribute("aria-label", `${i + 1}등`);
    const label = el("div", "fin-star-label");
    label.append(el("strong", name.length > 5 ? "long" : "", name), el("span", "", text));
    one.append(label);
    if (i === 0) one.append(art("crown", "fin-star-crown"));
    one.append(body(idx));
    ground.append(one);
  });
  return node;
}

/** 4등부터 한 줄씩. rows: [{idx, name, text, sub}] */
function rankRows(rows, from, myIdx) {
  const list = el("ol", "fin-rows");
  list.start = from + 1;
  let mine = null;
  rows.slice(from).forEach(({ idx, name, text, sub }, k) => {
    const row = el("li", idx === myIdx ? "mine" : "");
    const value = el("span", "fin-value", text);
    if (sub) value.append(el("small", "", sub));
    row.append(el("span", "fin-no", String(from + k + 1)), face(idx), el("span", "fin-name", name), value);
    if (idx === myIdx) mine = row;
    list.append(row);
  });
  return { list, mine };
}

/** 색종이 몇 장. 한 번 내리고 끝난다 */
function confetti() {
  const node = el("div", "fin-confetti");
  node.setAttribute("aria-hidden", "true");
  if (!reduced.matches) for (let i = 0; i < 16; i++) {
    const bit = el("i");
    bit.style.cssText = `left:${(i * 37) % 100}%;--c:${["#ffe600", "#ff7fb0", "#fff", "#e8402f", "#7a5cff"][i % 5]};--d:${(i * 0.23) % 1.6}s;--t:${2.4 + ((i * 7) % 5) * 0.35}s;--r:${(i % 2 ? 1 : -1) * (300 + i * 20)}deg`;
    node.append(bit);
  }
  return node;
}

/** 벚꽃잎 */
function petals() {
  const node = el("div", "fin-petals");
  node.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 26; i++) {
    const petal = el("i");
    petal.style.cssText = `left:${(i * 61 + 3) % 100}%;top:${20 + i * 74}px;transform:rotate(${(i * 83) % 360}deg) scale(${0.7 + (i % 4) * 0.22})`;
    node.append(petal);
  }
  return node;
}

const section = (cls, title, note) => {
  const node = el("section", `fin-part ${cls}`);
  if (title) node.append(sign("h3", title, { size: "mid" }));
  if (note) node.append(el("p", "fin-note", note));
  return node;
};
const WAITING = "다음 판을 기다리는 중";

export function createResults({ open, onLeave }) {
  /** 두 게임이 함께 쓰는 틀. parts: [{node, tab}] tab이 있으면 아래에 바로가기가 생긴다 */
  function frame(parts, strip) {
    const node = el("section");
    const scroll = el("div", "fin");
    scroll.dataset.scroll = "";
    scroll.tabIndex = 0;
    scroll.setAttribute("aria-label", "최종 결과");
    scroll.append(...parts.map((part) => part.node));
    const goTo = (target, middle = false) => {
      const top = target.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
      scroll.scrollTo({ top: middle ? top - (scroll.clientHeight - target.offsetHeight) / 2 : top, behavior: reduced.matches ? "auto" : "smooth" });
    };
    const foot = el("footer", "fin-foot");
    if (strip) foot.append(strip(goTo));
    const tabs = parts.filter((part) => part.tab).map((part) => ({ ...part, tab: button("", part.tab, () => goTo(part.node)) }));
    if (tabs.length) {
      const bar = el("nav", "fin-tabs");
      bar.append(...tabs.map(({ tab }) => tab));
      foot.append(bar);
      const mark = () => {
        const y = scroll.scrollTop + scroll.clientHeight * 0.4;
        const atEnd = scroll.scrollTop + scroll.clientHeight > scroll.scrollHeight - 4;
        const now = atEnd ? tabs.at(-1) : [...tabs].reverse().find((t) => t.node.offsetTop <= y) ?? tabs[0];
        for (const { tab } of tabs) tab.setAttribute("aria-pressed", String(tab === now.tab));
      };
      scroll.addEventListener("scroll", mark, { passive: true });
      requestAnimationFrame(mark);
    }
    node.append(scroll, foot);
    open("results", node);
    return goTo;
  }

  const mineButton = (cls, picture, small, strong, value, onClick) => {
    const node = button(`fin-mine ${cls}`, undefined, onClick);
    const words = el("span", "fin-mine-words");
    words.append(el("small", "", small), el("strong", "", strong));
    node.append(picture, words, el("b", "", value));
    return node;
  };

  // ---------- 달리기왕 ----------
  function showRunResults(ranking, myIdx) {
    const people = ranking.map((entry) => ({ idx: entry.idx, name: entry.name, text: seconds(entry.finishMs) }));
    const top = section("sky", "최종 결과", WAITING);
    top.append(el("i", "fin-rays"), podium(people), confetti());
    const rest = section("field");
    const { list, mine } = rankRows(people, 3, myIdx);
    if (people.length > 3) rest.append(list);
    const all = ranking.every((entry) => Number.isFinite(entry.finishMs));
    rest.append(el("p", "fin-end", all ? `${ranking.length}명 모두 완주했어요` : `${ranking.length}명이 달렸어요`));

    const at = ranking.findIndex((entry) => entry.idx === myIdx);
    const story = () => {
      const me = ranking[at], next = at ? ranking[at - 1] : ranking[1];
      if (!Number.isFinite(me.finishMs)) return "다음 판에는 끝까지 달려 봐요";
      if (!next || !Number.isFinite(next.finishMs)) return at ? "멋지게 완주했어요" : "오늘의 달리기왕!";
      const gap = (Math.abs(me.finishMs - next.finishMs) / 1000).toFixed(2);
      return at ? `바로 앞 ${next.name} 님과 ${gap}초 차이` : `2등보다 ${gap}초 빨랐어요!`;
    };
    frame([{ node: top }, { node: rest }], at < 0 ? null : (goTo) => {
      const strip = el("div", "fin-strip run");
      const card = mineButton("", face(myIdx), story(), ranking[at].name, `${at + 1}등`, () => goTo(mine ?? top, Boolean(mine)));
      card.append(el("span", "fin-mine-time", people[at].text));
      strip.append(card);
      return strip;
    });
  }

  // ---------- 줄다리기왕 ----------
  function showTugResults({ standings, teams, bracket = [], roster, stats = [], myIdx }) {
    const byId = new Map(teams.map((team) => [team.id, team]));
    const myTeam = teamOf(teams, myIdx);
    const placeText = (place) => `${standings.filter((s) => s.place === place).length > 1 ? "공동 " : ""}${place}등`;
    const champion = byId.get(standings[0]?.id);

    // 우승 무대: 우승팀 사람들이 자기 모습 그대로 서 있다
    const top = section("sky", "최종 결과", WAITING);
    const stage = el("div", "fin-stage");
    stage.style.setProperty("--team", champion?.color ?? "#ffe600");
    const emblem = el("div", "fin-emblem");
    emblem.append(teamFace(champion), art("crown"));
    const crowd = el("div", "fin-crowd");
    const members = champion?.members ?? [];
    const back = members.length > 5 ? Math.floor(members.length / 2) : 0;
    for (const [cls, people] of [["back", members.slice(0, back)], ["front", members.slice(back)]]) {
      if (!people.length) continue;
      const row = el("div", cls);
      row.append(...people.map(body));
      crowd.append(row);
    }
    stage.append(emblem, sign("p", `${champion?.name ?? ""} 우승!`, { tone: "gold", cls: "fin-champion" }), crowd, el("i", "fin-lip"));
    top.append(el("i", "fin-rays"), stage);
    const parts = [{ node: top, tab: "우승" }];
    let tree = null;
    const rows = new Map(); // 팀 id → 팀 목록의 줄
    if (bracket.length) {
      tree = climb({ teams, bracket, myTeam: myTeam?.id });
      top.append(tree.node);
      if (2 ** bracket.length > SHOWN) top.append(el("p", "fin-note low", "8강부터 그렸어요. 16강은 '경기'에서 볼 수 있어요."));
      const matches = section("bloom", "경기 결과", "숫자는 한 사람 평균 연타예요");
      matches.append(petals(), matchCards({ teams, bracket, myTeam: myTeam?.id }));
      parts.push({ node: matches, tab: "경기" });
    }
    top.append(confetti());

    const teamPart = section("field", "팀 순위", "팀을 누르면 팀원이 나와요");
    for (const { id, place } of standings) {
      const team = byId.get(id);
      if (!team) continue;
      const mark = el("span", "fin-no");
      if (place <= 3) mark.append(medal(place));
      else mark.textContent = String(place);
      const box = teamBox({ team, roster, myIdx, mark, right: placeText(place) });
      box.open = team === myTeam;
      teamPart.append(box);
      rows.set(id, box);
    }
    parts.push({ node: teamPart, tab: "팀" });

    let mineRow = null, kings = null;
    if (stats.length) {
      kings = section("sky king", "연타왕", "모든 경기에서 누른 횟수");
      const people = stats.map((s) => ({ idx: s.idx, name: s.name, text: `${s.taps}번`, sub: Number.isFinite(s.perSec) ? `1초에 ${s.perSec.toFixed(1)}번` : "" }));
      const { list, mine } = rankRows(people, 3, myIdx);
      mineRow = mine;
      kings.append(el("i", "fin-rays"), podium(people));
      if (people.length > 3) kings.append(list);
      parts.push({ node: kings, tab: "연타왕" });
    }

    const at = stats.findIndex((s) => s.idx === myIdx);
    const place = standings.find((s) => s.id === myTeam?.id)?.place;
    frame(parts, !place && at < 0 ? null : (goTo) => {
      const strip = el("div", "fin-strip");
      if (place) strip.append(mineButton("team", teamFace(myTeam), "우리 팀", myTeam.name, `${place}등`, () => { rows.get(myTeam.id).open = true; goTo(rows.get(myTeam.id), true); }));
      if (at >= 0) strip.append(mineButton("", face(myIdx), "내 연타", `${stats[at].taps}번`, `${at + 1}등`, () => goTo(mineRow ?? kings, Boolean(mineRow))));
      return strip;
    });
    if (tree) {
      const watcher = new ResizeObserver(tree.paint);
      tree.paint();
      watcher.observe(tree.node);
      onLeave(() => watcher.disconnect());
    }
  }
  // ---------- 무궁화 꽃이 피었습니다 ----------
  function showFlowerResults({ ranking, myIdx }) {
    const far = (p) => (Number.isFinite(p.finishMs) ? seconds(p.finishMs) : `${Math.max(0, Math.floor(p.x))}m`);
    const hits = (p) => (p.caught ? `${p.caught}번 걸림` : "안 걸림");
    const people = ranking.map((p) => ({ idx: p.idx, name: p.name, text: far(p), sub: hits(p) }));
    const top = section("sky", "최종 결과", WAITING);
    top.append(el("i", "fin-rays"), podium(people), confetti());
    // 얼음왕: 한 번도 안 걸린 사람 중 가장 앞선 사람
    const king = ranking.find((p) => !p.caught);
    if (king) {
      const card = el("div", `fin-ice${king.idx === myIdx ? " mine" : ""}`), words = el("div");
      words.append(sign("h3", "얼음왕", { tone: "cool", size: "small" }), el("strong", "", king.name), el("span", "", "한 번도 안 걸렸어요"));
      card.append(body(king.idx), words);
      top.append(card);
    }
    const rest = section("field");
    const { list, mine } = rankRows(people, 3, myIdx);
    if (people.length > 3) rest.append(list);
    const home = ranking.filter((p) => Number.isFinite(p.finishMs)).length;
    rest.append(el("p", "fin-end", `${ranking.length}명 중 ${home}명이 도착했어요`));

    const at = ranking.findIndex((p) => p.idx === myIdx);
    const story = () => {
      const me = ranking[at];
      if (me === king) return "오늘의 얼음왕!";
      if (!at) return "술래도 못 말린 1등!";
      return me.caught ? `${me.caught}번 걸렸어요` : "한 번도 안 걸렸어요";
    };
    frame([{ node: top }, { node: rest }], at < 0 ? null : (goTo) => {
      const strip = el("div", "fin-strip run");
      const card = mineButton("", face(myIdx), story(), ranking[at].name, `${at + 1}등`, () => goTo(mine ?? top, Boolean(mine)));
      card.append(el("span", "fin-mine-time", people[at].text));
      strip.append(card);
      return strip;
    });
  }
  return { showRunResults, showTugResults, showFlowerResults };
}
