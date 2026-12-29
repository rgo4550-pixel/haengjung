// 관리자 화면 파일들이 함께 쓰는 도구: 진행 카드, 되묻는 창, 오류 안내, 참가자 목록, 모두의 위치, QR.
import { qrcode } from "../vendor/qrcode.mjs";
import { button, el, face, put } from "../ui/kit.js";

const ACTION_ERRORS = {
  "no-players": ["아직 시작할 수 없어요", "접속한 사람이 모자라요. 참가자가 들어온 뒤 다시 눌러 주세요."],
  "already-racing": ["경기 중이에요", "지금 경기가 끝난 뒤에 다시 눌러 주세요."],
  "not-admin": ["관리자 권한이 없어요", "이 화면을 새로고침하고 다시 로그인해 주세요."],
  "one-team": ["팀이 하나뿐이에요", "줄다리기를 하려면 사람이 있는 팀이 둘 이상이어야 해요."],
  "bad-teams": ["팀을 바꾸지 못했어요", "한 팀에는 10명까지 들어갈 수 있어요."],
  "already-started": ["지금은 팀 수를 바꿀 수 없어요", "대회가 끝난 뒤에 바꿔 주세요."],
  "not-ready": ["화면이 이미 넘어갔어요", "지금 단계를 확인하고 다시 눌러 주세요."],
  stale: ["다른 관리자 화면이 먼저 바꿨어요", "바뀐 내용을 확인하고 다시 눌러 주세요."],
  rules: ["서버 규칙을 새로 게시해 주세요", "Firebase 콘솔의 Realtime Database > 규칙에 database.rules.json 내용을 붙여 넣고 게시하면 돼요."],
};

/** 화면 가운데 창 하나로 묻고 알린다 */
export function createDialog() {
  const dialog = el("dialog", "adm-dialog");
  document.body.append(dialog);
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });

  function show(title, body, ...rest) {
    if (dialog.open) dialog.close();
    dialog.classList.remove("wide");
    const heading = el("h2", "", title);
    heading.id = "admDialogTitle";
    dialog.setAttribute("aria-labelledby", heading.id);
    dialog.replaceChildren(heading, ...(body ? [el("p", "", body)] : []), ...rest);
    dialog.showModal();
  }
  const row = (...buttons) => {
    const node = el("div", `adm-dialog-row${buttons.length === 1 ? " one" : ""}`);
    node.append(...buttons);
    return node;
  };
  const notify = (title, body) => show(title, body, row(button("btn", "확인", () => dialog.close())));

  /** 되돌릴 수 없는 일은 한 번 더 묻는다. '취소'가 먼저 선택되어 있다 */
  function ask(title, body, yes, action) {
    show(title, body, row(button("btn quiet", "취소", () => dialog.close()), button("btn", yes, () => { dialog.close(); run(action); })));
  }
  /** 서버에 시키고, 안 되면 까닭을 알린다 */
  async function run(action) {
    try {
      await action();
      return true;
    } catch (reason) {
      if (!ACTION_ERRORS[reason?.code]) console.error(reason);
      notify(...(ACTION_ERRORS[reason?.code] ?? ["처리하지 못했어요", "인터넷 연결을 확인하고 다시 눌러 주세요."]));
      return false;
    }
  }
  /** 교실 화면에 띄워 멀리서도 찍을 수 있는 큰 QR */
  function showJoin() {
    show("휴대폰으로 찍으면 입장해요", "", joinCard(), row(button("btn", "닫기", () => dialog.close())));
    dialog.classList.add("wide");
  }
  return { show, showJoin, notify, ask, run, row, close: () => dialog.close() };
}

/** 단계가 넘어간 직후에는 잠깐 잠근다. 두 번 누르다가 다음 단계의 단추까지 눌리지 않게 */
export function createMainButton(run) {
  let act = null, step = "", freeAt = 0, busy = false;
  const label = el("span"), sub = el("small");
  const node = button("btn main-btn", undefined, async () => {
    if (busy || !act || performance.now() < freeAt) return;
    busy = node.disabled = true;
    await run(act);
    busy = false;
  });
  node.append(label, sub);
  return {
    node,
    /** key가 바뀌면 새 단계로 본다 */
    set({ key, text, hint = "", action, enabled = true }) {
      if (key !== step) { step = key; freeAt = performance.now() + 900; }
      act = action;
      put(label, text);
      put(sub, hint);
      sub.hidden = !hint;
      const off = !enabled || busy || performance.now() < freeAt;
      if (node.disabled !== off) node.disabled = off;
    },
  };
}

