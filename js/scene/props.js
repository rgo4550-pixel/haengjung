// 무료(CC0) 3D 모델 묶음 assets/models/props.glb 읽기. 출처는 assets/models/CREDITS.md
// 우리가 직접 구운 단순한 GLB(위치·법선·정점색만)라서 큰 로더 없이 필요한 만큼만 읽는다.
import * as THREE from "../vendor/three.module.min.js";

const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const NAMES = { POSITION: "position", NORMAL: "normal", COLOR_0: "color", TEXCOORD_0: "uv", _SKIN: "aSkin" }; // 있는 것만 읽는다

/** → { oak: BufferGeometry, hotdog: BufferGeometry, ... } */
export async function loadProps(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`models ${res.status}`);
  const file = await res.arrayBuffer(), head = new DataView(file);
  if (head.getUint32(0, true) !== 0x46546c67) throw new Error("not a glb");
  const jsonLen = head.getUint32(12, true), start = 28 + jsonLen;
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, jsonLen)));
  const attribute = (i) => {
    const a = gltf.accessors[i], view = gltf.bufferViews[a.bufferView], T = TYPES[a.componentType];
    const step = view.byteStride ? view.byteStride / T.BYTES_PER_ELEMENT : SIZE[a.type];
    const data = new T(file, start + view.byteOffset, a.count * step);
    if (step === SIZE[a.type]) return new THREE.BufferAttribute(data, step, a.normalized);
    return new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(data, step), SIZE[a.type], 0, a.normalized);
  };
  const out = {};
  for (const m of gltf.meshes) {
    const p = m.primitives[0], g = new THREE.BufferGeometry();
    for (const [key, i] of Object.entries(p.attributes)) if (NAMES[key]) g.setAttribute(NAMES[key], attribute(i));
    g.setIndex(attribute(p.indices));
    if (m.extras?.size) g.userData.size = m.extras.size; // 자리를 -1~1로 줄여 담은 모델의 실제 크기
    out[m.name] = g;
  }
  return out;
}
