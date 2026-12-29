// 게임 선택창. js/games.js의 목록대로 카드를 만들므로 게임이 늘어도 이 파일은 고치지 않는다.
// 새 게임의 카드 그림은 assets/art/card_<id>_bg.webp(배경)와 card_<id>.webp(앞에 튀어나오는 캐릭터) 두 장이다.
import { art, button, draw, el, gameTitle, sign, play, put, wait, reduced } from "./kit.js";

export const cardArt = (id) => [`card_${id}_bg`, `card_${id}`];

// 아이콘: Phosphor Icons (MIT, © Phosphor Icons) users-three
const ICON_PEOPLE = '<path fill="currentColor" d="M64.12,147.8a4,4,0,0,1-4,4.2H16a8,8,0,0,1-7.8-6.17,8.35,8.35,0,0,1,1.62-6.93A67.79,67.79,0,0,1,37,117.51a40,40,0,1,1,66.46-35.8,3.94,3.94,0,0,1-2.27,4.18A64.08,64.08,0,0,0,64,144C64,145.28,64,146.54,64.12,147.8Zm182-8.91A67.76,67.76,0,0,0,219,117.51a40,40,0,1,0-66.46-35.8,3.94,3.94,0,0,0,2.27,4.18A64.08,64.08,0,0,1,192,144c0,1.28,0,2.54-.12,3.8a4,4,0,0,0,4,4.2H240a8,8,0,0,0,7.8-6.17A8.33,8.33,0,0,0,246.17,138.89Zm-89,43.18a48,48,0,1,0-58.37,0A72.13,72.13,0,0,0,65.07,212,8,8,0,0,0,72,224H184a8,8,0,0,0,6.93-12A72.15,72.15,0,0,0,157.19,182.07Z"/>';

export function createSelect({ open, isOpen }) {
  let cards = new Map(); // id → {node, count, countText}

  function showGameSelect({ games, counts = {}, call = null }) {
    const node = el("section");
    const list = el("div", `game-list${games.length > 3 ? " many" : games.length === 3 ? " three" : ""}`);
    list.dataset.scroll = "";
    cards = new Map();
    const picked = new Promise((done) => {
      for (const [i, game] of games.entries()) {
        const card = button("game-card", undefined, async () => {
          if (list.classList.contains("chosen")) return;
          list.classList.add("chosen");
          card.classList.add("picked");
          await wait(reduced.matches ? 0 : 260);
          done(game.id);
        });
        card.dataset.game = game.id;
        card.style.setProperty("--i", i);
        card.setAttribute("aria-label", `${game.letter} ${game.title}. ${game.line}`);
        const [back, front] = cardArt(game.id);
        const picture = el("span", "game-pic");
        picture.append(art(back, "game-bg"));
        const heroes = el("span", "game-front");
        heroes.append(art(front));
        const people = el("span", "game-count");
        const countText = el("span");
        people.append(draw("", "0 0 256 256", ICON_PEOPLE), countText);
        const words = el("span", "game-words");
        words.append(gameTitle("strong", game.title), el("span", "", game.line));
        const plate = el("span", "game-plate");
        plate.append(el("b", "game-letter", game.letter), words);
        const calling = el("span", "game-call");
        calling.append(art("horn"), el("span", "", "지금 하는 게임"));
        card.append(picture, heroes, plate, people, calling);
        cards.set(game.id, { node: card, people, countText });
        list.append(card);
      }
    });
    const title = el("div", "select-title");
    title.append(sign("h2", "어떤 게임을", { size: "big" }), sign("h2", "할까요?", { size: "big" }));
    node.append(title, list);
    open("select", node);
    updateGameSelect({ counts, call });
    return picked;
  }

  function updateGameSelect({ counts = {}, call = null }) {
    if (!isOpen("select")) return;
    for (const [id, { node, people, countText }] of cards) {
      const n = counts[id];
      people.hidden = !Number.isFinite(n);
      const text = `${n}명`;
      if (!people.hidden && countText.textContent !== text) {
        put(countText, text);
        play(people, [{ transform: "scale(1.18)" }, { transform: "none" }], { duration: 220, easing: "ease-out" });
      }
      node.classList.toggle("called", id === call);
    }
  }
  return { showGameSelect, updateGameSelect };
}