/**
 * 세 게임이 똑같이 쓰는 진행 카드. 위에서부터 단계, 지금 상황, 큰 숫자, 게임마다의 그림(body), 안내 한 줄,
 * 그리고 언제나 같은 자리에 있는 '다음에 할 일' 단추(dock). 휴대폰에서는 dock이 화면 아래에 붙는다.
 */
export function createStage({ steps, dialog }) {
  const node = el("div", "adm-panel"), side = el("div", "adm-side");
  const main = el("section", "adm-box adm-main");
  const strip = el("ol", "steps");
  const items = steps.map((text) => el("li", "", text));
  strip.append(...items);
  const title = el("h2", "adm-phase");
  title.setAttribute("aria-live", "polite");
  const numbers = el("dl", "adm-stats");
  const body = el("div", "adm-body");
  const note = el("p", "adm-note");
  const dock = el("div", "adm-dock");
  const go = createMainButton(dialog.run);
  const auto = el("p", "adm-auto"); // 누를 것이 없을 때 그 자리에서 다음 일을 알려 준다
  const more = el("div", "adm-more");
  dock.append(go.node, auto, more);
  main.append(strip, title, numbers, body, note, dock);
  node.append(main, side);

  const cells = [];
  /** list: [[이름, 값, 단위, 빨갛게?], …] */
  function stats(list) {
    while (cells.length < list.length) {
      const box = el("div"), label = el("dt"), value = el("dd"), number = el("b"), unit = el("small");
      value.append(number, unit);
      box.append(label, value);
      numbers.append(box);
      cells.push({ box, label, number, unit });
    }
    numbers.hidden = !list.length;
    cells.forEach(({ box, label, number, unit }, i) => {
      box.hidden = !list[i];
      if (!list[i]) return;
      const [name, value, tail = "", hot = false] = list[i];
      put(label, name);
      put(number, String(value));
      put(unit, tail);
      box.classList.toggle("hot", hot);
    });
  }
  return {
    node, main, side, body, go, stats,
    /** 곁단추를 넣는다. 보이고 숨기는 것은 각자 hidden으로 */
    addMore: (...buttons) => more.append(...buttons),
    /** 되돌릴 수 없는 일은 카드 맨 아래에 따로 */
    addApart: (item) => main.append(item),
    /** live: 경기 중이면 어두운 전광판. wait: 단추 대신 보여 줄 말 */
    show({ step, text, say = "", live = false, wait = "" }) {
      items.forEach((item, i) => {
        item.className = i === step ? "on" : i < step ? "done" : "";
        if (i === step) item.setAttribute("aria-current", "step"); else item.removeAttribute("aria-current");
      });
      put(title, text);
      title.hidden = !text;
      put(note, say);
      note.hidden = !say;
      main.classList.toggle("live", live);
      put(auto, wait);
      auto.hidden = !wait;
      go.node.hidden = Boolean(wait);
      dock.classList.toggle("waiting", Boolean(wait));
      more.hidden = [...more.children].every((item) => item.hidden);
    },
  };
}

