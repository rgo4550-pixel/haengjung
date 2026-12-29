// 타격감: 눌리는 버튼, 이펙트 캔버스, 진동, 효과음
//
// 역할 나누기
//  - 버튼(createTapButton): 눌림 애니메이션, 게이지, 짧은 진동까지 스스로 처리한다.
//  - 효과음과 이펙트는 main.js의 onTap 안에서 부른다:
//      onTap(ts, pos) { ...; sound.play("tap", {power}); fx.tapBurst(x, y, power); }
//
// 문서에 없는 추가 기능 (안 써도 된다)
//  - onTap(ts, pos): pos는 {x, y} 화면(client) 좌표. 매번 같은 객체를 다시 쓰므로 보관하지 말 것
//  - fx.fever: 빠른 연타가 이어지는 중이면 true
//  - fx.setQuality(0|1|2): 파티클 양과 해상도, fx.clear(): 화면의 이펙트 모두 지우기
//  - fx.tapBurst(x, y, power, kind): kind "run"(기본) | "pull" 밧줄 올과 흙먼지 | "cheer" 하트와 음표 | "sneak" 꽃잎과 먼지
//  - fx.splash(big): 물벼락. big이면 내가 맞은 것, 아니면 옆에서 튄 것
//  - fx.frost(): 화면 가장자리가 확 얼었다 녹는다
//  - fx.prepare("flower"): 물과 얼음 그림을 미리 만들어 첫 효과가 멈칫하지 않게 한다. "sneak" 연타를 해도 알아서 만든다
//  - sound.play("pull" | "cheer" | "sneak", {power}): 연타 소리(당기기, 손뼉, 살금 발소리). "tap"처럼 겹침을 제한한다
//  - sound.prepare("run" | "tug" | "flower"): 그 게임의 녹음 소리와 곡을 미리 받는다. 게임에 들어갈 때 한 번 부른다
//  - sound.ambience(0..1): 관중석 소리. 매 프레임 불러도 된다. 0이면 멈춘다
//  - sound.chant({say, left, style}): 술래의 외침. left(ms) 뒤에 딱 끝난다. 매 프레임 불러도 되고 null이면 멈춘다
//      style은 "slow" | "normal" | "fast" | "flash" | "hold" | "rush" (js/games/flower-rules.js의 STYLES)
//  - sound.musicDuck(true): 음악을 확 줄인다. 술래가 노려보는 동안 쓴다
//  - sound.music("flower", 초, {fastFrom}): fastFrom(초)부터 곡이 빨라진다. 막판에 쓴다
//  - 첫 터치에서 소리가 자동으로 켜지므로 sound.unlock()을 빠뜨려도 동작한다

import { createMusic } from "./music.js";
import { BURSTS, allWords, wordStart, drawExtras } from "./fx/bursts.js";
import { LOOKS, LOOK_CSS, lookOf, buildCoil } from "./fx/looks.js";
import { createSamples, LOOP } from "./fx/samples.js";
import { createChant } from "./fx/chant.js";
import { createScreenFx } from "./fx/screen.js";

const clamp01 = (n) => (n > 0 ? (n < 1 ? n : 1) : 0);
const rand = (a, b) => a + Math.random() * (b - a);
const motionQuery = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
const TAU = Math.PI * 2;
const calm = () => Boolean(motionQuery?.matches);

/* ───────────────────────── 1. 버튼 ───────────────────────── */

// 버튼은 390×260 그림판 기준으로 그린다. 1em = 10칸이라 글자 크기만 바꾸면 통째로 커지고 작아진다.
const RIG_W = 39;
const RIG_H = 26.4;
const RISE = 2.7; // 버튼이 올라온 높이(em)
const LED_STEPS = 13; // 게이지 한쪽 칸 수
const MIN_HOLD_MS = 42; // 아주 짧은 탭도 눌린 모습이 보이도록 하는 최소 시간

const CSS = `
.fx-pad{position:absolute;inset:0;isolation:isolate;overflow:hidden;display:flex;align-items:center;justify-content:center;box-sizing:border-box;
  cursor:pointer;outline:none;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;
  -webkit-tap-highlight-color:transparent;font-family:Jua,"Noto Sans KR",sans-serif;
  --hi:#ff9a78;--top:#f9503a;--mid:#e0382b;--low:#b3241f;--edge:#7d1219;--ink:#7c1218;--shade:110,8,16;--rim:255,205,170;
  background:radial-gradient(ellipse 75% 80% at 50% 50%,#7b5f98 0%,#574270 48%,#3f2f4f 100%)}
.fx-pad::before{content:"";position:absolute;inset:-40%;
  background:repeating-conic-gradient(from 0deg at 50% 50%,rgba(255,255,255,.05) 0 9deg,transparent 9deg 18deg)}
.fx-pad::after{content:"";position:absolute;inset:0;pointer-events:none;
  box-shadow:inset 0 3px 0 rgba(255,255,255,.22),inset 0 16px 22px -14px rgba(0,0,0,.45),inset 0 -26px 34px -20px rgba(0,0,0,.5)}
.fx-pad *{pointer-events:none}
.fx-rig{position:relative;flex:none;width:${RIG_W}em;height:${RIG_H}em;z-index:1;will-change:transform}
.fx-rig>*{position:absolute}
.fx-heat{left:-4em;right:-4em;top:-3em;bottom:-3em;opacity:0;will-change:opacity}
.fx-heat-a{background:radial-gradient(closest-side,rgba(255,230,0,.85) 55%,rgba(255,190,0,.35) 78%,transparent)}
.fx-heat-b{background:radial-gradient(closest-side,rgba(255,92,32,1) 60%,rgba(255,50,20,.5) 80%,transparent)}
.fx-ring{left:1.9em;top:3em;width:35.2em;height:22em;box-sizing:border-box;border-radius:50%;border:.55em solid #fff3a0;opacity:0;will-change:transform,opacity}
.fx-base{left:1.9em;top:3em;width:35.2em;height:22em;border-radius:50%;
  background:linear-gradient(180deg,#6f6480 0%,#4b4160 34%,#352c46 68%,#4d4363 100%);
  box-shadow:0 .5em 0 #221a2e,0 1.15em 0 #171120,0 2em 1.6em .1em rgba(12,5,20,.6),
    inset 0 .22em 0 rgba(255,255,255,.5),inset 0 -.25em .1em rgba(255,255,255,.16)}
.fx-lip{left:4.2em;top:5.1em;width:30.6em;height:17.8em;border-radius:50%;
  background:linear-gradient(180deg,#191223 0%,#2a2138 55%,#a99fbd 92%,#e6e0ef 100%)}
.fx-well{left:4.7em;top:5.6em;width:29.6em;height:16.8em;border-radius:50%;background:radial-gradient(ellipse at 50% 60%,#0d0714 60%,#24192f)}
.fx-gauge{left:0;top:0;width:39em;height:26em;overflow:visible}
.fx-gauge path{fill:none;stroke-linecap:butt}
.fx-led{stroke:#1b1425;stroke-width:8.5}
.fx-bloom{stroke:transparent;stroke-width:17}
.fx-clip{left:4.7em;top:-2em;width:29.6em;height:24.4em;overflow:hidden;border-radius:0 0 50% 50%/0 0 8.4em 8.4em}
.fx-cap{position:absolute;left:.5em;top:8em;width:28.6em;height:16em;will-change:transform}
.fx-cap>*{position:absolute}
.fx-skirt{left:0;top:0;width:100%;height:20.6em;border-radius:14.3em/8em;
  background:linear-gradient(90deg,var(--edge) 0%,var(--mid) 15%,var(--top) 25%,var(--mid) 38%,var(--low) 72%,var(--edge) 100%);
  box-shadow:inset 0 -4.6em 1.8em -2.6em rgba(var(--shade),.75)}
.fx-face{inset:0;border-radius:50%;background:linear-gradient(180deg,var(--hi) 0%,var(--top) 26%,var(--mid) 62%,var(--top) 100%);
  box-shadow:inset 0 .3em .1em rgba(255,255,255,.5),inset 0 -.28em .1em rgba(var(--rim),.75),inset 0 0 0 .16em rgba(var(--shade),.25)}
.fx-dome{left:1.7em;right:1.7em;top:1.05em;bottom:1.25em;border-radius:50%;
  background:radial-gradient(ellipse 72% 70% at 50% 22%,var(--hi) 0%,var(--top) 42%,var(--mid) 76%,var(--low) 100%);
  box-shadow:0 .1em .35em rgba(var(--shade),.6),inset 0 -.75em 1em rgba(var(--shade),.45)}
.fx-gloss{left:5.2em;right:5.2em;top:1.35em;height:4.7em;border-radius:50%/62% 62% 38% 38%;
  background:linear-gradient(180deg,rgba(255,255,255,.85),rgba(255,255,255,.08) 82%,transparent);will-change:transform,opacity}
.fx-shine{left:3.9em;top:9.7em;width:2.5em;height:1em;border-radius:50%;background:rgba(255,235,220,.5);transform:rotate(38deg)}
.fx-dark{inset:0;border-radius:50%;opacity:0;will-change:opacity;
  background:radial-gradient(ellipse at 50% 58%,rgba(var(--shade),.2) 35%,rgba(var(--shade),.8) 100%)}
.fx-flash{inset:0;border-radius:50%;opacity:0;will-change:opacity;
  background:radial-gradient(ellipse closest-side,rgba(255,246,170,.95),rgba(255,214,60,.55) 55%,rgba(255,180,40,0) 100%)}
.fx-label{inset:0;display:flex;align-items:center;justify-content:center;gap:.14em;font-size:6.7em;line-height:1;color:#fff;
  letter-spacing:.01em;padding-top:.1em;box-sizing:border-box;white-space:nowrap;
  text-shadow:0 .025em 0 #ffe9dc,0 .055em 0 var(--ink),0 .085em 0 var(--ink),0 .115em 0 var(--ink),0 .19em .12em rgba(var(--shade),.6)}
.fx-lock{display:none;width:.72em;height:.72em;filter:drop-shadow(0 .05em 0 var(--ink))}
.fx-off{cursor:default;--hi:#a99fb8;--top:#8a7f9b;--mid:#756a87;--low:#5b5070;--edge:#352c45;--ink:#443955;--shade:44,34,58;--rim:205,196,220;
  background:radial-gradient(ellipse 75% 80% at 50% 50%,#574a68 0%,#443752 50%,#33273f 100%)}
.fx-off .fx-label{font-size:5.2em;color:#ded7e8;text-shadow:0 .03em 0 #b9afc8,0 .07em 0 var(--ink),0 .1em 0 var(--ink)}
.fx-off .fx-lock{display:block}
.fx-off .fx-gloss{filter:opacity(.45)}
.fx-off .fx-shine{opacity:.4}
.fx-pad:focus-visible .fx-base{outline:.35em solid #ffe600;outline-offset:.2em}
`;

