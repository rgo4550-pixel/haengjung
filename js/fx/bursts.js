// 누를 때 튀는 조각과 만화 글자. 게임마다 한 벌씩.
// star·fiber·cute·petal: 조각 수의 비율(petal은 무궁화 꽃잎), dust: 흙먼지 수, ring: [보통, 달아올랐을 때] 고리 색
// words: 앞의 3개는 보통, 다음 3개는 세게, 마지막 1개는 연타가 이어질 때
export const BURSTS = {
  run: { star: 1, fiber: 0, cute: 0, petal: 0, spark: 1, dust: 2, ring: ["#fff3a0", "#ff8a2b"], words: ["팍!", "탁!", "슝!", "쾅!", "팡!", "질주!", "폭주!"] },
  pull: { star: 0.35, fiber: 0.7, cute: 0, petal: 0, spark: 0.5, dust: 4, ring: ["#ffe2b0", "#ff8a2b"], words: ["끙!", "읏차!", "꽉!", "영차!", "으쌰!", "버텨!", "괴력!"] },
  cheer: { star: 0.4, fiber: 0, cute: 1, petal: 0, spark: 0.4, dust: 0, ring: ["#ffffff", "#ffe600"], words: ["짝!", "와!", "짝짝!", "힘내!", "좋아!", "최고!", "파이팅!"] },
  sneak: { star: 0, fiber: 0, cute: 0, petal: 0.9, spark: 0, dust: 4, ring: ["#ffd9ea", "#ff8fc0"], words: ["살금", "슬금", "사뿐", "총총", "스윽", "살살!", "후다닥"] },
};
const ALL = Object.values(BURSTS);

/** 글자 그림 번호: 벌(kind)과 그 안의 순서 */
export const allWords = ALL.flatMap((b) => b.words);
export const wordStart = (kind) => ALL.indexOf(BURSTS[kind]) * BURSTS.run.words.length;

/** 파티클 그림 여섯 칸을 그린다: 밧줄 올 2, 하트, 음표, 무궁화 꽃잎 2 */
export function drawExtras(g, cell, first) {
  const mid = cell / 2;
  const at = (i) => (first + i) * cell + mid;
  g.lineCap = "round";
  for (const [i, color, light] of [[0, "#c98f45", "#f0c98a"], [1, "#a86c2c", "#dba561"]]) {
    const x = at(i);
    const curve = (width, style) => {
      g.beginPath();
      g.moveTo(x - 21, mid + 4);
      g.quadraticCurveTo(x, mid - 12, x + 21, mid + 2);
      g.lineWidth = width;
      g.strokeStyle = style;
      g.stroke();
    };
    curve(13, "#4d2c12");
    curve(8, color);
    curve(2.5, light);
  }
  const outlined = (fill) => {
    g.lineWidth = 7;
    g.strokeStyle = "#3f2f4f";
    g.stroke();
    g.fillStyle = fill;
    g.fill();
  };
  const h = at(2);
  g.beginPath();
  g.moveTo(h, mid + 22);
  g.bezierCurveTo(h - 38, mid - 4, h - 20, mid - 32, h, mid - 11);
  g.bezierCurveTo(h + 20, mid - 32, h + 38, mid - 4, h, mid + 22);
  outlined("#ff6f91");
  const n = at(3);
  g.beginPath();
  g.ellipse(n - 7, mid + 15, 11, 8.5, -0.35, 0, Math.PI * 2);
  g.moveTo(n + 1, mid + 14);
  g.lineTo(n + 1, mid - 24);
  g.quadraticCurveTo(n + 18, mid - 18, n + 17, mid - 2);
  g.quadraticCurveTo(n + 12, mid - 9, n + 6, mid - 9);
  g.lineTo(n + 6, mid + 14);
  outlined("#ffe600");
  for (const [i, tip, body] of [[4, "#ffd3e6", "#f58fbd"], [5, "#ffffff", "#f7b6d3"]]) {
    const x = at(i), fill = g.createRadialGradient(x, mid + 23, 2, x, mid + 4, 44);
    fill.addColorStop(0, "#a3123f"); // 꽃잎 안쪽의 붉은 무늬
    fill.addColorStop(0.24, "#d6447c");
    fill.addColorStop(0.5, body);
    fill.addColorStop(1, tip);
    g.beginPath();
    g.moveTo(x, mid + 26);
    g.bezierCurveTo(x - 16, mid + 14, x - 33, mid - 10, x - 17, mid - 23);
    g.quadraticCurveTo(x - 8, mid - 29, x + 1, mid - 22);
    g.quadraticCurveTo(x + 12, mid - 29, x + 20, mid - 20);
    g.bezierCurveTo(x + 32, mid - 6, x + 14, mid + 14, x, mid + 26);
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = "rgba(176,40,96,.35)";
    for (const bend of [-13, 0, 13]) {
      g.beginPath();
      g.moveTo(x, mid + 20);
      g.quadraticCurveTo(x + bend * 0.9, mid + 2, x + bend, mid - 13);
      g.stroke();
    }
  }
}
