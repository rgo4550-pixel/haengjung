// 이벤트 알림: 늦게 구독해도 마지막 값을 바로 한 번 받는다
export function createEmitter() {
  const listeners = new Map();
  const last = new Map();
  return {
    on(event, cb) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(cb);
      if (last.has(event)) cb(last.get(event));
      return () => listeners.get(event).delete(cb);
    },
    emit(event, value) {
      last.set(event, value);
      for (const cb of [...(listeners.get(event) || [])]) {
        try { cb(value); } catch (e) { console.error(e); } // 화면 오류가 통신을 멈추지 않게
      }
    },
    forget: (event) => last.delete(event),
    last: (event) => last.get(event),
  };
}

export function netError(code, cause) {
  return Object.assign(new Error(code), { code, cause });
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 보안 규칙이 거절했는지 */
export const isDenied = (e) => /permission.denied/i.test(`${e?.code} ${e?.message}`);

/** 정해진 시간 안에 답이 없으면 'offline' */
export const within = (promise, ms = 10000) =>
  Promise.race([promise, sleep(ms).then(() => { throw netError("offline"); })]);