/** 모으는 단계: 부르기 → 시작. 세 게임이 같은 순서로 움직인다 */
export function createGathering({ stage, dialog }) {
  let gather = null, startNow = null;
  const skip = button("btn quiet", "", () => dialog.run(startNow));
  const stop = button("btn quiet", "그만 부르기", () => dialog.run(() => gather.stop()));
  const close = button("btn quiet", "다른 게임 결과 닫기", () => dialog.run(() => gather.closeResults()));
  skip.hidden = stop.hidden = close.hidden = true;
  stage.addMore(skip, close, stop);
  return {
    hide() { skip.hidden = stop.hidden = close.hidden = true; },
    /** gather: js/admin-ui.js가 주는 부르기 상태. start: 다음 단추 {text, hint, action}, least: 필요한 인원 */
    update({ gather: next, players, online, connected, start, least }) {
      gather = next;
      startNow = start.action;
      const { called, results, elsewhere } = gather;
      const enough = online.size >= least, gone = players.length - online.size;
      if (called) stage.go.set({ key: "start", text: start.text, hint: enough ? start.hint : `${least === 1 ? "한" : "두"} 명 이상 들어오면 누를 수 있어요`, action: start.action, enabled: enough && connected });
      else stage.go.set({ key: "call", text: "모두 부르기", hint: results.length ? "다른 게임의 결과 화면을 닫고 불러요" : "모두의 휴대폰에 안내가 떠요", action: gather.call, enabled: connected });
      skip.hidden = called || !enough;
      put(skip, `부르지 않고 ${start.text}`);
      stop.hidden = !called;
      close.hidden = !called || !results.length; // 다른 게임의 결과를 보는 사람에게는 부르는 안내가 뜨지 않는다
      skip.disabled = stop.disabled = close.disabled = !connected;
      return gone ? `연결이 끊긴 ${gone}명은 빼고 시작해요.`
        : called && results.length ? `${results.reduce((n, r) => n + r.count, 0)}명은 아직 다른 게임의 결과를 보고 있어요.`
          : called && elsewhere ? `다른 게임 대기실에 ${elsewhere}명이 더 있어요.` : "";
    },
  };
}

/** 이름 목록. 대기실에서는 이름표(누르면 내보내기), 경기와 결과에서는 순위 */
export function createPeople({ dialog, kick, clearAll }) {
  const node = el("section", "adm-box adm-people");
  const title = el("h3", "", "참가자");
  const hint = el("small", "", "이름을 누르면 내보낼 수 있어요");
  const head = el("div", "adm-people-head");
  const clear = button("text-btn danger", "모두 내보내기", () => dialog.ask("모두 내보낼까요?", "이 게임의 참가자가 전부 빠지고, 다시 하려면 닉네임부터 입력해야 해요.", "모두 내보내기", clearAll));
  head.append(title, hint, clear);
  const list = el("ol", "adm-list");
  const empty = el("p", "adm-empty");
  node.append(head, list, empty);
  let key = "";

  const nameTag = (row) => {
    const item = el("li"), tag = button(row.off ? "off" : "", undefined, () => askKick(dialog, row, kick));
    tag.append(face(row.idx), el("span", "", row.name));
    if (row.off) tag.append(el("small", "", "끊김"));
    tag.dataset.idx = row.idx;
    tag.setAttribute("aria-label", `${row.name} 내보내기`);
    item.append(tag);
    return item;
  };
  const rankRow = (row) => {
    const item = el("li", row.off ? "off" : "");
    item.append(el("span", `no p${row.no}`, String(row.no)), face(row.idx), el("span", "who", row.name), el("span", "state", row.text));
    return item;
  };

  /** rows: [{idx, name, no, text, off}], tags: 이름표로 보일지, none: 비었을 때의 말 */
  function update({ heading, rows, tags = false, none = "아직 아무도 없어요" }) {
    put(title, heading);
    put(empty, none);
    clear.hidden = hint.hidden = !tags || !rows.length;
    const next = JSON.stringify([tags, rows]);
    if (next === key) return;
    key = next;
    empty.hidden = rows.length > 0;
    list.hidden = !rows.length;
    // 목록을 다시 그려도 스크롤과 포커스를 잃지 않게 한다
    const focused = list.contains(document.activeElement) ? document.activeElement.dataset.idx : null;
    const scroll = list.scrollTop;
    list.className = `adm-list ${tags ? "tags" : "ranks"}`;
    list.replaceChildren(...rows.map(tags ? nameTag : rankRow));
    list.scrollTop = scroll;
    if (focused) list.querySelector(`[data-idx="${focused}"]`)?.focus({ preventScroll: true });
  }
  return { node, update };
}
export const askKick = (dialog, { idx, name }, kick) => dialog.ask(`${name} 님을 내보낼까요?`, "닉네임을 다시 입력하면 또 들어올 수 있어요.", "내보내기", () => kick(idx));
export const lobbyRows = (players, online) => [...players].sort((a, b) => a.idx - b.idx).map((p) => ({ idx: p.idx, name: p.name, off: !online.has(p.idx) }));

