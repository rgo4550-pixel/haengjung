// 서버와의 연결 하나. 게임 선택창(hub)과 모든 게임 방이 함께 쓴다: Firebase 앱, 접속 상태, 서버 시계, 관리자 로그인.
import { createEmitter, netError, sleep, isDenied, within } from "./util.js";

const SDK = "https://www.gstatic.com/firebasejs/13.5.1/";
const STUCK_MS = 5000; // 보낸 것이 이만큼 확인되지 않으면 연결을 새로 맺는다
const HIDDEN_MS = 10 * 60000; // 화면을 10분 넘게 가려 두면 연결을 끊어 데이터를 아낀다. 다시 보면 바로 잇는다

let apps = 0;

export function createLink(config, { hiddenMs = HIDDEN_MS } = {}) {
  const { on, emit } = createEmitter();
  const configured = !!config.emulator || !!(config.apiKey && config.databaseURL);
  let fb = null; // {app, db, at(경로), ...SDK 함수}
  let connected = false;
  let offset = null;
  let lastReset = 0;
  let auth = null;

  emit("connection", false);

  async function loadSdk() {
    for (let attempt = 1; ; attempt++) {
      try {
        const [app, database] = await Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-database.js")]);
        return { ...app, ...database };
      } catch (e) {
        if (attempt === 5) throw netError("offline", e);
        await sleep(1000 * attempt);
      }
    }
  }

  async function connect() {
    if (!configured) throw netError("unconfigured");
    const sdk = await loadSdk();
    const { emulator, ...options } = config;
    if (emulator) {
      options.apiKey ||= "demo";
      options.projectId ||= "demo-run";
      options.databaseURL ||= `https://${options.projectId}-default-rtdb.firebaseio.com`;
    }
    // 관리자 로그인 기억은 앱 이름별로 저장되므로 이름이 늘 같아야 한다(시험에서 여러 개를 띄울 때만 다르게)
    const app = sdk.initializeApp(options, apps++ ? "haengjung" + apps : "haengjung");
    const db = sdk.getDatabase(app);
    if (emulator) sdk.connectDatabaseEmulator(db, emulator.host, emulator.port);
    fb = { ...sdk, app, db, at: (path) => sdk.ref(db, path) };

    fb.onValue(fb.at(".info/serverTimeOffset"), (s) => {
      // 통신이 느릴수록 실제보다 작게 나오므로 가장 큰 값이 가장 정확하다. 크게 다르면 휴대폰 시계가 바뀐 것
      const v = s.val() || 0;
      offset = offset === null || Math.abs(v - offset) > 2000 ? v : Math.max(offset, v);
    });
    fb.onValue(fb.at(".info/connected"), (s) => { emit("connection", (connected = s.val() === true)); });
    restWhenHidden();
    return fb;
  }

  const ready = connect();
  ready.catch((e) => { if (e.code !== "unconfigured") console.error(e); });

  /** 오래 가려 둔 화면은 쉰다. 관리자 화면은 심판이므로 쉬지 않는다 */
  function restWhenHidden() {
    const doc = globalThis.document;
    if (!doc) return;
    let timer = null, resting = false;
    const look = () => {
      clearTimeout(timer);
      if (doc.hidden) {
        timer = setTimeout(() => {
          if (!doc.hidden || auth?.instance.currentUser) return;
          resting = true;
          fb.goOffline(fb.db);
        }, hiddenMs);
      } else if (resting) {
        resting = false;
        fb.goOnline(fb.db);
      }
    };
    doc.addEventListener("visibilitychange", look);
    look();
  }

  // ── 관리자 로그인 ──
  async function loadAuth() {
    if (auth) return auth;
    await ready;
    const sdk = await import(SDK + "firebase-auth.js");
    if (auth) return auth; // 두 게임이 동시에 부른 경우
    const instance = sdk.getAuth(fb.app);
    if (config.emulator) sdk.connectAuthEmulator(instance, `http://${config.emulator.host}:${config.emulator.authPort}`, { disableWarnings: true });
    auth = { sdk, instance };
    return auth;
  }
  async function signedIn() {
    const { instance } = await loadAuth();
    await instance.authStateReady();
    return !!instance.currentUser;
  }

  /** 암호가 맞으면 이 브라우저를 관리자로 등록한다 */
  async function login(password) {
    const { sdk, instance } = await loadAuth();
    try {
      if (!(await signedIn())) await sdk.signInAnonymously(instance);
    } catch (e) {
      const off = /operation-not-allowed|admin-restricted|configuration-not-found/.test(e.code);
      throw netError(off ? "auth-disabled" : "offline", e);
    }
    const register = () => within(fb.set(fb.at("admins/" + instance.currentUser.uid), password));
    if (!(await permitted(register))) throw netError("wrong-password");
  }

  /** 규칙이 허락하면 true. 방금 한 로그인이 데이터베이스에 아직 전달되지 않았을 수 있어 몇 번 더 해 본다 */
  async function permitted(action) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await action();
        return true;
      } catch (e) {
        if (!isDenied(e)) throw e;
        await sleep(300);
      }
    }
    return false;
  }

  /** 한 곳에 쓰기. 연결이 살아 있는 척만 하면 새로 맺는다 */
  async function write(path, value) {
    const timer = setTimeout(() => {
      // 화면을 껐다 켜면 연결이 살아 있는 척할 때가 있다. 끊고 다시 맺으면 SDK가 밀린 것을 이어 보낸다
      if (!connected || Date.now() - lastReset < 10000) return;
      lastReset = Date.now();
      fb.goOffline(fb.db);
      fb.goOnline(fb.db);
    }, STUCK_MS);
    try { return await fb.set(fb.at(path), value); } finally { clearTimeout(timer); }
  }

  return {
    on, ready, configured, login, signedIn, permitted, write,
    get fb() { return fb; },
    get connected() { return connected; },
    serverNow: () => Date.now() + (offset || 0),
  };
}
