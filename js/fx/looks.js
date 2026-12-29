// 버튼의 모습과 손맛. 글자(label)에 따라 고른다. 글자가 목록에 없으면 달리기 모습이다.
//  run   '달려!' 빨간 버튼
//  pull  '당겨!' 버튼 둘레에 굵은 밧줄이 감겨 있고, 누를 때마다 밧줄이 돌아간다. 묵직하게 돌아온다
//  cheer '응원!' 초록 버튼. 가볍고 통통 튄다
//  sneak '살금살금' 무궁화 분홍 버튼. 폭신하게 눌리고 진동이 약하다
// stiff, damp: 돌아오는 용수철 / buzz: [보통, 달아올랐을 때] 진동(ms) / turn: 한 번에 밧줄이 도는 각도
export const LOOKS = {
  run: { stiff: 3000, damp: 44, buzz: [11, 16], turn: 0, hint: "빠르게 연타하세요" },
  pull: { stiff: 1700, damp: 40, buzz: [17, 24], turn: 11, hint: "빠르게 연타해 줄을 당기세요" },
  cheer: { stiff: 3400, damp: 32, buzz: [7, 9], turn: 0, hint: "누르면 응원해요" },
  sneak: { stiff: 2300, damp: 40, buzz: [6, 10], turn: 0, hint: "연타하면 살금살금 나아가고, 손을 떼면 멈춰요" },
};
const BY_LABEL = { "당겨!": "pull", "응원!": "cheer", "살금살금": "sneak" };
export const lookOf = (label) => BY_LABEL[label] ?? "run";

// 밧줄 고리는 동그랗게 그려 두고 통째로 납작하게 눌러서 돌린다. 누를 때 다시 그리지 않아 가볍다.
export const LOOK_CSS = `
.fx-coil{display:none;left:.5em;top:-5em;width:38em;height:38em;transform:scaleY(.63)}
.fx-coil svg{display:block;width:100%;height:100%;will-change:transform}
.fx-pull .fx-coil{display:block}
.fx-pull .fx-base{box-shadow:0 1.5em 1.5em .3em rgba(12,5,20,.6)}
.fx-pull:not(.fx-off){--hi:#ffc46b;--top:#ff9420;--mid:#f27a0c;--low:#bd5205;--edge:#7e3303;--ink:#7a2f02;--shade:96,38,0;--rim:255,228,180;
  background:radial-gradient(ellipse 75% 80% at 50% 50%,#8a6a4a 0%,#5d4337 48%,#3f2f4f 100%)}
.fx-cheer:not(.fx-off){--hi:#b6ec8c;--top:#5fbf45;--mid:#4aa636;--low:#2f7d25;--edge:#1c5218;--ink:#1d5a18;--shade:10,60,14;--rim:220,255,190;
  background:radial-gradient(ellipse 75% 80% at 50% 50%,#7fc4ea 0%,#4f93c4 50%,#3a6fa0 100%)}
.fx-sneak:not(.fx-off){--hi:#ffc3dc;--top:#f97fb1;--mid:#e85a97;--low:#b93470;--edge:#7f1d4b;--ink:#8a1f50;--shade:98,10,54;--rim:255,220,236;
  background:radial-gradient(ellipse 75% 80% at 50% 50%,#7d9a6a 0%,#56734f 48%,#34483a 100%)}
.fx-sneak:not(.fx-off) .fx-label{font-size:5.5em}
.fx-off .fx-coil{filter:grayscale(.75) brightness(.8)}
`;

const NS = "http://www.w3.org/2000/svg";
function add(parent, name, attrs) {
  const el = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent.append(el);
}

/** 꼬인 밧줄 고리 */
export function buildCoil(svg) {
  const ring = (stroke, width, r = 178) => add(svg, "circle", { cx: 190, cy: 190, r, fill: "none", stroke, "stroke-width": width });
  ring("#4d2c12", 23);
  ring("#cf9a55", 18);
  ring("#efc582", 6, 180);
  // 비스듬한 꼬임 자국
  let twist = "";
  const at = (r, a) => `${(190 + Math.cos(a) * r).toFixed(1)} ${(190 + Math.sin(a) * r).toFixed(1)}`;
  const n = 60;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    twist += `M${at(169, a)}Q${at(180, a + 0.02)} ${at(187, a + 0.075)}`;
  }
  add(svg, "path", { d: twist, fill: "none", stroke: "#7d4d20", "stroke-width": 3.4, "stroke-linecap": "round" });
}
