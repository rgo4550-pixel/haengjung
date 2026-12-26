// 게임 캐릭터를 찍어 화면용 그림(assets/art/*.webp)을 만든다. 캐릭터 모습을 바꿨을 때만 다시 실행하면 된다.
//   1) 프로젝트 폴더에서  python3 -m http.server 8104
//   2) node tools/render-art.mjs http://localhost:8104 <PNG를 저장할 폴더>
//   3) PNG를 WebP로 바꿔 assets/art/ 에 넣는다 (assets/art/CREDITS.md 참고)
// playwright가 필요하다. 게임 실행에는 쓰이지 않는다.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || "playwright");
const [base = "http://localhost:8104", out = "."] = process.argv.slice(2);

const FRAMES = 10;
const jobs = {
  // idx 순서대로 10열. ui.js가 순위표와 미니 트랙에 쓴다
  faces: ["sheet", Array.from({ length: 95 }, (_, idx) => ({
    width: 72, height: 72, fov: 12, blob: false, eye: [0, 1.72, 6.5], look: [0, 1.66, 0],
    people: [{ idx, yaw: 0.22, pose: "idle", t: 0, size: 1 }],
  })), 10],
  // 이동 화면: 셋이 달리는 한 걸음 주기
  travel_run: ["sheet", Array.from({ length: FRAMES }, (_, i) => ({
    width: 600, height: 330, fov: 17, eye: [0, 1.75, 9.6], look: [0, 1.08, 0],
    people: [
      { idx: 14, x: -1.75, z: -0.5, yaw: 1.08, pose: "run", t: i / FRAMES + 0.35 },
      { idx: 11, x: 0.05, z: 0.35, yaw: 1.08, pose: "run", t: i / FRAMES },
      { idx: 6, x: 1.8, z: -0.4, yaw: 1.08, pose: "run", t: i / FRAMES + 0.62 },
    ],
  })), 5],
  howto_podium: ["png", { width: 360, height: 360, fov: 24, stand: true, blob: false, eye: [0, 3.6, -262 + 15.5], look: [0, 2.75, -262],
    people: [[3, 0, 1.7], [11, -2.15, 1.2], [6, 2.15, 0.8]].map(([idx, x, y]) => ({ idx, x, y: y - 0.12, z: -262, yaw: 0, pose: "cheer", size: 1.55 })) }],
};

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.error(e.message));
await page.goto(`${base}/tools/render-art.html`);
await page.waitForFunction("window.ready", null, { timeout: 60000 });
for (const [name, [how, ...args]] of Object.entries(jobs)) {
  const url = await page.evaluate(([h, a]) => window[h](...a), [how, args]);
  writeFileSync(`${out}/${name}.png`, Buffer.from(url.split(",")[1], "base64"));
  console.log(name);
}
await browser.close();