const PAD_HTML = `
<div class="fx-rig">
  <div class="fx-heat fx-heat-a"></div><div class="fx-heat fx-heat-b"></div>
  <div class="fx-base"></div>
  <div class="fx-coil"><svg viewBox="0 0 380 380" aria-hidden="true"></svg></div>
  <svg class="fx-gauge" viewBox="0 0 390 260" aria-hidden="true"></svg>
  <div class="fx-lip"></div><div class="fx-well"></div>
  <div class="fx-clip"><div class="fx-cap">
    <div class="fx-skirt"></div><div class="fx-face"></div><div class="fx-dome"></div>
    <div class="fx-dark"></div><div class="fx-flash"></div><div class="fx-gloss"></div><div class="fx-shine"></div>
    <div class="fx-label"><svg class="fx-lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3" fill="none" stroke="currentColor" stroke-width="3"/><rect x="3.5" y="10.5" width="17" height="11.5" rx="3" fill="currentColor"/></svg><span></span></div>
  </div></div>
  <div class="fx-ring"></div><div class="fx-ring"></div><div class="fx-ring"></div>
</div>`;

// 게이지 색: 노랑 → 주황 → 빨강
function heatColor(k) {
  const g = Math.round(k < 0.5 ? 230 - k * 150 : 155 - (k - 0.5) * 210);
  return `rgb(255,${g},${Math.round(20 + 22 * k)})`;
}

// 버튼 테두리의 불빛 게이지. 아래 가운데에서 양쪽 위로 차오른다.
function buildGauge(svg) {
  const steps = [];
  const point = (deg) => {
    const a = (deg * Math.PI) / 180;
    return `${(195 + Math.cos(a) * 163).toFixed(1)} ${(140 + Math.sin(a) * 98).toFixed(1)}`;
  };
  const span = 118 / LED_STEPS; // 아래(90도)에서 양쪽으로 118도씩
  for (let i = 0; i < LED_STEPS; i++) {
    const a = i * span + 1.1;
    const b = (i + 1) * span - 1.1;
    const d = `M${point(90 - a)}A163 98 0 0 0 ${point(90 - b)}M${point(90 + a)}A163 98 0 0 1 ${point(90 + b)}`;
    const step = { color: heatColor(i / (LED_STEPS - 1)), bloom: null, led: null };
    for (const name of ["bloom", "led"]) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("class", `fx-${name}`);
      path.setAttribute("d", d);
      svg.append(path);
      step[name] = path;
    }
    step.bloom.style.strokeOpacity = "0.32";
    steps.push(step);
  }
  return steps;
}

let lastBuzz = 0;
function buzz(ms) {
  const now = performance.now();
  if (now - lastBuzz < 60 || !navigator.vibrate) return;
  lastBuzz = now;
  try {
    navigator.vibrate(ms);
  } catch {
    // 진동을 막아 둔 기기
  }
}

