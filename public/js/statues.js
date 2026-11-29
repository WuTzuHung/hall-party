// BLG 2026 世界賽冠軍英雄雕像（殿堂正門外、人行道上沿著立面的六個窗間開間各一座）
// 造型來自 Codex 依 prompt 生成、使用者核准的美術圖（白瓷＋BLG 天空藍＋深海軍藍＋銀），
// tools/bake_statues.py 去背並烘焙出高度圖與法線貼圖，這裡把高度圖長成正反兩面鼓起的立體網格。
// 選手與英雄：Bin 格溫、Xun 悟空、Knight（FMVP 兩座）阿狸＋洛克、Viper 伊澤瑞爾、ON 璐璐。
// 正式公布若有改，換掉 public/assets/statues/ 的圖並改 ROSTER 那一筆即可。
import * as THREE from 'three';
import * as T from './textures.js';

// h：角色本身（裁切範圍）的高度（公尺）；aspect、foot 由 bake_statues.py 印出（寬高比、腳底中心的橫向位置 0~1）
export const ROSTER = [
  { key: 'gwen', player: 'BIN', champ: 'GWEN', h: 2.95, aspect: 0.6545, foot: 0.5929 },
  { key: 'wukong', player: 'XUN', champ: 'WUKONG', h: 2.8, aspect: 0.7297, foot: 0.5159 },
  { key: 'ahri', player: 'KNIGHT', champ: 'AHRI', h: 3.15, aspect: 0.6769, foot: 0.5207, fmvp: true },
  { key: 'locke', player: 'KNIGHT', champ: 'LOCKE', h: 3.2, aspect: 0.5037, foot: 0.5126, fmvp: true },
  { key: 'ezreal', player: 'VIPER', champ: 'EZREAL', h: 3.05, aspect: 0.53, foot: 0.4046 },
  { key: 'lulu', player: 'ON', champ: 'LULU', h: 2.75, aspect: 0.7305, foot: 0.4868 },
];

const loader = new THREE.TextureLoader();
const loadImage = (src) => new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = bad; im.src = src; });

// 高度圖 → 正面鼓起、背面較薄的立體網格（兩面在剪影邊緣接合）；只保留有不透明像素的格子
export function figureGeometry(img, e, { step = 1, front = 0.26, back = 0.15 }) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, img.width, img.height).data;
  const gw = Math.floor((img.width - 1) / step) + 1, gh = Math.floor((img.height - 1) / step) + 1;
  const W = e.h * e.aspect, H = e.h, k = e.h / 2.4;
  const hAt = (i, j) => px[((j * step) * img.width + i * step) * 4] / 255;
  const aAt = (i, j) => px[((j * step) * img.width + i * step) * 4 + 3] / 255;
  const make = (sign, depth) => {
    const pos = new Float32Array(gw * gh * 3), uv = new Float32Array(gw * gh * 2);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const n = j * gw + i, u = (i * step) / (img.width - 1), v = 1 - (j * step) / (img.height - 1);
      pos[n * 3] = (u - e.foot) * W; pos[n * 3 + 1] = v * H; pos[n * 3 + 2] = sign * hAt(i, j) * depth * k;
      uv[n * 2] = u; uv[n * 2 + 1] = v;
    }
    const idx = [];
    for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) {
      if (Math.max(aAt(i, j), aAt(i + 1, j), aAt(i, j + 1), aAt(i + 1, j + 1)) < 0.06) continue;
      const a = j * gw + i, b = a + 1, cc = a + gw, d = cc + 1;
      if (sign > 0) idx.push(a, cc, b, b, cc, d); else idx.push(a, b, cc, b, d, cc);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  return { front: make(1, front), back: make(-1, back) };
}

let silverMat = null, navyMat = null;
function plinthMats(high) {
  if (!silverMat) {
    silverMat = new THREE.MeshStandardMaterial({ color: 0xd4dbe6, metalness: 1, roughness: 0.24, envMapIntensity: 1.3 });
    const t = T.marble({ size: high ? 512 : 256, base: [34, 72, 132], vein: [170, 206, 240], scale: 2.5, seedN: 23 });
    navyMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.2, metalness: 0.05, envMapIntensity: 0.9 });
  }
  return { silver: silverMat, navy: navyMat };
}

// 深藍大理石基座 + 銀色線腳 + 銘牌（選手名、英雄名）；FMVP 多一枚銀色星徽
export function buildPlinth(e, { high = true } = {}) {
  const { silver, navy } = plinthMats(high);
  const g = new THREE.Group();
  const boxm = (w, h, d, y, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.y = y + h / 2; g.add(b); return b; };
  boxm(1.46, 0.16, 1.46, 0, navy);
  boxm(1.36, 0.04, 1.36, 0.16, silver);
  boxm(1.22, 0.7, 1.22, 0.2, navy);
  boxm(1.34, 0.04, 1.34, 0.9, silver);
  boxm(1.42, 0.12, 1.42, 0.94, navy);
  const tex = T.textTexture([
    { t: e.player, font: '700 150px "Cinzel", "Times New Roman", serif', y: 150, letter: 26 },
    { rule: 230, y: 245 },
    { t: e.champ, font: '500 84px "Cinzel", "Times New Roman", serif', y: 325, letter: 22 },
  ], { w: 1024, h: 440, bg: '#0b2a5b', color: '#eaf6ff', engrave: 'rgba(0,0,0,0.5)', border: '#9fc6e8' });
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.37), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.3, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 }));
  pl.position.set(0, 0.55, 0.612); g.add(pl);
  if (e.fmvp) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.011, 8, 32), silver); r.position.set(0, 0.82, 0.62); g.add(r);
    const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.045), silver); s.position.set(0, 0.82, 0.63); g.add(s);
  }
  return { group: g, top: 1.06 };
}

// 一座完整雕像（基座 + 人物），人物貼圖載入後才長出來；回傳 { group, ready }
export function buildStatue(e, { high = true } = {}) {
  const group = new THREE.Group();
  const pl = buildPlinth(e, { high }); group.add(pl.group);
  const base = `/assets/statues/statue-${e.key}`;
  const ready = Promise.all([loadImage(`${base}-h.png`), loader.loadAsync(`${base}.webp`), loader.loadAsync(`${base}-n.jpg`)]).then(([hImg, map, nrm]) => {
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const geo = figureGeometry(hImg, e, { step: high ? 1 : 2 });
    const common = { map, alphaTest: 0.5, roughness: 0.32, metalness: 0.04, envMapIntensity: 0.8, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 };
    const fm = new THREE.MeshStandardMaterial({ ...common, normalMap: nrm, normalScale: new THREE.Vector2(0.9, 0.9) });
    const bm = new THREE.MeshStandardMaterial({ ...common, color: 0xc9d2de });
    const fig = new THREE.Group();
    fig.add(new THREE.Mesh(geo.front, fm), new THREE.Mesh(geo.back, bm));
    fig.position.y = pl.top - 0.01; group.add(fig);
    return { front: fm, back: bm };
  }).catch((err) => { console.warn('雕像載入失敗', e.key, err); return null; });
  return { group, ready };
}
