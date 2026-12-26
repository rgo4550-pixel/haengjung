// 관리자 화면. 로그인, 참가자 관리, 시작, 진행 상황을 보여준다.
//
// createAdminUI(root, handlers{login(password), start, finishNow, lobby, kick(idx), clearAll})
//   showLogin(err)  err는 Error 또는 {code} 또는 없음
//   update({state, roster, online, finishCount, elapsed, connected, snapshot, ranking})
//     online    접속 중인 idx의 Set 또는 배열(없으면 모두 접속 중으로 본다)
//     adminActive  false면 다른 관리자 화면이 중계를 맡은 상태(안내를 띄운다)
//     elapsed   출발 뒤 ms (음수면 카운트다운 중)
//     snapshot  net의 'snapshot' 값. 있으면 경기 중 순위를 보여준다(선택)
//     ranking   net의 'ranking' 값. 있으면 끝난 뒤 기록을 보여준다(선택)
// 값이 바뀐 곳만 고치므로 자주 불러도 된다.
import { qrcode } from "./vendor/qrcode.mjs";
import { MAX_PLAYERS } from "./config.js";

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(cls, text, onClick) {
  const node = el("button", cls, text);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}
function put(node, text) {
  if (node.textContent !== text) node.textContent = text;
}
// 아이콘: Phosphor Icons (MIT, © Phosphor Icons) device-mobile-camera
const ICON_PHONE = '<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M176,16H80A24,24,0,0,0,56,40V216a24,24,0,0,0,24,24h96a24,24,0,0,0,24-24V40A24,24,0,0,0,176,16ZM128,72a12,12,0,1,1,12-12A12,12,0,0,1,128,72Z"/></svg>';
const seconds = (ms) => (Number.isFinite(ms) ? `${(ms / 1000).toFixed(2)}초` : "기록 없음");

const LOGIN_ERRORS = {
  "wrong-password": "암호가 맞지 않아요. 다시 입력해 주세요.",
  unconfigured: "Firebase 설정이 비어 있어요. js/firebase-config.js를 먼저 채워 주세요.",
  "auth-disabled": "Firebase 콘솔에서 익명 로그인을 켜 주세요. (Authentication > 로그인 방법 > 익명)",
  offline: "인터넷 연결을 확인하고 다시 눌러 주세요.",
};
const ACTION_ERRORS = {
  "no-players": ["아직 시작할 수 없어요", "접속해 있는 참가자가 한 명도 없어요. 참가자가 들어온 뒤 다시 눌러 주세요."],
  "already-racing": ["이미 달리는 중이에요", "지금 경기가 끝난 뒤에 다시 시작할 수 있어요."],
  "not-admin": ["관리자 권한이 없어요", "이 화면을 새로고침하고 다시 로그인해 주세요."],
};

