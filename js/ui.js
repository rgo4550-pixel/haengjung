// 참가자 화면의 공통 부분과 달리기왕 화면. 그림은 scene.js, 버튼과 효과는 fx.js가 맡고 여기는 글자와 화면 전환만 맡는다.
//   js/ui/kit.js     화면 파일들이 함께 쓰는 도구
//   js/ui/select.js  게임 선택창
//   js/ui/tug.js     줄다리기왕 화면 (ui.tug)
//
// 약속(docs/ARCHITECTURE.md, docs/GAMES.md)에 더해 추가로 쓸 수 있는 것
//   ui.onMute(cb)      소리 버튼을 누르면 cb(true=끄기 | false=켜기)
//   ui.setMuted(b)     소리 버튼 모양 바꾸기
//   ui.showCeremony(stage, entry, {me})  me는 내 idx 또는 "내가 맞다"는 true
//   ui.showLobby(...)  여러 번 불러도 됨. 숫자만 바뀐다
//   ui.hudHeight()     위쪽 순위판이 차지하는 높이(px). 순위판이 없는 화면은 0
//   경기 화면이 뜨면 #stage에 playing이 붙고, 버튼을 누를 수 있는 동안(tapping) #tapHost가 아래에서 올라온다.
//   완주(showFinish)하거나 달리기를 구경 중이면 #tapHost는 내려가고 panelHeight()는 0이 된다.
import { CREDIT, NAME_MAX, TRACK_M } from "./config.js";
import { GAMES } from "./games.js";
import { art, artReady, button, ceremonyNote, ceremonyTitle, draw, el, loaded, medal, outlined, play, preload, reduced, seconds, setOutlined, sign, toward, trimName, wait } from "./ui/kit.js";
import { cardArt, createSelect } from "./ui/select.js";
import { createResults } from "./ui/results.js";
import { createTugUI } from "./ui/tug.js";

// 제목 로고: 한 덩어리 그림(assets/art/logo.svg). 다 받은 다음에 통째로 내려온다
function titleLogo() {
  const heading = el("h1", "title-logo");
  const image = el("img");
  image.src = "assets/art/logo.svg";
  image.alt = "행정초 오락실";
  image.draggable = false;
  image.decode().catch(() => {}).then(() => heading.classList.add("ready"));
  heading.append(image);
  return heading;
}

// 아이콘: Phosphor Icons (MIT, © Phosphor Icons) speaker-high, speaker-slash
const ICON_SOUND = `<g class="on" fill="currentColor"><path d="M160,32.25V223.69a8.29,8.29,0,0,1-3.91,7.18,8,8,0,0,1-9-.56l-65.57-51A4,4,0,0,1,80,176.16V79.84a4,4,0,0,1,1.55-3.15l65.57-51a8,8,0,0,1,10,.16A8.27,8.27,0,0,1,160,32.25ZM60,80H32A16,16,0,0,0,16,96v64a16,16,0,0,0,16,16H60a4,4,0,0,0,4-4V84A4,4,0,0,0,60,80Zm126.77,20.84a8,8,0,0,0-.72,11.3,24,24,0,0,1,0,31.72,8,8,0,1,0,12,10.58,40,40,0,0,0,0-52.88A8,8,0,0,0,186.74,100.84Zm40.89-26.17a8,8,0,1,0-11.92,10.66,64,64,0,0,1,0,85.34,8,8,0,1,0,11.92,10.66,80,80,0,0,0,0-106.66Z"/></g><g class="off" fill="currentColor"><path d="M213.92,210.62a8,8,0,1,1-11.84,10.76L160,175.09v48.6a8.29,8.29,0,0,1-3.91,7.18,8,8,0,0,1-9-.56l-65.55-51A4,4,0,0,1,80,176.18V87.09L42.08,45.38A8,8,0,1,1,53.92,34.62Zm-27.21-55.46a8,8,0,0,0,11.29-.7,40,40,0,0,0,0-52.88,8,8,0,1,0-12,10.57,24,24,0,0,1,0,31.72A8,8,0,0,0,186.71,155.16Zm40.92-80.49a8,8,0,1,0-11.92,10.66,64,64,0,0,1,0,85.34,8,8,0,1,0,11.92,10.66,80,80,0,0,0,0-106.66ZM153,119.87a4,4,0,0,0,7-2.7V32.25a8.27,8.27,0,0,0-2.88-6.4,8,8,0,0,0-10-.16L103.83,59.33a4,4,0,0,0-.5,5.85ZM60,80H32A16,16,0,0,0,16,96v64a16,16,0,0,0,16,16H60a4,4,0,0,0,4-4V84A4,4,0,0,0,60,80Z"/></g>`;

