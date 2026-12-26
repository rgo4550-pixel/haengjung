// loadtest.mjs와 test-net.mjs가 함께 쓰는 준비물: Node에서 js/net.js 돌리기, 에뮬레이터 다루기, 자동 연타 선수.
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import path from "node:path";

/** gstatic의 Firebase SDK 주소를 deps(node_modules 경로)의 firebase 패키지로 바꿔 불러온다 */
export function useDeps(deps) {
  if (!deps || !existsSync(path.join(deps, "firebase"))) {
    console.error("firebase npm 패키지가 필요합니다. 저장소 밖 아무 폴더에서 `npm i firebase` 한 뒤 그 node_modules 경로를 --deps 또는 FIREBASE_DEPS로 알려 주세요.");
    process.exit(2);
  }
  const parentURL = pathToFileURL(path.join(path.resolve(deps), "..", "x.mjs")).href;
  registerHooks({
    resolve(spec, context, next) {
      const m = /^https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-(\w+)\.js$/.exec(spec);
      return m ? next("firebase/" + m[1], { ...context, parentURL }) : next(spec, context);
    },
  });
}

export function parseArgs(defaults) {
  const args = { ...defaults };
  for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, "")] = process.argv[i + 1];
  return args;
}

/** "127.0.0.1:9000:9099" → 에뮬레이터 설정 */
export function emulatorConfig(text) {
  const [host, port, authPort] = text.split(":");
  return { projectId: "demo-run", emulator: { host, port: Number(port), authPort: Number(authPort) } };
}

export const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function until(check, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await check();
    if (v) return v;
    await sleep(50);
  }
  throw new Error("시간 초과: " + what);
}

/** 사람처럼 초당 rate번 연타하는 선수. main.js가 하는 일을 화면 없이 한다 */
export function createBot(net, physics, rate) {
  let runner = physics.createRunner(), round = null, nextTap = 0, state = null;
  const bot = { net, idx: null, finishMs: null, muted: false, get runner() { return runner; }, stop: () => clearInterval(timer) };
  net.on("state", (s) => {
    state = s;
    if (s.phase !== "racing" || s.round === round) return;
    round = s.round;
    runner = bot.restore?.round === round ? physics.createRunner(bot.restore.runner) : physics.createRunner();
    nextTap = Math.max(0, runner.t) + Math.random() * 250;
    bot.finishMs = null;
  });
  const timer = setInterval(() => {
    if (bot.muted || bot.idx === null || state?.phase !== "racing" || !state.entrants.includes(bot.idx)) return;
    const t = net.serverNow() - state.startAt;
    if (t <= 0) return;
    while (nextTap <= t && runner.finishMs === null) {
      physics.advance(runner, nextTap);
      physics.tap(runner, nextTap);
      nextTap += (1000 / rate) * (0.75 + Math.random() * 0.5);
    }
    physics.advance(runner, t);
    if (runner.finishMs !== null) bot.finishMs = Math.round(runner.finishMs);
    net.sendProgress(runner);
  }, 50);
  return bot;
}