/** 경기 중 앞선 열 명. 도착한 순서, 그다음 간 거리 */
export function leaders({ state, players, online, snapshot }, timeText) {
  const names = new Map(players.map((p) => [p.idx, p.name]));
  const x = snapshot?.x, finish = snapshot?.finish;
  const time = (idx) => finish?.get(idx) ?? Infinity;
  return [...(state.entrants ?? [])]
    .sort((a, b) => (time(a) === time(b) ? (x ? x[b] - x[a] : a - b) : time(a) - time(b)))
    .slice(0, 10)
    .map((idx, i) => ({ idx, name: names.get(idx) ?? "나간 선수", no: i + 1, off: !online.has(idx), text: finish?.has(idx) ? timeText(finish.get(idx)) : x ? `${Math.max(0, Math.floor(x[idx]))}m` : "" }));
}

/** 모두의 위치를 한눈에: 왼쪽이 출발, 오른쪽이 도착(end에 그림을 주면 그 그림). 선두에게는 이름표가 붙는다 */
export function createTrack({ goal, cls, end = el("span", "adm-track-goal", "도착") }) {
  const node = el("div", `adm-track ${cls}`);
  node.setAttribute("role", "img");
  node.setAttribute("aria-label", "모든 참가자의 위치");
  const field = el("div", "adm-track-field");
  const tag = el("b", "adm-track-tag");
  field.append(tag);
  node.append(field, end);
  const dots = new Map(); // 자리 번호 → {dot, caught, hitAt}
  return {
    node,
    update({ entrants, players, snapshot }) {
      const here = new Set(entrants);
      for (const [idx, { dot }] of dots) if (!here.has(idx)) { dot.remove(); dots.delete(idx); }
      let lead = -1, far = 0.5;
      entrants.forEach((idx, i) => {
        let one = dots.get(idx);
        if (!one) {
          one = { dot: face(idx), caught: 0, hitAt: -1e9 };
          one.dot.style.top = `${(((i * 5) % 9) + 0.5) / 9 * 100}%`;
          field.append(one.dot);
          dots.set(idx, one);
        }
        const x = Math.max(0, snapshot?.x[idx] ?? 0), caught = snapshot?.caught?.[idx] ?? 0;
        one.dot.style.left = `${Math.min(1, x / goal) * 100}%`;
        if (caught > one.caught) one.hitAt = performance.now();
        one.caught = caught;
        one.dot.classList.toggle("hit", performance.now() - one.hitAt < 1500);
        if (x > far && !snapshot.finish.has(idx)) { far = x; lead = idx; }
      });
      tag.hidden = lead < 0;
      if (lead < 0) return;
      const { style } = dots.get(lead).dot;
      put(tag, players.find((p) => p.idx === lead)?.name ?? "");
      tag.style.left = style.left;
      tag.style.top = style.top;
    },
  };
}

/** 입장 QR과 주소 */
export function joinCard(enlarge) {
  const node = el("section", "adm-box adm-join");
  const url = new URL("./", location.href).href;
  const link = el("p", "adm-link", url);
  const copy = button("text-btn", "주소 복사", async () => {
    try {
      await navigator.clipboard.writeText(url);
      copy.textContent = "복사했어요";
    } catch {
      getSelection().selectAllChildren(link);
      copy.textContent = "주소를 길게 눌러 복사하세요";
    }
    setTimeout(() => { copy.textContent = "주소 복사"; }, 1800);
  });
  const words = el("div", "adm-join-words");
  words.append(el("h3", "", "QR을 찍으면 입장해요"), link);
  const buttons = el("div", "adm-join-buttons");
  if (enlarge) buttons.append(button("text-btn", "크게 보기", enlarge));
  buttons.append(copy);
  words.append(buttons);
  node.append(drawQR(url), words);
  return node;
}
function drawQR(url) {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const size = qr.getModuleCount(), quiet = 3, dot = 8;
  const canvas = el("canvas", "qr");
  canvas.width = canvas.height = (size + quiet * 2) * dot;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "게임 입장 QR 코드");
  const g = canvas.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.width);
  g.fillStyle = "#2a1e38";
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
    if (qr.isDark(row, col)) g.fillRect((col + quiet) * dot, (row + quiet) * dot, dot, dot);
  }
  return canvas;
}
