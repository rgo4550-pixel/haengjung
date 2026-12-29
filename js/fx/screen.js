// 화면 전체에 겹쳐 그리는 효과: 물벼락(splash)과 살얼음(frost).
// 물방울은 두께가 있는 면으로 계산해 빛을 비춘 그림이다. 한 번 만들어 두고 옮겨 그리기만 해서 가볍다.
const clamp01 = (n) => (n > 0 ? (n < 1 ? n : 1) : 0);
const rand = (a, b) => a + Math.random() * (b - a);
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;

function sheet(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

/* ───────── 물 ───────── */

// 서로 엉겨 붙는 물방울들 [x, y, 반지름]을 유리에 맺힌 물처럼 그린다
function renderWater(size, blobs) {
  const field = new Float32Array(size * size);
  for (const [bx, by, r] of blobs) {
    const reach = r * 1.9, k = 1 / (reach * reach);
    for (let y = Math.max(0, Math.floor(by - reach)); y < Math.min(size, by + reach); y++) {
      for (let x = Math.max(0, Math.floor(bx - reach)); x < Math.min(size, bx + reach); x++) {
        const d = 1 - ((x - bx) ** 2 + (y - by) ** 2) * k;
        if (d > 0) field[y * size + x] += d * d * 1.9;
      }
    }
  }
  const canvas = sheet(size, size), g = canvas.getContext("2d");
  const image = g.createImageData(size, size), px = image.data;
  const deep = field.map((f) => 1 - Math.exp(-Math.max(0, f - 0.72) * 1.5)); // 물의 두께
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x, f = field[i];
      if (f < 0.7) continue;
      const nx = (deep[i - 1] - deep[i + 1]) * size * 0.085, ny = (deep[i - size] - deep[i + size]) * size * 0.085;
      const n = 1 / Math.hypot(nx, ny, 1), slope = 1 - n;
      const lit = (-nx * 0.55 - ny * 0.75) * n; // 왼쪽 위에서 오는 빛을 향한 정도
      const shine = Math.max(0, (-nx * 0.42 - ny * 0.6 + 0.68) * n) ** 26; // 반짝이는 점
      const glow = Math.max(0, -lit) * 0.75; // 빛이 물을 지나 반대쪽 안을 밝힌다
      const dark = Math.max(0, lit) * 0.5 + slope * 0.2;
      const white = clamp01(shine * 1.5 + glow * 0.62);
      const edge = smooth(0.7, 0.8, f);
      const o = i * 4;
      px[o] = (96 - 76 * dark) * (1 - white) + 255 * white;
      px[o + 1] = (190 - 104 * dark) * (1 - white) + 255 * white;
      px[o + 2] = (246 - 58 * dark) * (1 - white) + 255 * white;
      px[o + 3] = 255 * edge * clamp01(0.4 + slope * 0.7 + white * 0.6);
    }
  }
  g.putImageData(image, 0, 0);
  return canvas;
}

// 가운데서 사방으로 튄 물 자국. 가운데는 얇게 퍼지고 둘레가 도톰하다
function splatBlobs(size) {
  const c = size / 2, blobs = [], arms = 21, turn = Math.random() * TAU;
  const add = (a, far, r) => blobs.push([c + Math.cos(a) * far * size, c + Math.sin(a) * far * size, r * size]);
  const rim = (a) => 0.155 + 0.03 * Math.sin(a * 2 + turn) + 0.022 * Math.sin(a * 5 - turn); // 울퉁불퉁한 둘레
  for (let i = 0; i < 26; i++) add((i / 26) * TAU, rim((i / 26) * TAU), rand(0.026, 0.042));
  for (let i = 0; i < 16; i++) add(Math.random() * TAU, 0.13 * Math.sqrt(Math.random()), rand(0.036, 0.055));
  for (let i = 0; i < arms; i++) {
    const a = turn + ((i + rand(-0.3, 0.3)) / arms) * TAU, from = rim(a);
    const far = from + (i % 3 === 0 ? rand(0.13, 0.27) : rand(0.03, 0.12)), bend = rand(-0.12, 0.12), fat = rand(0.018, 0.034);
    for (let d = from; d < far; d += 0.009) {
      const k = (d - from) / (far - from);
      add(a + bend * k * k, d, fat * (1 - k) ** 1.4 + 0.006);
    }
    if (i % 3 !== 1) add(a + bend, far, rand(0.012, 0.022));
    if (i % 3 === 0) add(a + bend * 1.3, Math.min(0.47, far + rand(0.035, 0.07)), rand(0.007, 0.014)); // 떨어져 나간 물방울
  }
  return blobs;
}

