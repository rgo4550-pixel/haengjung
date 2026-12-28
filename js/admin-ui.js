// 관리자 화면의 겉모습: 로그인, 위쪽 줄, 게임 고르는 칸, 안내. 게임마다의 조작은 js/admin/<게임>-panel.js.
// 두 게임의 상태가 위쪽 칸에 늘 함께 보이고, 아래에는 고른 게임 하나만 크게 나온다(다른 게임을 잘못 누르지 않게).
//
// createAdminUI(root, handlers{login(password), call(id|null), net(id), retry(id)})
//   showLogin(err)  err는 Error 또는 {code} 또는 없음
//   showPanel()
//   update({rooms:{id: {state, players, online:Set, snapshot, ranking, elapsed, connected, adminActive, locked}}, call, connected})
//     locked  null이면 정상, "connecting"이면 여는 중, 그 밖에는 오류 이름
// 값이 바뀐 곳만 고치므로 자주 불러도 된다.
import { GAMES } from "./games.js";
import { art, button, draw, el, put } from "./ui/kit.js";
import { cardArt } from "./ui/select.js";
import { createDialog, joinCard } from "./admin/kit.js";
import { createRunPanel, runStatus } from "./admin/run-panel.js";
import { createTugPanel, tugStatus } from "./admin/tug-panel.js";

const PANELS = { run: [createRunPanel, runStatus], tug: [createTugPanel, tugStatus] };
const TAB_KEY = "hj-admin-tab";
// 아이콘: Phosphor Icons (MIT, © Phosphor Icons) device-mobile-camera
const ICON_PHONE = '<path fill="currentColor" d="M176,16H80A24,24,0,0,0,56,40V216a24,24,0,0,0,24,24h96a24,24,0,0,0,24-24V40A24,24,0,0,0,176,16ZM128,72a12,12,0,1,1,12-12A12,12,0,0,1,128,72Z"/>';

const LOGIN_ERRORS = {
  "wrong-password": "암호가 맞지 않아요. 다시 입력해 주세요.",
  unconfigured: "Firebase 설정이 비어 있어요. js/firebase-config.js를 먼저 채워 주세요.",
  "auth-disabled": "Firebase 콘솔에서 익명 로그인을 켜 주세요. (Authentication > 로그인 방법 > 익명)",
  offline: "인터넷 연결을 확인하고 다시 눌러 주세요.",
};
const LOCKED = {
  connecting: ["여는 중이에요", "잠시만 기다려 주세요."],
  rules: ["서버 규칙을 새로 게시해 주세요", "Firebase 콘솔의 Realtime Database > 규칙에 database.rules.json 내용을 붙여 넣고 '게시'를 누른 뒤, 아래 단추를 누르세요. 다른 게임은 지금도 할 수 있어요."],
  offline: ["연결하지 못했어요", "인터넷 연결을 확인하고 아래 단추를 누르세요."],
  other: ["이 게임을 열지 못했어요", "아래 단추를 눌러 보고, 계속 안 되면 화면을 새로고침해 주세요."],
};