export function createTapButton(host, { onTap, label: firstLabel = "달려!" }) {
  if (!document.getElementById("fx-style")) {
    const style = document.createElement("style");
    style.id = "fx-style";
    style.textContent = CSS + LOOK_CSS;
    document.head.append(style);
  }
  if (getComputedStyle(host).position === "static") host.style.position = "relative";

  const pad = document.createElement("div");
  pad.className = "fx-pad fx-off";
  pad.tabIndex = 0;
  pad.setAttribute("role", "button");
  pad.innerHTML = PAD_HTML; // 고정된 문구만 들어 있다
  host.append(pad);

  const $ = (sel) => pad.querySelector(sel);
  const rig = $(".fx-rig");
  const cap = $(".fx-cap");
  const gloss = $(".fx-gloss");
  const dark = $(".fx-dark");
  const flashEl = $(".fx-flash");
  const label = $(".fx-label span");
  const heatA = $(".fx-heat-a");
  const heatB = $(".fx-heat-b");
  const coil = $(".fx-coil svg");
  buildCoil(coil);
  const steps = buildGauge($(".fx-gauge"));
  const rings = [...pad.querySelectorAll(".fx-ring")].map((el) => ({ el, age: 1 }));

  const ac = new AbortController();
  const held = new Set(); // 지금 누르고 있는 손가락(pointerId)과 키
  const pos = { x: 0, y: 0 };
  let enabled = false;
  let em = 10;
  let depth = 0.62; // 0=다 올라옴, 1=끝까지 눌림
  let speed = 0; // depth의 변화 속도(1/초)
  let flash = 0;
  let heat = 0;
  let litSteps = 0;
  let holdUntil = 0;
  let ringTurn = 0;
  let raf = 0;
  let last = 0;
  let text = firstLabel;
  let look = LOOKS[lookOf(text)];
  let coilGoal = 0; // 밧줄이 감긴 각도(도)
  let coilNow = 0;

  const restDepth = () => (enabled ? 0 : 0.62); // 잠긴 버튼은 반쯤 들어가 있다

  function draw() {
    const d = Math.min(depth, 1.08);
    const wide = 1 + 0.012 * d;
    cap.style.transform = `translate3d(0,${(-RISE * (1 - d) * em).toFixed(2)}px,0) scale(${wide.toFixed(4)},${(1 - 0.02 * d).toFixed(4)})`;
    rig.style.transform = `translate3d(0,${(Math.max(0, d) * 0.28 * em).toFixed(2)}px,0)`;
    gloss.style.transform = `translate3d(0,${(d * 0.35 * em).toFixed(2)}px,0) scale(${(1 - 0.1 * d).toFixed(3)},${(1 - 0.28 * d).toFixed(3)})`;
    gloss.style.opacity = (0.95 - 0.5 * clamp01(d)).toFixed(3);
    dark.style.opacity = (0.8 * clamp01(d)).toFixed(3);
    flashEl.style.opacity = flash.toFixed(3);
    if (look.turn) coil.style.transform = `rotate(${coilNow.toFixed(2)}deg)`;
    for (const ring of rings) {
      if (ring.age > 1) continue;
      const k = ring.age;
      ring.el.style.opacity = k >= 1 ? "0" : ((1 - k) * 0.85).toFixed(3);
      ring.el.style.transform = `scale(${(0.97 + 0.17 * (1 - (1 - k) * (1 - k))).toFixed(4)})`;
      if (k >= 1) ring.age = 2;
    }
  }

  // 용수철: 눌린 동안은 바닥에 머물고, 떼면 살짝 튀어 오르며 돌아온다
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const pressed = held.size > 0 || now < holdUntil;
    const target = pressed && enabled ? 0.9 : restDepth();
    const stiff = pressed ? 5200 : look.stiff;
    const damp = pressed ? 110 : look.damp;
    for (let left = dt; left > 0; left -= 0.004) {
      const h = Math.min(0.004, left);
      speed += ((target - depth) * stiff - speed * damp) * h;
      depth += speed * h;
    }
    flash = Math.max(0, flash - dt * 9);
    coilNow += (coilGoal - coilNow) * Math.min(1, dt * 16);
    let busy = now < holdUntil || flash > 0 || coilGoal - coilNow > 0.1;
    for (const ring of rings) {
      if (ring.age < 1) {
        ring.age = Math.min(1, ring.age + dt * 4.2);
        busy = true;
      }
    }
    if (!busy && Math.abs(target - depth) < 0.003 && Math.abs(speed) < 0.05) {
      depth = target;
      speed = 0;
      raf = 0;
    } else {
      raf = requestAnimationFrame(frame);
    }
    draw();
  }

  function wake() {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function press(id, timeStamp, x, y) {
    held.add(id);
    if (!enabled) {
      depth = 0.8; // 잠긴 버튼은 덜컥하기만 한다
      speed = 0;
      draw();
      wake();
      return;
    }
    pos.x = x;
    pos.y = y;
    // 기다리지 않고 바로 이 자리에서 눌린 모습을 그린다
    depth = 1.06;
    speed = 0;
    holdUntil = performance.now() + MIN_HOLD_MS;
    const counted = onTap(timeStamp, pos) !== false;
    flash = counted ? 0.45 + 0.35 * heat : 0.12;
    if (counted) {
      buzz(look.buzz[heat > 0.75 ? 1 : 0]);
      coilGoal += look.turn;
      if (!calm()) {
        rings[ringTurn].age = 0;
        rings[ringTurn].el.style.borderColor = heatColor(heat);
        ringTurn = (ringTurn + 1) % rings.length;
      }
    }
    draw();
    wake();
  }

  function release(id) {
    if (held.delete(id)) wake();
  }

  function releaseAll() {
    if (!held.size) return;
    held.clear();
    wake();
  }

  function layout() {
    const box = getComputedStyle(host);
    const top = parseFloat(box.paddingTop) || 0;
    const bottom = parseFloat(box.paddingBottom) || 0; // 아이폰 홈 막대 여백
    pad.style.paddingTop = `${top}px`;
    pad.style.paddingBottom = `${bottom}px`;
    em = Math.max(4, Math.min(host.clientWidth / RIG_W, (host.clientHeight - top - bottom) / RIG_H, 12));
    rig.style.fontSize = `${em.toFixed(3)}px`;
    draw();
  }

  const on = (target, type, fn, opts) => target.addEventListener(type, fn, { signal: ac.signal, ...opts });
  const block = (e) => e.cancelable && e.preventDefault();

  on(pad, "pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // 첫 손가락이면 다른 손가락은 없다. 혹시 남아 있는 눌림 기록을 지운다
    if (e.isPrimary && e.pointerType === "touch") held.clear();
    if (e.pointerType === "mouse") pad.setPointerCapture(e.pointerId);
    press(e.pointerId, e.timeStamp, e.clientX, e.clientY);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) on(pad, type, (e) => release(e.pointerId));
  on(window, "blur", () => { releaseAll(); keys.clear(); });
  on(document, "visibilitychange", releaseAll);

  // 확대, 스크롤, 길게 누르기 메뉴, 글자 선택 막기 (iOS 사파리 포함)
  for (const type of ["touchstart", "touchmove", "touchend", "gesturestart", "gesturechange", "dblclick", "contextmenu", "selectstart", "dragstart"]) {
    on(pad, type, block, { passive: false });
  }

  // PC: 스페이스/엔터. 다른 입력칸이나 버튼을 쓰는 중이면 넘긴다
  // 꾹 누르고 있으면 한 번만 센다. repeat 표시 없이 눌림을 되풀이해 보내는 기기도 있고,
  // 사람은 낼 수 없는 간격으로 가짜 '뗌, 눌림'을 짝지어 보내는 기기도 있어 둘 다 거른다
  const KEY_GAP_MS = 20;
  const keys = new Map(); // 키 → 뗀 시각. 아직 누르고 있으면 Infinity
  const isTapKey = (e) => e.code === "Space" || e.code === "Enter" || e.code === "NumpadEnter";
  on(window, "keydown", (e) => {
    if (!isTapKey(e)) return;
    const freed = keys.get(e.code) ?? -Infinity;
    keys.set(e.code, Infinity);
    const auto = e.repeat || e.timeStamp - freed < KEY_GAP_MS;
    if (!pad.getClientRects().length) return;
    if (e.target !== pad && e.target.closest?.("input,textarea,select,button,a,dialog,[role=dialog]")) return;
    if (!enabled && e.target !== pad) return;
    e.preventDefault();
    if (auto) return;
    const r = cap.getBoundingClientRect();
    press(e.code, e.timeStamp, r.left + r.width / 2, r.top + r.height / 2);
  });
  on(window, "keyup", (e) => {
    if (!isTapKey(e)) return;
    keys.set(e.code, e.timeStamp);
    release(e.code);
  });

  const observer = new ResizeObserver(layout);
  observer.observe(host);

  function showState() {
    pad.classList.toggle("fx-off", !enabled);
    pad.setAttribute("aria-disabled", String(!enabled));
    pad.classList.toggle("fx-pull", look === LOOKS.pull);
    pad.classList.toggle("fx-cheer", look === LOOKS.cheer);
    pad.classList.toggle("fx-sneak", look === LOOKS.sneak);
    pad.setAttribute("aria-label", enabled ? `${text} ${look.hint}` : "준비 중. 출발하면 누를 수 있어요");
    label.textContent = enabled ? text : "준비";
  }

  function setSpeed(value) {
    const k = enabled ? clamp01(value) : 0;
    if (Math.abs(k - heat) >= 0.01 || (k === 0 && heat !== 0)) {
      heat = k;
      heatA.style.opacity = (0.75 * Math.min(1, k * 1.6)).toFixed(2);
      heatB.style.opacity = clamp01((k - 0.45) * 1.8).toFixed(2);
    }
    const lit = Math.round(k * LED_STEPS);
    while (litSteps < lit) {
      const step = steps[litSteps++];
      step.led.style.stroke = step.color;
      step.bloom.style.stroke = step.color;
    }
    while (litSteps > lit) {
      const step = steps[--litSteps];
      step.led.style.stroke = "";
      step.bloom.style.stroke = "";
    }
  }

  showState();
  layout();

  return {
    setEnabled(value) {
      if (enabled === Boolean(value)) return;
      enabled = Boolean(value);
      held.clear();
      holdUntil = 0;
      showState();
      if (enabled) {
        // '펑' 하고 튀어 오르며 켜진다
        depth = 1;
        speed = -26;
        flash = 1;
        if (!calm()) rings[ringTurn].age = 0;
      } else {
        setSpeed(0);
      }
      wake();
    },
    /** '달려!' | '당겨!' | '응원!' | '살금살금' 글자에 어울리는 모습으로 바뀐다. */
    setLabel(value) {
      if (text === value) return;
      text = value;
      look = LOOKS[lookOf(text)];
      showState();
    },
    setSpeed,
    destroy() {
      ac.abort();
      observer.disconnect();
      cancelAnimationFrame(raf);
      pad.remove();
    },
  };
}

