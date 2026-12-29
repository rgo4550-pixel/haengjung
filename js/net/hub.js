// 게임을 고르기 전부터 쓰는 가벼운 통신. 데이터: /hub/call {id, at}, /hub/counts {run:n, tug:n}. 관리자만 쓰고 모두 읽는다.
// 새 규칙을 아직 게시하지 않아 읽을 수 없으면 조용히 빈 값으로 두고 1분마다 다시 본다.
import { createEmitter, netError, isDenied, within } from "./util.js";

const CALL_MS = 10 * 60000; // 부른 지 10분이 지나면 잊는다(어제 부른 게임이 오늘 뜨지 않게)
const COUNTS_GAP_MS = 2000;
const RETRY_MS = 60000; // 규칙이 없어 거절되면 1분 뒤에 다시

export function createHub(link) {
  const { on, emit } = createEmitter();
  emit("connection", false);
  emit("call", null);
  emit("counts", {});
  link.on("connection", (v) => emit("connection", v));

  let shown = null, expire = null;
  const showCall = (id) => { if (id !== shown) emit("call", (shown = id)); };
  link.ready.then((fb) => {
    const watch = (path, cb) => fb.onValue(fb.at(path), cb, () => setTimeout(watch, RETRY_MS, path, cb));
    watch("hub/call", (s) => {
      const call = s.val(), left = call ? call.at + CALL_MS - link.serverNow() : 0;
      clearTimeout(expire);
      showCall(left > 0 ? call.id : null);
      if (left > 0) expire = setTimeout(showCall, left, null);
    });
    watch("hub/counts", (s) => emit("counts", s.val() || {}));
  }, () => {});

  // ── 관리자 ──
  async function adminCall(id) {
    if (!link.connected) throw netError("offline");
    if (!(await link.signedIn())) throw netError("not-admin");
    const { fb } = link;
    try {
      await within(fb.set(fb.at("hub/call"), id ? { id, at: fb.serverTimestamp() } : null));
    } catch (e) { throw isDenied(e) ? netError("rules", e) : e; }
  }

  let wanted = "", sent = "", timer = null;
  /** 자주 불러도 된다. 바뀌었을 때만, 2초에 한 번까지 보낸다 */
  function adminCounts(counts) {
    wanted = JSON.stringify(counts);
    if (!timer) sendCounts();
  }
  function sendCounts() {
    timer = null;
    if (wanted === sent || !link.connected) return;
    const { fb } = link;
    sent = wanted;
    timer = setTimeout(sendCounts, COUNTS_GAP_MS);
    fb.onDisconnect(fb.at("hub/counts")).remove().catch(() => {}); // 관리자가 나가면 낡은 인원이 남지 않게
    fb.set(fb.at("hub/counts"), JSON.parse(sent)).catch(() => {
      sent = ""; // 새 규칙을 게시하기 전이거나 로그인 전. 1분 뒤에 다시 해 본다
      clearTimeout(timer);
      timer = setTimeout(sendCounts, RETRY_MS);
    });
  }
  link.on("connection", (v) => { if (v) { sent = ""; if (wanted && !timer) sendCounts(); } });

  return { on, serverNow: link.serverNow, adminCall, adminCounts };
}

/** 체험판 */
export function createDemoHub() {
  const { on, emit } = createEmitter();
  emit("connection", true);
  emit("call", null);
  emit("counts", { run: 22, tug: 12, flower: 22 });
  return { on, serverNow: Date.now, adminCall: async (id) => emit("call", id), adminCounts: (counts) => emit("counts", counts) };
}
