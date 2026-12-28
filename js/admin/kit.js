// 관리자 화면 파일들이 함께 쓰는 도구: 되묻는 창, 오류 안내, 참가자 목록, QR.
import { qrcode } from "../vendor/qrcode.mjs";
import { button, el, put } from "../ui/kit.js";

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
  return { show, notify, ask, run, row, close: () => dialog.close() };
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

/** 참가자 이름 목록. 내보내기는 한 번 더 묻는다 */
export function createPeople({ dialog, kick, clearAll }) {
  const node = el("section", "adm-box adm-people");
  const title = el("h3", "", "참가자");
  const list = el("ol", "adm-list");
  const empty = el("p", "adm-empty", "아직 아무도 없어요. QR이나 주소를 알려 주세요.");
  const clear = button("text-btn danger", "모두 내보내기", () => dialog.ask("모두 내보낼까요?", "이 게임의 참가자가 전부 빠지고, 다시 하려면 닉네임부터 입력해야 해요.", "모두 내보내기", clearAll));
  node.append(title, list, empty, clear);
  let key = "";

  /** rows: [{idx, name, no, text, off, kick}] */
  function update({ heading, rows, canClear }) {
    put(title, heading);
    clear.hidden = !canClear;
    const next = JSON.stringify(rows);
    if (next === key) return;
    key = next;
    empty.hidden = rows.length > 0;
    // 목록을 다시 그려도 스크롤과 포커스를 잃지 않게 한다
    const focused = list.contains(document.activeElement) ? document.activeElement.dataset.idx : null;
    const scroll = list.scrollTop;
    list.replaceChildren(...rows.map((row) => {
      const item = el("li", row.off ? "off" : "");
      item.append(el("span", "no", String(row.no)), el("span", "who", row.name));
      if (row.text) item.append(el("span", "state", row.text));
      if (row.kick) {
        const out = button("", "내보내기", () => askKick(dialog, row, kick));
        out.dataset.idx = row.idx;
        out.setAttribute("aria-label", `${row.name} 내보내기`);
        item.append(out);
      }
      return item;
    }));
    list.scrollTop = scroll;
    if (focused) list.querySelector(`[data-idx="${focused}"]`)?.focus({ preventScroll: true });
  }
  return { node, update };
}
export const askKick = (dialog, { idx, name }, kick) => dialog.ask(`${name} 님을 내보낼까요?`, "닉네임을 다시 입력하면 또 들어올 수 있어요.", "내보내기", () => kick(idx));
export const lobbyRows = (players, online) => [...players].sort((a, b) => a.idx - b.idx)
  .map((p, i) => ({ idx: p.idx, name: p.name, no: i + 1, off: !online.has(p.idx), text: online.has(p.idx) ? "" : "연결 끊김", kick: true }));

/** 입장 QR과 주소 */
export function joinCard() {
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
  node.append(el("h3", "", "QR을 찍으면 입장해요"), drawQR(url), link, copy);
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
