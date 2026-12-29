// 무궁화 꽃이 피었습니다 화면(ui.flower): 경기 위쪽 판, 한 글자씩 켜지는 외침, '멈춰!', 도착과 시간 끝. 약속: docs/FLOWER.md
// 최종 결과는 js/ui/results.js, 겉모습은 css/flower.css.
import { GOAL_M, HURRY_MS } from "../games/flower-rules.js";
import { art, el, outlined, play, put, putOutlined, seconds, sign, teamFace } from "./kit.js";
import { createMiniTrack } from "./minitrack.js";

const LINES = ["무궁화 꽃이", "피었습니다"];
const TIGER = { id: 0, color: "#ff9d2e" }; // 술래. 팀 얼굴 그림(teams.webp)의 호랑이를 쓴다
const RANK_FROM_MS = 1500;
const LAZY_MS = 380, QUICK_MS = 190; // 한 글자가 이보다 느리면 늘어지고, 빠르면 기울어 덜덜거린다
const HELD_MS = 90;
const POP = "cubic-bezier(.2,1.5,.4,1)";

export function createFlowerUI({ stage, open, isOpen, onLeave, closeHowto }) {
  let hud = null;

  function showPlay({ watching = false } = {}) {
    if (hud && isOpen("flower-play") && hud.watching === watching && !hud.done) return;
    closeHowto();
    const node = el("section", watching ? "watching" : "");
    const top = el("div", "hud fl-hud");

    const rank = outlined("strong", "fl-rank-num", "준비"), total = outlined("span", "fl-total", "");
    const place = el("div", "fl-rank ready");
    place.append(rank, outlined("span", "fl-rank-unit", "위"), total);
    const rest = outlined("strong", "fl-rest-num", watching ? "구경 중" : `${GOAL_M}m`);
    const distance = el("div", "fl-rest");
    distance.append(rest, el("small", "", "남음"));
    const time = outlined("strong", "fl-time", "2:30");

    const strip = el("div", "fl-track");
    const canvas = el("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "모두의 위치. 오른쪽 끝이 술래");
    const tagger = teamFace(TIGER, "fl-tagger");
    strip.append(canvas, tagger);
    top.append(place, distance, time, strip);

    // 외침: 열 글자가 시간에 맞춰 하나씩 켜진다
    const chant = el("div", "chant");
    chant.setAttribute("aria-hidden", "true");
    const letters = [];
    for (const line of LINES) {
      const row = el("p");
      for (const letter of line) {
        if (letter === " ") { row.append(el("i", "gap")); continue; }
        const one = outlined("b", `l${letters.length}`, letter);
        letters.push(one);
        row.append(one);
      }
      chant.append(row);
    }
    const stop = el("div", "fl-stop");
    stop.setAttribute("aria-hidden", "true");
    stop.append(sign("strong", "멈춰!", { size: "huge", cls: "fl-stop-word" }));
    const says = el("div", "fl-says"); // 걸렸다, 얼음, 빠른 출발
    says.setAttribute("role", "status");
    node.append(el("i", "fl-edge"), top, chant, stop, says);
    open("flower-play", node);
    stage.classList.toggle("tapping", !watching);

    const mini = createMiniTrack(canvas, { goal: GOAL_M, look: "flower" });
    onLeave(() => { mini.destroy(); hud = null; });
    hud = { node, watching, done: false, mini, place, rank, total, rest, distance, time, letters, chant, stop, says, stamp: null, lit: -1, litAt: 0, said: -1, saidAt: 0, held: false, looking: null, rankValue: -1, metres: -1, sec: -1, totalValue: "", home: -1, popAt: 0 };
  }

  // 매 프레임 불린다. 값이 바뀐 글자만 건드린다
  function update({ t, left, it, x, rank, total, xs, entrants, home, myIdx, colorOf, watching }) {
    const h = hud;
    if (!h || !isOpen("flower-play")) return;
    const running = t > 0 && left > 0;

    const looking = running && (it.pose === "turn" || it.pose === "look");
    if (looking !== h.looking) {
      h.looking = looking;
      h.node.classList.toggle("look", looking);
      if (looking) {
        play(h.stop.firstChild, [{ transform: "scale(2.7) rotate(-7deg)", opacity: 0 }, { transform: "scale(.88) rotate(-3deg)", opacity: 1, offset: 0.55 }, { transform: "scale(1.08) rotate(-3deg)", offset: 0.78 }, { transform: "scale(1) rotate(-3deg)" }], { duration: 300, easing: "ease-out" });
        play(h.node, [{ transform: "none" }, { transform: "translate(-7px, 5px)" }, { transform: "translate(6px, -4px)" }, { transform: "translate(-3px, 2px)" }, { transform: "none" }], { duration: 260 });
      }
    }
    const lit = !running || looking ? 0 : Math.min(h.letters.length, Math.max(1, Math.ceil(it.said * h.letters.length - 0.001)));
    if (lit !== h.lit) {
      h.letters.forEach((letter, i) => {
        letter.classList.toggle("on", i < lit);
        letter.classList.toggle("now", i === lit - 1);
      });
      // 글자 모양은 방금 켜진 두 글자의 간격만 따른다. 어떤 빠르기로 외칠지 미리 티 내지 않는다
      const beat = lit > h.lit && h.lit > 0 ? (t - h.litAt) / (lit - h.lit) : 0;
      h.chant.classList.toggle("lazy", beat > LAZY_MS);
      h.chant.classList.toggle("quick", beat > 0 && beat < QUICK_MS);
      if (lit > 0 && lit > h.lit) play(h.letters[lit - 1], [{ transform: `translateY(-12px) scale(${beat && beat < QUICK_MS ? 1.45 : 1.8})` }, { transform: "translateY(2px) scale(1.08)", offset: 0.6 }, { transform: "none" }], { duration: beat ? Math.min(420, Math.max(150, beat)) : 270, easing: "ease-out" });
      h.chant.classList.toggle("show", running && !looking);
      h.lit = lit;
      h.litAt = t;
    }
    // 외침이 멈춰 있으면 뜸을 들이는 중: 아직 안 켜진 다음 글자가 떨린다
    if (it.said !== h.said) { h.said = it.said; h.saidAt = t; }
    const held = lit > 0 && lit < h.letters.length && t - h.saidAt > HELD_MS;
    if (held !== h.held) {
      h.held = held;
      h.letters.forEach((letter, i) => letter.classList.toggle("wait", held && i === lit));
    }

    const sec = Math.ceil(left / 1000);
    if (sec !== h.sec) {
      h.sec = sec;
      putOutlined(h.time, `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`);
      const hurry = left <= HURRY_MS && left > 0;
      h.node.classList.toggle("rush", hurry);
      if (hurry && sec <= 10) play(h.time, [{ transform: "scale(1.4)" }, { transform: "none" }], { duration: 380, easing: POP });
    }

    const shown = t > RANK_FROM_MS || h.done ? rank : 0; // 출발 직후에는 모두 같은 자리라 감춘다
    if (shown !== h.rankValue) {
      const before = h.rankValue, now = performance.now();
      h.rankValue = shown;
      h.place.classList.toggle("ready", !shown);
      putOutlined(h.rank, shown ? String(shown) : "준비");
      if (shown) h.stamp?.fill(shown); // 늦게 온 기록 때문에 등수가 바뀌면 도장도 고친다
      if (before > 0 && shown && now - h.popAt > 240) {
        h.popAt = now;
        play(h.rank, [{ transform: shown < before ? "translateY(9px) scale(1.3)" : "scale(.82)" }, { transform: "none" }], { duration: 280, easing: POP });
      }
    }
    const all = `/ ${total}`;
    if (all !== h.totalValue) { h.totalValue = all; putOutlined(h.total, all); }
    if (h.watching || h.done || watching) {
      if (home !== h.home) { h.home = home; putOutlined(h.rest, `${home}명 도착`); h.distance.classList.add("home"); }
    } else {
      const metres = Math.max(0, Math.ceil(GOAL_M - x));
      if (metres !== h.metres) { h.metres = metres; putOutlined(h.rest, `${metres}m`); }
    }
    h.mini.draw(xs, entrants, myIdx, x, colorOf);
  }

  /** 가운데에 잠깐 뜨는 말 */
  function say(cls, word, note, ms) {
    if (!hud || hud.done) return;
    const box = el("div", `fl-say ${cls}`);
    box.append(sign("strong", word, { tone: cls === "caught" ? "party" : "cool", size: cls === "caught" ? "some" : "mid" }));
    if (note) box.append(el("span", "", note));
    hud.says.replaceChildren(box);
    setTimeout(() => box.classList.add("gone"), ms - 200);
    setTimeout(() => box.remove(), ms);
  }
  const caught = ({ n }) => say("caught", "걸렸다!", n > 1 ? `${n}번째 풍덩! 곧 일어나요` : "풍덩! 곧 일어나요", 1900);
  const safe = ({ streak, close }) => say("ice", close ? "아슬아슬 얼음!" : "얼음!", streak > 1 ? `${streak}번 연속` : "", 1000);
  const bonus = () => {
    const box = hud?.says.firstChild;
    if (box?.classList.contains("ice")) { box.querySelector("span")?.remove(); box.append(el("span", "", "출발이 빨라져요!")); }
    else say("ice", "얼음!", "출발이 빨라져요!", 1000);
  };

  // ---------- 도착, 시간 끝 ----------
  function finish(cls, word, rank, note, picture) {
    if (!hud || hud.done) return;
    const h = hud;
    h.done = true;
    h.home = -1;
    h.says.replaceChildren();
    h.node.classList.add("done");
    stage.classList.remove("tapping");
    const stamp = el("div", `stamp ${cls}`);
    stamp.setAttribute("role", "status");
    const place = el("strong");
    let front = el("i");
    stamp.append(front, sign("span", word, { tone: cls === "late" ? "cool" : "gold", size: "mid" }), place, el("span", "stamp-time", note));
    stamp.fill = (now) => {
      put(place, `${now}위`);
      const [name, runner] = picture(now), next = art(name, `stamp-art${runner ? " runner" : ""}`);
      front.replaceWith(next);
      front = next;
    };
    stamp.fill(rank);
    h.stamp = stamp;
    h.node.append(stamp);
    if (cls === "late") return; // 곧 시상식으로 넘어간다
    setTimeout(() => stamp.classList.add("gone"), 2600);
    setTimeout(() => { stamp.remove(); h.stamp = null; }, 3000);
  }
  const showArrive = ({ rank, ms }) => finish("arrive", "도착!", rank, seconds(ms), (now) => (now <= 3 ? [`medal${now}`] : ["runner_cheer", true]));
  const showTimeUp = ({ rank, x }) => finish("late", "시간 끝!", rank, `${Math.floor(x)}m까지 갔어요`, () => ["runner_tap", true]);

  return { showPlay, update, caught, safe, bonus, showArrive, showTimeUp };
}