/* ───────────────────────── 2. 이펙트 캔버스 ───────────────────────── */

const CELL = 64; // 파티클 그림 한 칸(px)
const STAR = 0; // 노랑, 흰색, 주황, 빨강 별 조각 (0~3)
const SPARK = 4; // 불똥 (4~5)
const DUST = 6;
const PAPER = 7; // 꽃가루 색종이 (7~12)
const PAPER_COLORS = ["#c8352b", "#ffe600", "#549b3d", "#8f6bc0", "#ffffff", "#ff8a2b"];
const FIBER = PAPER + PAPER_COLORS.length; // 밧줄 올 2칸
const CUTE = FIBER + 2; // 하트, 음표
const PETAL = CUTE + 2; // 무궁화 꽃잎 2칸
const FEVER_WORD = 6;

// 파티클 한 개 = 숫자 14개. 미리 잡아 둔 배열만 쓰므로 게임 중에 메모리를 새로 만들지 않는다.
const F = 14;
const [X, Y, VX, VY, GRAV, DRAG, ROT, SPIN, SIZE, GROW, AGE, LIFE, SPRITE, FLIP] = Array.from({ length: F }, (_, i) => i);
const LINES = 34;

function starPath(g, cx, cy, spikes, outer, inner, twist = -Math.PI / 2) {
  g.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = twist + (i * Math.PI) / spikes;
    g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.closePath();
}

function drawAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = CELL * (PETAL + 2);
  canvas.height = CELL;
  const g = canvas.getContext("2d");
  const mid = CELL / 2;
  g.lineJoin = "round";
  [["#fff27a", "#ffc800"], ["#ffffff", "#ffeeb0"], ["#ffb347", "#ff7a1a"], ["#ff7a5c", "#d8301f"]].forEach(([a, b], i) => {
    const x = (STAR + i) * CELL + mid;
    const fill = g.createLinearGradient(0, 8, 0, 56);
    fill.addColorStop(0, a);
    fill.addColorStop(1, b);
    starPath(g, x, mid + 1, 5, 26, 12.5);
    g.lineWidth = 7;
    g.strokeStyle = "#3f2f4f";
    g.stroke();
    g.fillStyle = fill;
    g.fill();
  });
  [["#ffffff", "#ffe600"], ["#ffe680", "#ff6a1a"]].forEach(([a, b], i) => {
    const x = (SPARK + i) * CELL;
    const fill = g.createLinearGradient(x + 2, 0, x + 62, 0);
    fill.addColorStop(0, "rgba(255,120,20,0)");
    fill.addColorStop(0.45, b);
    fill.addColorStop(1, a);
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(x + 2, mid);
    g.quadraticCurveTo(x + 46, mid - 9, x + 56, mid - 6);
    g.arc(x + 55, mid, 6, -Math.PI / 2, Math.PI / 2);
    g.quadraticCurveTo(x + 46, mid + 9, x + 2, mid);
    g.fill();
  });
  const dx = DUST * CELL + mid;
  // 몽글몽글한 먼지구름
  g.fillStyle = "rgba(255,246,226,.62)";
  g.beginPath();
  for (const [ox, oy, r] of [[-13, 5, 12], [0, -6, 16], [14, 4, 13], [2, 9, 13]]) {
    g.moveTo(dx + ox + r, mid + oy);
    g.arc(dx + ox, mid + oy, r, 0, TAU);
  }
  g.fill();
  PAPER_COLORS.forEach((color, i) => {
    const x = (PAPER + i) * CELL;
    g.fillStyle = color;
    g.fillRect(x + 10, 18, 44, 28);
    g.fillStyle = "rgba(255,255,255,.28)";
    g.fillRect(x + 10, 18, 44, 9);
  });
  drawExtras(g, CELL, FIBER);
  return canvas;
}

// 만화 효과음 글자: 뾰족한 말풍선 + 두꺼운 테두리 글씨
function drawWord(text, strong) {
  const w = [236, 236, 236, 300, 390][Math.min(4, text.length)];
  const h = 200;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  g.lineJoin = "round";
  g.save();
  g.translate(w / 2, h / 2);
  g.scale(w / h, 1);
  starPath(g, 0, 0, 13, 94, 66, 0.12);
  g.restore();
  g.lineWidth = 9;
  g.strokeStyle = "#3f2f4f";
  g.stroke();
  g.fillStyle = strong ? "#d8301f" : "#ffffff";
  g.fill();
  g.font = "92px Jua, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const fill = g.createLinearGradient(0, 55, 0, 145);
  fill.addColorStop(0, strong ? "#fffbd0" : "#ffb02e");
  fill.addColorStop(1, strong ? "#ffd000" : "#e2331f");
  g.lineWidth = 17;
  g.strokeText(text, w / 2, h / 2 + 9);
  g.fillStyle = fill;
  g.fillText(text, w / 2, h / 2 + 4);
  return canvas;
}