function dropBlobs(size, kind) {
  const c = size / 2;
  if (kind === 0) return [[c, c, size * 0.27]];
  if (kind === 1) return [[c - size * 0.06, c + size * 0.05, size * 0.23], [c + size * 0.14, c - size * 0.12, size * 0.13]];
  return [[c, c + size * 0.13, size * 0.2], [c, c, size * 0.13], [c, c - size * 0.13, size * 0.08], [c, c - size * 0.24, size * 0.045]]; // 흘러내리는 방울
}

/* ───────── 얼음 ───────── */

// 가장자리에서 안으로 솟은 얼음 결정. 한 번 그려 둔다
function renderFrost(w, h) {
  const canvas = sheet(w, h), g = canvas.getContext("2d");
  const deep = Math.min(w, h) * 0.3;
  // 뿌연 살얼음: 네 변에서 안으로 옅어진다
  for (const [x0, y0, x1, y1] of [[0, 0, deep, 0], [w, 0, w - deep, 0], [0, 0, 0, deep], [0, h, 0, h - deep]]) {
    const fill = g.createLinearGradient(x0, y0, x1, y1);
    fill.addColorStop(0, "rgba(226,247,255,.8)");
    fill.addColorStop(0.3, "rgba(160,220,255,.36)");
    fill.addColorStop(1, "rgba(120,200,255,0)");
    g.fillStyle = fill;
    g.fillRect(0, 0, w, h);
  }
  const around = 2 * (w + h);
  const edgeAt = (s) => { // 둘레를 따라 s만큼 간 곳과 안쪽을 보는 각도
    if (s < w) return [s, 0, Math.PI / 2];
    if ((s -= w) < h) return [w, s, Math.PI];
    if ((s -= h) < w) return [w - s, h, -Math.PI / 2];
    return [0, h - (s - w), 0];
  };
  // 결정 하나: 밝은 면과 어두운 면이 능선에서 만난다
  const shard = (x, y, a, len, half, alpha) => {
    const c = Math.cos(a), n = Math.sin(a), at = (l, side) => [x + c * l - n * side, y + n * l + c * side];
    const tip = at(len, 0), ridge = at(-6, half * rand(-0.35, 0.35)), shoulder = len * rand(0.5, 0.72);
    for (const side of [-1, 1]) {
      const lit = (-n * side) * -0.55 + c * side * -0.8 > 0; // 왼쪽 위에서 빛이 온다
      const fill = g.createLinearGradient(x, y, tip[0], tip[1]);
      fill.addColorStop(0, lit ? `rgba(255,255,255,${alpha})` : `rgba(150,212,250,${alpha})`);
      fill.addColorStop(0.55, lit ? `rgba(206,240,255,${alpha * 0.9})` : `rgba(92,172,232,${alpha * 0.85})`);
      fill.addColorStop(1, lit ? `rgba(240,252,255,${alpha * 0.85})` : `rgba(130,205,248,${alpha * 0.7})`);
      g.beginPath();
      g.moveTo(...ridge);
      g.lineTo(...at(-6, half * side));
      g.lineTo(...at(shoulder, half * 0.62 * side));
      g.lineTo(...tip);
      g.closePath();
      g.fillStyle = fill;
      g.fill();
    }
    g.lineWidth = 1.1;
    g.strokeStyle = `rgba(255,255,255,${alpha})`;
    g.beginPath();
    g.moveTo(...at(-6, -half));
    g.lineTo(...at(shoulder, -half * 0.62));
    g.lineTo(...tip);
    g.lineTo(...at(shoulder, half * 0.62));
    g.moveTo(...ridge);
    g.lineTo(...tip);
    g.stroke();
  };
  for (const [gap, long, fat, alpha] of [[21, 1, 9, 0.5], [15, 0.55, 8, 0.85]]) { // 뒤에는 길고 옅게, 앞에는 짧고 또렷하게
    const count = Math.round(around / gap);
    for (let i = 0; i < count; i++) {
      const [x, y, a] = edgeAt(((i + Math.random() * 0.9) / count) * around);
      const corner = 1 - Math.min(1, Math.hypot(Math.min(x, w - x), Math.min(y, h - y)) / (deep * 1.3));
      const len = deep * long * (0.16 + 0.4 * Math.random() ** 2 + 0.55 * corner);
      const inward = Math.atan2(h / 2 - y, w / 2 - x); // 구석일수록 가운데를 향해 기운다
      let lean = inward - a;
      lean = Math.atan2(Math.sin(lean), Math.cos(lean));
      shard(x, y, a + lean * corner * 0.9 + rand(-0.3, 0.3), len, fat * rand(0.6, 1.25), alpha);
    }
  }
  return canvas;
}

