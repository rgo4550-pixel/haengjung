// 3D 화면 전체를 묶는 파일. 약속된 함수는 docs/ARCHITECTURE.md의 scene.js 항목 참고.
// setViewport({bottom, top}): 위쪽 순위판과 아래쪽 버튼 판 사이의 빈 띠에 장면을 맞춘다.
// 줄다리기 화면('tug-lobby' | 'tug-match' | 'tug-podium')과 scene.tug은 js/scene/tug.js 머리말 참고.
// 무궁화 꽃이 피었습니다 화면('flower-lobby' | 'flower-play' | 'flower-podium')과 scene.flower는 js/scene/flower.js 머리말 참고.
// 추가 기능(선택): scene.pause(true) → 그리기만 멈춤, scene.lost → 그래픽 장치가 끊긴 상태인지
import * as THREE from "./vendor/three.module.min.js";
import { MAX_PLAYERS } from "./config.js";
import { Characters } from "./scene/characters.js";
import { Director } from "./scene/cameras.js";
import { Effects } from "./scene/effects.js";
import { Flower } from "./scene/flower.js";
import { Tug } from "./scene/tug.js";
import { FIELD } from "./scene/tug-field.js";
import { Tags } from "./scene/tags.js";
import { World } from "./scene/world.js";

const DPR_CAP = [1, 1.5, 2];
// 화질 0, 1, 2의 선수 모형: near(m)보다 가까우면 자세한 몸(최대 cap명), shade(m)보다 가까우면 달리는 모양 그림자
const LOD_RACE = [{ near: 0, cap: 0, shade: 0 }, { near: 6, cap: 5, shade: 15 }, { near: 12, cap: 18, shade: 70 }];
const LOD_CALM = [{ near: 4, cap: 4, shade: 0 }, { near: 10, cap: 10, shade: 24 }, { near: 16, cap: 24, shade: 70 }];
const LOD_FLOWER = [{ near: 0, cap: 0, shade: 0 }, { near: 13, cap: 7, shade: 24 }, { near: 18, cap: 14, shade: 60 }];
const LOD_TUG = [{ near: 5, cap: 4, shade: 12 }, { near: 10, cap: 9, shade: 22 }, { near: 14, cap: 20, shade: 60 }];
const TITLE_RUNNERS = Array.from({ length: 14 }, (_, i) => i);
const FONT_SAMPLE = "행정초등학교 나0123456789mSTARTFINISH";

/** 무궁화 꽃이 피었습니다 시상식은 달리기왕의 시상식 연출을 그대로 쓴다 */
const like = (mode) => (mode === "flower-podium" ? "podium" : mode);

function openRenderer(canvas) {
  try {
    return new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, alpha: false, powerPreference: "high-performance" });
  } catch {
    const e = new Error("이 기기에서는 3D 화면을 열 수 없어요."); e.code = "no-webgl"; throw e;
  }
}

