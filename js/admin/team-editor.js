// 팀 고치기: 사람을 누르고 옮길 팀(또는 바꿀 사람)을 누른다. 컴퓨터에서는 끌어다 놓아도 된다.
import { TEAM_MAX, moveMember, swapMembers, teamOf } from "../games/tug-rules.js";
import { button, el, put, teamFace } from "../ui/kit.js";
import { askKick } from "./kit.js";

const NOBODY = "none"; // '팀 없는 사람' 칸

export function createTeamEditor({ dialog, save, kick }) {
  const node = el("div", "editor");
  const say = el("p", "editor-say");
  const loose = el("section", "loose");
  const looseTitle = el("h4");
  const fillIn = button("text-btn", "빈자리에 넣기", () => commit(spread(teams, looseList)));
  const looseChips = el("div", "member-list");
  const looseHead = el("div", "team-card-head");
  looseHead.append(looseTitle, fillIn);
  loose.append(looseHead, looseChips);
  loose.dataset.team = NOBODY;
  const grid = el("div", "team-grid");
  // 고른 사람을 옮기는 막대. 긴 목록을 오르내리지 않게 화면 아래에 붙는다
  const tray = el("div", "tray");
  tray.hidden = true;
  node.append(say, loose, grid, tray);

  let teams = [], names = new Map(), online = new Set(), looseList = [];
  let picked = null, saving = false, key = "";

  const nameOf = (idx) => names.get(idx) ?? "나간 사람";

  async function commit(next) {
    if (saving || !next) return;
    saving = true;
    pick(null);
    node.classList.add("saving");
    await dialog.run(() => save(next));
    saving = false;
    node.classList.remove("saving");
  }

  function pick(idx) {
    picked = idx;
    for (const chip of node.querySelectorAll(".member")) chip.setAttribute("aria-pressed", String(Number(chip.dataset.idx) === idx));
    node.classList.toggle("moving", idx !== null);
    drawTray();
  }

  /** 팀 칸에 놓기 */
  function place(idx, teamKey) {
    const from = teamOf(teams, idx);
    if (teamKey === NOBODY) return from ? commit(moveMember(teams, idx, null)) : pick(null);
    const to = teams.find((team) => team.id === teamKey);
    if (!to || to === from) return pick(null);
    const next = moveMember(teams, idx, to.id);
    if (next) return commit(next);
    dialog.notify(`${to.name} 팀은 ${TEAM_MAX}명이 다 찼어요`, `${to.name} 팀에서 바꿀 사람을 누르면 ${nameOf(idx)} 님과 자리를 바꿔요.`);
  }
  /** 다른 사람 위에 놓기: 서로 바꾼다 */
  function placeOn(idx, other) {
    if (idx === other) return pick(null);
    const a = teamOf(teams, idx), b = teamOf(teams, other);
    if (a === b) return pick(other); // 같은 칸이면 고른 사람을 바꾼다
    commit(swapMembers(teams, idx, other));
  }

  node.addEventListener("click", (event) => {
    if (event.target.closest(".tray, .text-btn")) return;
    const chip = event.target.closest(".member");
    if (chip) {
      const idx = Number(chip.dataset.idx);
      if (picked === null) pick(idx);
      else placeOn(picked, idx);
      return;
    }
    const box = event.target.closest("[data-team]");
    if (picked !== null && box) place(picked, keyOf(box));
  });
  const keyOf = (box) => (box.dataset.team === NOBODY ? NOBODY : Number(box.dataset.team));

  // 끌어다 놓기
  let over = null;
  const hover = (target) => {
    if (over === target) return;
    over?.classList.remove("over");
    over = target;
    over?.classList.add("over");
  };
  node.addEventListener("dragstart", (event) => {
    const chip = event.target.closest?.(".member");
    if (!chip) return;
    event.dataTransfer.setData("text/plain", chip.dataset.idx);
    event.dataTransfer.effectAllowed = "move";
    pick(Number(chip.dataset.idx));
    tray.hidden = true; // 끄는 동안에는 막대가 놓을 자리를 가리지 않게
  });
  node.addEventListener("dragover", (event) => {
    if (picked === null) return;
    const target = event.target.closest(".member, [data-team]");
    if (target) event.preventDefault();
    hover(target);
  });
  node.addEventListener("drop", (event) => {
    if (picked === null || !over) return;
    event.preventDefault();
    const target = over;
    hover(null);
    if (target.classList.contains("member")) placeOn(picked, Number(target.dataset.idx));
    else place(picked, keyOf(target));
  });
  node.addEventListener("dragend", () => { hover(null); if (!saving) pick(null); });

  function drawTray() {
    tray.hidden = picked === null;
    document.body.classList.toggle("has-tray", !tray.hidden);
    if (picked === null) return;
    const idx = picked, from = teamOf(teams, idx);
    const head = el("div", "tray-head");
    const title = el("p");
    title.append(el("b", "", nameOf(idx)), " 님을 어느 팀으로 옮길까요?");
    head.append(title, button("text-btn", "취소", () => pick(null)));
    const choices = el("div", "tray-teams");
    for (const team of teams) {
      if (team === from) continue;
      const full = team.members.length >= TEAM_MAX;
      const choice = button(full ? "full" : "", undefined, () => place(idx, team.id));
      choice.append(teamFace(team), el("span", "", team.name), el("small", "", full ? "꽉 참" : `${team.members.length}명`));
      choices.append(choice);
    }
    const more = el("div", "tray-more");
    if (from) more.append(button("text-btn", "팀에서 빼기", () => place(idx, NOBODY)));
    more.append(button("text-btn danger", "게임에서 내보내기", () => { askKick(dialog, { idx, name: nameOf(idx) }, kick); pick(null); }));
    tray.replaceChildren(head, choices, more);
  }

  function chip(idx) {
    const item = button("member", nameOf(idx));
    item.dataset.idx = idx;
    item.draggable = true;
    item.classList.toggle("off", !online.has(idx));
    if (!online.has(idx)) item.append(el("small", "", "끊김"));
    item.setAttribute("aria-pressed", String(idx === picked));
    return item;
  }

  /** hint: 위에 보여 줄 안내 한 줄 */
  function update({ teams: nextTeams, players, online: here, hint }) {
    put(say, hint);
    const next = JSON.stringify([nextTeams.map((team) => [team.id, team.members]), players.map((p) => [p.idx, p.name, here.has(p.idx)])]);
    if (next === key) return;
    key = next;
    teams = nextTeams;
    online = here;
    names = new Map(players.map((p) => [p.idx, p.name]));
    looseList = players.map((p) => p.idx).filter((idx) => !teamOf(teams, idx));
    if (picked !== null && !names.has(picked)) picked = null;
    loose.hidden = !looseList.length && picked === null;
    put(looseTitle, `팀 없는 사람 ${looseList.length}명`);
    looseChips.replaceChildren(...looseList.map(chip));
    fillIn.hidden = !looseList.length;
    grid.replaceChildren(...teams.map((team) => {
      const card = el("section", "team-card");
      card.dataset.team = team.id;
      card.style.setProperty("--team", team.color);
      const head = el("div", "team-card-head");
      head.append(teamFace(team), el("h4", "", team.name), el("span", "", `${team.members.length}명`));
      const list = el("div", "member-list");
      list.append(...team.members.map(chip));
      if (!team.members.length) list.append(el("p", "adm-empty", "아무도 없어요. 대진표에서 빠져요."));
      card.append(head, list);
      return card;
    }));
    drawTray();
  }
  return { node, update, looseCount: () => looseList.length, reset: () => pick(null) };
}

/** 팀 없는 사람을 인원이 적은 팀부터 채운다. 자리가 모자라면 남긴다 */
function spread(teams, people) {
  let next = teams;
  for (const idx of people) {
    const smallest = next.reduce((a, b) => (b.members.length < a.members.length ? b : a));
    next = moveMember(next, idx, smallest.id) ?? next;
  }
  return next;
}