/* ───────── 움직임 ───────── */

const MAX_DROPS = 46;
const SPLAT = 360; // 물 자국 그림의 크기(px)

/** calm: 움직임 줄이기를 켠 사람인지 알려 주는 함수 */
export function createScreenFx(calm) {
  const splats = [], drops = []; // 만들어 둔 물 그림
  let frost = null, frostKey = "";
  const marks = Array.from({ length: 6 }, () => ({ age: 1, life: 1, x: 0, y: 0, size: 0, turn: 0, art: 0, slide: 0 }));
  const beads = Array.from({ length: MAX_DROPS }, () => ({ age: 1, life: 1, x: 0, y: 0, vx: 0, vy: 0, stick: 0, size: 0, art: 0 }));
  let sheen = 1, sheenPower = 0; // 맞는 순간 화면이 물빛으로 번쩍
  let ice = 9, iceLife = 1.25; // 살얼음이 낀 지 몇 초
  let amount = 1;

  // 그림을 하나씩 만든다. 다 만들었으면 false
  function bakeNext() {
    if (drops.length < 3) drops.push(renderWater(72, dropBlobs(72, drops.length)));
    else if (splats.length < 3) splats.push(renderWater(SPLAT, splatBlobs(SPLAT)));
    else return false;
    return true;
  }

  function frostFor(w, h) {
    const key = `${Math.round(w)}x${Math.round(h)}`;
    if (frostKey !== key) { frost = renderFrost(Math.round(w), Math.round(h)); frostKey = key; }
    return frost;
  }

  return {
    /** 처음 쓸 때 멈칫하지 않도록 틈틈이 그림을 만들어 둔다. */
    warm(w, h) {
      const next = () => { if (bakeNext()) setTimeout(next, 40); else if (w && h) frostFor(w, h); };
      setTimeout(next, 200);
    },
    setAmount(value) { amount = value; },
    get active() { return sheen < 1 || ice < iceLife || marks.some((m) => m.age < m.life) || beads.some((b) => b.age < b.life); },

    splash(big, w, h) {
      while (bakeNext());
      const still = calm();
      sheen = 0;
      sheenPower = still ? 0.16 : big ? 0.62 : 0.2;
      const cx = w / 2, cy = h * 0.36, unit = Math.min(w, h * 0.6);
      // 큰 물 자국: 하나는 얼굴 정면, 나머지는 둘레에
      const spots = big ? [[0, 0, 1.25], [-0.36, -0.3, 0.7], [0.38, -0.16, 0.78], [-0.3, 0.33, 0.62], [0.34, 0.36, 0.5]] : [[rand(-0.27, 0.27), rand(-0.35, 0.2), 0.5]];
      const kept = amount < 0.7 ? Math.min(3, spots.length) : spots.length;
      spots.slice(0, kept).forEach(([dx, dy, s], i) => {
        Object.assign(marks[i], {
          age: -i * 0.035, life: rand(0.8, 1.1), x: cx + dx * w + rand(-14, 14), y: cy + dy * unit + rand(-14, 14),
          size: unit * s * rand(0.92, 1.08), turn: Math.random() * TAU, art: i % 3, slide: rand(26, 60),
        });
      });
      // 튕겨 나가다가 화면에 달라붙어 흘러내리는 방울
      const n = Math.round((big ? 44 : 12) * (still ? 0.3 : Math.min(1, amount)));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, v = rand(0.5, 2.6) * unit, c = Math.cos(a), s = Math.sin(a);
        Object.assign(beads[i], {
          age: 0, life: rand(0.7, 1.35), x: marks[0].x + c * 26, y: marks[0].y + s * 26, vx: still ? 0 : c * v, vy: still ? 0 : s * v - unit * 0.25,
          stick: rand(0.1, 0.3), size: rand(13, i % 6 === 0 ? 58 : 32) * (big ? 1 : 0.8), art: Math.floor(Math.random() * 3),
        });
        if (still) { beads[i].x = rand(0, w); beads[i].y = rand(0, h * 0.62); }
      }
    },

    frost(w, h) {
      frostFor(w, h);
      ice = 0;
    },

    clear() {
      sheen = 1;
      ice = iceLife;
      for (const item of [...marks, ...beads]) item.age = item.life;
    },

    draw(g, dt, w, h, dpr) {
      const still = calm();
      if (ice < iceLife) {
        ice += dt;
        const t = ice, grow = 1 - (1 - clamp01(t / 0.16)) ** 3;
        // 바깥에서 와락 조여 들어왔다가 녹는다
        const zoom = still ? 1 : 1.34 - 0.34 * grow + 0.05 * smooth(0.6, iceLife, t);
        g.globalAlpha = grow * (1 - smooth(0.6, iceLife, t));
        g.setTransform(dpr, 0, 0, dpr, (w / 2) * dpr, (h / 2) * dpr);
        g.drawImage(frost, (-w / 2) * zoom, (-h / 2) * zoom, w * zoom, h * zoom);
      }
      if (sheen < 1) {
        sheen = Math.min(1, sheen + dt / 0.22);
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalAlpha = sheenPower * (1 - sheen) ** 1.5;
        g.fillStyle = "#c9f0ff";
        g.fillRect(0, 0, w * dpr, h * dpr);
      }
      for (const m of marks) {
        if (m.age >= m.life) continue;
        m.age += dt;
        if (m.age <= 0) continue;
        const t = m.age, pop = still ? 1 : t < 0.09 ? 0.35 + (t / 0.09) * 0.75 : 1.1 - 0.1 * smooth(0.09, 0.2, t);
        const k = t / m.life, s = (m.size * pop * dpr) / SPLAT, sag = still ? 0 : k * k;
        const c = Math.cos(m.turn) * s, n = Math.sin(m.turn) * s, tall = 1 + sag * 0.22; // 흘러내리며 늘어진다
        g.globalAlpha = 1 - smooth(0.42, 1, k);
        g.setTransform(c, n * tall, -n, c * tall, m.x * dpr, (m.y + sag * m.slide) * dpr);
        g.drawImage(splats[m.art], -SPLAT / 2, -SPLAT / 2);
      }
      for (const b of beads) {
        if (b.age >= b.life) continue;
        b.age += dt;
        const flying = b.age < b.stick && !still;
        if (flying) { b.x += b.vx * dt; b.y += b.vy * dt; }
        else if (!still) b.y += b.size * 1.5 * dt * smooth(b.stick, b.life, b.age) * 2.2; // 큰 방울일수록 빨리 흐른다
        if (b.x < -40 || b.x > w + 40 || b.y < -40 || b.y > h + 40) { b.age = b.life; continue; }
        const s = (b.size * dpr) / 40;
        g.globalAlpha = 1 - smooth(0.6, 1, b.age / b.life);
        if (flying) { // 날아가는 동안은 길쭉하게
          const v = Math.hypot(b.vx, b.vy) || 1, c = b.vx / v, n = b.vy / v, long = 1 + Math.min(0.9, v / 1100);
          g.setTransform(-n * s * 0.8, c * s * 0.8, -c * s * long, -n * s * long, b.x * dpr, b.y * dpr);
        } else g.setTransform(s, 0, 0, s, b.x * dpr, b.y * dpr);
        g.drawImage(drops[b.art], -36, -36);
      }
    },
  };
}