export function createFx(canvas) {
  const g = canvas.getContext("2d");
  const atlas = drawAtlas();
  const wordArt = [];
  // 처음 쓸 때 그려 두고, 글꼴이 도착하면 그 글꼴로 다시 그린다
  const wordOf = (i) => (wordArt[i] ??= drawWord(allWords[i], i % (FEVER_WORD + 1) >= 3));
  const drawWords = () => { wordArt.length = 0; for (let i = 0; i <= FEVER_WORD; i++) wordOf(i); };
  drawWords();
  document.fonts?.load("92px Jua", allWords.join("")).then(drawWords, () => {});

  const CAP = 260; // 파티클 최대 개수
  const p = new Float32Array(CAP * F);
  let count = 0;
  let limit = 200;
  let amount = 1;
  let dprCap = 1.5;

  const rings = Array.from({ length: 4 }, () => ({ age: 1, x: 0, y: 0, power: 0, color: "" }));
  const words = Array.from({ length: 2 }, () => ({ age: 1, x: 0, y: 0, tilt: 0, size: 0, art: 0 }));
  const lineSeed = new Float32Array(LINES * 3); // 각도, 진행도, 굵기
  for (let i = 0; i < LINES; i++) {
    // 버튼이 있는 아래쪽은 비우고 위쪽과 양옆에만 긋는다
    lineSeed[i * 3] = Math.PI * 0.86 + ((i + Math.random() * 0.8) / LINES) * Math.PI * 1.28;
    lineSeed[i * 3 + 1] = Math.random();
    lineSeed[i * 3 + 2] = rand(0.5, 1);
  }

  let w = 0;
  let h = 0;
  let dpr = 1;
  let dirty = false;
  let lineGoal = 0;
  let line = 0;
  let volleys = 0;
  let volleyWait = 0;
  let ringTurn = 0;
  let wordTurn = 0;
  let lastTap = 0;
  let rate = 0; // 최근 초당 연타 수(부드럽게)
  let combo = 0;
  let nextWord = 5;
  let fever = false;
  const screen = createScreenFx(calm);
  let warmed = false;

  // 무궁화 꽃이 피었습니다에서만 쓰는 큰 그림들은 그 게임을 할 때 만든다
  function prepare(game) {
    if (game !== "flower" || warmed) return;
    warmed = true;
    screen.warm(w, h);
  }

  function resize() {
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    const nextDpr = Math.min(globalThis.devicePixelRatio || 1, dprCap);
    const pw = Math.round(cw * nextDpr);
    const ph = Math.round(ch * nextDpr);
    w = cw;
    h = ch;
    dpr = nextDpr;
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
  }

  function spawn(sprite, x, y, vx, vy, grav, drag, size, grow, life, spin, flip) {
    if (count >= limit) return;
    const o = count++ * F;
    p[o + X] = x;
    p[o + Y] = y;
    p[o + VX] = vx;
    p[o + VY] = vy;
    p[o + GRAV] = grav;
    p[o + DRAG] = drag;
    p[o + ROT] = Math.random() * 6.28;
    p[o + SPIN] = spin;
    p[o + SIZE] = size;
    p[o + GROW] = grow;
    p[o + AGE] = 0;
    p[o + LIFE] = life;
    p[o + SPRITE] = sprite;
    p[o + FLIP] = flip;
  }

  function say(art, x, y, size) {
    const word = words[wordTurn];
    const side = wordTurn ? 1 : -1; // 왼쪽, 오른쪽 번갈아
    wordTurn = (wordTurn + 1) % words.length;
    word.age = 0;
    word.art = art;
    word.size = size;
    word.tilt = side * rand(0.1, 0.24);
    const half = size * Math.max(0.8, wordOf(art).width / 400);
    word.x = Math.min(w - half, Math.max(half, x + side * rand(62, 112)));
    word.y = Math.min(h - half, Math.max(half, y - rand(120, 158)));
  }

  function trackRate() {
    const now = performance.now();
    const gap = now - lastTap;
    lastTap = now;
    if (gap > 700) {
      rate = 0;
      combo = 0;
      nextWord = 5;
      fever = false;
    } else {
      rate += (1000 / Math.max(gap, 40) - rate) * 0.18;
    }
    combo++;
    const was = fever;
    fever = combo > 12 && rate > (fever ? 5.8 : 6.8);
    return fever && !was;
  }

  function tapBurst(x, y, power, kind = "run") {
    const style = BURSTS[kind];
    if (kind === "sneak") prepare("flower");
    const k = clamp01(power);
    const justFever = trackRate();
    const soft = calm();
    const force = 0.75 + k * 0.5 + (fever ? 0.25 : 0);

    const ring = rings[ringTurn];
    ringTurn = (ringTurn + 1) % rings.length;
    ring.age = soft ? 1 : 0;
    ring.x = x;
    ring.y = y;
    ring.power = force;
    ring.color = style.ring[fever ? 1 : 0];

    const pieces = (soft ? 2 : 4 + k * 3 + (fever ? 3 : 0)) * amount;
    const shards = Math.round(pieces * style.star);
    for (let i = 0; i < shards; i++) {
      const a = -Math.PI / 2 + rand(-1.45, 1.45); // 위쪽 부채꼴
      const v = rand(330, 640) * force;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const color = STAR + Math.floor(Math.random() * (fever ? 4 : 3));
      spawn(color, x + c * 46, y + s * 26, c * v, s * v, 1500, 1.6, rand(15, 27) * force, -0.35, rand(0.36, 0.58), rand(-12, 12), 0);
    }
    // 밧줄 올은 옆으로 튕겨 나가고, 하트와 음표는 둥실 떠오른다
    for (let i = 0; i < Math.round(pieces * style.fiber); i++) {
      const side = i % 2 ? 1 : -1;
      spawn(FIBER + (i & 1), x + side * rand(20, 70), y + rand(-30, 10), side * rand(160, 430) * force, rand(-460, -180) * force, 1250, 1.8, rand(19, 31), -0.35, rand(0.4, 0.62), rand(-11, 11), 0);
    }
    for (let i = 0; i < Math.round(pieces * style.cute * 0.7); i++) {
      spawn(CUTE + (i & 1), x + rand(-80, 80), y - rand(10, 50), rand(-120, 120), rand(-430, -260) * force, -60, 1.5, rand(17, 27), 0.15, rand(0.6, 0.95), rand(-1.5, 1.5), 0);
      p[(count - 1) * F + ROT] = rand(-0.35, 0.35); // 거꾸로 뒤집히지 않게
    }
    // 꽃잎은 팔랑팔랑 돌며 옆으로 흩어진다
    for (let i = 0; i < Math.round(pieces * style.petal); i++) {
      const side = i % 2 ? 1 : -1;
      spawn(PETAL + (i & 1), x + side * rand(40, 100), y - rand(0, 40), side * rand(60, 240) * force, rand(-430, -230) * force, 420, 1.9, rand(17, 28), 0, rand(0.6, 1), rand(-4, 4), rand(3, 7));
    }
    if (soft) return;
    const sparks = Math.round((5 + k * 4 + (fever ? 4 : 0)) * amount * style.spark);
    for (let i = 0; i < sparks; i++) {
      const a = Math.random() * 6.283;
      const v = rand(420, 820) * force;
      const c = Math.cos(a);
      const s = Math.sin(a) * 0.72; // 버튼과 같은 납작한 원근
      spawn(SPARK + (fever ? 1 : 0), x + c * 78, y + s * 72, c * v, s * v, 260, 5.2, rand(24, 40) * force, -0.6, rand(0.16, 0.28), 0, 0);
    }
    for (let i = 0; i < style.dust; i++) {
      const side = i % 2 ? 1 : -1;
      spawn(DUST, x + side * rand(105, 135), y + rand(20, 55), side * rand(90, 190), rand(-70, -20), -40, 3, rand(18, 26), 0.9, rand(0.26, 0.4), rand(-2, 2), 0);
    }

    const first = wordStart(kind);
    if (justFever) {
      say(first + FEVER_WORD, x, y, 128);
      nextWord = combo + 7;
    } else if (combo >= nextWord) {
      const strong = fever || k > 0.6;
      say(first + (strong ? 3 + Math.floor(Math.random() * 3) : Math.floor(Math.random() * 3)), x, y, strong ? 108 : 88);
      nextWord = combo + Math.floor(fever ? rand(5, 8) : rand(6, 10));
    }
  }

  // 양쪽 아래에서 쏘아 올리는 축포 한 발
  function fireVolley() {
    const each = Math.round((calm() ? 12 : 34) * amount);
    for (let i = 0; i < each * 2; i++) {
      const left = i % 2 === 0;
      const a = left ? rand(-1.42, -0.85) : rand(-2.29, -1.72);
      const v = rand(0.95, 1.75) * h;
      spawn(PAPER + (i % PAPER_COLORS.length), left ? -8 : w + 8, h * 0.72, Math.cos(a) * v, Math.sin(a) * v, 620, 1.75, rand(13, 22), 0, rand(2.6, 4.2), rand(-5, 5), rand(5, 13));
    }
  }

  function drawParticles(dt) {
    for (let i = 0; i < count; i++) {
      const o = i * F;
      const age = (p[o + AGE] += dt);
      const life = p[o + LIFE];
      if (age >= life || p[o + Y] > h + 60) {
        // 끝난 자리는 마지막 파티클로 채운다
        count--;
        if (i < count) p.copyWithin(o, count * F, count * F + F);
        i--;
        continue;
      }
      const slow = Math.max(0, 1 - p[o + DRAG] * dt);
      const vx = (p[o + VX] *= slow);
      const vy = (p[o + VY] = p[o + VY] * slow + p[o + GRAV] * dt);
      p[o + X] += vx * dt;
      p[o + Y] += vy * dt;
      p[o + ROT] += p[o + SPIN] * dt;

      const sprite = p[o + SPRITE];
      const k = age / life;
      const size = (p[o + SIZE] * (1 + p[o + GROW] * k) * dpr) / CELL;
      let sx = size;
      let sy = size;
      let c;
      let s;
      if (sprite === SPARK || sprite === SPARK + 1) {
        const v = Math.hypot(vx, vy) || 1;
        c = vx / v;
        s = vy / v;
        sx *= 1 + v / 700;
      } else {
        c = Math.cos(p[o + ROT]);
        s = Math.sin(p[o + ROT]);
      }
      if (p[o + FLIP]) {
        sy *= Math.cos(age * p[o + FLIP]); // 팔랑팔랑 뒤집히는 색종이
        p[o + X] += Math.sin(age * 3 + p[o + FLIP] * 9) * 34 * dt;
      }
      g.globalAlpha = k < 0.6 ? 1 : (1 - k) / 0.4;
      g.setTransform(c * sx, s * sx, -s * sy, c * sy, p[o + X] * dpr, p[o + Y] * dpr);
      g.drawImage(atlas, sprite * CELL, 0, CELL, CELL, -CELL / 2, -CELL / 2, CELL, CELL);
    }
  }

  function drawRings(dt) {
    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i];
      if (ring.age >= 1) continue;
      ring.age = Math.min(1, ring.age + dt * 3.8);
      const ease = 1 - (1 - ring.age) * (1 - ring.age);
      const r = (56 + 128 * ease) * ring.power;
      g.setTransform(dpr, 0, 0, dpr, ring.x * dpr, ring.y * dpr);
      g.globalAlpha = (1 - ring.age) * 0.85;
      g.lineWidth = 11 * (1 - ring.age) + 0.5;
      g.strokeStyle = ring.color;
      g.beginPath();
      g.ellipse(0, 0, r, r * 0.62, 0, 0, 6.2832);
      g.stroke();
    }
  }

  function drawWordsNow(dt) {
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      if (word.age >= 1) continue;
      word.age = Math.min(1, word.age + dt / 0.52);
      const t = word.age;
      const pop = t < 0.14 ? 0.4 + (t / 0.14) * 0.85 : t < 0.28 ? 1.25 - ((t - 0.14) / 0.14) * 0.25 : 1;
      const art = wordOf(word.art);
      const s = ((word.size * pop) / art.height) * dpr;
      const c = Math.cos(word.tilt) * s;
      const n = Math.sin(word.tilt) * s;
      g.globalAlpha = t < 0.72 ? 1 : (1 - t) / 0.28;
      g.setTransform(c, n, -n, c, word.x * dpr, (word.y - Math.max(0, t - 0.5) * 34) * dpr);
      g.drawImage(art, -art.width / 2, -art.height / 2);
    }
  }

  // 화면 가장자리에서 안쪽으로 뻗는 만화 속도선
  function drawLines(dt) {
    const k = clamp01((line - 0.42) / 0.58);
    if (k <= 0) return;
    const cx = w / 2;
    const cy = h * 0.36;
    const far = Math.hypot(w, h) * 0.75;
    g.setTransform(dpr, 0, 0, dpr, cx * dpr, cy * dpr);
    g.globalAlpha = 0.2 + 0.42 * k;
    g.fillStyle = "#ffffff";
    g.beginPath();
    for (let i = 0; i < LINES; i++) {
      const o = i * 3;
      lineSeed[o + 1] += dt * (2.2 + 2.6 * k) * lineSeed[o + 2];
      if (lineSeed[o + 1] >= 1) {
        lineSeed[o + 1] = 0;
        lineSeed[o + 2] = rand(0.45, 1);
      }
      const c = Math.cos(lineSeed[o]);
      const s = Math.sin(lineSeed[o]);
      // 이 방향으로 화면 끝까지의 거리
      const edge = Math.min(cx / Math.max(0.001, Math.abs(c)), (s < 0 ? cy : h - cy) / Math.max(0.001, Math.abs(s)));
      const reach = Math.sin(lineSeed[o + 1] * Math.PI) * (0.14 + 0.26 * k) * lineSeed[o + 2];
      const inner = edge * (1 - reach);
      const half = 0.009 + 0.018 * lineSeed[o + 2] * k;
      g.moveTo(c * inner, s * inner);
      g.lineTo(Math.cos(lineSeed[o] - half) * far, Math.sin(lineSeed[o] - half) * far);
      g.lineTo(Math.cos(lineSeed[o] + half) * far, Math.sin(lineSeed[o] + half) * far);
      g.closePath();
    }
    g.fill();
  }

  function update(dt) {
    const step = Math.min(0.05, Math.max(0, dt));
    line += (lineGoal - line) * Math.min(1, step * 7);
    if (volleys > 0 && (volleyWait -= step) <= 0) {
      volleys--;
      volleyWait = 0.55;
      fireVolley();
    }
    let active = count > 0 || line > 0.42 || screen.active;
    for (let i = 0; i < rings.length; i++) active ||= rings[i].age < 1;
    for (let i = 0; i < words.length; i++) active ||= words[i].age < 1;
    if (!active && !dirty) return; // 보여 줄 것이 없으면 아무 일도 하지 않는다
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    dirty = active;
    if (!active) return;
    drawLines(step);
    if (screen.active) screen.draw(g, step, w, h, dpr);
    drawRings(step);
    drawParticles(step);
    drawWordsNow(step);
    g.globalAlpha = 1;
  }

  // 얼음 조각이 가장자리에서 반짝 튄다
  function iceChips() {
    if (calm()) return;
    for (let i = 0; i < Math.round(16 * amount); i++) {
      const left = i % 2 === 0;
      spawn(PAPER + 4, left ? rand(0, 30) : w - rand(0, 30), rand(0.06, 0.62) * h, (left ? 1 : -1) * rand(120, 420), rand(-220, 60), 700, 1.6, rand(5, 11), -0.3, rand(0.4, 0.75), rand(-9, 9), rand(8, 16));
    }
  }

  resize();
  return {
    tapBurst,
    prepare,
    splash(big = true) {
      screen.splash(big, w, h);
    },
    frost() {
      screen.frost(w, h);
      iceChips();
    },
    confetti() {
      volleys = calm() ? 1 : 3;
      volleyWait = 0;
    },
    speedLines(value) {
      lineGoal = calm() ? 0 : clamp01(value);
    },
    update,
    resize,
    clear() {
      count = 0;
      volleys = 0;
      lineGoal = line = 0;
      for (const item of [...rings, ...words]) item.age = 1;
      screen.clear();
    },
    setQuality(level) {
      limit = [90, 200, CAP][level] ?? 200;
      amount = [0.5, 1, 1.15][level] ?? 1;
      screen.setAmount(amount);
      dprCap = [1, 1.5, 2][level] ?? 1.5;
      count = Math.min(count, limit);
      resize();
    },
    get fever() {
      return fever && performance.now() - lastTap < 700;
    },
    get particles() {
      return count;
    },
  };
}

