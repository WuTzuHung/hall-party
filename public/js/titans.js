// 九大巨人紀念石像（城牆區最內圈，鑲在內城牆內側、面向觀影館；背面嵌進牆裡，只露出立體的正面）
// 造型來自 Codex 依 /mnt/project-files/hall-party-tasks/titan-art-prompts.md 生成、使用者核准的石像美術圖，
// tools/bake_statues.py <資料夾> public/assets/titans titan 去背並烘焙出高度圖與法線貼圖，
// 這裡沿用冠軍雕像的作法（statues.js 的 figureGeometry）把高度圖長成正反兩面鼓起的立體網格。
//
// 尺寸：依動畫設定的相對身高（超大型 60 m、其他 4–17 m、城牆 50 m），換算到這裡 28 m 高的內城牆。
// 超大型照比例放大到 32 m，頭和肩膀會越過內城牆，從中城就看得到（動畫裡最經典的畫面）。
// 其他八尊若完全照比例只有 3–9 m，跟玩家差不多大、少了紀念碑的氣勢，所以統一放大到 12–14.5 m（城牆的一半），
// 顎與車力是趴姿，維持動畫裡「最小隻」的相對關係，約 6.5 m。
import * as THREE from 'three';
import * as T from './textures.js';
import { figureGeometry } from './statues.js';

// a：在圓心 RC 的方位角（弧度，0 = 正東城門方向）；r：離圓心距離；h：人物本身高度（公尺）；
// aspect：bake 印出的寬高比；thick：厚度倍率（趴姿的要厚一點，側面才不會像紙板）
export const TITANS = [
  { key: 'founder', name: '始祖の巨人', en: 'THE FOUNDING TITAN', a: -0.85, r: 38.55, h: 14, aspect: 0.5577, thick: 1.6 },
  { key: 'hammer', name: '戰鎚の巨人', en: 'THE WAR HAMMER TITAN', a: -1.4, r: 38.55, h: 13.5, aspect: 0.4579, thick: 1.6 },
  { key: 'jaw', name: '顎の巨人', en: 'THE JAW TITAN', a: -1.95, r: 38.55, h: 6.5, aspect: 0.996, thick: 3.6 },
  { key: 'cart', name: '車力の巨人', en: 'THE CART TITAN', a: -2.5, r: 38.55, h: 6.5, aspect: 0.9174, thick: 3.6 },
  { key: 'attack', name: '進擊の巨人', en: 'THE ATTACK TITAN', a: 0.85, r: 38.55, h: 13, aspect: 0.5775, thick: 1.7 },
  { key: 'armored', name: '鎧の巨人', en: 'THE ARMORED TITAN', a: 1.4, r: 38.55, h: 13.5, aspect: 0.531, thick: 1.7 },
  { key: 'female', name: '女型の巨人', en: 'THE FEMALE TITAN', a: 1.95, r: 38.55, h: 12, aspect: 0.3592, thick: 1.7 },
  { key: 'beast', name: '獸の巨人', en: 'THE BEAST TITAN', a: 2.5, r: 38.55, h: 14.5, aspect: 0.6603, thick: 1.8 },
  { key: 'colossal', name: '超大型巨人', en: 'THE COLOSSAL TITAN', a: Math.PI, r: 38.55, h: 32, aspect: 0.4279, thick: 1.4, big: true },
];

// 石台尺寸（依人物寬度）：回傳寬、深、高
// 人物正面鼓起的深度（公尺），與 figureGeometry 的 front 參數一致
export const frontDepth = (e) => 0.26 * e.thick * e.h / 2.4;
// 雕像鑲在內城牆上：人物的背板（本地 z = 0）貼著牆腳，石台從牆腳往前伸出到人物腳尖前面
// 回傳石台寬 w、本地 z 範圍 z0..z1、高 ht
export function plinthSize(e) {
  const w = Math.max(4.2, e.h * e.aspect * 0.78 + 1.6);
  return { w, z0: -0.25, z1: frontDepth(e) + 1.2, ht: e.big ? 2.6 : 1.7 };
}
// 世界座標與朝向（面向圓心）；r 是人物背板所在的半徑（內城牆牆腳內側）
export function titanPose(e, C) {
  const x = C.x + Math.cos(e.a) * e.r, z = C.z + Math.sin(e.a) * e.r;
  return { x, z, ry: Math.atan2(-Math.cos(e.a), -Math.sin(e.a)) };
}

const loader = new THREE.TextureLoader();
const loadImage = (src) => new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = bad; im.src = src; });

// 名牌（刻字的石板）
export function plaqueMesh(e) {
  const tex = T.textTexture([
    { t: e.name, font: '700 150px "Noto Serif TC", "Noto Serif JP", "PMingLiU", serif', y: 150, letter: 18 },
    { rule: 250, y: 262 },
    { t: e.en, font: '600 70px "Cinzel", "Times New Roman", serif', y: 335, letter: 16 },
  ], { w: 1024, h: 440, bg: '#4a4239', color: '#e6d7b8', engrave: 'rgba(0,0,0,0.55)', border: '#a8946e', fit: 940 });
  return new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.12), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, metalness: 0.1, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.18 }));
}

// 側面（剪影邊緣、法線幾乎朝旁邊的地方）：貼圖會被拉成條紋，改成漸變到素面石色
function markSteep(g) {
  const n = g.attributes.normal, st = new Float32Array(n.count);
  for (let i = 0; i < n.count; i++) st[i] = 1 - Math.abs(n.getZ(i));
  g.setAttribute('steep', new THREE.BufferAttribute(st, 1));
}
function sideStone(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float steep;\nvarying float vSteep;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSteep = steep;');
    sh.fragmentShader = 'varying float vSteep;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat sideK = smoothstep(0.45, 0.85, vSteep);\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.25, 0.21, 0.165), sideK);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(0.025, 0.021, 0.016), sideK);');
  };
  m.customProgramCacheKey = () => 'titanSide';
  return m;
}

// 人物網格（載入後才長出來），加到 group 裡；回傳 Promise
export function loadTitanFigure(e, group, y, { high = true } = {}) {
  const base = `/assets/titans/statue-${e.key}`;
  return Promise.all([loadImage(`${base}-h.png`), loader.loadAsync(`${base}.webp`), loader.loadAsync(`${base}-n.jpg`)]).then(([hImg, map, nrm]) => {
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = high ? 8 : 4;
    const geo = figureGeometry(hImg, { ...e, foot: 0.5 }, { step: 1, front: 0.26 * e.thick, back: 0.17 * e.thick });
    const common = { map, alphaTest: 0.5, roughness: 0.88, metalness: 0, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.1 };
    for (const g of [geo.front, geo.back]) markSteep(g);
    const fm = sideStone(new THREE.MeshStandardMaterial({ ...common, normalMap: nrm, normalScale: new THREE.Vector2(1.1, 1.1) }));
    const bm = sideStone(new THREE.MeshStandardMaterial({ ...common, color: 0xb4aa9c }));
    const fig = new THREE.Group();
    const f = new THREE.Mesh(geo.front, fm), b = new THREE.Mesh(geo.back, bm);
    fig.add(f, b); fig.position.y = y; group.add(fig);
    return fig;
  }).catch((err) => { console.warn('巨人像載入失敗', e.key, err); return null; });
}
