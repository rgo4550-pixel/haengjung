// 선수별 겉모습. idx가 같으면 모든 휴대폰에서 같은 모습이다.
import { seeded } from "./geo.js";

const SHIRTS = [
  "#e8413a", "#2f7de1", "#ffc91f", "#33a852", "#ff7f2a", "#8a55d7", "#17b3b0", "#ff6fa5",
  "#9acb2b", "#1f4fa8", "#f7f4ea", "#c0327e", "#5ec6f2", "#b5482e", "#49c98b", "#4a3d63",
];
const SHORTS = ["#26304d", "#3a3f4b", "#1f4e79", "#7a2331", "#f3f1ea", "#245c46"];
const SKINS = ["#ffd9b8", "#f8c9a0", "#ffe0c6", "#eeb98c", "#e0a474"];
const HAIRS = ["#2b211f", "#3b2720", "#1f1c26", "#5a3825", "#7c4a2a", "#a8652f", "#463048", "#d9a441"];
const SHOES = ["#ffffff", "#ff5a4e", "#3aa0ff", "#ffd23f", "#2f2f3a", "#6ee0a0"];
const ACCENTS = ["#ffffff", "#ffe600", "#e8413a", "#2f7de1", "#33a852", "#ff8fc0", "#ff9d2e"];

// 머리 모양 번호. characters.js의 HAIR_STYLES 순서와 같다.
const STYLE_ORDER = [0, 2, 6, 1, 5, 3, 7, 4, 8, 9];

export function lookOf(idx) {
  const r = seeded(idx * 7919 + 17);
  const pick = (list) => list[Math.floor(r() * list.length)];
  // 가까운 번호끼리 옷 색이 겹치지 않게 순서대로 돌린다
  const shirt = SHIRTS[(idx * 5 + Math.floor(idx / 16) * 3) % SHIRTS.length];
  const style = STYLE_ORDER[(idx + Math.floor(idx / 10) * 3) % STYLE_ORDER.length];
  let accent = pick(ACCENTS);
  if (accent === shirt || (shirt === "#f7f4ea" && accent === "#ffffff")) accent = "#3f2f4f";
  const extra = r();
  return {
    shirt, accent, style,
    skin: pick(SKINS), hair: pick(HAIRS), shorts: pick(SHORTS), shoes: pick(SHOES),
    band: style < 6 && extra < 0.34, // 머리띠
    glasses: extra > 0.8,
    size: 0.94 + r() * 0.13,
    seed: r() * 100,
    // 0 보통, 1 양팔 뒤로 젖힌 질주, 2 양손 번쩍
    runStyle: r() < 0.07 ? 1 : r() > 0.94 ? 2 : 0,
  };
}
