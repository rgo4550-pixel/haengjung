// 배경음악. 한 방에서 수십 대가 함께 틀어도 박자가 맞도록, 모두 서버 시각으로 정한 같은 지점을 재생한다.
// 매 프레임 set(곡, 몇 초 지점)을 부르면 곡 바꾸기·이어 틀기·어긋난 박자 맞추기를 알아서 한다.
import { decodeFile } from "./fx/samples.js";

const TRACKS = {
  lobby: { level: 0.34, loop: true },
  race: { level: 0.36, loop: true, only: "run" }, // only: 그 게임에 들어갈 때(prepare)만 받는다
  victory: { level: 0.75, loop: false },
  tug: { level: 0.28, loop: true, only: "tug" }, // 24.8초
};
const DRIFT = 0.15;  // 이보다 어긋나면(초) 다시 맞춘다
const FADE = 0.35;

/** getCtx: 소리가 켜졌으면 AudioContext, 아니면 null */
export function createMusic(getCtx) {
  const buffers = {}, loading = {}, retryAt = {};
  let now = null; // 지금 나오는 곡 {name, source, gain, startedAt}

  async function load(name) {
    if (loading[name] || performance.now() < (retryAt[name] ?? 0)) return;
    loading[name] = true;
    try {
      buffers[name] = await decodeFile(`${name}.mp3`);
    } catch (e) {
      console.warn("배경음악을 불러오지 못했어요", e);
      retryAt[name] = performance.now() + 5000;
    }
    loading[name] = false;
  }

  function stop(ctx) {
    if (!now) return;
    const { source, gain } = now, t = ctx.currentTime;
    now = null;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0, t, FADE / 4);
    source.stop(t + FADE);
    source.onended = () => gain.disconnect();
  }

  function start(ctx, name, seconds) {
    const { level, loop } = TRACKS[name], buffer = buffers[name], t = ctx.currentTime;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = loop;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + (seconds < 0.3 ? 0.02 : FADE)); // 곡 첫머리는 바로 크게
    source.connect(gain).connect(ctx.destination);
    source.start(t, loop ? seconds % buffer.duration : seconds);
    now = { name, source, gain, startedAt: t - seconds };
  }

  return {
    /** name이 null이면 음악을 끈다. */
    set(name, seconds = 0, muted = false) {
      const ctx = getCtx();
      if (!ctx || ctx.state !== "running") return;
      if (!name || muted) return stop(ctx);
      if (!buffers[name]) { stop(ctx); load(name); return; }
      // 기다리는 동안 다음 곡을 미리 받아 둔다
      const next = Object.keys(TRACKS).find((n) => !buffers[n] && !TRACKS[n].only);
      if (next && !Object.values(loading).some(Boolean)) load(next);
      if (!TRACKS[name].loop && seconds >= buffers[name].duration) return stop(ctx);
      if (now?.name === name && Math.abs(ctx.currentTime - now.startedAt - seconds) < DRIFT) return;
      stop(ctx);
      start(ctx, name, seconds);
    },
    /** 그 게임에서만 쓰는 곡을 미리 받는다. */
    prepare: (game) => { for (const n in TRACKS) if (TRACKS[n].only === game && !buffers[n]) load(n); },
    ready: (name) => !!buffers[name],
    get playing() { return now && { name: now.name, at: getCtx().currentTime - now.startedAt }; },
  };
}
