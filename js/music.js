// 배경음악. 한 방에서 수십 대가 함께 틀어도 박자가 맞도록, 모두 서버 시각으로 정한 같은 지점을 재생한다.
// 매 프레임 set(곡, 몇 초 지점)을 부르면 곡 바꾸기·이어 틀기·어긋난 박자 맞추기를 알아서 한다.
import { decodeFile } from "./fx/samples.js";

const TRACKS = {
  lobby: { level: 0.34, loop: true },
  race: { level: 0.36, loop: true, only: "run" }, // only: 그 게임에 들어갈 때(prepare)만 받는다
  victory: { level: 0.75, loop: false },
  tug: { level: 0.28, loop: true, only: "tug" }, // 24.8초
  // from, length: 되풀이할 구간(초). 앞뒤에 여유를 두어 이음매가 없다
  flower: { level: 0.24, loop: true, only: "flower", from: 0.25, length: 34.2857 },
};
const DRIFT = 0.15;  // 이보다 어긋나면(초) 다시 맞춘다
const FADE = 0.35;
const DUCKED = 0.05; // duck(true)일 때 남는 크기
const HURRY = 1.15; // 막판에 빨라지는 배수

/** getCtx: 소리가 켜졌으면 AudioContext, 아니면 null */
export function createMusic(getCtx) {
  const buffers = {}, loading = {}, retryAt = {};
  let now = null; // 지금 나오는 곡 {name, source, gain, rate, at, since}: ctx 시각 since에 at초 지점이었다
  let out = null; // 모든 곡이 지나는 음량
  let ducked = false;
  let below = 1; // 외침 아래에 깔릴 때의 크기
  const loudness = () => (ducked ? DUCKED : below);

  function glide(time) {
    const ctx = getCtx();
    if (!out || !ctx) return;
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setTargetAtTime(loudness(), ctx.currentTime, time);
  }

  const where = (ctx) => now.at + (ctx.currentTime - now.since) * now.rate;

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

  function start(ctx, name, seconds, rate) {
    if (!out) {
      out = ctx.createGain();
      out.gain.value = loudness();
      out.connect(ctx.destination);
    }
    const { level, loop, from = 0, length } = TRACKS[name], buffer = buffers[name], t = ctx.currentTime;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = loop;
    if (length) { source.loopStart = from; source.loopEnd = from + length; }
    source.playbackRate.value = rate;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + (seconds < 0.3 ? 0.02 : FADE)); // 곡 첫머리는 바로 크게
    source.connect(gain).connect(out);
    source.start(t, loop ? from + (seconds % (length ?? buffer.duration)) : seconds);
    now = { name, source, gain, rate, at: seconds, since: t };
  }

  return {
    /** name이 null이면 음악을 끈다. fastFrom(초)부터는 곡이 빨라진다. */
    set(name, seconds = 0, muted = false, fastFrom = Infinity) {
      const ctx = getCtx();
      if (!ctx || ctx.state !== "running") return;
      if (!name || muted) return stop(ctx);
      if (!buffers[name]) { stop(ctx); load(name); return; }
      // 기다리는 동안 다음 곡을 미리 받아 둔다
      const next = Object.keys(TRACKS).find((n) => !buffers[n] && !TRACKS[n].only);
      if (next && !Object.values(loading).some(Boolean)) load(next);
      if (!TRACKS[name].loop && seconds >= buffers[name].duration) return stop(ctx);
      const extra = Math.max(0, seconds - fastFrom), rate = extra > 0 ? HURRY : 1, at = seconds + extra * (HURRY - 1);
      if (now?.name === name && Math.abs(where(ctx) - at) < DRIFT) {
        if (now.rate !== rate) {
          Object.assign(now, { at: where(ctx), since: ctx.currentTime, rate });
          now.source.playbackRate.value = rate;
        }
        return;
      }
      stop(ctx);
      start(ctx, name, at, rate);
    },
    /** 잠깐 확 줄이거나 되돌린다. 매 프레임 불러도 된다. */
    duck(on) {
      if (ducked === on) return;
      ducked = on;
      glide(on ? 0.03 : 0.12);
    },
    /** 목소리가 나오는 동안 음악을 k배로 깐다. 매 프레임 불러도 된다. */
    under(k) {
      if (below === k) return;
      below = k;
      glide(k < 1 ? 0.05 : 0.2);
    },
    /** 그 게임에서만 쓰는 곡을 미리 받는다. */
    prepare: (game) => { for (const n in TRACKS) if (TRACKS[n].only === game && !buffers[n]) load(n); },
    ready: (name) => !!buffers[name],
    get playing() { return now && { name: now.name, at: where(getCtx()) }; },
  };
}