export function createAdminUI(root, handlers) {
  let panel = null;
  const dialog = el("dialog", "adm-dialog");
  document.body.append(dialog);

  // 되돌릴 수 없는 일은 화면 안에서 한 번 더 묻는다
  function confirmIn(title, body, yes, action) {
    const buttons = el("div");
    buttons.append(button("btn quiet", "취소", () => dialog.close()), button("btn", yes, () => { dialog.close(); run(action); }));
    const heading = el("h2", "", title);
    heading.id = "admDialogTitle";
    dialog.setAttribute("aria-labelledby", heading.id);
    dialog.replaceChildren(heading, el("p", "", body), buttons);
    dialog.showModal();
  }
  function notify(title, body) {
    const ok = button("btn", "확인", () => dialog.close());
    ok.style.gridColumn = "1 / -1";
    const row = el("div");
    row.append(ok);
    if (dialog.open) dialog.close();
    dialog.replaceChildren(el("h2", "", title), el("p", "", body), row);
    dialog.showModal();
  }
  async function run(action) {
    try {
      await action();
      return true;
    } catch (reason) {
      if (!ACTION_ERRORS[reason?.code]) console.error(reason);
      notify(...(ACTION_ERRORS[reason?.code] || ["처리하지 못했어요", "인터넷 연결을 확인하고 다시 눌러 주세요."]));
      return false;
    }
  }

  function showLogin(err) {
    panel = null;
    const wrap = el("section", "adm-login");
    const form = el("form");
    const logo = el("img");
    logo.src = "assets/emblem.webp";
    logo.alt = "";
    const label = el("label", "", "관리자 암호");
    label.htmlFor = "password";
    const input = el("input");
    Object.assign(input, { id: "password", type: "password", autocomplete: "current-password" });
    const error = el("p", "adm-error", err ? LOGIN_ERRORS[err.code] || "로그인하지 못했어요. 다시 눌러 주세요." : "");
    error.setAttribute("role", "alert");
    const submit = el("button", "btn", "들어가기");
    submit.type = "submit";
    form.append(logo, el("h1", "", "행정초 달리기 왕 관리자"), label, input, error, submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      if (!input.value) {
        error.textContent = "관리자 암호를 입력해 주세요.";
        input.focus();
        return;
      }
      submit.disabled = true;
      submit.textContent = "확인하는 중";
      try {
        await handlers.login(input.value);
      } catch (reason) {
        error.textContent = LOGIN_ERRORS[reason?.code] || "로그인하지 못했어요. 다시 눌러 주세요.";
      }
      submit.disabled = false;
      submit.textContent = "들어가기";
    });
    wrap.append(form);
    root.replaceChildren(wrap);
    input.focus();
  }

  function showPanel() {
    const wrap = el("section", "adm");
    const head = el("header", "adm-head");
    const logo = el("img");
    logo.src = "assets/emblem.webp";
    logo.alt = "";
    const net = el("span", "adm-net", "연결됨");
    net.setAttribute("role", "status");
    head.append(logo, el("h1", "", "달리기 왕 관리자"), net);

    const keep = el("p", "adm-keep");
    keep.innerHTML = ICON_PHONE;
    keep.append(el("span", "", "경기가 끝날 때까지 이 화면을 켜 두세요. 이 화면이 모두의 위치를 전달해서, 닫거나 화면이 꺼지면 경기가 멈춘 것처럼 보여요."));

    // 다른 기기에서 관리자 화면을 열면 중계는 그쪽이 맡는다
    const taken = el("p", "adm-taken", "다른 기기의 관리자 화면이 경기를 진행하고 있어요. 이 화면에서 시작 같은 버튼을 누르면 여기로 넘어와요.");
    taken.setAttribute("role", "alert");
    taken.hidden = true;

    // 진행
    const main = el("div", "adm-box adm-main");
    const phase = el("h2", "adm-phase", "");
    phase.setAttribute("aria-live", "polite");
    const big = el("p", "adm-big");
    const bigValue = el("span", "", "0");
    const bigUnit = el("small", "", "명");
    big.append(bigValue, bigUnit);
    const note = el("p", "adm-note", "");
    const bar = el("div", "adm-bar");
    const fill = el("i");
    bar.append(fill);
    const start = button("btn start-btn", "시작", async () => {
      start.disabled = true;
      panel.pending = true;
      if (!(await run(() => handlers.start()))) panel.pending = false;
      // 눌렀는데 경기가 시작되지 않으면 다시 누를 수 있게 한다
      setTimeout(() => { if (panel) panel.pending = false; }, 3000);
    });
    const stop = button("btn quiet", "강제로 끝내기", () => confirmIn("지금 경기를 끝낼까요?", "아직 달리는 사람은 지금 위치 순서대로 순위가 정해져요.", "끝내기", () => handlers.finishNow()));
    const again = button("btn", "다시 하기", () => run(() => handlers.lobby()));
    main.append(phase, big, bar, note, start, stop, again);

    // 입장 QR
    const join = el("div", "adm-box adm-join");
    const url = new URL("./", location.href).href;
    const link = el("p", "adm-link", url);
    const copy = button("btn quiet", "주소 복사", async () => {
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = "복사했어요";
      } catch {
        getSelection().selectAllChildren(link);
        copy.textContent = "주소를 길게 눌러 복사하세요";
      }
      setTimeout(() => { copy.textContent = "주소 복사"; }, 1800);
    });
    join.append(el("h2", "", "QR을 찍으면 입장해요"), drawQR(url), link, copy);

    // 참가자
    const people = el("div", "adm-box adm-people");
    const peopleTitle = el("h2", "", "참가자");
    const list = el("ol", "adm-list");
    const empty = el("p", "adm-empty", "아직 아무도 없어요. QR이나 주소를 알려 주세요.");
    const clear = button("btn quiet", "전원 내보내기", () => confirmIn("모두 내보낼까요?", "참가자가 전부 빠지고, 다시 하려면 닉네임부터 입력해야 해요.", "내보내기", () => handlers.clearAll()));
    people.append(peopleTitle, list, empty, clear);

    wrap.append(head, taken, keep, main, join, people);
    // 넓은 화면에서는 참가자 목록이 오른쪽 열
    people.classList.add("adm-side");
    root.replaceChildren(wrap);
    panel = { taken, keep, net, phase, big, bigValue, bigUnit, note, bar, fill, start, stop, again, join, people, peopleTitle, list, empty, clear, main, pending: false, listKey: "" };
    if (matchMedia("(min-width: 820px)").matches) main.after(people);
  }

  function update({ state, roster, online, finishCount = 0, elapsed = 0, connected = true, adminActive = true, snapshot, ranking }) {
    if (!panel || !state) return;
    const isOnline = online == null || typeof online === "number" ? () => true : (idx) => (online.has ? online.has(idx) : online.includes(idx));
    const players = [...(roster?.values() || [])];
    const here = players.reduce((sum, player) => sum + (isOnline(player.idx) ? 1 : 0), 0);
    const { phase } = state;
    const entrants = state.entrants?.length || 0;
    const p = panel;

    put(p.net, connected ? "연결됨" : "연결 끊김, 다시 연결하는 중");
    p.net.classList.toggle("bad", !connected);
    p.taken.hidden = adminActive;
    p.keep.hidden = !adminActive;
    p.start.hidden = p.join.hidden = phase !== "lobby";
    p.stop.hidden = p.bar.hidden = phase !== "racing";
    p.again.hidden = phase !== "ceremony";
    p.clear.hidden = phase === "racing";
    p.clear.disabled = players.length === 0;
    put(p.peopleTitle, phase === "lobby" ? `참가자 ${players.length}명` : phase === "racing" ? "지금 순위" : "최종 순위");

    if (phase === "lobby") {
      put(p.phase, "모인 사람");
      put(p.bigValue, String(here));
      put(p.bigUnit, "명");
      put(p.note, !here ? "한 명 이상 들어오면 시작할 수 있어요." : players.length > here ? `연결이 끊긴 ${players.length - here}명은 이번 판에서 빠져요.` : `최대 ${MAX_PLAYERS}명까지 들어올 수 있어요.`);
      p.start.disabled = !here || !connected || p.pending;
    } else if (phase === "racing") {
      put(p.phase, elapsed < 0 ? "곧 출발해요" : "달리는 중");
      put(p.bigValue, elapsed < 0 ? String(Math.ceil(-elapsed / 1000)) : (elapsed / 1000).toFixed(1));
      put(p.bigUnit, "초");
      put(p.note, `${entrants}명 중 ${finishCount}명이 들어왔어요. 꼴찌까지 들어오면 시상식이 저절로 열려요.`);
      p.fill.style.transform = `scaleX(${entrants ? finishCount / entrants : 0})`;
      p.pending = false;
    } else {
      put(p.phase, "경기가 끝났어요");
      put(p.bigValue, String(ranking?.length || entrants));
      put(p.bigUnit, "명 완주");
      put(p.note, "참가자 화면에서 시상식과 순위표가 나오고 있어요. 다 보고 나면 '다시 하기'를 누르세요.");
    }
    renderList(phase, players, isOnline, state, snapshot, ranking);
  }

  // 줄은 내용이 바뀔 때만 다시 그린다
  function renderList(phase, players, isOnline, state, snapshot, ranking) {
    let rows;
    if (phase === "lobby") {
      rows = players.sort((a, b) => a.idx - b.idx).map((v, i) => ({ idx: v.idx, name: v.name, no: i + 1, off: !isOnline(v.idx), text: isOnline(v.idx) ? "" : "연결 끊김", kick: true }));
    } else if (phase === "ceremony" && ranking) {
      rows = ranking.map((v, i) => ({ idx: v.idx, name: v.name, no: i + 1, text: seconds(v.finishMs) }));
    } else {
      const names = new Map(players.map((v) => [v.idx, v.name]));
      const x = snapshot?.x;
      const finish = snapshot?.finish;
      const time = (idx) => finish?.get(idx) ?? Infinity;
      rows = [...(state.entrants || [])]
        .sort((a, b) => (time(a) === time(b) ? (x ? x[b] - x[a] : a - b) : time(a) - time(b)))
        .slice(0, 10)
        .map((idx, i) => ({ idx, name: names.get(idx) || "나간 선수", no: i + 1, off: !isOnline(idx), text: finish?.has(idx) ? seconds(finish.get(idx)) : x ? `${Math.max(0, Math.floor(x[idx]))}m` : "" }));
    }
    const key = phase + JSON.stringify(rows);
    if (key === panel.listKey) return;
    panel.listKey = key;
    panel.empty.hidden = rows.length > 0;
    // 목록을 다시 그려도 스크롤과 포커스를 잃지 않게 한다
    const focused = panel.list.contains(document.activeElement) ? document.activeElement.dataset.idx : null;
    const scroll = panel.list.scrollTop;
    panel.list.replaceChildren(...rows.map((row) => {
      const item = el("li", row.off ? "off" : "");
      item.append(el("span", "no", String(row.no)), el("span", "who", row.name));
      if (row.text) item.append(el("span", "state", row.text));
      if (row.kick) {
        const out = button("", "내보내기", () => confirmIn(`${row.name} 님을 내보낼까요?`, "닉네임을 다시 입력하면 또 들어올 수 있어요.", "내보내기", () => handlers.kick(row.idx)));
        out.dataset.idx = row.idx;
        out.setAttribute("aria-label", `${row.name} 내보내기`);
        item.append(out);
      }
      return item;
    }));
    panel.list.scrollTop = scroll;
    if (focused) panel.list.querySelector(`[data-idx="${focused}"]`)?.focus({ preventScroll: true });
  }

  function showFatal(title, body) {
    panel = null;
    const wrap = el("section", "adm-login");
    const form = el("form");
    form.append(el("h1", "", title), el("p", "", body), button("btn", "다시 열기", () => location.reload()));
    wrap.append(form);
    root.replaceChildren(wrap);
  }

  return { showLogin, showPanel, update, showFatal };
}

function drawQR(url) {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const size = qr.getModuleCount();
  const quiet = 3;
  const dot = 8;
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
