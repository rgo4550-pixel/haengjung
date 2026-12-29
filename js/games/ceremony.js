// 개인전 시상식의 진행. 달리기왕과 무궁화 꽃이 피었습니다이 함께 쓴다.
// 모두 같은 서버 시각(ceremonyAt)을 기준으로 움직여 휴대폰마다 동시에 보인다.
const STEPS = [
  { at: 0, stage: 0 },
  { at: 1400, drum: true }, // 북소리는 1.6초 뒤에 '쾅' 하고 끝난다
  { at: 3000, stage: 1 },
  { at: 5900, drum: true },
  { at: 7500, stage: 2 },
  { at: 10900, drum: true },
  { at: 12500, stage: 3 },
  { at: 19000, stage: 4 }, // 최종 결과
];
const FANFARE_AT = STEPS.find((c) => c.stage === 3).at, FANFARE_MS = 11900;

/** open()은 처음 한 번 장면을 바꾸고, results(ranking)는 최종 결과를 띄운다 */
export function createCeremony({ ui, fx, scene, sound, net, me, open, results }) {
  let last = -1;
  return {
    reset() { last = -1; },
    get done() { return last === STEPS.length - 1; },
    frame(ceremonyAt, ranking) {
      if (!ranking) return;
      const t = net.serverNow() - ceremonyAt;
      let step = 0;
      while (step + 1 < STEPS.length && t >= STEPS[step + 1].at) step++;
      if (step === last) return;
      const joinedLate = last === -1 && step > 0; // 중간에 들어온 사람은 소리 없이 따라잡는다
      if (last === -1) open();
      last = step;
      if (STEPS[step].drum && !joinedLate) {
        const place = 3 - STEPS[step + 1].stage;
        if (ranking[place]) sound.play("drum");
        return;
      }
      let stage = 0;
      for (let i = 0; i <= step; i++) stage = STEPS[i].stage ?? stage;
      scene.showPodium(ranking.slice(0, 3), Math.min(stage, 3));
      if (stage === 4) { results(ranking); return; }
      const entry = (stage && ranking[3 - stage]) || null;
      ui.showCeremony(stage, entry, { me: !!entry && entry.idx === me.idx });
      if (entry && !joinedLate) { if (stage < 3) sound.play("finish"); else if (!sound.musicReady("victory")) sound.play("fanfare"); fx.confetti(); }
    },
    /** 북소리만 들리는 동안과 승리곡. 다 끝나 대기실 곡으로 돌아갈 때면 false */
    music(ceremonyAt) {
      const t = net.serverNow() - ceremonyAt - FANFARE_AT;
      if (t >= FANFARE_MS) return false;
      if (t < 0) sound.music(null); else sound.music("victory", t / 1000);
      return true;
    },
  };
}