/* ───────────────────────── 3. 소리 ───────────────────────── */

// 달리기의 소리는 파일 없이 계산으로 만든다. 줄다리기와 관중 소리는 녹음(js/fx/samples.js)을 쓰고,
// 아직 못 받았을 때만 아래의 계산한 소리를 낸다. 한 번 만든 소리는 저장해 두고 재생만 하므로 연타해도 가볍다.
const noise = () => Math.random() * 2 - 1;
const decay = (t, len) => (t < 0 ? 0 : Math.exp(-t / len));
const tone = (t, hz) => Math.sin(TAU * hz * t);
// 트럼펫 비슷한 소리: 배음을 쌓고 살짝 떨림
function brass(t, hz, len) {
  if (t < 0 || t > len + 0.12) return 0;
  const env = Math.min(1, t / 0.025) * (t > len ? 1 - (t - len) / 0.12 : 1 - 0.25 * (t / len));
  const ph = TAU * hz * t + 0.12 * Math.sin(TAU * 5.5 * t);
  return env * (Math.sin(ph) + 0.55 * Math.sin(2 * ph) + 0.4 * Math.sin(3 * ph) + 0.2 * Math.sin(4 * ph) + 0.1 * Math.sin(5 * ph)) * 0.45;
}
// 음높이가 뚝 떨어지는 북소리
const thump = (t, from, to, fall, len) => (t < 0 ? 0 : Math.sin(TAU * (to * t + (from - to) * fall * (1 - Math.exp(-t / fall)))) * decay(t, len));

