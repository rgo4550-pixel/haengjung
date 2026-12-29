// 술래의 외침 "무궁화 꽃이 피었습니다".
// 방식(style)마다 따로 연기한 녹음이 있다. 재생 속도를 조금 바꿔 술래가 돌아보는 순간에 딱 끝나게 한다.
// 녹음 속 글자는 flower-rules.js의 saidAt 곡선에 맞춰 놓여 있어서 화면에 켜지는 글자와 맞는다.

// 방식별 외침의 길이(초). 파일은 [딱 표시 0.05초 자리] [0.2초부터 외침]으로 짜여 있다
const LENGTH = { slow: 5.3, normal: 3.3, fast: 2.05, flash: 1.37, hold: 3.5, rush: 3.2 };
const LEAD = 0.15; // '딱' 표시에서 외침 시작까지

// mp3를 풀 때 앞에 생기는 빈틈이 기기마다 다르다. 들려주지 않는 '딱' 표시를 찾아 기준으로 삼는다
const zeros = new WeakMap();
function zeroOf(buffer) {
  if (!zeros.has(buffer)) {
    const data = buffer.getChannelData(0), end = buffer.sampleRate * 0.17;
    let i = 0;
    while (i < end && Math.abs(data[i]) < 0.4) i++;
    zeros.set(buffer, (i < end ? i / buffer.sampleRate : 0.05) + LEAD);
  }
  return zeros.get(buffer);
}

/** getCtx: AudioContext 또는 null, getOut: 이어 줄 곳, samples: 받아 둔 녹음 */
export function createChant(getCtx, getOut, samples) {
  let cry = null; // 지금의 외침 {say, style, until} until은 performance.now()
  let voice = null; // 나오고 있는 소리 {source, gain}

  function hush() {
    if (!voice) return;
    const { source, gain } = voice, t = getCtx().currentTime;
    voice = null;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0, t, 0.015);
    source.stop(t + 0.1);
  }

  function sing() {
    hush();
    const ctx = getCtx();
    if (!cry || !ctx || ctx.state !== "running" || document.hidden) return;
    const left = (cry.until - performance.now()) / 1000;
    const name = `chant-${cry.style}`, buffer = samples.get(name);
    if (left < 0.08 || !buffer) return; // 아직 못 받았으면, 받은 뒤에 남은 부분부터 외친다
    const length = LENGTH[cry.style], rate = (length * 1000) / cry.say, now = ctx.currentTime;
    const from = Math.max(0, length - left * rate);
    const source = ctx.createBufferSource(), gain = ctx.createGain(), level = samples.level(name);
    source.buffer = buffer;
    source.playbackRate.value = rate;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + (from > 0.1 ? 0.03 : 0.004));
    source.connect(gain).connect(getOut());
    source.start(now, zeroOf(buffer) + from);
    source.stop(now + left);
    source.onended = () => gain.disconnect();
    voice = { source, gain };
  }

  return {
    /** 지금 외치는 중인가 */
    get singing() { return Boolean(voice && performance.now() < cry.until); },
    /** 새 외침이면 시작하고 null이면 멈춘다. 같은 외침을 매 프레임 불러도 된다 */
    call(next) {
      if (!next) { cry = null; return hush(); }
      const style = LENGTH[next.style] ? next.style : "normal", until = performance.now() + next.left;
      if (cry && cry.say === next.say && cry.style === style && Math.abs(cry.until - until) < 120) {
        if (!voice) sing();
        return;
      }
      cry = { say: next.say, style, until };
      sing();
    },
    /** 소리가 다시 켜졌거나 녹음이 도착했을 때 남은 부분부터 잇는다 */
    resume() { if (!voice) sing(); },
    hush,
  };
}