// caret-left (bold)
const ICON_BACK = '<path fill="currentColor" d="M168.49,199.51a12,12,0,0,1-17,17l-80-80a12,12,0,0,1,0-17l80-80a12,12,0,0,1,17,17L97,128Z"/>';

const RANK_FROM_MS = 1000; // 출발 직후에는 모두 같은 자리라 순위를 잠깐 감춘다

const sampleRank = () => {
  const sample = outlined("span", "howto-rank", "12위");
  sample.setAttribute("aria-hidden", "true");
  return sample;
};
// 게임 방법: [큰 글씨, 작은 글씨, 그림]
const VOICE_CREDIT = "음성 elevenlabs.io"; // ElevenLabs 무료 요금제의 출처 표시. 지우지 않는다(index.html의 제목에도 있다)
const HOWTO = {
  run: {
    title: "달리기 방법",
    hurry: "곧 출발해요! 확인을 누르고 달리세요",
    list: [
      ["버튼을 마구 연타하세요", "두 손가락을 번갈아 눌러도 돼요.", () => art("howto_tap")],
      ["빨리 누를수록 빨라져요", "멈추면 속도가 금방 떨어져요.", () => art("runner_run")],
      ["화면 맨 위가 내 순위예요", "달리는 동안 계속 바뀌어요.", sampleRank],
      ["꼴찌까지 들어오면 시상식!", "3등, 2등, 1등 순서로 불러요.", () => art("howto_podium")],
    ],
  },
  tug: {
    title: "줄다리기 방법",
    hurry: "경기가 시작돼요! 확인을 눌러 주세요",
    list: [
      ["20초 동안 마구 연타하세요", "두 손가락을 번갈아 눌러도 돼요.", () => art("howto_pull")],
      ["많이 누른 팀이 끌어와요", "크게 앞서면 20초 전에도 이겨요.", () => art("howto_tug")],
      ["한 사람 평균으로 겨뤄요", "인원이 달라도 공평해요.", () => art("howto_team")],
    ],
  },
};
// 방법을 읽는 동안 바뀌어도 안내를 닫지 않는 화면
const UNDER_POPUP = new Set(["lobby", "race", "tug-teams", "tug-bracket", "tug-match"]);

