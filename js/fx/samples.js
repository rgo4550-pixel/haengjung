// 녹음한 효과음 파일(assets/audio/sfx). 그 게임에 들어갈 때 prepare(게임)로 받아 둔다.
// 아직 못 받았으면 fx.js가 계산으로 만든 소리를 대신 낸다.
// level은 연타 소리(tap, pull, cheer, sneak)가 묻히지 않도록 잰 값이다. 한 방에서 수십 대가 함께 울리는 것도 생각했다.
const FILES = {
  whistle: { level: 0.3, games: ["run", "tug", "flower"] },
  crowd: { level: 0.42, games: ["run", "tug", "flower"] },
  ambience: { level: 0.3, games: ["run", "tug", "flower"] }, // 관중석. 끝없이 이어진다
  pull: { level: 0.58, games: ["tug"], ext: "wav" }, // 연타 소리는 늦게 나면 안 되므로 앞에 빈틈이 없는 wav
  cheer: { level: 0.42, games: ["tug"], ext: "wav" },
  heave: { level: 0.36, games: ["tug"] },
  slip: { level: 0.4, games: ["tug"] },
  thud: { level: 0.62, games: ["tug"] },
  win: { level: 0.55, games: ["tug"] },
  lose: { level: 0.5, games: ["tug"] },
  reveal: { level: 0.7, games: ["tug"] },
  // 술래의 외침 여섯 방식. js/fx/chant.js가 쓴다
  "chant-slow": { level: 0.75, games: ["flower"] },
  "chant-normal": { level: 0.75, games: ["flower"] },
  "chant-fast": { level: 0.75, games: ["flower"] },
  "chant-flash": { level: 0.75, games: ["flower"] },
  "chant-hold": { level: 0.75, games: ["flower"] },
  "chant-rush": { level: 0.75, games: ["flower"] },
  sneak: { level: 0.17, games: ["flower"], ext: "wav" },
  turn: { level: 0.75, games: ["flower"] },
  throw: { level: 0.5, games: ["flower"] },
  splash: { level: 0.75, games: ["flower"] },
  ice: { level: 0.5, games: ["flower"] },
  arrive: { level: 0.6, games: ["flower"] },
  gasp: { level: 0.4, games: ["flower"] },
};
export const LOOP = { start: 0.25, length: 10 }; // ambience에서 되풀이할 구간(초). 앞뒤 여유 덕분에 이음매가 없다
const RATE = 32000; // 이 음질로 풀어 두어 메모리를 아낀다

export function decodeFile(path) {
  return fetch(new URL(`../../assets/audio/${path}`, import.meta.url)).then(async (res) => {
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    const data = await res.arrayBuffer();
    const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    return new Promise((ok, no) => { new Offline(1, 1, RATE).decodeAudioData(data, ok, no); });
  });
}

export function createSamples() {
  const buffers = {}, loading = new Set();

  async function load(name) {
    if (buffers[name] || loading.has(name)) return;
    loading.add(name);
    try {
      buffers[name] = await decodeFile(`sfx/${name}.${FILES[name].ext ?? "mp3"}`);
    } catch (e) {
      console.warn("효과음을 불러오지 못했어요", e); // 다음 prepare 때 다시 받는다
    }
    loading.delete(name);
  }

  return {
    get: (name) => buffers[name],
    level: (name) => FILES[name]?.level,
    prepare: (game) => Promise.all(Object.keys(FILES).filter((n) => FILES[n].games.includes(game)).map(load)),
  };
}
