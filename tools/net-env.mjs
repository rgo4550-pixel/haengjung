// loadtest.mjs와 test-net.mjs가 함께 쓰는 준비물: Node에서 js/net.js 돌리기, 에뮬레이터 다루기, 자동 연타 선수.
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import path from "node:path";
import net from "node:net";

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

/** 시험 결과 세기 + 에뮬레이터를 REST로 두드리기 + 오가는 바이트 재기 */
export function createKit(config) {
  const { host, port, authPort } = config.emulator;
  const NS = "ns=demo-run-default-rtdb";
  let passed = 0, failed = 0;
  function ok(cond, what, extra = "") {
    cond ? passed++ : failed++;
    console.log(`${cond ? "  통과" : "✗ 실패"}  ${what}${extra === "" ? "" : `  (${extra})`}`);
  }

  async function rest(method, path, body, token) {
    const url = `http://${host}:${port}/${path}.json?${NS}${token && token !== "owner" ? "&auth=" + token : ""}`;
    const res = await fetch(url, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: token === "owner" ? { Authorization: "Bearer owner" } : {},
    });
    return { ok: res.ok, status: res.status, body: await res.json() };
  }

  /** 오가는 바이트와 묶음(대략 메시지) 수를 세는 중계기. 휴대폰 한 대와 관리자가 실제로 받는 양을 잰다 */
  async function meter() {
    const count = { down: 0, packets: 0, socks: new Set(), blocked: false };
    const server = net.createServer((a) => {
      if (count.blocked) { a.destroy(); return; }
      const b = net.connect(port, host);
      count.socks.add(a).add(b);
      a.pipe(b); b.pipe(a);
      b.on("data", (d) => { count.down += d.length; count.packets++; });
      for (const s of [a, b]) { s.on("error", () => {}); s.on("close", () => { a.destroy(); b.destroy(); }); }
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    count.config = { ...config, emulator: { host: "127.0.0.1", port: server.address().port, authPort } };
    count.cut = (on) => { count.blocked = on; if (on) for (const s of count.socks) s.destroy(); };
    count.reset = () => { count.down = count.packets = 0; };
    /** 실제 서버에서 요금이 매겨지는 양의 추정: 암호화 포장(TLS)이 묶음마다 약 30바이트 더 붙는다 */
    count.billed = () => count.down + count.packets * 30;
    return count;
  }

  return {
    ok, rest, meter,
    section: (s) => console.log(`\n■ ${s}`),
    summary() { console.log(`\n${failed ? "✗" : "✓"} 통과 ${passed}, 실패 ${failed}`); return failed ? 1 : 0; },
    owner: (method, path, body) => rest(method, path, body, "owner"),
    async denied(what, method, path, body, token) { const r = await rest(method, path, body, token); ok(r.status === 401, "거절: " + what, r.status); },
    async allowed(what, method, path, body, token) { const r = await rest(method, path, body, token); ok(r.ok, "허용: " + what, r.status); },
    async anonToken() {
      const r = await fetch(`http://${host}:${authPort}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: '{"returnSecureToken":true}',
      });
      const { idToken, localId } = await r.json();
      return { token: idToken, uid: localId };
    },
    async loadRules(text) {
      const r = await fetch(`http://${host}:${port}/.settings/rules.json?${NS}`, { method: "PUT", body: text, headers: { Authorization: "Bearer owner" } });
      if (!r.ok) throw new Error("규칙 오류: " + (await r.text()));
    },
  };
}

/** 줄다리기 선수. js/games/tug.js가 하는 일을 화면 없이 한다 */
export function createTugBot(net, rules, rate) {
  const bot = { net, idx: null, name: "", muted: false, tapper: rules.createTapper(), round: null, total: 0, stop: () => clearInterval(timer) };
  let state = null, nextTap = 0;
  net.on("state", (s) => {
    state = s;
    if (s.phase !== "match" || s.round === bot.round) return;
    bot.round = s.round;
    bot.tapper = rules.createTapper({ n: bot.restore?.round === s.round ? bot.restore.n : 0 });
    nextTap = Math.max(0, net.serverNow() - s.startAt) + Math.random() * 250;
  });
  const timer = setInterval(() => {
    if (bot.muted || bot.idx === null || state?.phase !== "match") return;
    const t = net.serverNow() - state.startAt;
    if (t <= 0 || ![...state.match.a.members, ...state.match.b.members].includes(bot.idx)) return;
    while (nextTap <= Math.min(t, rules.TUG_MS)) {
      rules.tapTug(bot.tapper, nextTap);
      nextTap += (1000 / rate) * (0.75 + Math.random() * 0.5);
    }
    net.sendTaps({ n: bot.tapper.n, t: Math.min(t, rules.TUG_MS) });
  }, 50);
  return bot;
}