// ---------- 본체 ----------
export function createUI(root) {
  preload(["travel_bg", "travel_run", "howto_tap", "runner_run", "runner_tap", "runner_cheer", "howto_podium", "faces", "crew", "podium", "star", "crown", "medal1", "medal2", "medal3", ...GAMES.flatMap((game) => cardArt(game.id)), "howto_pull", "howto_tug", "howto_team", "teams", "tug_rope", "tug_knot", "trophy", "horn"]);
  const stage = root.closest("#stage") || root.parentElement;
  const tapHost = document.getElementById("tapHost");
  const screenLayer = el("div", "layer screens");
  const popupLayer = el("div", "layer popups");
  const countLayer = el("div", "layer counts");
  countLayer.setAttribute("aria-live", "assertive");
  const offline = el("p", "offline", "연결이 끊겼어요. 다시 연결하는 중이에요");
  offline.setAttribute("role", "status");
  offline.hidden = true;
  const toastBox = el("p", "toast");
  toastBox.setAttribute("role", "status");
  const muteButton = el("button", "mute");
  muteButton.type = "button";
  muteButton.append(draw("", "0 0 256 256", ICON_SOUND));
  const backButton = button("back-button", "게임 고르기", () => backListener?.());
  backButton.prepend(draw("", "0 0 256 256", ICON_BACK));
  backButton.hidden = true;
  root.replaceChildren(screenLayer, popupLayer, countLayer, muteButton, backButton, offline, toastBox);
  document.getElementById("boot")?.remove();
  guardGestures(stage);

  let screen = ""; // 지금 화면 이름
  let cleanup = null; // 화면을 떠날 때 정리할 것
  let race = null; // 경기 화면의 글자들과 마지막 값
  let muted = false;
  let muteListener = null;
  let backListener = null;
  let closeCall = null; // 떠 있는 '모두 부르기' 안내를 닫는 함수
  let countTimer = 0;
  let toastTimer = 0;

  function open(name, node) {
    cleanup?.();
    cleanup = null;
    screen = name;
    stage.dataset.screen = name;
    stage.classList.toggle("playing", name === "race" || name === "tug-match");
    stage.classList.remove("tapping");
    if (name !== "race") race = null;
    if (name !== "lobby") closeCall?.();
    if (!stage.classList.contains("playing") && name !== "lobby") {
      clearTimeout(countTimer);
      countLayer.replaceChildren();
    }
    if (!UNDER_POPUP.has(name)) {
      popupLayer.replaceChildren();
      stage.classList.remove("has-popup");
    }
    refreshBack();
    node.classList.add("screen", `s-${name}`);
    screenLayer.replaceChildren(node);
  }
  const refreshBack = () => {
    backButton.hidden = !backListener || screen !== "lobby";
    stage.classList.toggle("has-back", !backButton.hidden);
  };
  // 다른 파일에 있는 화면들에게 빌려주는 것
  const shell = { stage, open, isOpen: (name) => screen === name, onLeave: (fn) => { cleanup = fn; }, lobby: showLobbyWith, closeHowto: () => closeHowto?.() };

  function setMuted(value) {
    muted = Boolean(value);
    muteButton.setAttribute("aria-pressed", String(muted));
    muteButton.setAttribute("aria-label", muted ? "소리 켜기" : "소리 끄기");
  }
  muteButton.addEventListener("click", () => {
    setMuted(!muted);
    muteListener?.(muted);
  });
  setMuted(false);

  // ---------- 1. 첫 화면 ----------
  function showTitle() {
    const node = el("section");
    const start = el("button", "start");
    start.type = "button";
    start.setAttribute("aria-label", "게임 시작하기");
    const float = el("span", "emblem-float");
    const emblem = el("img", "emblem");
    emblem.src = "assets/emblem.webp";
    emblem.alt = "";
    emblem.draggable = false;
    float.append(emblem);
    start.append(float, el("span", "emblem-shadow"), outlined("span", "press", "press to start"));
    const credit = el("div", "credit");
    credit.append(el("p", "", CREDIT), el("small", "", VOICE_CREDIT));
    node.append(titleLogo(), start, credit);
    open("title", node);
    return new Promise((done) => {
      start.addEventListener("click", async () => {
        node.classList.add("leaving");
        await wait(reduced.matches ? 60 : 620);
        done();
      }, { once: true });
    });
  }

  // ---------- 2. 닉네임 ----------
  function askNickname(tryJoin) {
    const node = el("section");
    const form = el("form", "name-form");
    form.noValidate = true;
    const bib = el("div", "bib");
    const label = el("label", "bib-band", "닉네임을 적어 주세요");
    label.htmlFor = "nickname";
    const input = el("input", "bib-input");
    Object.assign(input, { id: "nickname", type: "text", autocomplete: "off", spellcheck: false, enterKeyHint: "go", placeholder: "닉네임" });
    input.setAttribute("autocapitalize", "off");
    input.setAttribute("aria-describedby", "nameError nameCount");
    const count = el("span", "bib-count", `0/${NAME_MAX}`);
    count.id = "nameCount";
    for (const corner of ["tl", "tr", "bl", "br"]) bib.append(el("i", `pin ${corner}`));
    bib.append(label, input, count);
    const error = el("p", "name-error");
    error.id = "nameError";
    error.setAttribute("role", "alert");
    const submit = el("button", "btn", "입장하기");
    submit.type = "submit";
    form.append(art("runner_tap", "greeter"), bib, error, submit);
    node.append(form);
    open("name", node);

    const fit = () => {
      const name = trimName(input.value);
      if (name !== input.value) input.value = name;
      const size = name.length;
      input.dataset.size = size > 6 ? "s" : size > 4 ? "m" : "l";
      count.textContent = `${size}/${NAME_MAX}`;
      error.textContent = "";
    };
    // 한글 조합 중에 값을 건드리면 글자가 깨지므로 조합이 끝난 뒤에 자른다
    input.addEventListener("input", (event) => { if (!event.isComposing) fit(); });
    input.addEventListener("compositionend", fit);

    // 키보드가 올라오면 남은 높이 안으로 화면을 맞춘다
    const view = window.visualViewport;
    const follow = () => {
      node.style.height = `${view.height}px`;
      node.style.transform = `translateY(${view.offsetTop}px)`;
      node.classList.toggle("tight", view.height < 460);
    };
    if (view) {
      follow();
      view.addEventListener("resize", follow);
      view.addEventListener("scroll", follow);
      cleanup = () => {
        view.removeEventListener("resize", follow);
        view.removeEventListener("scroll", follow);
      };
    }
    if (matchMedia("(pointer: fine)").matches) input.focus();

    const reasons = {
      full: "자리가 꽉 찼어요. 관리자에게 알려 주세요.",
      offline: "인터넷 연결이 불안정해요. 잠시 뒤 다시 눌러 주세요.",
      unconfigured: "아직 게임 서버가 준비되지 않았어요. 관리자에게 알려 주세요.",
    };
    const complain = (text) => {
      error.textContent = text;
      play(bib, [{ translate: "0" }, { translate: "-9px" }, { translate: "8px" }, { translate: "-5px" }, { translate: "0" }], 320);
    };
    return new Promise((done) => {
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (submit.disabled) return;
        const name = trimName(input.value.replace(/\s+/g, " ").trim()).trim();
        if (!name) {
          complain("닉네임을 한 글자 이상 적어 주세요.");
          input.focus();
          return;
        }
        submit.disabled = true;
        submit.textContent = "입장하는 중";
        error.textContent = "";
        try {
          await tryJoin(name);
          input.blur();
          done(name);
        } catch (reason) {
          complain(reasons[reason?.code] || "입장하지 못했어요. 다시 눌러 주세요.");
          submit.disabled = false;
          submit.textContent = "입장하기";
        }
      });
    });
  }

  // ---------- 3. 이동 중 ----------
  async function showTravel(ms) {
    const node = el("section");
    node.style.setProperty("--trip", `${ms}ms`);
    const text = outlined("p", "travel-text", "행정초 운동장으로 이동중...");
    text.setAttribute("role", "status");
    const runners = el("div", "travel-run");
    node.append(art("travel_bg", "travel-bg"), runners, text);
    await artReady("travel_bg", "travel_run");
    open("travel", node);
    await wait(Math.max(0, ms - 450));
    node.classList.add("arrived");
    await wait(Math.min(ms, 450));
  }

  // ---------- 4. 게임 방법 ----------
  function popup(name, box) {
    const back = el("div", "popup-back");
    box.classList.add("popup", name);
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    const title = box.querySelector(".popup-title");
    title.id = `${name}Title`;
    box.setAttribute("aria-labelledby", title.id);
    back.append(box);
    popupLayer.append(back);
    stage.classList.add("has-popup");
    return async function close() {
      back.classList.add("closing");
      await wait(reduced.matches ? 0 : 170);
      back.remove();
      if (!popupLayer.childElementCount) stage.classList.remove("has-popup");
    };
  }
  let closeHowto = null; // 열려 있는 방법 창을 닫는다. 경기가 시작되면 읽는 중이어도 닫힌다
  function showHowto(gameId = "run") {
    const guide = HOWTO[gameId] ?? HOWTO.run;
    const box = el("div");
    const list = el("ul", "howto");
    for (const [head, body, picture] of guide.list) {
      const item = el("li");
      const words = el("div");
      words.append(el("strong", "", head), el("span", "", body));
      const tile = el("div", "howto-art");
      tile.append(picture());
      item.append(tile, words);
      list.append(item);
    }
    const ok = button("btn", "확인");
    box.append(sign("h2", guide.title, { size: "small", cls: "popup-title" }), list, el("p", "hurry", guide.hurry), ok);
    closeHowto?.(); // 앞 게임의 방법이 남아 있으면 바꾼다
    const close = popup("howtoBox", box);
    ok.focus({ preventScroll: true });
    return new Promise((done) => {
      closeHowto = async () => {
        closeHowto = null;
        ok.disabled = true;
        await close();
        done();
      };
      ok.addEventListener("click", () => closeHowto?.());
    });
  }

  // 관리자가 다른 게임으로 부를 때. 이동하면 true
  function showCall({ title }) {
    closeCall?.();
    const box = el("div");
    const buttons = el("div", "call-buttons");
    const yes = button("btn", "이동하기");
    const no = button("btn quiet", "나중에");
    buttons.append(no, yes);
    box.append(art("horn", "call-art"), el("h2", "popup-title", `관리자가 ${toward(title)} 불러요`), el("p", "", "지금 이동하면 바로 그 게임 대기실로 가요."), buttons);
    const close = popup("callBox", box);
    return new Promise((done) => {
      const answer = async (go) => {
        if (!closeCall) return;
        closeCall = null;
        yes.disabled = no.disabled = true;
        await close();
        done(go);
      };
      closeCall = () => answer(false);
      yes.addEventListener("click", () => answer(true));
      no.addEventListener("click", () => answer(false));
    });
  }

  // ---------- 5. 대기실, 카운트다운 ----------
  let lobby = null;
  const showLobby = (data) => showLobbyWith({ label: "지금 모인 선수", hint: "관리자가 시작하면 출발해요" }, data);
  function showLobbyWith({ label, hint }, { count = 0, me } = {}) {
    if (screen !== "lobby" || lobby.label !== label) {
      const node = el("section");
      const crowd = el("div", "crowd");
      const number = outlined("strong", "crowd-count", "0");
      crowd.append(outlined("span", "crowd-label", label), number, outlined("span", "crowd-unit", "명"));
      const card = el("div", "lobby-card");
      const mine = el("p", "lobby-me");
      const name = el("b");
      mine.append("내 이름 ", name);
      card.append(mine, el("p", "lobby-wait", hint));
      node.append(crowd, card);
      open("lobby", node);
      lobby = { label, number, name, mine, count: 0 };
    }
    if (lobby.count !== count) {
      setOutlined(lobby.number, String(count));
      if (count > lobby.count) play(lobby.number, [{ scale: "1.28" }, { scale: "1" }], { duration: 260, easing: "ease-out" });
      lobby.count = count;
    }
    const myName = typeof me === "string" ? me : me?.name || "";
    lobby.mine.hidden = !myName;
    if (lobby.name.textContent !== myName) lobby.name.textContent = myName;
  }

  let lastCount = null;
  function showCountdown(n) {
    if (n === lastCount && countLayer.childElementCount) return;
    lastCount = n;
    closeHowto?.();
    clearTimeout(countTimer);
    const number = outlined("strong", n ? `count c${n}` : "count go", n ? String(n) : "출발!");
    countLayer.replaceChildren(number);
    countTimer = setTimeout(() => countLayer.replaceChildren(), n ? 1500 : 900);
  }

  // ---------- 6. 경기 ----------
  function showRace({ watching = false } = {}) {
    if (race && race.watching === watching && !race.done) return;
    closeHowto?.();
    const node = el("section");
    const top = el("div", "hud");
    const rankBox = el("div", "rank");
    const rank = outlined("strong", "rank-num", "준비");
    rankBox.classList.add("ready");
    const total = outlined("span", "rank-total", "");
    rankBox.append(rank, outlined("span", "rank-unit", "위"), total);
    const watch = el("div", "watch");
    const watchTitle = outlined("strong", "watch-title", watching ? "이번 판은 구경해요" : "");
    const watchLeft = outlined("span", "watch-left", "");
    watch.append(watchTitle, watchLeft);

    const board = el("ol", "leaders");
    board.setAttribute("aria-label", "지금 1, 2, 3위");
    board.classList.add("empty"); // 순위가 생기기 전에는 숨긴다
    const leaders = [1, 2, 3].map((place) => {
      const item = el("li");
      const name = el("span", "", "");
      item.append(el("b", `p${place}`, String(place)), name);
      board.append(item);
      return name;
    });

    const strip = el("div", "strip");
    const clock = el("span", "clock", "0.0초");
    const left = el("span", "left", `${TRACK_M}m 남음`);
    const canvas = el("canvas", "mini");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "모든 선수의 위치");
    strip.append(clock, left, canvas);
    top.append(rankBox, watch, board, strip);
    node.append(top);
    node.classList.toggle("watching", watching);
    open("race", node);
    stage.classList.toggle("tapping", !watching);

    const mini = createMiniTrack(canvas);
    cleanup = mini.destroy;
    race = {
      node, watching, done: false, stamp: null, ranked: false, mini, rankBox, board, rank, total, watchTitle, watchLeft, leaders, clock, left,
      rankValue: 0, totalValue: -1, tenth: -1, metres: -1, running: -1, popAt: 0, boardAt: -1e9,
      topIdx: [-2, -2, -2], topName: ["", "", ""],
    };
  }

  // 매 프레임 불린다. 값이 바뀐 글자만 건드리고 새 객체를 만들지 않는다
  function updateRace(data) {
    if (!race) return;
    const { rank, total, t, x, xs, finish, entrants, myIdx, roster } = data;
    const started = t > RANK_FROM_MS;
    if (!race.watching) {
      const shown = started ? rank : 0;
      if (shown !== race.rankValue) {
        const before = race.rankValue;
        race.rankValue = shown;
        setOutlined(race.rank, shown ? String(shown) : "준비");
        race.rankBox.classList.toggle("ready", !shown);
        // 늦게 도착한 다른 사람 기록 때문에 순위가 바뀌면 도장도 같이 고친다
        if (race.stamp && shown) race.stamp.fill(shown);
        const now = performance.now();
        if (before && shown && now - race.popAt > 220) {
          race.popAt = now;
          const up = shown < before;
          race.rank.classList.toggle("up", up);
          race.rank.classList.toggle("down", !up);
          play(race.rank, up ? [{ transform: "translateY(12px) scale(1.35)" }, { transform: "none" }] : [{ transform: "translateY(-9px) scale(.86)" }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(.2,1.6,.4,1)" });
        }
      }
      if (total !== race.totalValue) {
        race.totalValue = total;
        setOutlined(race.total, `/ ${total}명`);
      }
      const metres = Math.max(0, Math.ceil(TRACK_M - x));
      if (metres !== race.metres && !race.done) {
        race.metres = metres;
        race.left.textContent = `${metres}m 남음`;
      }
    }
    const tenth = Math.max(0, Math.floor(t / 100));
    if (tenth !== race.tenth) {
      race.tenth = tenth;
      race.clock.textContent = `${(tenth / 10).toFixed(1)}초`;
    }
    const now = performance.now();
    if (now - race.boardAt > 250) {
      race.boardAt = now;
      updateBoard(xs, finish, entrants, roster, started);
    }
    race.mini.draw(xs, entrants, myIdx, x, data.colorOf);
  }

  // 선두 3명과 아직 달리는 사람 수
  function updateBoard(xs, finish, entrants, roster, started) {
    let a = -1, b = -1, c = -1, done = 0;
    const ahead = (i, j) => {
      if (j < 0) return true;
      const fi = finish.get(i), fj = finish.get(j);
      if (fi !== undefined || fj !== undefined) return (fi ?? Infinity) < (fj ?? Infinity);
      return xs[i] > xs[j];
    };
    for (let k = 0; k < entrants.length; k++) {
      const i = entrants[k];
      if (finish.has(i)) done++;
      if (ahead(i, a)) { c = b; b = a; a = i; } else if (ahead(i, b)) { c = b; b = i; } else if (ahead(i, c)) c = i;
    }
    if (race.ranked !== started) {
      race.ranked = started;
      race.board.classList.toggle("empty", !started);
    }
    for (let place = 0; place < 3; place++) {
      const idx = started ? (place === 0 ? a : place === 1 ? b : c) : -1;
      const name = idx < 0 ? "" : roster.get(idx)?.name || "";
      if (race.topIdx[place] !== idx || race.topName[place] !== name) {
        race.topIdx[place] = idx;
        race.topName[place] = name;
        race.leaders[place].textContent = name;
      }
    }
    const running = entrants.length - done;
    if (running !== race.running && (race.watching || race.done)) {
      race.running = running;
      setOutlined(race.watchLeft, running ? `아직 ${running}명이 달리고 있어요` : "모두 들어왔어요!");
    }
  }

  // ---------- 7. 완주 ----------
  function showFinish({ rank, ms }) {
    if (!race || race.done) return;
    race.done = true;
    race.running = -1;
    race.boardAt = -1e9;
    race.left.textContent = `내 기록 ${seconds(ms)}`;
    race.node.classList.add("done");
    stage.classList.remove("tapping");
    const stamp = el("div", "stamp");
    // 3등 안이면 메달, 아니면 환호하는 선수
    stamp.setAttribute("role", "status");
    const place = el("strong");
    let picture = el("i");
    stamp.append(picture, sign("span", "완주!", { tone: "gold", size: "mid" }), place, el("span", "stamp-time", seconds(ms)));
    stamp.fill = (now) => {
      place.textContent = `${now}위`;
      const next = art(now <= 3 ? `medal${now}` : "runner_cheer", `stamp-art${now <= 3 ? "" : " runner"}`);
      picture.replaceWith(next);
      picture = next;
    };
    stamp.fill(rank);
    race.stamp = stamp;
    race.node.append(stamp);
    setTimeout(() => stamp.classList.add("gone"), 2600);
    setTimeout(() => stamp.remove(), 3000);
  }

  // ---------- 8. 시상식 ----------
  function showCeremony(stageNo, entry, { me } = {}) {
    let node = screenLayer.firstElementChild;
    if (screen !== "ceremony") {
      node = el("section");
      node.append(ceremonyTitle(), el("div", "cere-slot"));
      node.lastChild.setAttribute("aria-live", "polite");
      open("ceremony", node);
    }
    const slot = node.querySelector(".cere-slot");
    if (!stageNo) {
      slot.replaceChildren(ceremonyNote("3등부터 차례로 발표할게요"));
      return;
    }
    const place = 4 - stageNo;
    if (!entry) {
      slot.replaceChildren(ceremonyNote(`이번 판은 ${place}등이 없어요`));
      return;
    }
    const isMe = me === true || (Number.isInteger(me) && me === entry.idx);
    const card = el("div", `winner w${place}${isMe ? " is-me" : ""}`);
    const words = el("div", "winner-words");
    const name = el("strong", "winner-name", entry.name);
    if ([...entry.name].length > 6) name.classList.add("long");
    words.append(el("span", "winner-place", place === 1 ? "1등, 달리기 왕" : `${place}등`), name, el("span", "winner-time", seconds(entry.finishMs)));
    card.append(medal(place), words);
    if (isMe) card.append(el("p", "winner-me", place === 1 ? "축하해요! 오늘의 달리기 왕은 바로 나" : "축하해요! 시상대에 올랐어요"));
    slot.replaceChildren(card);
  }

  // ---------- 공통 안내 ----------
  function setConnection(ok) {
    offline.hidden = Boolean(ok);
  }
  function toast(text) {
    clearTimeout(toastTimer);
    toastBox.textContent = text;
    toastBox.classList.add("show");
    toastTimer = setTimeout(() => toastBox.classList.remove("show"), 2600);
  }
  function showFatal(title, body) {
    const node = el("section");
    const box = el("div", "popup fatal");
    box.setAttribute("role", "alert");
    const again = el("button", "btn", "다시 열기");
    again.type = "button";
    again.addEventListener("click", () => location.reload());
    box.append(el("h2", "popup-title", title), el("p", "", body), again);
    node.append(box);
    open("fatal", node);
  }

  const results = createResults(shell);
  return {
    showTitle, askNickname, showTravel, ...createSelect(shell), showHowto, showCall, showLobby, showCountdown, showRace, updateRace,
    showFinish, showCeremony, showResults: results.showRunResults, setConnection, toast, showFatal, setMuted,
    tug: { ...createTugUI(shell), showResults: results.showTugResults },
    onMute: (cb) => { muteListener = cb; },
    onBack: (cb) => { backListener = cb; refreshBack(); },
    hudHeight: () => {
      const hud = screenLayer.querySelector(".hud");
      return hud ? Math.round(hud.getBoundingClientRect().bottom - stage.getBoundingClientRect().top) : 0;
    },
    panelHeight: () => {
      if (stage.classList.contains("tapping")) return tapHost.offsetHeight;
      const cover = screenLayer.querySelector("[data-cover]"); // 아래를 가리는 결과판
      return cover ? Math.round(stage.getBoundingClientRect().bottom - cover.getBoundingClientRect().top) : 0;
    },
  };
}

// ---------- 미니 트랙: 전원이 어디쯤 있는지 ----------
function createMiniTrack(canvas) {
  const ctx = canvas.getContext("2d");
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const heads = []; // idx별로 미리 그려 둔 얼굴
  let ground = null;
  let width = 0;
  let height = 0;
  let myHead = null;
  let skip = false;

  function head(idx, color, radius, ring) {
    const image = document.createElement("canvas");
    const size = radius * 2 + 4;
    image.width = image.height = Math.ceil(size * ratio);
    image.half = size / 2;
    const g = image.getContext("2d");
    g.scale(ratio, ratio);
    g.beginPath();
    g.arc(size / 2, size / 2, radius, 0, 7);
    g.fillStyle = ring;
    g.fill();
    g.beginPath();
    g.arc(size / 2, size / 2, radius - 1.2, 0, 7);
    g.fillStyle = color;
    g.fill();
    g.clip();
    g.imageSmoothingQuality = "high";
    const wide = radius * 2.25;
    g.drawImage(loaded.faces.image, (idx % 10) * 72, Math.floor(idx / 10) * 72, 72, 72, size / 2 - wide / 2, size / 2 - wide * 0.56, wide, wide);
    return image;
  }

  function layout() {
    if (!canvas.clientWidth || (canvas.clientWidth === width && canvas.clientHeight === height)) return;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ground = document.createElement("canvas");
    ground.width = canvas.width;
    ground.height = canvas.height;
    const g = ground.getContext("2d");
    g.scale(ratio, ratio);
    const top = 15, tall = height - top;
    g.fillStyle = "#c2412f";
    g.beginPath();
    if (g.roundRect) g.roundRect(0, top, width, tall, 8); else g.rect(0, top, width, tall);
    g.fill();
    g.clip();
    g.fillStyle = "rgba(255,255,255,.4)";
    for (let lane = 1; lane < 4; lane++) g.fillRect(0, top + (tall * lane) / 4 - 0.5, width, 1);
    g.fillStyle = "#fff";
    g.fillRect(16, top, 2, tall);
    for (let row = 0; row < tall / 4; row++) for (let col = 0; col < 2; col++) {
      g.fillStyle = (row + col) % 2 ? "#2a1e38" : "#fff";
      g.fillRect(width - 22 + col * 4, top + row * 4, 4, 4);
    }
  }
  const watcher = new ResizeObserver(layout);
  watcher.observe(canvas);
  layout();

  const place = (x) => 17 + (Math.min(Math.max(x, 0), TRACK_M) / TRACK_M) * (width - 36);

  return {
    draw(xs, entrants, myIdx, myX, colorOf) {
      skip = !skip; // 두 프레임에 한 번이면 충분하다
      if (skip || !ground || !loaded.faces.image.naturalWidth) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(ground, 0, 0);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      let racing = false;
      for (let k = 0; k < entrants.length; k++) {
        const idx = entrants[k];
        if (idx === myIdx) { racing = true; continue; }
        if (xs[idx] < 0) continue;
        const image = heads[idx] || (heads[idx] = head(idx, colorOf(idx), 7, "#fff"));
        const y = 14 + ((height - 14) * (((idx * 5) % 8) + 0.5)) / 8;
        ctx.drawImage(image, place(xs[idx]) - image.half, y - image.half, image.half * 2, image.half * 2);
      }
      if (!racing) return;
      if (!myHead) {
        myHead = head(myIdx, colorOf(myIdx), 12, "#ffe600");
      }
      const mx = place(myX);
      const my = 19 + (height - 19) / 2;
      ctx.drawImage(myHead, mx - myHead.half, my - myHead.half, myHead.half * 2, myHead.half * 2);
      ctx.fillStyle = "#ffe600";
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(mx - 11, 0, 22, 16, 5); else ctx.rect(mx - 11, 0, 22, 16);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(mx - 4, 15);
      ctx.lineTo(mx + 4, 15);
      ctx.lineTo(mx, 19);
      ctx.fill();
      ctx.fillStyle = "#2a1e38";
      ctx.font = "13px Jua, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("나", mx, 12.5);
    },
    destroy: () => watcher.disconnect(),
  };
}

// 연타 중 확대, 길게 누르기 메뉴, 화면 튕김을 막는다. 순위표([data-scroll])는 스크롤된다
function guardGestures(stage) {
  const stop = (event) => event.preventDefault();
  stage.addEventListener("touchmove", (event) => {
    if (event.touches.length > 1 || !event.target.closest("[data-scroll], input")) event.preventDefault();
  }, { passive: false });
  stage.addEventListener("contextmenu", (event) => { if (!event.target.closest("input")) event.preventDefault(); });
  stage.addEventListener("dblclick", stop);
  stage.addEventListener("dragstart", stop);
  document.addEventListener("gesturestart", stop);
}
