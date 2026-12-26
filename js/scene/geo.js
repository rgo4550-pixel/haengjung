// 여러 도형을 색·관절 정보와 함께 한 덩어리로 합치는 도구 (그리기 호출 수를 줄인다)
import * as THREE from "../vendor/three.module.min.js";

const _c = new THREE.Color();
const _n = new THREE.Matrix3();
const _v = new THREE.Vector3();
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();

/** 위치·회전·크기로 행렬 만들기 */
export function mat(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)).clone(), new THREE.Vector3(sx, sy, sz));
}

export class Builder {
  constructor() {
    this.pos = []; this.nor = []; this.col = []; this.bone = []; this.slot = []; this.idx = [];
  }

  /**
   * geometry를 더한다. color: 고정색, bone: 관절 번호, slot: 선수별 색 칸(-1이면 고정색),
   * shade(x,y,z) → 밝기 배수(은은한 음영을 미리 칠할 때), flat: 각진 로우폴리 면
   */
  add(geometry, { color = 0xffffff, m = null, bone = 0, slot = -1, shade = null, flat = false } = {}) {
    const g = flat && geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat) g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal;
    const base = this.pos.length / 3;
    _c.set(color);
    if (m) _n.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i); if (m) _v.applyMatrix4(m);
      const k = shade ? shade(_v.x, _v.y, _v.z) : 1;
      this.pos.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(n, i); if (m) _v.applyMatrix3(_n).normalize();
      this.nor.push(_v.x, _v.y, _v.z);
      this.col.push(_c.r * k, _c.g * k, _c.b * k);
      this.bone.push(bone); this.slot.push(slot);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    if (g !== geometry) g.dispose();
    geometry.dispose();
    return this;
  }

  /** 상자 하나 (중심 x,z / 바닥 y) */
  box(x, y, z, w, h, d, color, ry = 0) {
    return this.add(new THREE.BoxGeometry(w, h, d), { color, m: mat(x, y + h / 2, z, 0, ry) });
  }

  /** 기둥 하나 (바닥 y) */
  pole(x, y, z, r, h, color, seg = 6) {
    return this.add(new THREE.CylinderGeometry(r, r, h, seg, 1), { color, m: mat(x, y + h / 2, z) });
  }

  build(rigged = false) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    if (rigged) {
      g.setAttribute("aBone", new THREE.Float32BufferAttribute(this.bone, 1));
      g.setAttribute("aSlot", new THREE.Float32BufferAttribute(this.slot, 1));
    }
    g.setIndex(this.idx);
    return g;
  }
}

/** 옆모습 점 목록 [[반지름, 높이], ...]을 돌려 만든 회전체 */
export function lathe(points, seg) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

/** 위아래가 둥근 팔다리 마디 */
export function limb(rTop, rBot, yTop, yBot, seg, simple = false) {
  if (simple) return new THREE.CylinderGeometry(rTop, rBot, yTop - yBot + rTop, seg, 1, true).translate(0, (yTop + yBot) / 2, 0);
  return lathe([
    [0.001, yBot - rBot], [rBot * 0.75, yBot - rBot * 0.66], [rBot, yBot],
    [rTop, yTop], [rTop * 0.75, yTop + rTop * 0.66], [0.001, yTop + rTop],
  ], seg);
}

/** 항상 같은 결과가 나오는 난수 (모든 휴대폰에서 같은 운동장) */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 글꼴을 다 받은 뒤 다시 그릴 수 있는 캔버스 텍스처 */
export function canvasTexture(w, h, draw, { repeat = false, mip = true, aniso = 4 } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (!mip) { tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; }
  tex.redraw = () => { ctx.clearRect(0, 0, w, h); draw(ctx, w, h); tex.needsUpdate = true; };
  tex.redraw();
  return tex;
}

export const FONT = "Jua, 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";

/** 둥근 사각형 길. 캔버스의 roundRect가 없는 휴대폰(iOS 15, 삼성 인터넷 17 이하)에서도 된다 */
export function roundRect(c, x, y, w, h, r) {
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
