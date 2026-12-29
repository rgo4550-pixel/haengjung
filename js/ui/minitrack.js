// 미니 트랙: 전원이 어디쯤 있는지 얼굴로 보여 준다. 경기 화면의 위쪽 판에 들어간다.
import { loaded } from "./kit.js";

// 달리기왕은 붉은 트랙, 무궁화 꽃이 피었습니다는 잔디밭(오른쪽 끝에 술래가 선다)
const LOOKS = {
  run: { top: 15, right: 19, ground: "#c2412f", lines: "rgba(255,255,255,.4)" },
  flower: { top: 14, right: 52, ground: "#6fbf4d", lines: "rgba(255,255,255,.28)" },
};

export function createMiniTrack(canvas, { goal, look = "run" }) {
  const style = LOOKS[look];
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
    const { top } = style, tall = height - top;
    g.fillStyle = style.ground;
    g.beginPath();
    if (g.roundRect) g.roundRect(0, top, width, tall, 8); else g.rect(0, top, width, tall);
    g.fill();
    g.clip();
    g.fillStyle = style.lines;
    for (let lane = 1; lane < 4; lane++) g.fillRect(0, top + (tall * lane) / 4 - 0.5, width, 1);
    g.fillStyle = "#fff";
    g.fillRect(16, top, 2, tall);
    if (look !== "run") return;
    for (let row = 0; row < tall / 4; row++) for (let col = 0; col < 2; col++) {
      g.fillStyle = (row + col) % 2 ? "#2a1e38" : "#fff";
      g.fillRect(width - 22 + col * 4, top + row * 4, 4, 4);
    }
  }
  const watcher = new ResizeObserver(layout);
  watcher.observe(canvas);
  layout();

  const place = (x) => 17 + (Math.min(Math.max(x, 0), goal) / goal) * (width - 17 - style.right);

  return {
    draw(xs, entrants, myIdx, myX, colorOf) {
      skip = !skip; // 두 프레임에 한 번이면 충분하다
      if (skip || !ground || !loaded.faces.image.complete || !loaded.faces.image.naturalWidth) return; // 덜 받은 얼굴을 빈 동그라미로 굳히지 않게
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
