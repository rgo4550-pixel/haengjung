// 토너먼트 대진표 그림. 왼쪽에 팀 이름을 세로로 놓고 오른쪽으로 이긴 팀이 올라간다(2~16팀, 360px 폭까지).
// 참가자 화면과 관리자 화면이 함께 쓴다.
import { roundName } from "../games/tug-rules.js";
import { art, draw, el, reduced, teamFace } from "./kit.js";

const ROW_MIN = 36, ROW_MAX = 74; // 팀 한 줄의 높이(px). 팀이 적으면 더 크게
const COL_MAX = 130; // 라운드 사이 간격
const HEAD = 26; // 위쪽 '준결승' 줄

/** '준결승 1경기'. 부전승은 세지 않아서 번호가 실제로 치르는 순서와 같다 */
export function matchName(bracket, { round, index }) {
  const real = bracket[round].map((m, i) => (m.a === "bye" || m.b === "bye" ? -1 : i)).filter((i) => i >= 0);
  const name = roundName(bracket, round);
  return real.length > 1 ? `${name} ${real.indexOf(index) + 1}경기` : name;
}

/** playing이면 다음 경기 자리에 '지금'이라고 적는다. → {node, start(), stop()}. node를 화면에 넣은 뒤 start를 부르면 크기에 맞춰 그린다 */
export function bracketBoard({ teams, bracket, next, myTeam = null, playing = false }) {
  const node = el("div", "board");
  node.dataset.scroll = "";
  node.tabIndex = 0;
  node.setAttribute("role", "group");
  node.setAttribute("aria-label", "토너먼트 대진표");
  const paper = el("div", "board-paper");
  node.append(paper);
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const rounds = bracket.length;
  const lost = new Set();
  for (const round of bracket) for (const m of round) if (m.winner !== null && m.how !== "bye") lost.add(m.winner === m.a ? m.b : m.a);

  // 부전승 상대 자리는 줄을 차지하지 않는다
  const leaves = [];
  const pairs = (bracket[0] ?? []).map((m) => ["a", "b"].filter((side) => m[side] !== "bye").map((side) => leaves.push(m[side]) - 1));
  const byes = new Set(pairs.filter((list) => list.length === 1).map(([k]) => leaves[k]));
  let size = "";

  function paint() {
    const fitted = node.style.maxHeight;
    node.style.maxHeight = "none";
    const width = node.clientWidth - 12, height = node.clientHeight;
    if (width <= 0 || size === `${width}x${height}`) { node.style.maxHeight = fitted; return; }
    size = `${width}x${height}`;
    const row = Math.max(ROW_MIN, Math.min(leaves.length <= 2 ? 124 : leaves.length <= 4 ? 96 : ROW_MAX, (height - HEAD - 12) / leaves.length));
    const nameWidth = Math.min(190, Math.max(116, width * (row > 74 ? 0.46 : 0.36)));
    const col = Math.min(COL_MAX, (width - nameWidth - 8) / rounds);
    const face = Math.min(row > 74 ? 64 : 44, row - 6, col - 8);
    const icon = Math.min(row > 74 ? 62 : 38, row - 8, nameWidth * 0.4); // 팀 얼굴
    const x = (r) => nameWidth + col * (r + 0.5) + (r === rounds - 1 ? 2 : 0); // r라운드 승자 자리
    const leafY = (k) => HEAD + row * (k + 0.5);
    const tall = HEAD + row * leaves.length + 6;
    paper.style.height = `${tall}px`;
    node.style.maxHeight = `${tall + 26}px`; // 팀이 적으면 판도 작게
    paper.style.setProperty("--name", `${Math.max(17, Math.min(28, row * 0.3, (nameWidth - icon - 32) / 3))}px`);
    paper.replaceChildren();

    const slotY = bracket.map(() => []);
    pairs.forEach((list, i) => { slotY[0][i] = list.reduce((sum, k) => sum + leafY(k), 0) / list.length; });
    for (let r = 1; r < rounds; r++) bracket[r].forEach((_, i) => { slotY[r][i] = (slotY[r - 1][i * 2] + slotY[r - 1][i * 2 + 1]) / 2; });

    // 줄: 이긴 쪽은 팀 색으로 굵게, 나중에 그려 위로 오게 한다
    const plain = [], strong = [];
    const wire = (x0, y0, x1, y1, team) => {
      const middle = x1 - col / 2;
      const path = `M${x0} ${y0}H${y0 === y1 ? x1 : `${middle}V${y1}H${x1}`}`;
      if (team) strong.push(`<path d="${path}" stroke="${teamById.get(team.id).color}" stroke-width="5"/>`);
      else plain.push(`<path d="${path}" stroke="#cfc6d8" stroke-width="3"/>`);
    };
    bracket.forEach((round, r) => round.forEach((m, i) => {
      const from = r ? [[x(r - 1), slotY[r - 1][i * 2], m.a], [x(r - 1), slotY[r - 1][i * 2 + 1], m.b]] : pairs[i].map((k) => [nameWidth - 6, leafY(k), leaves[k]]);
      for (const [x0, y0, id] of from) wire(x0, y0, x(r), slotY[r][i], m.winner !== null && m.winner === id ? teamById.get(id) : null);
    }));
    paper.append(draw("wires", `0 0 ${width} ${paper.clientHeight}`, plain.join("") + strong.join("")));
    paper.firstChild.style.height = paper.style.height;

    const put = (item, left, top) => {
      item.style.left = `${left}px`;
      item.style.top = `${top}px`;
      paper.append(item);
      return item;
    };
    bracket.forEach((_, r) => put(el("span", "round-name", roundName(bracket, r)), x(r), 0));

    const nextIds = next ? [next.a, next.b] : [];
    leaves.forEach((id, k) => {
      const team = teamById.get(id);
      const leaf = el("div", `leaf${id === myTeam ? " mine" : ""}${lost.has(id) ? " lost" : ""}${nextIds.includes(id) ? " next" : ""}`);
      leaf.style.width = `${nameWidth - 6}px`;
      leaf.style.height = `${row - 4}px`;
      const picture = teamFace(team);
      picture.style.width = picture.style.height = `${icon}px`;
      const name = el("span");
      name.append(el("em", "", team?.name ?? "?"));
      if (byes.has(id)) name.append(el("small", "", "부전승"));
      leaf.append(picture, name);
      if (id === myTeam) leaf.append(el("b", "", "우리"));
      put(leaf, 0, leafY(k) - row / 2 + 2);
    });

    let target = null;
    bracket.forEach((round, r) => round.forEach((m, i) => {
      const final = r === rounds - 1;
      const isNext = next && next.round === r && next.index === i;
      const slot = el("div", `slot${isNext ? " next" : ""}${final ? " final" : ""}`);
      const big = final ? Math.min(col - 4, face * 1.35) : face;
      slot.style.width = slot.style.height = `${big}px`;
      slot.style.fontSize = `${Math.min(17, big * 0.37)}px`;
      if (m.winner !== null) {
        slot.append(teamFace(teamById.get(m.winner), lost.has(m.winner) ? "lost" : ""));
        if (final) slot.append(art("crown", "slot-crown"));
      } else if (final && !isNext) slot.append(art("trophy"));
      else if (isNext) slot.append(el("span", "", playing ? "지금" : "다음"));
      put(slot, x(r), slotY[r][i]);
      if (isNext) target = slotY[r][i];
    }));
    if (target !== null && tall > height) node.scrollTo({ top: target - height / 2, behavior: reduced.matches ? "auto" : "smooth" });
  }
  const watcher = new ResizeObserver(paint);
  return { node, start: () => { paint(); watcher.observe(node); }, stop: () => watcher.disconnect() };
}