export function createScene(canvas) {
  const renderer = openRenderer(canvas);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.info.autoReset = true;

  const scene = new THREE.Scene();
  const world = new World(scene);
  const ch = new Characters(scene, world.sun);
  const fx = new Effects(scene, ch);
  const tags = new Tags(scene, ch);
  const director = new Director(ch);
  const tug = new Tug(scene, ch, fx, tags, world, director);
  const flower = new Flower(scene, ch, fx, tags, world, director);

  let mode = "title", quality = 1, hudTop = 0, bottom = 0, roster = new Map(), myIdx = -1;
  let lost = false, paused = false, width = 0, height = 0, ratio = 0, entrantKey = -1;
  const drawn = { calls: 0, triangles: 0 };
  const seats = []; // 로스터에 있는 idx (작은 번호부터)

  // 그래픽 장치가 끊겼다 돌아와도 게임은 계속된다(three.js가 자원을 다시 올린다)
  const onLost = (e) => { e.preventDefault(); lost = true; };
  const onRestored = () => { lost = false; width = 0; };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  function loadFonts() {
    if (!document.fonts?.load) return;
    let text = FONT_SAMPLE; for (const p of roster.values()) text += p.name;
    if (loadFonts.drawn === text) return; // 접속 상태만 바뀐 것
    document.fonts.load("40px Jua", text).then((faces) => {
      // 글꼴 안내 파일(css)이 아직 안 왔으면 잠시 뒤에 다시
      if (!faces.length) { clearTimeout(loadFonts.timer); loadFonts.timer = setTimeout(loadFonts, 1000); return; }
      loadFonts.drawn = text;
      if (!loadFonts.done) { loadFonts.done = true; world.redrawText(); ch.bibTex.redraw(); }
      tags.setRoster(roster, myIdx, true);
    }).catch(() => {}); // 글꼴이 없으면 기본 글꼴 그대로
  }

  /** 지금 화면에 서 있어야 할 선수 목록 */
  function refreshPresent(x) {
    if (mode === "title") return ch.setPresent(TITLE_RUNNERS);
    if (mode.startsWith("tug")) return tug.refresh(seats.filter((i) => roster.get(i).online !== false), myIdx);
    if (mode === "flower-lobby" || mode === "flower-play") return flower.refresh(seats.slice(), myIdx);
    if (mode === "lobby" || like(mode) === "podium") ch.setPresent(seats.slice());
    else {
      const list = [];
      for (let i = 0; i < MAX_PLAYERS; i++) if (x && x[i] >= 0) list.push(i);
      ch.setPresent(list);
    }
    if (like(mode) === "podium") ch.layoutCrowd();
    else ch.layout(ch.present, myIdx);
  }

  const inFlower = () => mode.startsWith("flower");
  const racing = () => mode === "race" || mode === "watch";
  function countEntrants(x) { let n = 0; for (let i = 0; i < x.length; i++) if (x[i] >= 0) n += i + 1 + 1000; return n; }

  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, r = Math.min(devicePixelRatio || 1, DPR_CAP[quality]);
    if (w === width && h === height && r === ratio) return;
    width = w; height = h; ratio = r;
    renderer.setPixelRatio(r); renderer.setSize(w, h, false); director.resize(w, h);
  }

  // 선두 세 명 (완주자는 완주순, 그다음 거리순)
  const top = [-1, -1, -1];
  function ahead(a, b, x, finish) {
    const fa = finish.get(a), fb = finish.get(b);
    if (fa !== undefined || fb !== undefined) return fb === undefined || (fa !== undefined && fa < fb);
    return x[a] > x[b];
  }
  function findTop(x, finish) {
    top[0] = top[1] = top[2] = -1;
    for (const i of ch.present) {
      if (x[i] < 1 && !finish.has(i)) continue;
      for (let k = 0; k < 3; k++) if (top[k] < 0 || ahead(i, top[k], x, finish)) {
        for (let j = 2; j > k; j--) top[j] = top[j - 1];
        top[k] = i; break;
      }
    }
    tags.rankOf.fill(0);
    for (let k = 0; k < 3; k++) if (top[k] >= 0) tags.rankOf[top[k]] = k + 1;
    fx.leader = top[0];
  }

  // 줄다리기: 이긴 팀 머리 위로 꽃가루
  let wonAt = 0;
  function cheerWinners(state) {
    if (mode !== "tug-match" || state?.phase !== "over" || wonAt || tug.over < (state.how === "ko" ? 1.7 : 0.5)) return;
    wonAt = 1; const [l, r] = tug.crowdBox("win"); fx.setConfetti(true, FIELD.x + (l + r) / 2, FIELD.z);
  }

  ch.setQuality(quality); refreshPresent(null);

  // 대기실과 시상식에서 처음 쓰는 셰이더를 첫 화면에서 미리 만들어, 장면이 바뀔 때 멈칫하지 않게 한다
  const compile = () => { if (!lost) renderer.compile(scene, director.camera); };
  const warmUp = setTimeout(compile, 1200);
  tug.onModels = flower.onModels = compile;

  return {
    setRoster(map, me) {
      roster = map; myIdx = me ?? -1;
      seats.length = 0; for (const i of map.keys()) if (i >= 0 && i < MAX_PLAYERS) seats.push(i);
      seats.sort((a, b) => a - b);
      tags.setRoster(roster, myIdx); loadFonts();
      if (!mode.startsWith("tug") && mode !== "flower-play") ch.myIdx = mode === "title" ? -1 : myIdx;
      if (mode === "lobby" || mode === "podium" || mode.startsWith("tug") || inFlower()) refreshPresent(null);
      else entrantKey = -1;
    },

    setMode(next) {
      if (next === mode) return;
      const fromRace = mode === "race" || mode === "watch", toRace = next === "race" || next === "watch";
      mode = next; director.setMode(like(next)); entrantKey = -1; tug.setMode(next); flower.setMode(next);
      if (next === "lobby" || (toRace && !fromRace)) ch.resetRace();
      if (like(next) !== "podium") { ch.clearPodium(); fx.setConfetti(false); world.rays.material.uniforms.uShow.value = 0; }
      world.podium.visible = like(next) === "podium"; wonAt = 0; tags.timer = 0; tags.alpha.fill(0);
      if (!toRace) { refreshPresent(null); fx.leader = -1; tags.rankOf.fill(0); }
      if (!next.startsWith("tug") && next !== "flower-play") ch.myIdx = next === "title" ? -1 : myIdx;
    },

    update(dt, { x, v, finish, tug: state, flower: round }) {
      dt = Math.min(0.1, Math.max(0, dt));
      if (racing()) {
        const key = countEntrants(x);
        if (key !== entrantKey) { entrantKey = key; refreshPresent(x); }
        findTop(x, finish);
      }
      resize();
      if (mode.startsWith("tug")) { tug.update(dt, state); cheerWinners(state); }
      else if (!inFlower() || mode === "flower-podium") ch.update(dt, like(mode), x, v, finish, director);
      if (inFlower()) flower.update(dt, x, v, finish, round);
      director.update(dt);
      ch.sortByView(director.camera, (racing() ? LOD_RACE : mode === "tug-match" ? LOD_TUG : mode === "flower-play" || mode === "flower-lobby" ? LOD_FLOWER : LOD_CALM)[quality]);
      const before = world.time.value;
      fx.update(dt, like(mode), director); world.update(dt, director.pos); flower.hold(before);
      tags.update(dt, director.camera, like(mode), width, height, bottom, hudTop);
      const rays = world.rays.material.uniforms.uShow;
      rays.value += ((like(mode) === "podium" && director.stage === 3 ? 0.75 : 0) - rays.value) * Math.min(1, dt * 2.5);
      if (lost || paused) return;
      renderer.render(scene, director.camera); drawn.calls = renderer.info.render.calls; drawn.triangles = renderer.info.render.triangles;
      if (inFlower()) drawn.calls += flower.overlay(renderer, width, height, hudTop, bottom); // 화면에 튄 물방울·얼음
    },

    punch(power = 0.5) {
      director.punch(mode === "tug-match" ? power * 0.6 : mode === "flower-play" ? power * 0.35 : power);
      if (mode === "tug-match") tug.punch(power); else if (mode === "flower-play") flower.punch(power); else fx.punch(power);
    },

    tug: {
      setMatch(match) { tug.setMatch(match); fx.setConfetti(false); wonAt = 0; },
      cheer(power) { tug.cheer(power); },
      showPodium(teams, stage) {
        tug.showPodium(teams, stage); tags.timer = 0;
        if ((stage === 3) !== fx.confetti.visible) fx.setConfetti(stage === 3, FIELD.x, FIELD.z);
      },
    },

    flower: {
      setPlayers(p) { flower.setPlayers(p); },
      caught(idx, move, opt) { flower.caught(idx, move, opt); },
      arrive(idx, place) { flower.arrive(idx, place); },
      safe() { flower.safe(); },
      prepare() { return flower.prepare(); },
      get ready() { return flower.ready ?? Promise.resolve(); },
    },

    showPodium(ranking, stage) {
      ch.setPodium(ranking, stage); director.setStage(stage);
      tags.rankOf.fill(0); ranking.slice(0, 3).forEach((r, k) => { if (r && stage >= 3 - k) tags.rankOf[r.idx] = k + 1; });
      if ((stage === 3) !== fx.confetti.visible) fx.setConfetti(stage === 3);
      tags.timer = 0;
    },

    colorOf(idx) { return ch.looks[idx]?.shirt ?? "#888888"; },
    setViewport({ bottom: b = 0, top: t = 0 }) { hudTop = t; bottom = b; director.setBand(t, b); },
    setQuality(q) { quality = Math.max(0, Math.min(2, q | 0)); ch.setQuality(quality); world.setQuality(quality); flower.setQuality(quality); width = 0; },
    pause(on) { paused = on; },
    get lost() { return lost; },
    info() { return { drawCalls: drawn.calls, triangles: drawn.triangles }; },

    dispose() {
      world.gone = true; clearTimeout(warmUp); clearTimeout(loadFonts.timer);
      canvas.removeEventListener("webglcontextlost", onLost); canvas.removeEventListener("webglcontextrestored", onRestored);
      scene.traverse((o) => {
        o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose();
        if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
      });
      ch.poseTex.dispose(); ch.lookTex.dispose(); tags.tex.dispose(); renderer.dispose();
    },
  };
}