export function createAdminUI(root, handlers) {
  const dialog = createDialog();
  let panel = null, tab = GAMES[0].id;

  function showLogin(err) {
    panel = null;
    const wrap = el("section", "adm-login");
    const form = el("form");
    const logo = el("img");
    logo.src = "assets/art/logo.svg";
    logo.alt = "행정초 오락실";
    const label = el("label", "", "관리자 암호");
    label.htmlFor = "password";
    const input = el("input");
    Object.assign(input, { id: "password", type: "password", autocomplete: "current-password" });
    const error = el("p", "adm-error", err ? LOGIN_ERRORS[err.code] || "로그인하지 못했어요. 다시 눌러 주세요." : "");
    error.setAttribute("role", "alert");
    const submit = el("button", "btn", "들어가기");
    submit.type = "submit";
    form.append(logo, el("h1", "", "관리자"), label, input, error, submit);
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
    try { tab = GAMES.find((game) => game.id === sessionStorage.getItem(TAB_KEY))?.id ?? tab; } catch { /* 저장 불가 환경 */ }
    const wrap = el("div", "adm");
    const head = el("header", "adm-head");
    const logo = el("img");
    logo.src = "assets/art/logo.svg";
    logo.alt = "행정초 오락실";
    const net = el("span", "adm-net", "연결됨");
    net.setAttribute("role", "status");
    const qr = button("text-btn", "입장 QR", () => {
      dialog.show("휴대폰으로 찍으면 입장해요", "", joinCard(), dialog.row(button("btn", "닫기", dialog.close)));
    });
    head.append(logo, el("h1", "", "관리자"), net, qr);

    const keep = el("p", "adm-keep");
    keep.append(draw("", "0 0 256 256", ICON_PHONE), el("span", "", "경기하는 동안 이 화면을 켜 두세요. 닫거나 화면이 꺼지면 모두의 경기가 멈춰요."));

    const tabs = el("div", "adm-tabs");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", "관리할 게임");
    const games = new Map();
    const stageBox = el("div");
    for (const game of GAMES) {
      const item = button("adm-tab", undefined, () => select(game.id));
      item.setAttribute("role", "tab");
      item.id = `tab-${game.id}`;
      const [back, front] = cardArt(game.id);
      const picture = el("span", "adm-tab-pic");
      picture.append(art(back), art(front));
      const words = el("span", "adm-tab-words");
      const count = el("b", "", "0명"), status = el("small", "", "");
      words.append(el("strong", "", game.title), count, status);
      const calling = el("span", "adm-tab-call", "부르는 중");
      item.append(picture, words, calling);
      tabs.append(item);

      const section = el("section", "adm-game");
      section.setAttribute("role", "tabpanel");
      section.setAttribute("aria-labelledby", item.id);
      // 다른 기기에서 관리자 화면을 열면 진행은 그쪽이 맡는다
      const taken = el("p", "adm-taken", "다른 기기의 관리자 화면이 이 게임을 진행하고 있어요. 여기서 시작 같은 단추를 누르면 이 화면으로 넘어와요.");
      taken.setAttribute("role", "alert");
      taken.hidden = true;
      const callBox = el("div", "adm-call");
      const callText = el("p");
      const callButton = button("btn quiet", "", () => dialog.run(() => handlers.call(callBox.classList.contains("on") ? null : game.id)));
      callBox.append(art("horn"), callText, callButton);
      const locked = el("div", "adm-box adm-locked");
      const lockedTitle = el("h2", "adm-phase"), lockedBody = el("p", "adm-note");
      const retry = button("btn", "다시 열기", async () => { retry.disabled = true; await dialog.run(() => handlers.retry(game.id)); retry.disabled = false; });
      locked.append(lockedTitle, lockedBody, retry);
      const [create, statusOf] = PANELS[game.id];
      const body = create({ net: handlers.net(game.id), dialog });
      section.append(taken, callBox, locked, body.node);
      stageBox.append(section);
      games.set(game.id, { game, item, count, status, statusOf, calling, section, taken, callBox, callText, callButton, locked, lockedTitle, lockedBody, retry, body });
    }
    wrap.append(head, keep, tabs, stageBox);
    root.replaceChildren(wrap);
    panel = { net, games };
    select(tab);
  }

  function select(id) {
    tab = id;
    try { sessionStorage.setItem(TAB_KEY, id); } catch { /* 저장 불가 환경 */ }
    for (const [key, { item, section }] of panel.games) {
      item.setAttribute("aria-selected", String(key === id));
      section.hidden = key !== id;
    }
  }

  function update({ rooms, call, connected }) {
    if (!panel) return;
    put(panel.net, connected ? "연결됨" : "연결 끊김, 다시 연결하는 중");
    panel.net.classList.toggle("bad", !connected);
    for (const [id, p] of panel.games) {
      const room = rooms[id];
      const open = !room.locked && room.state;
      put(p.count, open ? `${room.online.size}명` : "");
      put(p.status, open ? p.statusOf(room) : room.locked === "connecting" || !room.locked ? "여는 중" : "준비가 필요해요");
      const busy = Boolean(open) && (room.state.phase === "racing" || room.state.phase === "match");
      p.item.classList.toggle("busy", busy);
      const called = call === id;
      p.calling.hidden = !called;
      p.callBox.classList.toggle("on", called);
      p.callBox.hidden = !open || busy;
      put(p.callText, called ? "휴대폰에 안내를 띄우고 있어요." : `모두 ${p.game.title} 대기실로 오게 안내를 띄워요.`);
      put(p.callButton, called ? "그만 부르기" : "모두 부르기");
      p.taken.hidden = !open || room.adminActive;
      p.locked.hidden = Boolean(open);
      p.body.node.hidden = !open;
      if (!open) {
        const [title, body] = LOCKED[room.locked ?? "connecting"] ?? LOCKED.other;
        put(p.lockedTitle, title);
        put(p.lockedBody, body);
        p.retry.hidden = !room.locked || room.locked === "connecting";
      } else p.body.update(room);
    }
  }

  return { showLogin, showPanel, update };
}
