// 무궁화 꽃이 피었습니다의 가짜 선수(체험판과 난이도 시험에 쓴다). 사람처럼 외침을 듣다가 대충 짐작해서 손을 뗀다.
import { advance, createSneaker, itAt, tap } from "./flower-rules.js";

/** pace 초당 연타 수, nerve 0 조심..1 욕심. 걸리면 조심하고, 무사하면 다시 욕심낸다 */
export function createBot(calls, { pace, nerve, random = Math.random }) {
  let bold = nerve;
  const s = createSneaker(calls);
  let next = 200 + random() * 400, i = -1, stopAt = 1, slip = false;
  return {
    s,
    /** t까지 진행하고 그동안 일어난 일을 돌려준다 */
    play(t) {
      const events = [];
      while (next <= t) {
        const it = itAt(calls, next);
        if (it.i !== i) { i = it.i; stopAt = 0.66 + bold * 0.3 + (random() - 0.5) * 0.14; slip = random() < 0.02 + bold * 0.04; }
        const go = (it.pose === "away" || it.pose === "back") && (it.said < stopAt || slip);
        if (go) { events.push(...advance(s, next)); tap(s, next); next += (1000 / pace) * (0.75 + random() * 0.5); }
        else next += 90;
      }
      events.push(...advance(s, t));
      for (const e of events) if (e.type === "caught") bold *= 0.55; else if (e.type === "safe") bold = Math.min(nerve, bold + 0.06);
      return events;
    },
  };
}
