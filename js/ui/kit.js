// 화면 파일들이 함께 쓰는 작은 도구: 태그 만들기, 그림, 얼굴, 테두리 글자, 짧은 움직임.
import { NAME_MAX } from "../config.js";

const SVG = "http://www.w3.org/2000/svg";
export const reduced = matchMedia("(prefers-reduced-motion: reduce)");
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
// 고정된 아이콘·제목 전용. 닉네임 같은 입력값은 절대 여기에 넣지 않는다
export function draw(cls, viewBox, inner) {
  const node = document.createElementNS(SVG, "svg");
  node.setAttribute("viewBox", viewBox);
  node.setAttribute("aria-hidden", "true");
  if (cls) node.setAttribute("class", cls);
  node.innerHTML = inner;
  return node;
}
// assets/art 그림. 출처는 assets/art/CREDITS.md
export const artUrl = (name) => `assets/art/${name}.webp`;
export function art(name, cls) {
  const node = el("img", cls);
  node.src = artUrl(name);
  node.alt = "";
  node.draggable = false;
  return node;
}
// 미리 읽어 두어 화면이 바뀔 때 그림이 늦게 뜨지 않게 한다
export const loaded = {};
export function preload(names) {
  for (const name of names) {
    if (loaded[name]) continue;
    const image = new Image();
    image.fetchPriority = "low"; // 3D와 서버 연결 파일이 먼저
    image.src = artUrl(name);
    loaded[name] = { image, ready: image.decode().catch(() => {}) };
  }
}
export const artReady = (...names) => Promise.race([Promise.all(names.map((name) => loaded[name].ready)), wait(2500)]);
// 캐릭터 얼굴: faces.webp에 idx 순서대로 10개씩 놓여 있다
export function face(idx) {
  const node = el("i", "face");
  node.style.backgroundPosition = `${((idx % 10) / 9) * 100}% ${(Math.floor(idx / 10) / 9) * 100}%`;
  return node;
}
// 두꺼운 테두리 글자(.ot)는 뒤쪽에 같은 글자를 한 번 더 그린다
export function setOutlined(node, text) {
  node.textContent = text;
  node.dataset.t = text;
}
export function outlined(tag, cls, text) {
  const node = el(tag, `ot ${cls}`);
  setOutlined(node, text);
  return node;
}
/** 화면 제목: 첫 화면 로고처럼 글자마다 색이 다르고 두껍다. 크기는 글자 수에 따라 저절로(css/style.css의 .sign)
    tone: party 알록달록 | gold 금색 | cool 파랑. size "huge"는 승패 외침, "mid"는 구역 제목, "small"은 창 제목 */
export function sign(tag, text, { tone = "party", size = "", cls = "" } = {}) {
  const letters = [...text];
  const count = text.replace(/[\s!?]/g, "").length;
  const node = el(tag, `sign ${tone} ${size || (count <= 3 ? "few" : count <= 5 ? "some" : "many")} ${cls}`);
  node.append(el("span", "sign-read", text)); // 화면을 읽어 주는 기능용
  // 테두리가 옆 글자를 덮지 않게 그림자, 흰 테, 색을 한 겹씩 통째로 쌓는다
  for (const layer of ["edge", "rim", "face"]) {
    const row = el("span", `sign-${layer}`);
    row.setAttribute("aria-hidden", "true");
    let k = 0;
    for (const letter of letters) row.append(el("i", letter === " " ? "gap" : `c${k++ % 4}`, letter));
    node.append(row);
  }
  return node;
}
export function play(node, frames, options) {
  if (!reduced.matches && node.animate) node.animate(frames, options);
}
// 서버 규칙은 이모지를 2글자로 세므로 여기서도 똑같이 센다. 글자가 반으로 잘리지 않게 뒤에서부터 뺀다
export function trimName(text) {
  const letters = [...text];
  while (letters.join("").length > NAME_MAX) letters.pop();
  return letters.join("");
}
export const seconds = (ms) => (Number.isFinite(ms) ? `${(ms / 1000).toFixed(2)}초` : "기록 없음");

export const medal = (place) => art(`medal${place}`, "medal");
/** 시상식 제목과 안내. 두 게임이 똑같이 쓴다 */
export function ceremonyTitle() {
  const node = el("div", "cere-title");
  node.append(art("star"), sign("h2", "시상식", { tone: "gold" }), art("star"));
  return node;
}
export function ceremonyNote(text) {
  const node = el("p", "cere-note");
  node.append(art("trophy"), el("span", "", text));
  return node;
}
/** 누르는 버튼 */
export function button(cls, text, onClick) {
  const node = el("button", cls, text);
  node.type = "button";
  if (onClick) node.addEventListener("click", onClick);
  return node;
}
/** 값이 바뀐 글자만 고친다 */
export function put(node, text) {
  if (node.textContent !== text) node.textContent = text;
}
export function putOutlined(node, text) {
  if (node.dataset.t !== text) setOutlined(node, text);
}
/** 팀 얼굴(assets/art/teams.webp). 순서는 js/games/tug-rules.js의 TEAM_LOOKS와 같다 */
export function teamFace(team, cls = "") {
  const node = el("i", `team-face ${cls}`);
  const at = (team?.id ?? 0) % 16;
  node.style.backgroundColor = team?.color ?? "#8b7d98";
  node.style.backgroundPosition = `${((at % 4) / 3) * 100}% ${(Math.floor(at / 4) / 3) * 100}%`;
  return node;
}
/** 게임 이름. 긴 이름은 가운데와 가까운 띄어쓰기에서 두 줄로 나눈다: '무궁화 꽃이 / 피었습니다' */
export function gameTitle(tag, title, cls = "") {
  const node = el(tag, cls);
  const gaps = title.length > 8 ? [...title.matchAll(/ /g)].map((m) => m.index) : [];
  if (!gaps.length) { node.textContent = title; return node; }
  const cut = gaps.reduce((best, at) => (Math.abs(at - title.length / 2) < Math.abs(best - title.length / 2) ? at : best));
  node.classList.add("two-line");
  node.append(el("span", "", title.slice(0, cut)), " ", el("span", "", title.slice(cut + 1)));
  return node;
}