const FANFARE = [
  [0, 392, 0.13], [0.16, 392, 0.13], [0.32, 392, 0.13], [0.48, 523.3, 0.36],
  [0.9, 466.2, 0.2], [1.13, 523.3, 0.2], [1.36, 659.3, 1.0], [1.36, 523.3, 1.0], [1.36, 784, 1.0], [1.36, 261.6, 1.0],
];

// 이름: [길이(초), t초의 소리값을 계산하는 함수]
const RECIPES = {
  tap: [0.17, () => {
    let low = 0;
    return (t) => {
      const n = noise();
      low += (n - low) * 0.35;
      return thump(t, 330, 78, 0.018, 0.048) * 0.95 // 묵직한 몸통
        + tone(t, 620) * decay(t, 0.012) * 0.32 // 플라스틱이 부딪히는 '탁'
        + low * decay(t, 0.007) * 0.8 // 손끝 클릭
        + thump(t - 0.052, 900, 700, 0.01, 0.006) * 0.1; // 스위치가 되돌아오는 소리
    };
  }],
  click: [0.09, () => (t) => tone(t, 880) * decay(t, 0.016) * 0.5 + tone(t, 1320) * decay(t - 0.022, 0.018) * (t > 0.022 ? 0.4 : 0)],
  count: [0.34, () => (t) => (tone(t, 659.3) + 0.35 * tone(t, 1318.5) + 0.15 * tone(t, 1977)) * Math.min(1, t / 0.004) * decay(t, 0.085) * 0.55 + thump(t, 240, 90, 0.02, 0.06) * 0.4],
  go: [1.15, () => {
    let low = 0;
    return (t) => {
      const n = noise();
      low += (n - low) * 0.22;
      const shot = n * decay(t, 0.022) * 0.75 + low * decay(t, 0.13) * 1.1 + thump(t, 210, 48, 0.03, 0.13) * 0.9;
      const w = t - 0.13; // 총소리 뒤에 호루라기
      const env = w < 0 ? 0 : Math.min(1, w / 0.015) * (w > 0.78 ? Math.max(0, 1 - (w - 0.78) / 0.1) : 1);
      const trill = 0.62 + 0.38 * Math.sin(TAU * 34 * w);
      const whistle = env * trill * (tone(w, 2350) + 0.45 * tone(w, 2790) + n * 0.09) * 0.2;
      return shot + whistle;
    };
  }],
  finish: [1.35, () => {
    let air = 0;
    return (t) => {
      let v = 0;
      [523.3, 659.3, 784, 1046.5].forEach((hz, i) => {
        const s = t - i * 0.085;
        if (s > 0) v += (tone(s, hz) + 0.4 * tone(s, hz * 2) + 0.15 * tone(s, hz * 3)) * Math.min(1, s / 0.004) * decay(s, i === 3 ? 0.36 : 0.13) * 0.36;
      });
      air += (noise() - air) * 0.3;
      return v + air * Math.min(1, t / 0.2) * Math.max(0, 1 - t / 1.3) * 0.22; // 관중 함성 느낌
    };
  }],
  drum: [2.1, () => {
    let low = 0;
    return (t) => {
      const n = noise();
      low += (n - low) * 0.45;
      const hit = (t * 23) % 1; // 초당 23번 두드리는 작은북
      const swell = t < 1.6 ? 0.25 + 0.6 * (t / 1.6) : 0;
      const roll = (low * decay(hit / 23, 0.02) * 0.9 + thump(hit / 23, 230, 180, 0.01, 0.02) * 0.35) * swell;
      const end = t - 1.62;
      return roll + (end > 0 ? thump(end, 170, 50, 0.04, 0.16) + (n - low) * decay(end, 0.13) * 0.45 : 0);
    };
  }],
  fanfare: [2.7, () => {
    let low = 0;
    return (t) => {
      let v = 0;
      for (const [at, hz, len] of FANFARE) v += brass(t - at, hz, len) * 0.42;
      const n = noise();
      low += (n - low) * 0.5;
      const crash = t - 1.36;
      return v + (crash > 0 ? (n - low) * decay(crash, 0.38) * 0.3 + thump(crash, 150, 50, 0.04, 0.18) * 0.7 : 0);
    };
  }],
};
// 녹음을 받기 전에 대신 내는 소리
const roar = (len, cut) => () => {
  let a = 0, b = 0;
  return (t) => {
    const n = noise();
    a += (n - a) * cut;
    b += (a - b) * 0.03;
    return (a - b) * Math.sin(Math.PI * Math.min(1, t / len)) * 1.6;
  };
};
const notes = (list, len) => () => (t) => list.reduce((v, hz, i) => v + brass(t - i * len, hz, i === list.length - 1 ? 0.6 : len * 0.8) * 0.5, 0);
const STAND_INS = {
  whistle: [0.6, () => (t) => (tone(t, 2350) + 0.45 * tone(t, 2790)) * (0.62 + 0.38 * Math.sin(TAU * 34 * t)) * Math.min(1, t / 0.015, (0.58 - t) / 0.06) * 0.6],
  heave: [0.8, () => (t) => (brass(t, 165, 0.22) + brass(t, 208, 0.22)) * 0.5 + (brass(t - 0.31, 220, 0.3) + brass(t - 0.31, 277, 0.3)) * 0.7],
  crowd: [2.6, roar(2.6, 0.25)],
  slip: [0.7, roar(0.7, 0.5)],
  thud: [1.1, () => (t) => [0, 0.13, 0.27, 0.4, 0.6].reduce((v, at, i) => v + thump(t - at, 230 - i * 14, 70, 0.03, 0.09) * 0.8, 0)],
  win: [1.6, notes([523.3, 659.3, 784, 1046.5], 0.14)],
  lose: [1.6, notes([392, 370, 349.2, 311.1], 0.24)],
  reveal: [1.2, notes([392, 523.3, 784], 0.13)],
  pull: [0.17, () => (t) => thump(t, 360, 130, 0.02, 0.045) * 0.9 + noise() * decay(t, 0.02) * 0.3],
  sneak: [0.13, () => (t) => thump(t, 300, 170, 0.018, 0.025) * 0.5 + noise() * (decay(t, 0.02) + decay(t - 0.045, 0.02) * 0.7) * 0.25],
  turn: [0.9, () => (t) => noise() * Math.max(0, 1 - Math.abs(t - 0.08) / 0.08) * 0.35 + thump(t - 0.17, 190, 62, 0.035, 0.16) * 1.2 + brass(t - 0.18, 146.8, 0.4) * 0.4 + brass(t - 0.18, 207.7, 0.4) * 0.35],
  throw: [0.3, roar(0.3, 0.6)],
  splash: [0.9, () => (t) => noise() * (decay(t, 0.05) * 0.8 + decay(t, 0.28) * 0.35) + thump(t, 240, 80, 0.03, 0.08) * 0.6],
  ice: [0.8, () => (t) => [1175, 1568, 1976, 2349].reduce((v, hz, i) => v + (t > i * 0.045 ? tone(t, hz) * decay(t - i * 0.045, 0.16) * 0.28 : 0), noise() * decay(t, 0.02) * 0.5)],
  arrive: [1.4, notes([392, 493.9, 587.3, 784], 0.09)],
  gasp: [0.7, roar(0.7, 0.4)],
  cheer: [0.12, () => (t) => noise() * (decay(t, 0.012) + decay(t - 0.012, 0.03) * 0.8) * 0.7],
};
const TAPS = new Set(["tap", "pull", "cheer", "sneak"]); // 연타로 겹쳐 나는 소리
const LEVEL = { tap: 0.6, click: 0.45, count: 0.7, go: 0.8, finish: 0.7, drum: 0.7, fanfare: 0.75 };
const MUTE_KEY = "haengjung-muted";
const MAX_VOICES = 10;
const MAX_TAPS = 4;
const UNDER_VOICE = 0.35; // 술래가 외치는 동안 연타 소리와 음악을 이만큼으로 줄여 말이 또렷이 들리게 한다

function readMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

function createSound() {
  const buffers = {};
  const voices = new Set();
  let ctx = null;
  let master = null;
  let muted = readMuted();
  let taps = 0;
  const samples = createSamples();
  const lastAt = {}; // 같은 소리가 거의 동시에 두 번 불려도 한 번만 낸다
  let crowd = null; // 관중석 소리 {source, gain, level}
  const chant = createChant(() => ctx, () => master, samples);

  function render(name) {
    if (buffers[name]) return buffers[name];
    const [len, make] = RECIPES[name] ?? STAND_INS[name];
    const rate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, Math.ceil(len * rate), rate);
    const data = buffer.getChannelData(0);
    const at = make();
    const fade = 0.012 * rate; // 끝에서 '틱' 소리가 나지 않게
    for (let i = 0; i < data.length; i++) data[i] = Math.tanh(at(i / rate)) * Math.min(1, (data.length - i) / fade);
    return (buffers[name] = buffer);
  }

  function open() {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx) return;
    ctx = new Ctx({ latencyHint: "interactive" });
    ctx.addEventListener("statechange", () => ctx.state === "running" ? chant.resume() : chant.hush()); // 소리가 끊겼다 돌아오면 남은 외침부터
    // 연타 소리가 겹쳐도 귀가 아프지 않게 눌러 주는 장치
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -15;
    comp.knee.value = 12;
    comp.ratio.value = 7;
    comp.attack.value = 0.002;
    comp.release.value = 0.09;
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(comp).connect(ctx.destination);
    render("tap");
    // 긴 소리는 화면이 멈칫하지 않게 하나씩 나중에 만든다
    const rest = Object.keys(RECIPES).filter((name) => name !== "tap");
    const next = () => {
      if (!rest.length) return;
      render(rest.shift());
      setTimeout(next, 60);
    };
    setTimeout(next, 60);
  }

  const wakeUp = () => {
    if (ctx && ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(() => {});
  };

  // 반드시 사용자가 화면을 누른 순간에 불려야 한다
  function unlock() {
    if (!ctx) {
      open();
      if (!ctx) return;
      const silent = ctx.createBufferSource();
      silent.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      silent.connect(ctx.destination);
      silent.start();
    }
    wakeUp();
  }

  function play(name, { power = 0.5 } = {}) {
    if (!ctx || muted || !(RECIPES[name] || STAND_INS[name])) return;
    if (ctx.state !== "running") {
      wakeUp(); // 밀린 소리가 한꺼번에 터지지 않게 이번 소리는 건너뛴다
      return;
    }
    const isTap = TAPS.has(name);
    if (voices.size >= MAX_VOICES || (isTap && taps >= MAX_TAPS)) return;
    if (!isTap && ctx.currentTime - (lastAt[name] ?? -1) < 0.12) return;
    lastAt[name] = ctx.currentTime;
    const k = clamp01(power);
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = samples.get(name) ?? render(name);
    source.playbackRate.value = isTap ? 0.9 + k * 0.38 + rand(-0.045, 0.045) : name === "heave" ? rand(0.96, 1.05) : 1;
    gain.gain.value = (samples.level(name) ?? LEVEL[name]) * (isTap ? (0.72 + k * 0.38) * (chant.singing ? UNDER_VOICE : 1) : 1);
    source.connect(gain).connect(master);
    voices.add(source);
    if (isTap) taps++;
    source.onended = () => {
      voices.delete(source);
      if (isTap) taps--;
      gain.disconnect();
    };
    source.start();
  }

  function ambience(value) {
    const level = muted || !ctx || ctx.state !== "running" || !samples.get("ambience") ? 0 : Math.round(clamp01(value) * 20) / 20;
    if (level === (crowd?.level ?? 0)) return;
    const t = ctx.currentTime;
    if (!crowd) {
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = samples.get("ambience");
      source.loop = true;
      source.loopStart = LOOP.start;
      source.loopEnd = LOOP.start + LOOP.length;
      gain.gain.value = 0;
      source.connect(gain).connect(master);
      source.start(t, rand(source.loopStart, source.loopEnd)); // 휴대폰마다 다른 곳에서 시작해야 여럿의 함성처럼 들린다
      crowd = { source, gain, level: 0 };
    }
    const { source, gain } = crowd;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(level * samples.level("ambience"), t, 0.25);
    crowd.level = level;
    if (level > 0) return;
    source.stop(t + 1.5);
    source.onended = () => gain.disconnect();
    crowd = null;
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.01);
    try {
      localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
    } catch {
      // 저장이 막힌 브라우저에서는 이번 접속에서만 기억한다
    }
  }

  // 첫 손짓에서 소리를 켜고, 전화나 화면 꺼짐으로 끊긴 소리도 다음 손짓에서 되살린다
  if (globalThis.document) {
    for (const type of ["pointerup", "touchend", "keydown", "click"]) {
      document.addEventListener(type, () => (!ctx || ctx.state !== "running") && unlock(), { capture: true, passive: true });
    }
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return chant.hush();
      wakeUp();
      chant.resume();
    });
  }

  const bgm = createMusic(() => ctx);
  return {
    unlock,
    play,
    setMuted,
    ambience,
    /** 그 게임의 녹음 소리와 곡을 미리 받는다. 여러 번 불러도 된다. */
    prepare(game) {
      bgm.prepare(game);
      const ready = samples.prepare(game);
      if (game === "flower") ready.then(chant.resume);
      return ready;
    },
    /** 배경음악: 매 프레임 지금 나와야 할 곡과 지점(초)을 알려 준다. null이면 끈다. */
    music(name, seconds, { fastFrom } = {}) {
      bgm.under(chant.singing ? UNDER_VOICE : 1);
      bgm.set(name, seconds, muted, fastFrom);
    },
    /** 음악을 확 줄이거나(true) 되돌린다(false). */
    musicDuck: (on) => bgm.duck(Boolean(on)),
    /** 술래의 외침 {say, left, style}. null이면 멈춘다. */
    chant: (call) => chant.call(call),
    musicReady: bgm.ready,
    get musicPlaying() { return bgm.playing; },
    get muted() {
      return muted;
    },
  };
}

export const sound = createSound();
