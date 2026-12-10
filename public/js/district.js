// 城牆區：街道西端的巨大城牆與城門、城內的德式石造廣場，以及有兩台螢幕的「城牆觀影館」（同時視聽用）
// 原創的中世紀氛圍建築（灰石城牆、半木構造民居、錘式木桁架大廳），不使用任何作品的角色或官方圖像
// 座標沿用 world.js：x 沿街道（西為負），z>0 為街道方向；城牆內側 x < -72
import * as THREE from 'three';
import * as T from './textures.js';
import * as TW from './textures-wall.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildTown } from './town.js';
import { TITANS, plinthSize, titanPose, plaqueMesh, loadTitanFigure, frontDepth } from './titans.js';

// ---- 配置 ----
// 三層同心圓城牆（圓心 RC）：外城牆、中城牆、內城牆，城門都開在正東（朝街道），穿過三道門才到最內圈的觀影館
export const RC = { x: -178, z: 15 };
// R：牆中心線半徑；L：城門那一段直牆的半長（直牆兩端剛好接上圓弧）；X：城門直牆的中心 x
export const RINGS = [
  { key: 'outer', R: Math.hypot(109, 20), L: 20, h: 40, x0: -72, x1: -66, label: 'TOR · DER · MAUER', roman: 'I' },
  { key: 'middle', R: Math.hypot(72, 16), L: 16, h: 34, x0: -109, x1: -103, label: 'ZWEITES · TOR', roman: 'II' },
  { key: 'inner', R: Math.hypot(41, 13), L: 13, h: 28, x0: -140, x1: -134, label: 'INNERES · TOR', roman: 'III' },
];
export const RING_T = 6, RING_FOOT = 1.35; // 牆厚、牆腳最外一階
const GATE = { gate0: 10.5, gate1: 19.5, spring: 8.5 };
export const GREAT_WALL = { ...RINGS[0], ...GATE, z0: 15 - RINGS[0].L, z1: 15 + RINGS[0].L };
// 觀影館的建模座標沿用原本的位置（x -136..-100），建好後整棟往西移 DX 到最內圈的中央
const DX = -60;
const TH0 = { x0: -136, x1: -100, z0: 2, z1: 28, t: 1.2, eave: 10.6, ridge: 25.4 };
const IN = { x0: TH0.x0 + TH0.t, x1: TH0.x1 - TH0.t, z0: TH0.z0 + TH0.t, z1: TH0.z1 - TH0.t }; // 室內（建模座標）
// 兩台螢幕（掛在西牆、面向 +x）
const TS0 = [
  // 面向螢幕（-x）時左手邊是 +z：A（I）在左、B（II）在右
  { key: 'a', x: IN.x0 + 0.42, y: 5.75, z: 15 + 5.4, w: 9.6, h: 5.4, ry: Math.PI / 2 },
  { key: 'b', x: IN.x0 + 0.42, y: 5.75, z: 15 - 5.4, w: 9.6, h: 5.4, ry: Math.PI / 2 },
];
// 兩台螢幕合起來的觀看焦點（坐下、最佳視角、全螢幕用）
const TF0 = { x: IN.x0 + 0.42, y: 5.75, z: 15, w: 20.4, h: 5.4 };
// 對外（世界座標）
export const THEATER = { ...TH0, x0: TH0.x0 + DX, x1: TH0.x1 + DX };
export const TSCREENS = TS0.map((c) => ({ ...c, x: c.x + DX }));
export const TFOCUS = { ...TF0, x: TF0.x + DX };
export const DISTRICT = { x0: RC.x - RINGS[0].R - 4, x1: -66, z0: RC.z - RINGS[0].R - 4, z1: RC.z + RINGS[0].R + 4 }; // 小地圖用
export const inTheater = (x, z) => x > IN.x0 + DX - 0.2 && x < IN.x1 + DX + 0.3 && z > IN.z0 && z < IN.z1;
export const inDistrict = (x) => x < -69;

const roofY = (z) => { // 屋頂下緣（室內天花）的高度
  const T_ = TH0, half = (T_.z1 - T_.z0) / 2, d = Math.abs(z - (T_.z0 + half));
  return T_.ridge - (T_.ridge - T_.eave) * (d / half);
};

let W; // world.js 提供的工具
const FLAMES = []; // { s: sprite, base, ph, k }
const SHEETS = []; // 會隨風擺動的旗幟
// 觀影館吊燈的燭火：關燈時熄掉（牆上火把、壁爐照常燃燒）
let LAMP = 1; const LAMP_GLOWS = [];
// 立體機動裝置：勾錨可以釘上去、也站得上去的額外方塊（屋頂、觀影館），不參與一般走路碰撞
export const HOOK_BOXES = [];
// 裝備庫（外城廣場，第一道城門內側的城牆下）：六組立體機動裝置掛在牆上的木架
export const ARMORY = {
  x0: -77.4, x1: -73.6, z0: 2.1, z1: 10.2, stand: { x: -75.6, z: 6.1 },
  slots: Array.from({ length: 6 }, (_, i) => ({ x: -73.92, y: 2.0, z: 3.35 + i * 1.1, ry: -Math.PI / 2 })),
};

export function buildWallDistrict(api, scene, anim, q) {
  W = api;
  makeMats(q);
  // 觀影館：用原本的建模座標建，整棟平移到最內圈
  shifted(scene, DX, (sc) => { theaterHall(sc); theaterInterior(sc); theaterYard(sc); });
  ground();
  for (const R of RINGS) { greatWall(scene, { ...R, ...GATE, z0: RC.z - R.L, z1: RC.z + R.L }); ringWall(scene, R); }
  const town = buildTown({ W, add, HOOK_BOXES }, {
    C: RC,
    rows: [
      { r: 98.5, d: 8.5, face: -1, a0: 0, a1: 1.2 }, { r: 85.5, d: 8, face: 1, a0: 0, a1: 1.15 },
      { r: 62, d: 8, face: 1, a0: 0, a1: 1.25 }, { r: 51.8, d: 6.4, face: 1, a0: 0, a1: 1.2 },
    ],
    church: { r: 92, a: -0.62 },
    blocked: (x, z) => (x > -136 && Math.abs(z - RC.z) < 31) || (Math.abs(x - TRAINING.x) < 20 && Math.abs(z - TRAINING.z) < 14) || FARMS.some(([x0, x1, zf, dir]) => x > x0 - 3 && x < x1 + 3 && Math.abs(z - (zf - dir * 4.5)) < 9),
  });
  countryside(scene, town);
  plaza(scene);
  midTown(scene);
  innerYard(scene);
  titanStatues(scene, q);
  armory(scene);
  stable(scene);
  trainingGround(scene);
  wallLift(scene);
  canal(scene, anim);
  supplyDepot(scene, -266, -3);
  wallCache(scene, Math.PI);
  giantForest(scene);
  wallTitanFace(scene);
  W.onLights((e) => { if (!W.zone.wall) return; LAMP = e; for (const g of LAMP_GLOWS) { g.material.opacity = 0.22 * e; g.visible = e > 0.02; } });
  theaterHooks();
  // 火光閃爍（只在城牆區時更新，省效能）
  anim.push((t) => {
    if (!W.zone.wall) return;
    for (const f of FLAMES) {
      const n = Math.sin(t * 11 * f.k + f.ph) * 0.5 + Math.sin(t * 23 * f.k + f.ph * 2) * 0.3 + Math.sin(t * 5.3 + f.ph) * 0.2;
      const lk = f.lamp ? LAMP : 1;
      f.s.visible = lk > 0.02;
      f.s.scale.set(f.base[0] * (1 + n * 0.06) * lk, f.base[1] * (1 + n * 0.12) * lk, 1);
      if (f.g) { f.g.material.opacity = f.go * (0.85 + n * 0.15) * lk; f.g.visible = lk > 0.02; }
    }
    for (const sh of SHEETS) {
      const p = sh.g.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = sh.base[i * 3 + 1], x = sh.base[i * 3]; p.setZ(i, sh.base[i * 3 + 2] + Math.sin(t * 1.3 + y * 1.1 + x * 0.8 + sh.ph) * sh.amp * Math.min(1, -y / sh.h + 0.15)); }
      p.needsUpdate = true; sh.g.computeVertexNormals();
    }
  });
  return { lights: LIGHTS, rings: RINGS.map((R) => ({ x: RC.x, z: RC.z, R: R.R, L: R.L, h: R.h, t: RING_T / 2 + RING_FOOT, top: RING_T / 2, gx0: R.x0, gx1: R.x1 })), hooks: HOOK_BOXES, ral: { x: TFOCUS.x + 0.25, y: TFOCUS.y, z: TFOCUS.z, w: TFOCUS.w, h: TFOCUS.h } };
}
// 馬廄（外城廣場，第一道城門內側、裝備庫對面的城牆下）：六個馬房，馬頭朝廣場（-x）；馬本身由 horse.js 依借用狀態顯示
export const STABLE = {
  x0: -78.4, x1: -73.6, z0: 20.4, z1: 31.6, stand: { x: -79.6, z: 26 },
  slots: Array.from({ length: 6 }, (_, i) => ({ x: -75.85, z: 21.33 + i * 1.86, ry: -Math.PI / 2 })),
};

// ---------- 材質 ----------
const _aotLoader = new THREE.TextureLoader();
function aotTex(file, srgb) {
  const t = _aotLoader.load('/assets/aot/' + file); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function makeMats(q) {
  const aniso = q.high ? 8 : 4;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const hi = q.high ? 1024 : 512;
  const wallStone = aotTex('wall-ashlar.jpg', true); // Codex 生成的城牆石材（作品風格的淺灰米色方整石）
  const hallStone = TW.rubble({ size: hi, tileMeters: 5, rows: 9, base: [156, 148, 136], warm: 6, seedN: 42 });
  const hallStoneIn = TW.rubble({ size: hi, tileMeters: 4.5, rows: 9, base: [176, 164, 146], warm: 12, seedN: 43, joint: [96, 86, 72], streaks: 0.03 });
  const trim = T.limestone({ blockW: 1.2, blockH: 0.6, tileMeters: 3, seedN: 44, base: [178, 170, 156] });
  const cob = TW.cobbles({ size: hi, n: 16 });
  const oak = TW.planks({ base: [86, 58, 38], seedN: 61 }), oakDark = TW.planks({ base: [52, 36, 26], seedN: 62, n: 4 }), roofBoards = TW.planks({ base: [96, 68, 46], seedN: 63, n: 8 });
  const slate = TW.slate({}), flag = TW.flagstones({ size: hi });
  const plaster = TW.limePlaster({}), plasterW = TW.limePlaster({ base: [214, 196, 168], seedN: 112 }), plasterO = TW.limePlaster({ base: [222, 198, 150], seedN: 113 });
  // 紅色魚鱗瓦（城鎮屋頂）兩種色調、尖塔用的深灰石板瓦
  const tileR = TW.slate({ base: [172, 86, 58], seedN: 73 }), tileR2 = TW.slate({ base: [146, 70, 50], seedN: 74 }), spire = TW.slate({ base: [70, 74, 80], seedN: 75, cols: 10, rows: 14 });
  const earth = aotTex('meadow.jpg', true); // Codex 生成的牧草地
  const gBarkT = TW.bark({}); gBarkT.anisotropy = aniso;
  WATER_T = TW.water({});
  const leafT = TW.foliage({}), leafT2 = TW.foliage({ seedN: 142, base: [58, 80, 38] });
  for (const t of [wallStone, hallStone, hallStoneIn, trim, cob, oak, oakDark, roofBoards, slate, flag, plaster, plasterW, plasterO, tileR, tileR2, spire, earth]) t.anisotropy = aniso;
  const ban = TW.banner({ seedN: 91 }), banR = TW.banner({ field: '#5b1f22', seedN: 92 });
  const crestC = document.createElement('canvas'); crestC.width = crestC.height = 512;
  TW.drawCrest(crestC.getContext('2d'), 256, 236, 180, '#d9c08a', 'rgba(0,0,0,0)');
  const crest = new THREE.CanvasTexture(crestC); crest.colorSpace = THREE.SRGBColorSpace;
  const crestS = document.createElement('canvas'); crestS.width = crestS.height = 512;
  TW.drawCrest(crestS.getContext('2d'), 256, 236, 180, '#b9b0a0', 'rgba(0,0,0,0)');
  const crestStone = new THREE.CanvasTexture(crestS); crestStone.colorSpace = THREE.SRGBColorSpace;
  const lit = TW.leaded({ lit: true }), night = TW.leaded({ lit: false });
  W.addMats({
    gwStone: { mat: std({ map: wallStone, roughness: 0.95, emissive: 0xffffff, emissiveMap: wallStone, emissiveIntensity: 0.13 }), tile: 9 },
    hStone: { mat: std({ map: hallStone, roughness: 0.92 }), tile: 5 },
    hStoneIn: { mat: std({ map: hallStoneIn, roughness: 0.9 }), tile: 4.5 },
    trim: { mat: std({ map: trim, roughness: 0.85 }), tile: 3 },
    cobble: { mat: std({ map: cob, roughness: 0.85 }), tile: 3.2 },
    earth: { mat: std({ map: earth, roughness: 1, color: 0xc4cbb4 }), tile: 6 },
    oak: { mat: std({ map: oak, roughness: 0.75 }), tile: 2.4 },
    oakDark: { mat: std({ map: oakDark, roughness: 0.8 }), tile: 2 },
    timber: { mat: std({ color: 0x3a281c, roughness: 0.85 }) },
    roofWood: { mat: std({ map: roofBoards, roughness: 0.85, side: THREE.DoubleSide }), tile: 3 },
    slate: { mat: std({ map: slate, roughness: 0.6, metalness: 0.1 }), tile: 3 },
    flagstone: { mat: std({ map: flag, roughness: 0.6, envMapIntensity: 0.6 }), tile: 4 },
    limeP: { mat: std({ map: plaster, roughness: 0.95 }), tile: 4 },
    limeW: { mat: std({ map: plasterW, roughness: 0.95 }), tile: 4 },
    gateWood: { mat: std({ map: oak, roughness: 0.8, emissive: 0xffffff, emissiveMap: oak, emissiveIntensity: 0.14 }) },
    gateIron: { mat: std({ color: 0x55504a, roughness: 0.5, metalness: 0.7, emissive: 0x1a1816 }) },
    limeO: { mat: std({ map: plasterO, roughness: 0.95 }), tile: 4 },
    tileR: { mat: std({ map: tileR, roughness: 0.75 }), tile: 2.6 },
    tileR2: { mat: std({ map: tileR2, roughness: 0.75 }), tile: 2.6 },
    spire: { mat: std({ map: spire, roughness: 0.55, metalness: 0.15 }), tile: 2.2 },
    iron: { mat: std({ color: 0x2a2826, roughness: 0.55, metalness: 0.85 }) },
    ironRust: { mat: std({ color: 0x4a3426, roughness: 0.8, metalness: 0.5 }) },
    brass: { mat: std({ color: 0xa8843e, roughness: 0.4, metalness: 0.9 }) },
    tWood: { mat: std({ map: oak, roughness: 0.8, emissive: 0xffffff, emissiveMap: oak, emissiveIntensity: 0.3 }), tile: 2.4 },
    tWoodD: { mat: std({ map: oakDark, roughness: 0.8, emissive: 0xffffff, emissiveMap: oakDark, emissiveIntensity: 0.35 }), tile: 2 },
    tLeather: { mat: std({ color: 0x8a3a24, roughness: 0.7, emissive: 0x2a0c06 }) },
    gunIron: { mat: std({ color: 0x4a4d50, roughness: 0.45, metalness: 0.35, emissive: 0x0e0f10 }) },
    gunWood: { mat: std({ map: oak, color: 0xb08a6a, roughness: 0.8, emissive: 0x120a05 }), tile: 2.4 },
    wax: { mat: std({ color: 0xefe2c4, roughness: 0.6, emissive: 0x2a1a08 }) },
    straw: { mat: std({ color: 0xb49a5a, roughness: 1 }) },
    leaf: { mat: std({ map: leafT, roughness: 0.95, emissive: 0xffffff, emissiveMap: leafT, emissiveIntensity: 0.12 }), tile: 2.2 },
    leafD: { mat: std({ map: leafT2, roughness: 0.95, emissive: 0xffffff, emissiveMap: leafT2, emissiveIntensity: 0.12 }), tile: 2.2 },
    bark: { mat: std({ color: 0x4a3a2c, roughness: 1 }) },
    gBark: { mat: std({ map: gBarkT, roughness: 0.95, emissive: 0xffffff, emissiveMap: gBarkT, emissiveIntensity: 0.12 }), tile: 3.2 },
    brStone: { mat: std({ map: hallStone, roughness: 0.9, emissive: 0xffffff, emissiveMap: hallStone, emissiveIntensity: 0.14 }), tile: 4 },
    moss: { mat: std({ color: 0x3d4a26, roughness: 1, emissive: 0x0b0f06 }) },
    tankIron: { mat: std({ color: 0x5c615f, roughness: 0.4, metalness: 0.55, emissive: 0x101212 }) },
    tankBrass: { mat: std({ color: 0xa8843e, roughness: 0.35, metalness: 0.85, emissive: 0x1a1206 }) },
    tileRn: { mat: std({ map: tileR, roughness: 0.75, emissive: 0xffffff, emissiveMap: tileR, emissiveIntensity: 0.12 }), tile: 2.6 },
    field: { mat: std({ color: 0x5d5a33, roughness: 1 }) },
    fieldG: { mat: std({ color: 0x4b5a2e, roughness: 1 }) },
    canvasC: { mat: std({ color: 0xcbbd9c, roughness: 1, side: THREE.DoubleSide }) },
    ember: { mat: new THREE.MeshBasicMaterial({ color: 0xff7a26 }) },
    soot: { mat: std({ color: 0x0d0b0a, roughness: 1 }) },
    glassLit: { mat: new THREE.MeshBasicMaterial({ map: lit, color: 0xffd8a0 }) },
    glassNight: { mat: new THREE.MeshBasicMaterial({ map: night, color: 0x9aa8c8 }) },
    glassHouse: { mat: new THREE.MeshBasicMaterial({ map: lit, color: 0xffc070 }) },
    glassDarkH: { mat: std({ map: night, roughness: 0.2, metalness: 0.4, color: 0x8090b0 }) },
    bannerG: { mat: std({ map: ban, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 }) },
    bannerR: { mat: std({ map: banR, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 }) },
    crestGold: { mat: std({ map: crest, transparent: true, alphaTest: 0.4, roughness: 0.4, metalness: 0.75, color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }) },
    crestStone: { mat: std({ map: crestStone, transparent: true, alphaTest: 0.4, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }) },
    screenBlack: { mat: std({ color: 0x050505, roughness: 0.9 }) },
  });
}

// ---------- 幾何小工具 ----------
const box = (...a) => W.box(...a);
const add = (g, k) => W.add(g, k);
const P = (g, o) => W.place(g, o);
// 在 z-y 平面（固定 x）上兩點之間的方木
function beamZY(x, z0, y0, z1, y1, w, d, key) {
  const dz = z1 - z0, dy = y1 - y0, len = Math.hypot(dz, dy);
  add(P(new THREE.BoxGeometry(d, w, len), { x, y: (y0 + y1) / 2, z: (z0 + z1) / 2, rx: -Math.atan2(dy, dz) }), key);
}
// 在 x-y 平面（固定 z）上兩點之間的方木
function beamXY(z, x0, y0, x1, y1, w, d, key) {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
  add(P(new THREE.BoxGeometry(len, w, d), { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z, rz: Math.atan2(dy, dx) }), key);
}
// 在 x-y 平面（固定 z）上兩點之間的方木（給沿 x 的立面：與 beamXY 相同；給沿 z 的立面用 beamZY）
function beamFace(face, a0, y0, a1, y1, w, d, key) { if (face.axis === 'x') beamXY(face.at, a0, y0, a1, y1, w, d, key); else beamZY(face.at, a0, y0, a1, y1, w, d, key); }
// 曲線方木（弧形斜撐）
function curved(pts, r, key, seg = 10) {
  const c = new THREE.QuadraticBezierCurve3(...pts.map((p) => new THREE.Vector3(...p)));
  add(new THREE.TubeGeometry(c, seg, r, 4, false), key);
}
// 尖拱／半圓拱的路徑（u：水平座標，y：高度），回傳 THREE.Path
function archPath(u0, u1, yb, ys, pointed, Ctor = THREE.Path) {
  const p = new Ctor(), w = u1 - u0, cx = (u0 + u1) / 2;
  p.moveTo(u0, yb); p.lineTo(u1, yb); p.lineTo(u1, ys);
  if (pointed) {
    const a = Math.acos((w / 2) / w); // 60°
    p.absarc(u0, ys, w, 0, a, false); p.absarc(u1, ys, w, Math.PI - a, Math.PI, false);
  } else p.absarc(cx, ys, w / 2, 0, Math.PI, false);
  p.lineTo(u0, yb);
  return p;
}
function archTop(u0, u1, ys, pointed) { const w = u1 - u0; return pointed ? ys + w * Math.sin(Math.PI / 3) : ys + w / 2; }
// 帶開口的牆：輪廓點 outline（[u, y]...）、開口 holes（Path），厚 t
//   face.axis 'z'：牆面沿 z 展開（東西兩端的山牆），厚度往 -x，從 x = face.at 開始
//   face.axis 'x'：牆面沿 x 展開（南北側牆），厚度往 +z，從 z = face.at 開始
function holedWall(face, outline, holes, t, key) {
  const sh = new THREE.Shape(outline.map(([u, y]) => new THREE.Vector2(u, y)));
  for (const h of holes) sh.holes.push(h);
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 14 });
  const m = new THREE.Matrix4();
  if (face.axis === 'z') m.set(0, 0, -1, face.at, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1); // (u,y,e) -> (at - e, y, u)
  else m.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, face.at, 0, 0, 0, 1); // (u,y,e) -> (u, y, at + e)
  g.applyMatrix4(m); add(g, key);
  return g;
}
// 平面形狀（玻璃、旗幟）放到牆面上：face 同上，off：沿厚度方向的位置；flip：反面朝外
function shapePlane(face, path, off, flip, key) {
  const sh = new THREE.Shape(path.getPoints(24));
  const g = new THREE.ShapeGeometry(sh, 16);
  g.computeBoundingBox(); const bb = g.boundingBox, uv = g.attributes.uv, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x), (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y));
  const m = new THREE.Matrix4();
  // ShapeGeometry 朝 +z；flip 時把三角形反向、法線反過來（形狀左右對稱，貼圖不受影響）
  if (flip) {
    const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
    const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0, -1);
  }
  if (face.axis === 'z') m.set(0, 0, -1, face.at - off, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1);
  else m.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, face.at + off, 0, 0, 0, 1);
  g.applyMatrix4(m); add(g, key);
}
// 火焰（加法混合的火舌＋光暈），會閃爍
let flameTex = null;
function fire(scene, x, y, z, s = 1, glowSize = 2.4, glowOp = 0.5, color = 0xffb060) {
  flameTex ||= TW.flame();
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sp.center.set(0.5, 0.08); sp.position.set(x, y, z); sp.scale.set(0.16 * s, 0.34 * s, 1); scene.add(sp);
  const g = glowSize ? W.glow(scene, x, y + 0.12 * s, z, glowSize, color, glowOp) : null;
  FLAMES.push({ s: sp, base: [0.16 * s, 0.34 * s], ph: Math.random() * 10, k: 0.8 + Math.random() * 0.5, g, go: glowOp });
}
// 牆上的鐵火把架＋火把
function torch(scene, x, y, z, nx, nz) {
  // nx/nz：從牆面往外的方向
  box(x - 0.09 - nx * 0.02, y - 0.35, z - 0.09 - nz * 0.02, x + 0.09 - nx * 0.02, y + 0.05, z + 0.09 - nz * 0.02, 'iron'); // 牆上的鐵板
  const arm = new THREE.CylinderGeometry(0.025, 0.025, 0.46, 6); P(arm, { x: x + nx * 0.22, y: y - 0.12, z: z + nz * 0.22, rx: nz ? Math.PI / 2 : 0, rz: nx ? Math.PI / 2 : 0 }); add(arm, 'iron');
  const cup = new THREE.CylinderGeometry(0.1, 0.05, 0.16, 8, 1, true); P(cup, { x: x + nx * 0.42, y: y + 0.08, z: z + nz * 0.42 }); add(cup, 'iron');
  const stick = new THREE.CylinderGeometry(0.035, 0.03, 0.42, 6); P(stick, { x: x + nx * 0.42, y: y, z: z + nz * 0.42 }); add(stick, 'oakDark');
  fire(scene, x + nx * 0.42, y + 0.18, z + nz * 0.42, 1.25, 2.6, 0.5);
}
// 會擺動的旗幟：上緣在 (x, top, z)，ry：面向
function hangBanner(scene, x, top, z, w, h, ry, key = 'bannerG', amp = 0.05) {
  const g = new THREE.PlaneGeometry(w, h, 2, 14); g.translate(0, -h / 2, 0);
  const mesh = new THREE.Mesh(g, W.mats[key].mat); mesh.position.set(x, top, z); mesh.rotation.y = ry; scene.add(mesh);
  SHEETS.push({ g, base: g.attributes.position.array.slice(), ph: Math.random() * 6, amp, h });
  const rod = new THREE.CylinderGeometry(0.035, 0.035, w + 0.3, 8); P(rod, { x, y: top + 0.03, z, rz: Math.PI / 2, ry }); add(rod, 'iron');
  for (const s of [-1, 1]) { const k = new THREE.SphereGeometry(0.06, 8, 6); P(k, { x: x + Math.cos(ry) * s * (w / 2 + 0.15), y: top + 0.03, z: z - Math.sin(ry) * s * (w / 2 + 0.15) }); add(k, 'brass'); }
}
function barrel(x, y, z, r = 0.38, h = 0.95) {
  const g = new THREE.CylinderGeometry(r, r, h, 14, 4); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const yy = p.getY(i) / (h / 2), k = 1 + 0.12 * (1 - yy * yy); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  g.computeVertexNormals(); P(g, { x, y: y + h / 2, z }); add(g, 'oak');
  for (const f of [0.14, 0.86]) { const hoop = new THREE.TorusGeometry(r * (1 + 0.12 * (1 - (f * 2 - 1) ** 2)) + 0.008, 0.016, 4, 20); P(hoop, { x, y: y + h * f, z, rx: Math.PI / 2 }); add(hoop, 'iron'); }
  W.walls.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r, y0: y, y1: y + 1.6 });
}
function crate(x, y, z, s = 0.8, ry = 0, k = 'oak', kd = 'oakDark') {
  add(P(new THREE.BoxGeometry(s, s, s), { x, y: y + s / 2, z, ry }), k);
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(P(new THREE.BoxGeometry(0.06, s + 0.01, 0.06), { x: x + (a * Math.cos(ry) + b * Math.sin(ry)) * s / 2, y: y + s / 2, z: z + (-a * Math.sin(ry) + b * Math.cos(ry)) * s / 2, ry }), kd);
  W.walls.push({ x0: x - s * 0.6, x1: x + s * 0.6, z0: z - s * 0.6, z1: z + s * 0.6, y0: y, y1: y + Math.max(1.6, s) });
}

// 用原本的建模座標建造，再整體沿 x 平移 dx（觀影館從舊位置移到最內圈）：所有幾何、碰撞、座位、光源、場景物件都跟著移
function shifted(scene, dx, fn) {
  const W0 = W, L0 = LIGHTS.length;
  const mv = (c) => ({ ...c, x0: c.x0 + dx, x1: c.x1 + dx });
  W = {
    ...W0,
    box: (x0, y0, z0, x1, y1, z1, ...r) => W0.box(x0 + dx, y0, z0, x1 + dx, y1, z1, ...r),
    add: (g, k) => { g.translate(dx, 0, 0); return W0.add(g, k); },
    cyl: (rt, rb, h, x, ...r) => W0.cyl(rt, rb, h, x + dx, ...r),
    glow: (_sc, x, ...r) => W0.glow(scene, x + dx, ...r),
    walls: { push: (...cs) => W0.walls.push(...cs.map(mv)) },
    camBlock: { push: (...cs) => W0.camBlock.push(...cs.map(mv)) },
    floors: { push: (...cs) => W0.floors.push(...cs.map(mv)) },
    seats: { push: (...cs) => W0.seats.push(...cs.map((c) => ({ ...c, x: c.x + dx }))) },
  };
  const sc = { add: (...os) => { for (const o of os) { o.position.x += dx; scene.add(o); } } };
  try { fn(sc); } finally { W = W0; }
  for (const l of LIGHTS.slice(L0)) l.x += dx;
}
// 城內的地面（三層城牆都在上面）
function ground() {
  const D = DISTRICT;
  // 地面（往西延伸到牆外的巨木森林）；運河的位置挖空
  const X0 = FOREST.x0 - 10, Z0 = D.z0 - 30, Z1 = D.z1 + 30, cz0 = CANAL.z0 - 0.5, cz1 = CANAL.z1 + 0.5;
  box(X0, -0.3, Z0, -66, 0.05, cz0, 'earth'); box(X0, -0.3, cz1, -66, 0.05, Z1, 'earth');
  let gx = X0;
  for (const [a, b] of CANAL.segs) { box(gx, -0.3, cz0, a, 0.05, cz1, 'earth'); gx = b; }
  box(gx, -0.3, cz0, -66, 0.05, cz1, 'earth');
  // 外城牆以外（街道兩側看不到的地方）也擋住，維持原本街道的邊界
  W.solidOnly(-72, -1, D.z0 - 30, -66, 60, RC.z - RINGS[0].L);
  W.solidOnly(-72, -1, RC.z + RINGS[0].L, -66, 60, D.z1 + 30);
}
// 牆頂的固定砲：鐵鑄砲管架在木製滑動砲架上，砲架卡在兩條鐵軌上（作品裡城牆上的對巨人砲）
// (x, y, z)：砲架中心（y 為軌道頂面）；a：砲口朝向（水平角，世界方向 (cos a, sin a)）
let _cannon = null;
function cannonParts() {
  if (_cannon) return _cannon;
  const prof = [[0.001, -1.05], [0.2, -1.05], [0.26, -0.98], [0.27, -0.7], [0.25, -0.66], [0.25, -0.2], [0.21, -0.16], [0.2, 1.3], [0.23, 1.34], [0.23, 1.5], [0.13, 1.5], [0.13, 1.4], [0.001, 1.4]].map(([r, y]) => new THREE.Vector2(r, y));
  const barrel = new THREE.LatheGeometry(prof, 18); barrel.rotateZ(-Math.PI / 2); // 沿 +x
  const knob = new THREE.SphereGeometry(0.1, 10, 8); knob.translate(-1.15, 0, 0);
  const trun = new THREE.CylinderGeometry(0.07, 0.07, 0.68, 8); trun.rotateX(Math.PI / 2); trun.translate(-0.1, 0, 0);
  const bands = [-0.68, -0.18, 0.55].map((x) => { const g = new THREE.TorusGeometry(0.255, 0.025, 6, 18); g.rotateY(Math.PI / 2); g.translate(x, 0, 0); return g; });
  _cannon = { iron: mergeGeometries([barrel, knob, trun, ...bands].map((g) => g.index ? g.toNonIndexed() : g)) };
  return _cannon;
}
function cannon(x, y, z, a) {
  const ry = -a, c = Math.cos(a), s = Math.sin(a), o = (u, v = 0) => ({ x: x + c * u - s * v, z: z + s * u + c * v });
  // 砲架：兩片側板＋底座＋前後橫檔
  for (const v of [-0.32, 0.32]) { const g = new THREE.BoxGeometry(1.9, 0.62, 0.12); const q = o(-0.15, v); P(g, { x: q.x, y: y + 0.52, z: q.z, ry }); add(g, 'gunWood'); }
  { const g = new THREE.BoxGeometry(2.2, 0.16, 1.35); const q = o(-0.15); P(g, { x: q.x, y: y + 0.1, z: q.z, ry }); add(g, 'gunWood'); }
  for (const u of [-0.95, 0.65]) { const g = new THREE.BoxGeometry(0.14, 0.2, 0.76); const q = o(u); P(g, { x: q.x, y: y + 0.3, z: q.z, ry }); add(g, 'gunWood'); }
  // 卡在軌道上的鐵輪
  for (const u of [-0.6, 0.6]) for (const v of [-0.6, 0.6]) { const g = new THREE.CylinderGeometry(0.15, 0.15, 0.08, 12); g.rotateX(Math.PI / 2); const q = o(u, v); P(g, { x: q.x, y: y + 0.12, z: q.z, ry }); add(g, 'gunIron'); }
  // 砲管（稍微抬頭，砲口越過外側矮牆）
  const g = cannonParts().iron.clone(); const q = o(0.35);
  P(g, { x: q.x, y: y + 1.12, z: q.z, ry, rz: 0.05 }); add(g, 'gunIron');
  // 旁邊的砲彈堆
  const qb = o(-0.6, 1.05);
  for (const [du, dv, dy] of [[-0.14, -0.14, 0], [0.14, -0.14, 0], [-0.14, 0.14, 0], [0.14, 0.14, 0], [0, 0, 0.2]]) { const b = new THREE.SphereGeometry(0.13, 10, 8); P(b, { x: qb.x + c * du - s * dv, y: y + 0.13 + dy, z: qb.z + s * du + c * dv }); add(b, 'gunIron'); }
}
// 圓弧城牆：城門那段直牆以外的整圈，用很多段直牆拼成；外側每三段一座扶壁，頂端雙側女兒牆＋雉堞
function ringWall(scene, Rg) {
  const { R, L, h } = Rg, t = RING_T / 2, C = RC;
  const th0 = Math.atan2(L, Math.sqrt(R * R - L * L));
  const span = 2 * Math.PI - 2 * th0, N = Math.ceil(span * R / 7.5), d = span / N, half = Math.sin(d / 2), cd = Math.cos(d / 2);
  // 在角度 a、半徑 r0..r1、高度 y0..y1 放一段（沿切線長度 len，可再沿切線偏移 u）
  const seg = (a, r0, r1, y0, y1, key, len = null, u = 0) => {
    const ca = Math.cos(a), sa = Math.sin(a), rm = (r0 + r1) / 2 * cd;
    const g = new THREE.BoxGeometry(len ?? 2 * r1 * half + 0.06, y1 - y0, r1 - r0);
    P(g, { x: C.x + rm * ca - sa * u, y: (y0 + y1) / 2, z: C.z + rm * sa + ca * u, ry: -(a + Math.PI / 2) }); add(g, key);
  };
  for (let i = 0; i < N; i++) {
    const a = th0 + (i + 0.5) * d;
    seg(a, R - t, R + t, 0, h, 'gwStone');
    // 往外收分的牆腳（三層退台）＋石帶
    for (let k = 0; k < 3; k++) {
      const dd = (3 - k) * 0.45, y1 = 1.4 + k * 1.4, y0 = y1 - 1.4;
      seg(a, R + t, R + t + dd, y0, y1, 'gwStone'); seg(a, R - t - dd, R - t, y0, y1, 'gwStone');
      seg(a, R + t + dd - 0.02, R + t + dd + 0.1, y1 - 0.25, y1 + 0.03, 'trim'); seg(a, R - t - dd - 0.1, R - t - dd + 0.02, y1 - 0.25, y1 + 0.03, 'trim');
    }
    for (const y of [14, 27]) if (y < h - 3) { seg(a, R + t, R + t + 0.35, y, y + 0.55, 'trim'); seg(a, R - t - 0.35, R - t, y, y + 0.55, 'trim'); }
    // 頂端（作品裡的城牆：平頂、沒有雉堞）：外側一道齊胸的實心矮牆＋壓頂石，內側只有一條壓頂石帶
    seg(a, R + t - 0.55, R + t + 0.15, h, h + 1.15, 'gwStone'); seg(a, R + t - 0.65, R + t + 0.25, h + 1.15, h + 1.35, 'trim');
    seg(a, R - t - 0.1, R - t + 0.35, h - 0.05, h + 0.22, 'trim');
    // 牆頂步道（石板）與外側的砲車軌道（兩條鐵軌）
    seg(a, R - t + 0.35, R + t - 0.55, h, h + 0.06, 'trim');
    for (const rr of [R + t - 1.15, R + t - 2.35]) seg(a, rr - 0.07, rr + 0.07, h + 0.06, h + 0.16, 'iron');
    if (i % 3 === 0) cannon(C.x + (R + t - 1.75) * Math.cos(a), h + 0.16, C.z + (R + t - 1.75) * Math.sin(a), a);
    // 外側扶壁（三層收分）
    if (i % 3 === 1) for (let k = 0; k < 3; k++) {
      const y1 = Math.min(h - 6, 12 + k * 9), dd = 2.2 - k * 0.6, y0 = k === 0 ? 0 : Math.min(h - 6, 12 + (k - 1) * 9);
      if (y1 <= y0) continue;
      seg(a, R + t, R + t + dd, y0, y1, 'gwStone', 2.6);
      seg(a, R + t, R + t + dd + 0.05, y1, y1 + 0.35, 'trim', 2.7);
    }
    // 內側牆面的火把（只有火光精靈，不加真的光源）
    if (i % 4 === 2) {
      const ca = Math.cos(a), sa = Math.sin(a), r = R - t - 0.42;
      const g = new THREE.BoxGeometry(0.18, 0.4, 0.18); P(g, { x: C.x + (R - t - 0.05) * ca, y: 4.2, z: C.z + (R - t - 0.05) * sa }); add(g, 'iron');
      fire(scene, C.x + r * ca, 4.55, C.z + r * sa, 1.25, 2.8, 0.55);
    }
  }
}
// 觀影館前方的石圍牆（原本在廣場上，跟著觀影館一起移）
function theaterYard(scene) {
  box(-101, 0, -12, -99.4, 3.2, -1.4, 'hStone', true); box(-101, 0, 31.4, -99.4, 3.2, 42, 'hStone', true);
  box(-101.15, 3.2, -12, -99.25, 3.45, -1.4, 'trim'); box(-101.15, 3.2, 31.4, -99.25, 3.45, 42, 'trim');
}
// 街燈（鐵柱＋燈籠）
function lantern(scene, x, z) {
  W.cyl(0.07, 0.1, 3.8, x, 0.15, z, 'iron', 8); W.cyl(0.18, 0.22, 0.3, x, 0.15, z, 'iron', 8);
  box(x - 0.2, 3.95, z - 0.2, x + 0.2, 4.5, z + 0.2, 'glassHouse');
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(x + a * 0.2 - 0.02, 3.95, z + b * 0.2 - 0.02, x + a * 0.2 + 0.02, 4.5, z + b * 0.2 + 0.02, 'iron');
  const cap = new THREE.ConeGeometry(0.34, 0.36, 4); P(cap, { x, y: 4.68, z, ry: Math.PI / 4 }); add(cap, 'iron');
  W.glow(scene, x, 4.22, z, 3, 0xffc070, 0.6);
  W.walls.push({ x0: x - 0.22, x1: x + 0.22, z0: z - 0.22, z1: z + 0.22, y0: 0, y1: 5 });
}
// 石板主路（城門到城門）＋兩側卵石
function road(x0, x1, cob = true) {
  if (cob) { box(x0, -0.2, -8, x1, 0.15, 38, 'cobble'); W.floors.push({ x0, x1, z0: -8, z1: 38, y: 0.15 }); }
  box(x0, 0.15, 13.2, x1, 0.17, 16.8, 'flagstone'); W.floors.push({ x0, x1, z0: 13.2, z1: 16.8, y: 0.17 });
}
// 中城（第二道與第三道城牆之間）：兩排民居、街燈、市集攤子
function midTown(scene) {
  road(-130, -109);
  const north = [[-114, -121.5, 12.8, 8], [-121.5, -128.5, 14.2, 9]];
  const south = [[-114, -120.8, 14.6, 10], [-120.8, -128.5, 12.0, 11]];
  for (const [x0, x1, hh, i] of north) house(scene, x1, x0, -4, 1, hh, i);
  for (const [x0, x1, hh, i] of south) house(scene, x1, x0, 34, -1, hh, i);
  for (const [x, z] of [[-114, 9.4], [-114, 20.6], [-125, 9.4], [-125, 20.6]]) lantern(scene, x, z);
  LIGHTS.push({ x: -119.5, y: 4.4, z: 9.4, d: 22, off: [0xffb46a, 40], on: [0xffb46a, 40], flick: 0.2 });
  LIGHTS.push({ x: -119.5, y: 4.4, z: 20.6, d: 22, off: [0xffb46a, 40], on: [0xffb46a, 40], flick: 0.2 });
  stall(scene, -118, 2.2, 1); stall(scene, -123.5, 27.8, -1);
  barrel(-112.6, 0.15, 3.2); barrel(-113.4, 0.15, 2.4, 0.34, 0.85); crate(-128, 0.15, 27.2, 0.9, 0.4);
}
// 市集攤子：木架＋斜帆布頂＋貨物；dir：+1 朝 +z
function stall(scene, x, z, dir) {
  const w = 3.6, dpt = 1.8, zb = z - dir * dpt;
  for (const [a, b] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { const zz = b ? zb : z; W.cyl(0.06, 0.07, b ? 2.9 : 2.3, x + a * w / 2, 0.15, zz, 'oakDark', 6); }
  box(x - w / 2, 0.85, Math.min(z, zb), x + w / 2, 0.95, Math.max(z, zb), 'oak');
  box(x - w / 2, 0.15, Math.min(z, zb) + 0.1, x + w / 2, 0.85, Math.min(z, zb) + 0.18, 'oakDark');
  const cv = new THREE.BoxGeometry(w + 0.4, 0.04, dpt + 0.6); P(cv, { x, y: 2.75, z: (z + zb) / 2, rx: dir * 0.32 }); add(cv, 'canvasC');
  for (let k = 0; k < 4; k++) crate(x - w / 2 + 0.55 + k * 0.85, 0.95, (z + zb) / 2, 0.45, k * 0.3);
  W.walls.push({ x0: x - w / 2 - 0.1, x1: x + w / 2 + 0.1, z0: Math.min(z, zb), z1: Math.max(z, zb), y0: 0, y1: 2 });
}
// 內城廣場（第三道城牆內、觀影館門前）
function innerYard(scene) {
  road(-160.2, -140);
  for (const [x, z] of [[-145, 9.4], [-145, 20.6], [-154, 9.4], [-154, 20.6]]) lantern(scene, x, z);
  LIGHTS.push({ x: -149.5, y: 4.4, z: 15, d: 24, off: [0xffb46a, 44], on: [0xffb46a, 44], flick: 0.2 });
  // 旗桿（觀影館兩側）
  for (const z of [6.4, 23.6]) {
    const x = -157.6;
    W.cyl(0.08, 0.12, 9, x, 0.15, z, 'oakDark', 8);
    W.cyl(0.25, 0.32, 0.5, x, 0.15, z, 'hStone', 10);
    const k = new THREE.SphereGeometry(0.14, 10, 8); P(k, { x, y: 9.25, z }); add(k, 'brass');
    hangBanner(scene, x, 8.6, z + (z < 15 ? -0.95 : 0.95), 1.6, 4.6, 0, 'bannerG', 0.09);
    W.walls.push({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3, y0: 0, y1: 3 });
  }
}

// ---------- 九大巨人紀念石像（titans.js）：鑲在內城牆內側，背面嵌進牆裡、面向觀影館；超大型在正西，頭肩越過城牆 ----------
function titanStatues(scene, q) {
  for (const e of TITANS) {
    const { x, z, ry } = titanPose(e, RC), { w, z0, z1, ht } = plinthSize(e);
    const d = z1 - z0, zc = (z0 + z1) / 2, fd = frontDepth(e);
    const c = Math.cos(ry), sn = Math.sin(ry);
    const L2W = (lx, lz) => [x + lx * c + lz * sn, z - lx * sn + lz * c]; // 本地 → 世界（本地 +z 朝圓心；z = 0 是人物背板、貼著牆腳）
    const blk = (bw, bd, y0, y1, key, lz = zc) => { const g = new THREE.BoxGeometry(bw, y1 - y0, bd); const [wx, wz] = L2W(0, lz); P(g, { x: wx, y: (y0 + y1) / 2, z: wz, ry }); add(g, key); };
    // 石台（背面頂進牆腳）：底階 → 台身 → 石帶 → 頂板，各層只往前、左右加寬
    blk(w + 1.4, d + 0.7, 0, 0.32, 'gwStone', zc + 0.35);
    blk(w + 0.7, d + 0.35, 0.32, 0.6, 'gwStone', zc + 0.175);
    blk(w + 0.74, d + 0.37, 0.56, 0.64, 'trim', zc + 0.185);
    blk(w, d, 0.6, ht - 0.3, 'hStone');
    blk(w + 0.36, d + 0.18, ht - 0.34, ht - 0.22, 'trim', zc + 0.09);
    blk(w + 0.24, d + 0.12, ht - 0.22, ht, 'gwStone', zc + 0.06);
    // 名牌（正面）
    const pl = plaqueMesh(e); const [px, pz] = L2W(0, z1 + 0.02);
    pl.position.set(px, 0.6 + (ht - 0.9) / 2 + (e.big ? 0.1 : 0), pz); pl.rotation.y = ry; if (!e.big) pl.scale.setScalar(Math.min(1, (ht - 0.95) / 1.12)); scene.add(pl);
    // 正面兩側的火盆（石柱＋鐵盆＋火）
    for (const s of [-1, 1]) {
      const [bx, bz] = L2W(s * (w / 2 + 1.3), z1 + 0.6);
      W.cyl(0.32, 0.4, 1.15, bx, 0, bz, 'hStone', 10);
      const bowl = new THREE.CylinderGeometry(0.5, 0.26, 0.34, 12, 1, true); P(bowl, { x: bx, y: 1.32, z: bz }); add(bowl, 'iron');
      fire(scene, bx, 1.32, bz, 3.2, 3.6, 0.55);
      W.walls.push({ x0: bx - 0.45, x1: bx + 0.45, z0: bz - 0.45, z1: bz + 0.45, y0: 0, y1: 1.6 });
    }
    const [lx, lz] = L2W(0, z1 + 3.5);
    LIGHTS.push({ x: lx, y: e.big ? 5 : 3.2, z: lz, d: e.big ? 34 : 20, off: [0xffb46a, e.big ? 90 : 46], on: [0xffb46a, e.big ? 90 : 46], flick: 0.25 });
    // 碰撞：石台用小格子拼（旋轉後的長方形，不用一個大外框，避免隱形牆）；人物本體給勾錨與飛行用
    const D = d + 0.7, cell = 1.0, nx = Math.ceil((w + 1.4) / cell), nz = Math.ceil(D / cell);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const ux = -(w + 1.4) / 2 + (i + 0.5) * ((w + 1.4) / nx), uz = z0 + (j + 0.5) * (D / nz);
      const inner = Math.abs(ux) < w / 2 && uz < z1;
      const [cx, cz] = L2W(ux, uz), hw = 0.5 * (Math.abs(c) + Math.abs(sn)) * ((w + 1.4) / nx) * 0.92;
      const b = { x0: cx - hw, x1: cx + hw, z0: cz - hw, z1: cz + hw, y0: 0, y1: inner ? ht : 0.6 };
      W.walls.push(b); HOOK_BOXES.push(b);
    }
    const fw = e.h * e.aspect * 0.32;
    for (const [u0, u1] of [[-fw, 0], [0, fw]]) {
      const pts = [[u0, 0.1], [u1, 0.1], [u0, fd * 0.85], [u1, fd * 0.85]].map(([a, b]) => L2W(a, b));
      const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
      const b = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y0: ht, y1: ht + e.h * (e.big ? 0.93 : 0.88) };
      W.walls.push(b); HOOK_BOXES.push(b);
    }
    // 人物（非同步載入）
    const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = ry; scene.add(grp);
    loadTitanFigure(e, grp, ht - 0.02, { high: q.high });
  }
}
// 觀影館：屋身與兩坡屋頂（沿 z 方向往中央升高）的勾錨方塊
function theaterHooks() {
  const T_ = THEATER, half = (T_.z1 - T_.z0) / 2;
  HOOK_BOXES.push({ x0: T_.x0, x1: T_.x1, z0: T_.z0, z1: T_.z1, y0: 0, y1: T_.eave });
  for (let k = 1; k <= 5; k++) { const d = half * k / 6; HOOK_BOXES.push({ x0: T_.x0, x1: T_.x1, z0: T_.z0 + d, z1: T_.z1 - d, y0: T_.eave, y1: T_.eave + (T_.ridge - T_.eave) * k / 6 }); }
}
// 裝備庫：靠在城牆內側的木造棚架，六組裝備掛在木板牆上（裝備本身由 odm.js 依借用狀態顯示）
function armory(scene) {
  const A = ARMORY, xw = -73.4, z0 = 2.7, z1 = 9.5, xf = -76.0, SP = 1.1;
  // 背板：直向木板＋上下橫檔＋分隔立柱
  box(xw - 0.14, 0.15, z0 + 0.1, xw, 3.45, z1 - 0.1, 'oak');
  for (const y of [0.4, 1.35, 3.2]) box(xw - 0.22, y, z0 + 0.1, xw - 0.14, y + 0.16, z1 - 0.1, 'oakDark');
  for (let i = 0; i <= 6; i++) { const z = A.slots[0].z - SP / 2 + i * SP; box(xw - 0.24, 0.15, z - 0.06, xw - 0.14, 3.45, z + 0.06, 'oakDark'); }
  // 掛鉤橫桿（鐵）與每格的鐵鉤、黃銅編號牌
  box(xw - 0.3, 2.5, z0 + 0.2, xw - 0.22, 2.58, z1 - 0.2, 'iron');
  A.slots.forEach((sl, i) => {
    const pg = new THREE.CylinderGeometry(0.025, 0.025, 0.34, 6); P(pg, { x: xw - 0.39, y: 2.6, z: sl.z, rz: Math.PI / 2 }); add(pg, 'iron');
    const tp = new THREE.CylinderGeometry(0.025, 0.025, 0.12, 6); P(tp, { x: xw - 0.55, y: 2.65, z: sl.z }); add(tp, 'iron');
    box(xw - 0.2, 0.95, sl.z - 0.16, xw - 0.18, 1.18, sl.z + 0.16, 'brass');
    for (let k = 0; k <= i % 3; k++) { const dz = (k - (i % 3) / 2) * 0.06; box(xw - 0.215, 0.99, sl.z + dz - 0.012, xw - 0.205, 1.14, sl.z + dz + 0.012, 'soot'); }
  });
  // 下層：備用瓦斯罐的木架（橫放三排）
  box(xw - 0.75, 0.62, z0 + 0.15, xw - 0.14, 0.7, z1 - 0.15, 'oak');
  for (let j = 0; j < 9; j++) for (let r = 0; r < 2; r++) {
    const z = z0 + 0.6 + j * 0.74, x = xw - 0.3 - r * 0.24;
    const c = new THREE.CylinderGeometry(0.1, 0.1, 0.55, 12); P(c, { x, y: 0.81, z, rz: Math.PI / 2 }); add(c, 'iron');
    const cap = new THREE.CylinderGeometry(0.06, 0.08, 0.05, 10); P(cap, { x: x - 0.3, y: 0.81, z, rz: Math.PI / 2 }); add(cap, 'brass');
  }
  // 前方兩根立柱＋橫樑＋斜屋頂（靠牆那端較高）
  for (const z of [z0 - 0.25, z1 + 0.25]) { box(xf - 0.12, 0.15, z - 0.12, xf + 0.12, 4.1, z + 0.12, 'oakDark'); box(xf - 0.2, 0.15, z - 0.2, xf + 0.2, 0.45, z + 0.2, 'hStone'); W.walls.push({ x0: xf - 0.2, x1: xf + 0.2, z0: z - 0.2, z1: z + 0.2, y0: 0, y1: 3.5 }); }
  box(xf - 0.16, 3.92, z0 - 0.45, xf + 0.16, 4.18, z1 + 0.45, 'oakDark');
  const run = -72 - (xf - 0.5), fall = 1.0, ang = Math.atan2(fall, run), len = Math.hypot(run, fall);
  const rf = new THREE.BoxGeometry(len + 0.1, 0.14, z1 - z0 + 1.3); P(rf, { x: (-72 + xf - 0.5) / 2, y: 4.25 + fall / 2 + 0.05, z: (z0 + z1) / 2, rz: -ang }); add(rf, 'roofWood');
  for (let z = z0 - 0.3; z <= z1 + 0.31; z += 1.35) { const b = new THREE.BoxGeometry(len, 0.12, 0.1); P(b, { x: (-72 + xf - 0.5) / 2, y: 4.12 + fall / 2, z, rz: -ang }); add(b, 'oakDark'); }
  // 招牌：立體機動裝置／ZEUGHAUS（面向廣場）
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.78), new THREE.MeshStandardMaterial({ map: T.textTexture([{ t: '立體機動裝置', font: '700 150px "Noto Serif TC", "PMingLiU", serif' }], { w: 1536, h: 330, font: '700 150px "Noto Serif TC", serif', color: '#ecd9a6', letter: 26, bg: '#3a2617', border: '#b8954a', fit: 1380 }), roughness: 0.85 }));
  sign.position.set(xw - 0.26, 3.72, (z0 + z1) / 2); sign.rotation.y = -Math.PI / 2; scene.add(sign);
  box(xw - 0.24, 3.3, (z0 + z1) / 2 - 1.9, xw - 0.18, 4.14, (z0 + z1) / 2 + 1.9, 'oakDark');
  // 吊燈籠
  const lx = xf + 0.35, lz = (z0 + z1) / 2;
  box(lx - 0.02, 3.4, lz - 0.02, lx + 0.02, 3.92, lz + 0.02, 'iron');
  box(lx - 0.17, 2.95, lz - 0.17, lx + 0.17, 3.4, lz + 0.17, 'glassHouse');
  W.glow(scene, lx, 3.18, lz, 2.6, 0xffc070, 0.6);
  LIGHTS.push({ x: lx, y: 3.1, z: lz, d: 16, off: [0xffb46a, 30], on: [0xffb46a, 30], flick: 0.2 });
  // 旁邊的木桶與木箱
  barrel(-74.8, 0.15, 1.5); crate(-75.6, 0.15, 1.2, 0.8, 0.2);
  // 碰撞：棚架本體
  W.walls.push({ x0: -74.2, x1: -72, z0: z0, z1: z1, y0: 0, y1: 3.5 });
}

// 馬廄：靠城牆的木造棚，六個馬房（矮隔板、飼料槽、草架），前方拴馬欄杆；招牌「馬廄」
function stable(scene) {
  const S = STABLE, xw = -73.4, xf = S.x0, z0 = S.z0, z1 = S.z1, SP = 1.86;
  // 背板（木板牆）＋橫檔
  box(xw - 0.14, 0.15, z0, xw, 3.6, z1, 'oak');
  for (const y of [0.5, 1.6, 3.3]) box(xw - 0.22, y, z0, xw - 0.14, y + 0.16, z1, 'oakDark');
  // 地面：鋪稻草的木地板
  box(xf + 0.3, 0.05, z0, xw - 0.14, 0.12, z1, 'oakDark');
  for (let i = 0; i < 26; i++) { const z = z0 + 0.3 + ((i * 7.3) % 10.6), x = xw - 0.5 - ((i * 3.1) % 3.2); const st = new THREE.BoxGeometry(0.9, 0.04, 0.5); P(st, { x, y: 0.14, z, ry: i * 0.9 }); add(st, 'straw'); }
  // 隔板（矮木板＋立柱）、每格後方的飼料槽與草架
  for (let i = 0; i <= 6; i++) {
    const z = z0 + i * SP;
    box(xw - 3.4, 0.12, z - 0.05, xw - 0.14, 1.3, z + 0.05, 'oak');
    box(xw - 3.5, 0.12, z - 0.09, xw - 3.32, 2.2, z + 0.09, 'oakDark');
    box(xw - 3.45, 1.24, z - 0.08, xw - 0.14, 1.36, z + 0.08, 'oakDark');
    W.walls.push({ x0: xw - 3.5, x1: xw, z0: z - 0.1, z1: z + 0.1, y0: 0, y1: 1.3 });
  }
  S.slots.forEach((sl, i) => {
    box(xw - 0.75, 0.75, sl.z - 0.55, xw - 0.14, 1.05, sl.z + 0.55, 'oakDark'); // 飼料槽
    box(xw - 0.7, 0.95, sl.z - 0.5, xw - 0.2, 1.02, sl.z + 0.5, 'straw');
    for (let k = 0; k < 6; k++) box(xw - 0.56, 1.7, sl.z - 0.5 + k * 0.2, xw - 0.52, 2.35, sl.z - 0.48 + k * 0.2, 'iron'); // 草架鐵條
    box(xw - 0.5, 1.72, sl.z - 0.42, xw - 0.2, 2.2, sl.z + 0.42, 'straw'); // 草架裡的乾草
    // 黃銅編號牌
    box(xw - 0.22, 2.55, sl.z - 0.15, xw - 0.2, 2.75, sl.z + 0.15, 'brass');
  });
  // 前方立柱＋橫樑＋斜屋頂（靠牆那端較高）
  for (const z of [z0 - 0.2, (z0 + z1) / 2, z1 + 0.2]) { box(xf - 0.12, 0.12, z - 0.12, xf + 0.12, 4.1, z + 0.12, 'oakDark'); box(xf - 0.2, 0.05, z - 0.2, xf + 0.2, 0.4, z + 0.2, 'hStone'); W.walls.push({ x0: xf - 0.2, x1: xf + 0.2, z0: z - 0.2, z1: z + 0.2, y0: 0, y1: 3.5 }); }
  box(xf - 0.16, 3.92, z0 - 0.45, xf + 0.16, 4.18, z1 + 0.45, 'oakDark');
  const run = -72 - (xf - 0.5), fall = 1.0, ang = Math.atan2(fall, run), len = Math.hypot(run, fall);
  const rf = new THREE.BoxGeometry(len + 0.1, 0.14, z1 - z0 + 1.3); P(rf, { x: (-72 + xf - 0.5) / 2, y: 4.25 + fall / 2 + 0.05, z: (z0 + z1) / 2, rz: -ang }); add(rf, 'roofWood');
  for (let z = z0 - 0.3; z <= z1 + 0.31; z += 1.4) { const b = new THREE.BoxGeometry(len, 0.12, 0.1); P(b, { x: (-72 + xf - 0.5) / 2, y: 4.12 + fall / 2, z, rz: -ang }); add(b, 'oakDark'); }
  HOOK_BOXES.push({ x0: xf - 0.5, x1: -72, z0: z0 - 0.65, z1: z1 + 0.65, y0: 3.9, y1: 4.9 });
  // 前方的拴馬欄杆（兩段，中間留出入口）
  for (const [za, zb] of [[z0 + 0.2, (z0 + z1) / 2 - 1.4], [(z0 + z1) / 2 + 1.4, z1 - 0.2]]) {
    box(xf - 0.95, 0.95, za, xf - 0.85, 1.05, zb, 'oak');
    for (const z of [za, zb]) box(xf - 0.96, 0.05, z - 0.06, xf - 0.84, 1.08, z + 0.06, 'oakDark');
  }
  // 招牌：馬廄（面向廣場）
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.78), new THREE.MeshStandardMaterial({ map: T.textTexture([{ t: '馬　廄', font: '700 150px "Noto Serif TC", "PMingLiU", serif' }], { w: 1100, h: 330, font: '700 150px "Noto Serif TC", serif', color: '#ecd9a6', letter: 26, bg: '#3a2617', border: '#b8954a', fit: 960 }), roughness: 0.85 }));
  sign.position.set(xf - 0.2, 3.5, (z0 + z1) / 2); sign.rotation.y = -Math.PI / 2; scene.add(sign);
  // 吊燈籠
  for (const lz of [z0 + 2.8, z1 - 2.8]) {
    const lx = xf + 0.35;
    box(lx - 0.02, 3.4, lz - 0.02, lx + 0.02, 3.92, lz + 0.02, 'iron');
    box(lx - 0.17, 2.95, lz - 0.17, lx + 0.17, 3.4, lz + 0.17, 'glassHouse');
    W.glow(scene, lx, 3.18, lz, 2.6, 0xffc070, 0.6);
  }
  LIGHTS.push({ x: xf + 0.4, y: 3.1, z: (z0 + z1) / 2, d: 18, off: [0xffb46a, 34], on: [0xffb46a, 34], flick: 0.2 });
  // 水桶、乾草捆
  W.cyl(0.28, 0.24, 0.42, xf - 0.5, 0.05, z0 - 0.7, 'oak', 12);
  for (const [x, z] of [[xf - 0.4, z1 + 0.9], [xf - 1.4, z1 + 1.0]]) { box(x - 0.45, 0.05, z - 0.3, x + 0.45, 0.6, z + 0.3, 'straw'); W.walls.push({ x0: x - 0.45, x1: x + 0.45, z0: z - 0.3, z1: z + 0.3, y0: 0, y1: 0.6 }); }
  // 碰撞：靠牆的飼料槽一帶
  W.walls.push({ x0: xw - 0.8, x1: -72, z0, z1, y0: 0, y1: 3.5 });
}

// 牆中巨人：外城牆內側（訓練場後方）石塊崩落的大洞裡露出的超大型巨人臉（Codex 圖烘焙成位移浮雕，外圈漸隱融進牆面）
function wallTitanFace(scene) {
  const R = RINGS[0].R - RING_T / 2 - 0.35, a = -1.3, S = 22, y = 22;
  const geo = new THREE.PlaneGeometry(S, S, 160, 160);
  const mat = new THREE.MeshStandardMaterial({
    map: aotTex('titan-face.jpg', true), normalMap: aotTex('titan-face-normal.jpg', false), normalScale: new THREE.Vector2(1.2, 1.2),
    displacementMap: aotTex('titan-face-height.png', false), displacementScale: 5.5, displacementBias: -2.75,
    alphaMap: aotTex('titan-face-alpha.png', false), transparent: true, depthWrite: true, roughness: 0.9,
    emissive: 0xffffff, emissiveMap: aotTex('titan-face.jpg', true), emissiveIntensity: 0.14,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(RC.x + Math.cos(a) * R, y, RC.z + Math.sin(a) * R);
  m.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
  scene.add(m);
}

// 訓練場（外城東南的草地）：木造巨人標靶——木板拼成的 7–9 m 巨人身形，後頸綁著皮革靶墊，架在有輪子的木台上；前方一排木樁與攀爬架
export const TRAINING = { x: -154.5, z: -69.8 };
function trainingGround(scene) {
  const { x: X, z: Z } = TRAINING;
  // 場地：壓實的泥土地＋木柵欄外框
  box(X - 14, 0.05, Z - 9, X + 14, 0.08, Z + 9, 'cobble');
  for (const [za, zb, xa, xb] of [[Z - 9.2, Z - 9, X - 14, X + 14], [Z + 9, Z + 9.2, X - 14, X - 3], [Z + 9, Z + 9.2, X + 3, X + 14]]) {
    box(xa, 0.55, za, xb, 0.65, zb, 'oakDark'); box(xa, 0.95, za, xb, 1.05, zb, 'oakDark');
    for (let x = xa; x <= xb + 0.01; x += 2.2) box(x - 0.06, 0.05, za - 0.03, x + 0.06, 1.2, zb + 0.03, 'oak');
    W.walls.push({ x0: xa, x1: xb, z0: za - 0.1, z1: zb + 0.1, y0: 0, y1: 1.2 });
  }
  // 三具木造巨人標靶（面向北方 +z，背後的靶墊朝 -z）
  [[X - 8.5, Z - 2, 7.2, 0.15], [X, Z - 3.5, 9, -0.05], [X + 8.5, Z - 1.5, 7.8, -0.2]].forEach(([x, z, H, ry], i) => {
    const c = Math.cos(ry), sn = Math.sin(ry), pt = (u, v) => ({ x: x + c * u + sn * v, z: z - sn * u + c * v });
    const at = (u, y, v, g, key, rx = 0, rz = 0) => { const q = pt(u, v); P(g, { x: q.x, y, z: q.z, ry, rx, rz }); add(g, key); };
    // 有輪子的木台
    at(0, 0.45, 0, new THREE.BoxGeometry(3.4, 0.3, 2.2), 'tWoodD');
    for (const u of [-1.3, 1.3]) for (const v of [-1.0, 1.0]) { const w = new THREE.CylinderGeometry(0.42, 0.42, 0.16, 14); w.rotateZ(Math.PI / 2); at(u, 0.42, v * 1.1, w, 'tWood'); }
    // 腿（兩根方木）、身體（直向木板）、胸前橫板
    const hip = H * 0.36, sh = H * 0.74;
    for (const u of [-0.55, 0.55]) at(u, 0.6 + hip / 2, 0, new THREE.BoxGeometry(0.42, hip, 0.42), 'tWood');
    for (let k = -3; k <= 3; k++) at(k * 0.34, hip + (sh - hip) / 2 + 0.6, 0, new THREE.BoxGeometry(0.32, sh - hip, 0.36), k % 2 ? 'tWood' : 'tWoodD');
    for (const y of [hip + 1.2, sh - 0.5]) at(0, y, 0.24, new THREE.BoxGeometry(2.5, 0.22, 0.1), 'tWoodD');
    // 肩膀橫樑與下垂的手臂
    at(0, sh + 0.45, 0, new THREE.BoxGeometry(3.4, 0.4, 0.45), 'tWoodD');
    for (const u of [-1.55, 1.55]) at(u * (1 + i * 0.03), sh - H * 0.18 + 0.4, 0, new THREE.BoxGeometry(0.36, H * 0.36, 0.36), 'tWood', 0, u > 0 ? 0.12 : -0.12);
    // 頭（木箱頭＋眉骨橫板）
    const hy = sh + 0.65 + H * 0.09;
    at(0, hy, 0, new THREE.BoxGeometry(H * 0.15, H * 0.18, H * 0.15), 'tWood');
    at(0, hy + H * 0.02, H * 0.08, new THREE.BoxGeometry(H * 0.16, 0.12, 0.08), 'tWoodD');
    // 後頸的皮革靶墊（劈砍目標）：紅褐色皮革＋兩條綁帶
    at(0, sh + 0.55, -0.32, new THREE.BoxGeometry(0.95, 0.75, 0.18), 'tLeather');
    for (const y of [sh + 0.32, sh + 0.78]) at(0, y, -0.2, new THREE.BoxGeometry(1.05, 0.07, 0.42), 'iron');
    // 碰撞＋勾錨目標
    const q = pt(0, 0);
    W.walls.push({ x0: q.x - 1.8, x1: q.x + 1.8, z0: q.z - 1.2, z1: q.z + 1.2, y0: 0, y1: H });
    HOOK_BOXES.push({ x0: q.x - 1.7, x1: q.x + 1.7, z0: q.z - 0.4, z1: q.z + 0.4, y0: 0.6, y1: hy + H * 0.09 });
  });
  // 前方的木樁（腳力訓練）與吊索架（平衡訓練用的木架）
  for (let k = 0; k < 7; k++) W.cyl(0.18, 0.2, 0.5 + (k % 3) * 0.25, X - 11 + k * 1.3, 0.05, Z + 5 + (k % 2) * 0.8, 'tWood', 8);
  {
    const x = X + 10.5, z = Z + 5;
    for (const dx of [-1.2, 1.2]) { const g = new THREE.BoxGeometry(0.18, 3.6, 0.18); P(g, { x: x + dx, y: 1.85, z, rz: dx > 0 ? 0.12 : -0.12 }); add(g, 'tWoodD'); }
    box(x - 1.5, 3.55, z - 0.1, x + 1.5, 3.75, z + 0.1, 'tWoodD');
    for (const dx of [-0.25, 0.25]) box(x + dx - 0.01, 1.4, z - 0.01, x + dx + 0.01, 3.55, z + 0.01, 'straw');
    box(x - 0.35, 1.25, z - 0.2, x + 0.35, 1.4, z + 0.2, 'tLeather'); // 吊帶
    W.walls.push({ x0: x - 1.4, x1: x + 1.4, z0: z - 0.2, z1: z + 0.2, y0: 0, y1: 3.7 });
  }
}

// 外城與中城的田野：麥田、草垛、樹、木柵欄、農舍（三圈之間空著的地方）
// 城外圍的農舍（外城的北、南、西）：[x0, x1, 正面 z, 朝向, 高, 編號]
const FARMS = [[-182, -174.5, -68, 1, 9.5, 12], [-201, -193, -64, 1, 10.5, 13], [-182, -174.5, 98, -1, 10, 14], [-158, -150.5, 92, -1, 9, 15], [-266, -258.5, 34, 1, 9.8, 16]];
// 田地與樹不要蓋到的地方：運河（含石橋前後的路）、補給所
const reserved = (x, z, m) => inCanalZone(x, z, m) || CANAL.bridges.some((b) => Math.abs(x - b) < 2.5 + m && z > 2 - m && z < 28 + m) || (x > -273 - m && x < -259 + m && z > -8 - m && z < 3.5 + m);
function countryside(scene, town = []) {
  const C = RC, rng = mulberry(7);
  const inBand = (x, z, r0, r1) => { const d = Math.hypot(x - C.x, z - C.z); return d > r0 && d < r1; };
  const clearOfRoads = (x, z) => !(x > C.x && Math.abs(z - C.z) < 30); // 東邊的主街區不放
  // 田地：外城一圈（半徑 79–102），中城一圈（45–68）
  const HOUSES = FARMS;
  // 城門內側的城鎮區（東側 ±1.3 弧度）不放田地
  const inTown = (x, z) => Math.abs(Math.atan2(z - C.z, x - C.x)) < 1.3;
  const nearHouse = (x, z, m) => town.some((p) => Math.hypot(p.x - x, p.z - z) < (p.rad || 6) + m);
  const fields = HOUSES.map(([x0, x1, zf, dir]) => ({ x: (x0 + x1) / 2, z: zf - dir * 4.5, w: x1 - x0 + 3, d: 12, house: true }));
  for (const [r0, r1, n] of [[80, 101, 22], [46, 67, 12]]) {
    for (let k = 0; k < n; k++) {
      const a = 0.45 + (k + rng() * 0.4) / n * (2 * Math.PI - 0.9), r = r0 + 3 + rng() * (r1 - r0 - 12);
      const x = C.x + Math.cos(a) * r, z = C.z + Math.sin(a) * r;
      const w = 7 + rng() * 6, d = 5 + rng() * 5;
      if (inTown(x, z) || !clearOfRoads(x, z) || !inBand(x - w / 2, z - d / 2, r0, r1) || !inBand(x + w / 2, z + d / 2, r0, r1) || !inBand(x - w / 2, z + d / 2, r0, r1) || !inBand(x + w / 2, z - d / 2, r0, r1)) continue;
      if (fields.some((f) => Math.abs(f.x - x) < (f.w + w) / 2 + 1.5 && Math.abs(f.z - z) < (f.d + d) / 2 + 1.5)) continue;
      if (Math.abs(x - TRAINING.x) < 16 + w / 2 && Math.abs(z - TRAINING.z) < 11 + d / 2) continue;
      if (reserved(x, z, Math.max(w, d) / 2 + 1)) continue;
      fields.push({ x, z, w, d });
      const key = rng() < 0.55 ? 'field' : 'fieldG';
      box(x - w / 2, 0.05, z - d / 2, x + w / 2, 0.09, z + d / 2, key);
      const along = rng() < 0.5;
      for (let q = 0.6; q < (along ? d : w) - 0.3; q += 0.75) { // 犁溝
        if (along) box(x - w / 2 + 0.15, 0.09, z - d / 2 + q, x + w / 2 - 0.15, 0.2, z - d / 2 + q + 0.32, key === 'field' ? 'straw' : 'leaf');
        else box(x - w / 2 + q, 0.09, z - d / 2 + 0.15, x - w / 2 + q + 0.32, 0.2, z + d / 2 - 0.15, key === 'field' ? 'straw' : 'leaf');
      }
      // 木柵欄（兩邊）
      for (const zz of [z - d / 2 - 0.4, z + d / 2 + 0.4]) {
        box(x - w / 2, 0.55, zz - 0.04, x + w / 2, 0.65, zz + 0.04, 'oakDark'); box(x - w / 2, 0.95, zz - 0.04, x + w / 2, 1.05, zz + 0.04, 'oakDark');
        for (let xx = x - w / 2; xx <= x + w / 2 + 0.01; xx += w / Math.ceil(w / 2.2)) box(xx - 0.06, 0.05, zz - 0.06, xx + 0.06, 1.2, zz + 0.06, 'oak');
        W.walls.push({ x0: x - w / 2, x1: x + w / 2, z0: zz - 0.1, z1: zz + 0.1, y0: 0, y1: 1.2 });
      }
      if (key === 'field' && rng() < 0.7) { // 草垛
        const hx = x + (rng() - 0.5) * (w - 2), hz = z + (rng() - 0.5) * (d - 2);
        W.cyl(0.9, 1.0, 1.2, hx, 0.09, hz, 'straw', 12);
        const cn = new THREE.ConeGeometry(1.0, 1.1, 12); P(cn, { x: hx, y: 1.84, z: hz }); add(cn, 'straw');
        W.walls.push({ x0: hx - 1, x1: hx + 1, z0: hz - 1, z1: hz + 1, y0: 0, y1: 2.4 });
      }
    }
  }
  // 樹：沿著城牆內側與田邊
  for (const [r0, r1, n] of [[79, 103, 46], [45, 69, 24], [12, 39, 10]]) {
    for (let k = 0; k < n; k++) {
      const a = 0.5 + rng() * (2 * Math.PI - 1), r = r0 + 1.5 + rng() * (r1 - r0 - 3);
      const x = C.x + Math.cos(a) * r, z = C.z + Math.sin(a) * r;
      if (!clearOfRoads(x, z) || nearHouse(x, z, 2)) continue;
      if (fields.some((f) => Math.abs(f.x - x) < f.w / 2 + 2 && Math.abs(f.z - z) < f.d / 2 + 2)) continue;
      if (Math.abs(x - (C.x)) < 22 && Math.abs(z - C.z) < 18) continue; // 觀影館周圍
      if (Math.abs(x - TRAINING.x) < 16 && Math.abs(z - TRAINING.z) < 11) continue; // 訓練場
      if (reserved(x, z, 2)) continue; // 運河、石橋、補給所
      if (TITANS.some((e) => { const p = titanPose(e, C); return Math.hypot(p.x - x, p.z - z) < (e.big ? 19 : 14); })) continue; // 巨人像前面不種樹，免得擋住
      tree(x, z, 0.8 + rng() * 0.6, rng);
    }
  }
  // 農舍（外城的北、南、西）
  for (const [x0, x1, zf, dir, hh, i] of HOUSES) house(scene, x0, x1, zf, dir, hh, i);
}
// 闊葉樹：彎一點的樹幹＋幾根主枝，樹冠由數團凹凸不平的葉團組成（不是低面數的多面體）
let _crown = null;
function crownGeo() {
  if (_crown) return _crown;
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + Math.sin(v.x * 4.1 + v.y * 2.3) * 0.09 + Math.sin(v.z * 5.3 - v.x * 1.7) * 0.08 + Math.sin(v.y * 7.7) * 0.05; v.multiplyScalar(n); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return (_crown = g);
}
function tree(x, z, k, rng) {
  const H = (3.2 + rng() * 1.6) * k, lean = (rng() - 0.5) * 0.12, ry = rng() * 6.28;
  const trunk = new THREE.CylinderGeometry(0.16 * k, 0.3 * k, H, 8, 3); trunk.translate(0, H / 2, 0);
  P(trunk, { x, y: 0.05, z, rz: lean }); add(trunk, 'bark');
  const tx = x - Math.sin(lean) * H, cx = x - Math.sin(lean) * H * 0.9;
  // 主枝
  for (let i = 0; i < 3; i++) {
    const a = ry + i * 2.1 + rng() * 0.5, L = (1.3 + rng() * 0.6) * k;
    const b = new THREE.CylinderGeometry(0.05 * k, 0.11 * k, L, 6); b.translate(0, L / 2, 0);
    P(b, { x: x - Math.sin(lean) * H * 0.65, y: H * (0.6 + i * 0.08), z, rx: Math.cos(a) * 0.85, rz: Math.sin(a) * 0.85 }); add(b, 'bark');
  }
  const n = 5 + Math.floor(rng() * 3);
  for (let i = 0; i < n; i++) {
    const a = rng() * 6.28, rr = i === 0 ? 0 : (0.9 + rng() * 0.7) * k, s = (i === 0 ? 1.6 : 1.0 + rng() * 0.5) * k;
    const g = crownGeo().clone();
    P(g, { x: cx + Math.cos(a) * rr, y: H + (i === 0 ? 0.5 : (rng() - 0.3) * 1.6) * k, z: z + Math.sin(a) * rr, sx: s * (1 + rng() * 0.2), sy: s * 0.82, sz: s, ry: rng() * 3 });
    add(g, i % 2 ? 'leaf' : 'leafD');
  }
  W.walls.push({ x0: x - 0.3 * k, x1: x + 0.3 * k, z0: z - 0.3 * k, z1: z + 0.3 * k, y0: 0, y1: 3 });
}
function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- 巨大城牆與城門 ----------
function greatWall(scene, G) {
  const top = G.h, r = (G.gate1 - G.gate0) / 2, gz = (G.gate0 + G.gate1) / 2;
  // 牆身：城門兩側與城門上方（城門上方用帶半圓開口的擠出形狀）
  box(G.x0, 0, G.z0, G.x1, top, G.gate0, 'gwStone', true);
  box(G.x0, 0, G.gate1, G.x1, top, G.z1, 'gwStone', true);
  {
    const outline = [[G.gate0, 0], [G.gate1, 0], [G.gate1, top], [G.gate0, top]];
    const sh = new THREE.Shape(outline.map(([u, y]) => new THREE.Vector2(u, y)));
    const hole = new THREE.Path(); hole.moveTo(G.gate0, -0.01); hole.lineTo(G.gate1, -0.01); hole.lineTo(G.gate1, G.spring); hole.absarc(gz, G.spring, r, 0, Math.PI, false); hole.lineTo(G.gate0, -0.01);
    // 用外輪廓扣掉拱洞：把開口做成外框的一部分（洞碰到邊界時 Shape 洞不可靠）
    const s2 = new THREE.Shape(); s2.moveTo(G.gate0, 0); s2.lineTo(G.gate0, G.spring); s2.absarc(gz, G.spring, r, Math.PI, 0, true); s2.lineTo(G.gate1, 0); s2.lineTo(G.gate1, top); s2.lineTo(G.gate0, top); s2.lineTo(G.gate0, 0);
    const g = new THREE.ExtrudeGeometry(s2, { depth: G.x1 - G.x0, bevelEnabled: false, curveSegments: 28 });
    g.applyMatrix4(new THREE.Matrix4().set(0, 0, -1, G.x1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1)); add(g, 'gwStone');
    W.camBlock.push({ x0: G.x0, x1: G.x1, z0: G.gate0, z1: G.gate1, y0: G.spring + r - 0.2, y1: top });
  }
  // 往外收分的牆腳（三層退台）與水平石帶
  for (const [face, sgn] of [[G.x1, 1], [G.x0, -1]]) {
    for (let k = 0; k < 3; k++) {
      const d = (3 - k) * 0.45, y1 = 1.4 + k * 1.4;
      const xa = sgn > 0 ? face : face - d, xb = sgn > 0 ? face + d : face;
      // 每一階從下一階的頂面開始疊（不重疊，避免側面共面閃爍）；石帶往外多凸 0.12、兩端各多伸 0.04
      const y0 = k === 0 ? 0 : 1.4 + (k - 1) * 1.4;
      // 街道側（sgn>0）牆腳在城門兩邊收進一點（端面不與門柱側面共面）
      const e = sgn > 0 ? -0.05 : 0, et = sgn > 0 ? -0.05 : 0.04;
      box(xa, y0, G.z0, xb, y1, G.gate0 + e, 'gwStone', k === 0 ? 'nocam' : false);
      box(xa, y0, G.gate1 - e, xb, y1, G.z1, 'gwStone', k === 0 ? 'nocam' : false);
      const ta = xa - (sgn < 0 ? 0.12 : 0), tb = xb + (sgn > 0 ? 0.12 : 0);
      box(ta, y1 - 0.25, G.z0 - 0.04, tb, y1 + 0.03, G.gate0 + et, 'trim'); box(ta, y1 - 0.25, G.gate1 - et, tb, y1 + 0.03, G.z1 + 0.04, 'trim');
    }
    for (const y of [14, 27]) {
      const xa = sgn > 0 ? face : face - 0.35, xb = sgn > 0 ? face + 0.35 : face;
      box(xa, y, G.z0, xb, y + 0.55, G.z1, 'trim');
    }
    // 牆頂：外側（街道側）齊胸的實心矮牆＋壓頂石；內側只有壓頂石帶（平頂、沒有雉堞）
    if (sgn > 0) {
      box(face - 0.55, top, G.z0, face + 0.15, top + 1.15, G.z1, 'gwStone'); box(face - 0.65, top + 1.15, G.z0, face + 0.25, top + 1.35, G.z1, 'trim');
      for (const xr of [face - 1.15, face - 2.35]) box(xr - 0.07, top + 0.06, G.z0, xr + 0.07, top + 0.16, G.z1, 'iron');
      for (const z of [G.z0 + 5, G.z1 - 5]) cannon(face - 1.75, top + 0.16, z, 0);
    } else box(face - 0.1, top - 0.05, G.z0, face + 0.35, top + 0.22, G.z1, 'trim');
    box(G.x0 + 0.35, top, G.z0, G.x1 - 0.55, top + 0.06, G.z1, 'trim');
    // 扶壁（每 18m 一座，城門附近不設）
    for (let z = G.z0 + 6; z < G.z1; z += 18) {
      if (z > G.gate0 - 9 && z < G.gate1 + 9) continue;
      const w = 2.6, d = 2.2;
      for (let k = 0; k < 3; k++) {
        const y1 = 12 + k * 9, dd = d - k * 0.6, y0 = k === 0 ? 0 : y1 - 9;
        box(sgn > 0 ? face : face - dd, y0, z - w / 2, sgn > 0 ? face + dd : face, y1, z + w / 2, 'gwStone', 'nocam');
        // 斜面收頭
        const cap = new THREE.BoxGeometry(dd * 1.05, 0.5, w + 0.1); P(cap, { x: face + sgn * dd / 2, y: y1, z, rz: sgn * 0.6 }); add(cap, 'trim');
      }
    }
  }
  // 城門拱：外圈楔石（拱石）環，兩面都有
  for (const fx of [G.x1 + 0.0, G.x0]) {
    const ring = new THREE.Shape(); ring.absarc(0, 0, r + 1.1, 0, Math.PI, false); ring.lineTo(-r, 0); ring.absarc(0, 0, r, Math.PI, 0, true); ring.lineTo(r + 1.1, 0);
    const g = new THREE.ExtrudeGeometry(ring, { depth: 0.35, bevelEnabled: false, curveSegments: 28 });
    const dir = fx === G.x0 ? -1 : 1;
    g.applyMatrix4(new THREE.Matrix4().set(0, 0, dir, fx, 0, 1, 0, G.spring, -dir, 0, 0, gz, 0, 0, 0, 1)); add(g, 'trim');
    for (let i = 0; i <= 14; i++) { // 拱石分縫
      const a = i / 14 * Math.PI; const c = Math.cos(a), s = Math.sin(a);
      add(P(new THREE.BoxGeometry(0.04, 1.12, 0.38), { x: fx + dir * 0.17, y: G.spring + s * (r + 0.55), z: gz + c * (r + 0.55), rx: -(a - Math.PI / 2) }), 'soot');
    }
    // 門柱基座
    for (const z of [G.gate0, G.gate1]) box(fx === G.x0 ? G.x0 - 0.5 : G.x1, 0, z - (z === G.gate0 ? 1.2 : 0.03), fx === G.x0 ? G.x0 : G.x1 + 0.5, G.spring, z + (z === G.gate1 ? 1.2 : 0.03), 'trim'); // 門柱略伸進通道，避免與牆腳端面共面
  }
  // 城門通道：卵石地面、通道兩側的石牆面就是牆身
  box(G.x0, 0, G.gate0, G.x1, 0.15, G.gate1, 'cobble');
  W.floors.push({ x0: G.x0 - 0.5, x1: G.x1 + 0.6, z0: G.gate0, z1: G.gate1, y: 0.15 });
  // 往上吊起的大城門（平時關著；有人走近時敲鐘、用鐵鍊整扇吊進牆裡）
  liftGate(scene, G);
  // 城門上方的石刻紋章（兩面）
  { const m = new THREE.PlaneGeometry(5.2, 5.2); P(m, { x: G.x1 + 0.03, y: G.spring + r + 4.8, z: gz, ry: Math.PI / 2 }); add(m, 'crestStone'); }
  // 城內側：這道城牆之名的女神浮雕（外：瑪利亞、中：羅塞、內：席娜）
  wallRelief(scene, G.x0, G.spring + r + 5.6, gz, { outer: 'maria', middle: 'rose', inner: 'sina' }[G.key]);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.1), new THREE.MeshStandardMaterial({ map: T.textTexture([G.label], { w: 2048, h: 250, font: '600 150px "Cinzel", serif', color: '#3d3a35', letter: 30, fit: 1900 }), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, roughness: 0.9 }));
  plate.position.set(G.x1 + 0.04, G.spring + r + 1.75, gz); plate.rotation.y = Math.PI / 2; scene.add(plate);
  box(G.x1, G.spring + r + 1.05, gz - 5, G.x1 + 0.3, G.spring + r + 1.2, gz + 5, 'trim'); box(G.x1, G.spring + r + 2.35, gz - 5, G.x1 + 0.3, G.spring + r + 2.5, gz + 5, 'trim');
  // 火把：街道側與城內側各兩支
  for (const z of [G.gate0 - 0.9, G.gate1 + 0.9]) { torch(scene, G.x1, 4.4, z < gz ? G.gate0 - 2.75 : G.gate1 + 2.75, 1, 0); torch(scene, G.x0, 4.4, z, -1, 0); }
  LIGHTS.push({ x: G.x0 - 2.5, y: 4.6, z: gz, d: 18, off: [0xff9a48, 34], on: [0xff9a48, 34], flick: 1 });
  // 城牆上懸掛的長旗（街道側，城門兩側）
  for (const z of [Math.max(G.z0 + 2.2, G.gate0 - 14), Math.min(G.z1 - 2.2, G.gate1 + 14)]) hangBanner(scene, G.x1 + 0.2, top - 6, z, 3.2, Math.min(11, top * 0.3), Math.PI / 2, 'bannerG', 0.12);
}

// ---------- 三女神（瑪利亞／羅塞／席娜）：觀影館內的油畫、各道城門內側的大理石浮雕 ----------
const WALL_NAMES = { maria: 'MARIA', rose: 'ROSE', sina: 'SINA' };
const _tl = new THREE.TextureLoader();
const artTex = (url, srgb = true) => { const t = _tl.load(url); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
// 名牌（黃銅底、刻字）
function namePlate(text, w, h, ink = '#2a2116') {
  return new THREE.MeshStandardMaterial({ map: T.textTexture([text], { w: 1024, h: 256, font: '600 150px "Cinzel", serif', color: ink, letter: 36, fit: 900 }), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, roughness: 0.6 });
}
// 油畫：掛在 z = zw 的牆上（面向 -z），x 為中心
function portrait(scene, x, zw, n) {
  const w = 2.2, h = 3.3, yc = 4.9, f = 0.22, z = zw - 0.08;
  const mat = new THREE.MeshStandardMaterial({ map: artTex(`/assets/wall-${n}.jpg`), roughness: 0.62, emissive: 0xffffff, emissiveIntensity: 0.16 });
  mat.emissiveMap = mat.map;
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); pic.position.set(x, yc, z - 0.06); pic.rotation.y = Math.PI; scene.add(pic);
  // 鍍金畫框（兩層）＋背板
  box(x - w / 2 - 0.05, yc - h / 2 - 0.05, z - 0.04, x + w / 2 + 0.05, yc + h / 2 + 0.05, zw, 'oakDark');
  for (const [a, b] of [[f, 0.12], [0.07, 0.2]]) {
    const o = a === f ? 0 : -0.03, zz = z - b;
    box(x - w / 2 - a + o, yc + h / 2 + o, zz, x + w / 2 + a - o, yc + h / 2 + a - o, z, 'brass');
    box(x - w / 2 - a + o, yc - h / 2 - a + o, zz, x + w / 2 + a - o, yc - h / 2 - o, z, 'brass');
    box(x - w / 2 - a + o, yc - h / 2 + o, zz, x - w / 2 - o, yc + h / 2 - o, z, 'brass');
    box(x + w / 2 + o, yc - h / 2 + o, zz, x + w / 2 + a - o, yc + h / 2 - o, z, 'brass');
  }
  // 名牌
  box(x - 0.62, yc - h / 2 - f - 0.42, z - 0.06, x + 0.62, yc - h / 2 - f - 0.1, zw, 'brass');
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.29), namePlate(WALL_NAMES[n], 1.15, 0.29)); pl.position.set(x, yc - h / 2 - f - 0.26, z - 0.07); pl.rotation.y = Math.PI; scene.add(pl);
  // 畫上方的小畫燈（只有光暈）
  box(x - 0.5, yc + h / 2 + f + 0.05, z - 0.5, x + 0.5, yc + h / 2 + f + 0.14, z - 0.06, 'brass');
  W.glow(scene, x, yc + h / 2 + f - 0.05, z - 0.45, 1.4, 0xffd090, 0.35);
}
// 浮雕：城門內側（x = fx 的牆面，面向 -x），中心 (y, z)
function wallRelief(scene, fx, y, z, n) {
  const s = 4.8;
  const mat = new THREE.MeshStandardMaterial({ map: artTex(`/assets/wall-${n}-relief.jpg`), normalMap: artTex(`/assets/wall-${n}-relief-n.jpg`, false), normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.85, emissive: 0xffffff, emissiveIntensity: 0.12 });
  mat.emissiveMap = mat.map;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), mat); m.position.set(fx - 0.2, y, z); m.rotation.y = -Math.PI / 2; scene.add(m);
  // 石框（外凸）與名牌
  const t = 0.45, d = 0.35;
  box(fx - d, y + s / 2, z - s / 2 - t, fx, y + s / 2 + t, z + s / 2 + t, 'trim');
  box(fx - d, y - s / 2 - t, z - s / 2 - t, fx, y - s / 2, z + s / 2 + t, 'trim');
  box(fx - d, y - s / 2, z - s / 2 - t, fx, y + s / 2, z - s / 2, 'trim');
  box(fx - d, y - s / 2, z + s / 2, fx, y + s / 2, z + s / 2 + t, 'trim');
  box(fx - 0.15, y - 0.01 - s / 2, z - s / 2, fx - 0.02, y + s / 2, z + s / 2, 'soot');
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), namePlate(WALL_NAMES[n], 3.2, 0.8, '#3d3a35')); pl.position.set(fx - d - 0.01, y - s / 2 - t / 2 - 0.02, z); pl.rotation.y = -Math.PI / 2; scene.add(pl);
}

// ---------- 吊門式城門 ----------
// 一整扇包鐵的厚木門，嵌在通道兩側的石槽裡；牆頂有絞盤（大輪＋鐵鍊）把門吊進門洞上方的牆體，旁邊掛一口警鐘
// 開關由每個人的瀏覽器依「誰在城門附近」自己判斷（大家看到的玩家位置相同，結果一致），不需要伺服器狀態
const GATES = [];
const GATE_NEAR = { x: 17, z: 11 }, GATE_HOLD = 6, GATE_UP = 2.3, GATE_DOWN = 1.5;
function liftGate(scene, G) {
  const r = (G.gate1 - G.gate0) / 2, gz = (G.gate0 + G.gate1) / 2, xg = (G.x0 + G.x1) / 2, T = 0.8, top = G.h;
  const H = G.spring + r; // 門洞頂
  const mats = W.mats;
  // 石槽：通道兩側牆面上的深色凹槽＋鐵導軌
  for (const [z, s] of [[G.gate0, 1], [G.gate1, -1]]) {
    const za = Math.min(z, z + s * 0.04), zb = Math.max(z, z + s * 0.04);
    box(xg - T / 2 - 0.08, 0.15, za, xg + T / 2 + 0.08, G.spring + 0.6, zb, 'soot');
    for (const dx of [-T / 2 - 0.22, T / 2 + 0.08]) box(xg + dx, 0.15, Math.min(z, z + s * 0.14), xg + dx + 0.14, G.spring + 0.6, Math.max(z, z + s * 0.14), 'iron');
  }
  // 門扇（局部座標：門寬沿 z、厚度沿 x，底在 y = 0.15）
  const hw = r + 0.35;
  const sh = new THREE.Shape(); sh.moveTo(-hw, 0); sh.lineTo(hw, 0); sh.lineTo(hw, G.spring); sh.absarc(0, G.spring, hw, 0, Math.PI, false); sh.lineTo(-hw, 0);
  const wood = new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: false, curveSegments: 24 });
  const uv = wood.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2, uv.getY(i) / 2);
  // 繞 y 轉 90°：形狀的 x → 世界 -z（對稱所以不影響）、擠出方向 z → 世界 x
  const toWorld = new THREE.Matrix4().set(0, 0, 1, xg - T / 2, 0, 1, 0, 0.15, -1, 0, 0, gz, 0, 0, 0, 1);
  wood.applyMatrix4(toWorld);
  const iron = [];
  const ib = (x0, y0, z0, x1, y1, z1) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2 + 0.15, (z0 + z1) / 2); iron.push(g); };
  for (const fx of [xg - T / 2 - 0.05, xg + T / 2 + 0.05]) {
    const xa = Math.min(fx, fx + (fx < xg ? 0.06 : -0.06)) - 0.03, xb = xa + 0.09;
    // 橫向鐵箍（拱圈部分依寬度縮短）
    for (let y = 0.9; y < H - 0.4; y += 1.55) {
      const half = y < G.spring ? hw : Math.sqrt(Math.max(0, hw * hw - (y - G.spring) ** 2)) - 0.1;
      if (half > 0.4) ib(xa, y, gz - half, xb, y + 0.26, gz + half);
    }
    // 直向鐵條
    for (const dz of [-hw * 0.62, 0, hw * 0.62]) { const yTop = G.spring + Math.sqrt(Math.max(0, hw * hw - dz * dz)) - 0.25; ib(xa, 0, gz + dz - 0.14, xb, yTop, gz + dz + 0.14); }
    // 鉚釘
    for (let y = 0.5; y < H - 0.6; y += 0.78) for (let dz = -hw + 0.55; dz < hw - 0.4; dz += 0.9) {
      if (y > G.spring && Math.abs(dz) > Math.sqrt(Math.max(0, hw * hw - (y - G.spring) ** 2)) - 0.5) continue;
      const n = new THREE.SphereGeometry(0.06, 6, 4); n.translate(fx + (fx < xg ? -0.07 : 0.07), y + 0.15, gz + dz); iron.push(n);
    }
  }
  ib(xg - T / 2 - 0.08, -0.05, gz - hw, xg + T / 2 + 0.08, 0.35, gz + hw); // 下緣包鐵
  // 下緣的尖齒（門落下時插進地面的鐵齒）
  for (let dz = -hw + 0.5; dz < hw - 0.3; dz += 0.75) { const tp = new THREE.ConeGeometry(0.1, 0.4, 4); tp.rotateX(Math.PI); tp.translate(xg, 0.0, gz + dz); iron.push(tp); }
  const door = new THREE.Group();
  door.add(new THREE.Mesh(wood, mats.gateWood.mat), new THREE.Mesh(mergeGeometries(iron.map((g) => g.index ? g.toNonIndexed() : g).map(stripAttrs)), mats.gateIron.mat));
  scene.add(door);
  // 碰撞：門扇（y0 隨門升起）
  const col = { x0: xg - T / 2 - 0.1, x1: xg + T / 2 + 0.1, z0: G.gate0, z1: G.gate1, y0: 0, y1: H + 0.3 };
  W.walls.push(col);
  // 牆頂的絞盤：兩座木架、橫跨城門的捲筒、兩端大輪，鐵鍊從捲筒垂進牆頂的鍊槽
  const yW = top + 1.7;
  box(xg - 0.5, top, G.gate0 + 0.8, xg + 0.5, top + 0.1, G.gate1 - 0.8, 'soot');
  for (const z of [G.gate0 - 0.4, G.gate1 + 0.4]) {
    beamXY(z, xg - 1.5, top, xg, yW + 0.35, 0.28, 0.3, 'oakDark'); beamXY(z, xg + 1.5, top, xg, yW + 0.35, 0.28, 0.3, 'oakDark');
    box(xg - 1.6, top, z - 0.2, xg + 1.6, top + 0.25, z + 0.2, 'oakDark');
  }
  W.walls.push({ x0: xg - 1.6, x1: xg + 1.6, z0: G.gate0 - 0.7, z1: G.gate0 - 0.1, y0: top, y1: top + 3 });
  W.walls.push({ x0: xg - 1.6, x1: xg + 1.6, z0: G.gate1 + 0.1, z1: G.gate1 + 0.7, y0: top, y1: top + 3 });
  W.walls.push({ x0: xg - 0.7, x1: xg + 0.7, z0: G.gate0, z1: G.gate1, y0: top, y1: top + 2.4 });
  const winch = new THREE.Group(); winch.position.set(xg, yW, gz);
  {
    const parts = [];
    const drum = new THREE.CylinderGeometry(0.55, 0.55, G.gate1 - G.gate0 + 1.2, 16); drum.rotateX(Math.PI / 2); parts.push(['oak', drum]);
    for (const dz of [-(r + 1.15), r + 1.15]) {
      const rim = new THREE.TorusGeometry(1.7, 0.12, 6, 28); rim.translate(0, 0, dz); parts.push(['oakDark', rim]);
      for (let k = 0; k < 8; k++) { const sp = new THREE.BoxGeometry(0.12, 3.3, 0.14); sp.rotateZ(k * Math.PI / 8); sp.translate(0, 0, dz); parts.push(['oakDark', sp]); }
      for (let k = 0; k < 8; k++) { const hd = new THREE.CylinderGeometry(0.06, 0.06, 0.6, 6); hd.rotateX(Math.PI / 2); const a = k * Math.PI / 4; hd.translate(Math.cos(a) * 1.7, Math.sin(a) * 1.7, dz + Math.sign(dz) * 0.3); parts.push(['oak', hd]); }
    }
    for (const dz of [-2.4, 2.4]) { const band = new THREE.TorusGeometry(0.58, 0.07, 6, 18); band.translate(0, 0, dz); parts.push(['iron', band]); }
    for (const key of ['oak', 'oakDark', 'iron']) winch.add(new THREE.Mesh(mergeGeometries(parts.filter((p) => p[0] === key).map((p) => stripAttrs(p[1].index ? p[1].toNonIndexed() : p[1]))), mats[key].mat));
  }
  scene.add(winch);
  for (const dz of [-2.4, 2.4]) box(xg + 0.5, top - 0.2, gz + dz - 0.06, xg + 0.58, yW, gz + dz + 0.06, 'iron'); // 垂進鍊槽的鐵鍊
  // 警鐘：牆頂步道上的木架（門洞北側）
  const zb = G.gate1 + 3.6, xb0 = G.x0 + 0.9, xb1 = G.x1 - 0.9;
  for (const x of [xb0, xb1]) { box(x - 0.15, top, zb - 0.15, x + 0.15, top + 3.6, zb + 0.15, 'oakDark'); W.walls.push({ x0: x - 0.2, x1: x + 0.2, z0: zb - 0.2, z1: zb + 0.2, y0: top, y1: top + 3.6 }); }
  box(xb0 - 0.2, top + 3.6, zb - 0.2, xb1 + 0.2, top + 3.9, zb + 0.2, 'oakDark');
  const ru = new THREE.BoxGeometry(xb1 - xb0 + 0.6, 0.1, 1.2); for (const s of [-1, 1]) add(P(ru.clone(), { x: (xb0 + xb1) / 2, y: top + 4.15, z: zb + s * 0.45, rx: s * 0.55 }), 'tileR2');
  const bell = new THREE.Group(); bell.position.set((xb0 + xb1) / 2, top + 3.6, zb);
  {
    const prof = [[0, -1.25], [0.62, -1.25], [0.66, -1.15], [0.58, -0.95], [0.46, -0.55], [0.4, -0.2], [0.36, -0.12], [0.2, -0.05], [0, -0.05]].map(([x, y]) => new THREE.Vector2(x, y));
    const bg = new THREE.LatheGeometry(prof, 20); bg.translate(0, 0.0, 0);
    const bm = new THREE.Mesh(bg, mats.brass.mat.clone()); bm.material.side = THREE.DoubleSide; bell.add(bm);
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 0.22), mats.oakDark.mat); yoke.position.y = -0.02; bell.add(yoke);
    const cl = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mats.iron.mat); cl.position.y = -1.05; bell.add(cl);
  }
  scene.add(bell);
  // 街道側照亮城門的火光（借用殿堂的光源）
  LIGHTS.push({ x: G.x1 + 6, y: 6, z: gz, d: 26, off: [0xff9a48, 46], on: [0xff9a48, 46], flick: 1 });
  GATES.push({ G, xg, gz, H, door, col, winch, bell, lift: 0, target: 0, idle: 0, swing: 0, swingV: 0, rings: 0, ringT: 0, moving: false });
}
function stripAttrs(g) { for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k); return g; }

// 每幀：pts＝所有玩家的位置（含自己）；ear＝聽者位置（自己）
let AC = null; let NOISE = null;
export function stepGates(dt, pts, ear) {
  for (const g of GATES) {
    let near = false;
    for (const p of pts) if (Math.abs(p.x - g.xg) < GATE_NEAR.x && Math.abs(p.z - g.gz) < GATE_NEAR.z && p.y < g.H + 3) { near = true; break; }
    g.idle = near ? 0 : g.idle + dt;
    const want = near ? 1 : g.idle > GATE_HOLD ? 0 : g.target;
    if (want !== g.target) {
      g.target = want;
      if (want === 1) { g.rings = 3; g.ringT = 0; }
      if (ear) gateSound(g, ear, want === 1);
    }
    const full = g.H + 0.4, goal = g.target ? full : 0;
    const prev = g.lift;
    if (g.lift < goal) g.lift = Math.min(goal, g.lift + GATE_UP * dt * (0.35 + 0.65 * Math.min(1, g.lift / 1.2 + 0.3)));
    else if (g.lift > goal) g.lift = Math.max(goal, g.lift - GATE_DOWN * dt);
    if (g.lift !== prev) {
      g.door.position.y = g.lift; g.col.y0 = g.lift + 0.15; g.col.y1 = g.lift + g.H + 0.45;
      g.winch.rotation.z += (g.lift - prev) / 0.55 * (g.target ? 1 : 1);
    }
    // 警鐘：開門時敲三下（鐘擺動）
    if (g.rings > 0) { g.ringT -= dt; if (g.ringT <= 0) { g.rings--; g.ringT = 1.15; g.swingV += 1.6; if (ear) bellSound(g, ear); } }
    g.swingV += (-g.swing * 9 - g.swingV * 0.9) * dt; g.swing += g.swingV * dt;
    g.bell.rotation.x = g.swing * 0.35;
  }
}
// 簡單合成的聲音（不需要音檔）：鐘聲＝幾個非整數倍頻的正弦波衰減；門＝低頻隆隆聲＋鐵鍊的喀啦聲
function audio() {
  if (AC === false) return null;
  try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); } catch { AC = false; return null; }
  if (AC.state === 'suspended') AC.resume().catch(() => {});
  return AC;
}
const vol = (g, ear, far) => Math.max(0, 1 - Math.hypot(ear.x - g.xg, ear.z - g.gz) / far);
function bellSound(g, ear) {
  const v = vol(g, ear, 140); if (v <= 0) return; const ac = audio(); if (!ac) return;
  const t = ac.currentTime, out = ac.createGain(); out.gain.value = 0.16 * v; out.connect(ac.destination);
  for (const [f, a, d] of [[392, 1, 3.2], [784, 0.5, 2.4], [940, 0.32, 1.8], [1175, 0.22, 1.3], [196, 0.45, 3.6], [1567, 0.12, 0.8]]) {
    const o = ac.createOscillator(), e = ac.createGain(); o.frequency.value = f; o.type = 'sine';
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(a, t + 0.008); e.gain.exponentialRampToValueAtTime(0.0008, t + d);
    o.connect(e).connect(out); o.start(t); o.stop(t + d + 0.05);
  }
}
function gateSound(g, ear, opening) {
  const v = vol(g, ear, 90); if (v <= 0) return; const ac = audio(); if (!ac) return;
  const dur = (g.H + 0.4) / (opening ? GATE_UP : GATE_DOWN);
  if (!NOISE) { NOISE = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = NOISE.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = ac.currentTime;
  const src = ac.createBufferSource(); src.buffer = NOISE; src.loop = true;
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 140;
  const e = ac.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.5 * v, t + 0.6); e.gain.setValueAtTime(0.5 * v, t + dur - 0.4); e.gain.linearRampToValueAtTime(0, t + dur + 0.3);
  src.connect(lp).connect(e).connect(ac.destination); src.start(t); src.stop(t + dur + 0.4);
  // 鐵鍊／棘輪的喀啦聲
  for (let k = 0.3; k < dur; k += 0.32) {
    const c = ac.createBufferSource(); c.buffer = NOISE; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800 + Math.random() * 900; bp.Q.value = 6;
    const ce = ac.createGain(); ce.gain.setValueAtTime(0, t + k); ce.gain.linearRampToValueAtTime(0.22 * v, t + k + 0.005); ce.gain.exponentialRampToValueAtTime(0.001, t + k + 0.07);
    c.connect(bp).connect(ce).connect(ac.destination); c.start(t + k, Math.random()); c.stop(t + k + 0.09);
  }
  // 落地時的重擊聲
  if (!opening) {
    const o = ac.createOscillator(), oe = ac.createGain(); o.frequency.setValueAtTime(70, t + dur); o.frequency.exponentialRampToValueAtTime(32, t + dur + 0.5);
    oe.gain.setValueAtTime(0, t + dur); oe.gain.linearRampToValueAtTime(0.6 * v, t + dur + 0.02); oe.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.9);
    o.connect(oe).connect(ac.destination); o.start(t + dur); o.stop(t + dur + 1);
  }
}

// ---------- 城內廣場與民居 ----------
function plaza(scene) {
  // 外城（第一道與第二道城牆之間）：卵石廣場，中央一條石板路通往下一道城門
  road(-103, -72);
  // 兩排民居（山牆面向廣場）
  const north = [[-76, -82, 13.5, 0], [-82, -87.6, 11.6, 1], [-87.6, -93.8, 14.6, 2], [-93.8, -100, 12.4, 3]];
  const south = [[-76, -81.6, 12.2, 4], [-81.6, -88, 15, 5], [-88, -93.6, 11.8, 6], [-93.6, -100, 13.6, 7]];
  for (const [x0, x1, h, i] of north) house(scene, x1, x0, -4, 1, h, i);
  for (const [x0, x1, h, i] of south) house(scene, x1, x0, 34, -1, h, i);
  // 水井
  {
    const x = -84, z = 4.2;
    W.cyl(1.25, 1.35, 0.95, x, 0.15, z, 'hStone', 20);
    W.cyl(1.32, 1.32, 0.12, x, 1.1, z, 'trim', 20);
    W.cyl(1.0, 1.0, 0.02, x, 0.9, z, 'soot', 16);
    for (const s of [-1, 1]) box(x - 0.08 + s * 1.05, 1.1, z - 0.08, x + 0.08 + s * 1.05, 3.4, z + 0.08, 'oakDark');
    const ax = new THREE.CylinderGeometry(0.06, 0.06, 2.3, 8); P(ax, { x, y: 2.75, z, rz: Math.PI / 2 }); add(ax, 'oak');
    const rope = new THREE.CylinderGeometry(0.012, 0.012, 1.3, 4); P(rope, { x, y: 2.1, z }); add(rope, 'straw');
    W.cyl(0.16, 0.13, 0.26, x, 1.3, z, 'oak', 10);
    for (const s of [-1, 1]) { const rf = new THREE.BoxGeometry(2.6, 0.08, 1.2); P(rf, { x, y: 3.65, z: z + s * 0.42, rx: s * 0.75 }); add(rf, 'tileR'); }
    W.walls.push({ x0: x - 1.35, x1: x + 1.35, z0: z - 1.35, z1: z + 1.35, y0: 0, y1: 1.8 });
  }
  for (const [x, z] of [[-77, 9.4], [-79.2, 19.9], [-93, 9.4], [-93, 20.6]]) lantern(scene, x, z);
  LIGHTS.push({ x: -85, y: 4.4, z: 9.4, d: 22, off: [0xffb46a, 40], on: [0xffb46a, 40], flick: 0.2 });
  LIGHTS.push({ x: -85, y: 4.4, z: 20.6, d: 22, off: [0xffb46a, 40], on: [0xffb46a, 40], flick: 0.2 });
  // 推車、木桶、木箱、乾草
  {
    const x = -91, z = 29.4;
    box(x - 1.4, 0.75, z - 0.75, x + 1.4, 0.85, z + 0.75, 'oak');
    for (const s of [-1, 1]) box(x - 1.4, 0.85, z + s * 0.72 - 0.04, x + 1.4, 1.3, z + s * 0.72 + 0.04, 'oak');
    box(x - 1.44, 0.85, z - 0.75, x - 1.36, 1.3, z + 0.75, 'oak');
    for (const s of [-1, 1]) { const wh = new THREE.CylinderGeometry(0.55, 0.55, 0.1, 16); P(wh, { x: x + 0.3, y: 0.7, z: z + s * 0.86, rx: Math.PI / 2 }); add(wh, 'oakDark'); const hub = new THREE.TorusGeometry(0.55, 0.04, 4, 20); P(hub, { x: x + 0.3, y: 0.7, z: z + s * 0.92 }); add(hub, 'iron'); }
    const shaft = new THREE.BoxGeometry(2.2, 0.08, 0.08); for (const s of [-1, 1]) { P(shaft.clone(), { x: x + 2.4, y: 0.55, z: z + s * 0.5, rz: 0.22 }); add(P(shaft.clone(), { x: x + 2.4, y: 0.55, z: z + s * 0.5, rz: 0.22 }), 'oak'); }
    const hay = new THREE.SphereGeometry(1, 12, 8); hay.scale(1.3, 0.45, 0.68); P(hay, { x, y: 1.25, z }); add(hay, 'straw');
    W.walls.push({ x0: x - 1.5, x1: x + 3.4, z0: z - 1, z1: z + 1, y0: 0, y1: 1.8 });
  }
  barrel(-80.2, 0.15, -2.6); barrel(-81, 0.15, -1.9, 0.34, 0.85); barrel(-97.6, 0.15, 32.2); crate(-96.4, 0.15, 32.4, 0.9, 0.3); crate(-96.4, 1.05, 32.4, 0.7, 0.1);
  crate(-76.4, 0.15, 32.2, 0.9, 0.2); barrel(-77.6, 0.15, 32.4);
  // 廣場上的旗桿
  for (const z of [9.6, 20.4]) {
    W.cyl(0.08, 0.12, 9, -96.4, 0.15, z, 'oakDark', 8);
    W.cyl(0.25, 0.32, 0.5, -96.4, 0.15, z, 'hStone', 10);
    const k = new THREE.SphereGeometry(0.14, 10, 8); P(k, { x: -96.4, y: 9.25, z }); add(k, 'brass');
    hangBanner(scene, -96.4, 8.6, z + (z < 15 ? -0.95 : 0.95), 1.6, 4.6, 0, z < 15 ? 'bannerG' : 'bannerR', 0.09);
    W.walls.push({ x0: -98.9, x1: -98.3, z0: z - 0.3, z1: z + 0.3, y0: 0, y1: 3 });
  }
}

// 半木構造民居：x0..x1、正面在 zf，dir：+1 正面朝 +z（北排），-1 朝 -z（南排）
function house(scene, x0, x1, zf, dir, h, i) {
  const D = 9, zb = zf - dir * D, zA = Math.min(zf, zb), zB = Math.max(zf, zb), w = x1 - x0, cx = (x0 + x1) / 2;
  const jet = 0.4, gf = 3.3; // 二樓外挑、一樓高度
  const plaster = i % 3 === 1 ? 'limeW' : i % 3 === 2 ? 'limeO' : 'limeP';
  const roofK = i % 2 ? 'tileR2' : 'tileR';
  // 一樓石造
  box(x0, 0, zA, x1, gf, zB, 'hStone', true);
  // 樓上（外挑）
  const zfJ = zf + dir * jet;
  const za2 = Math.min(zfJ, zb), zb2 = Math.max(zfJ, zb);
  box(x0, gf, za2, x1, h, zb2, plaster, 'nocam');
  W.camBlock.push({ x0, x1, z0: za2, z1: zb2, y0: gf, y1: h });
  // 山牆（三角形）＋陡峭屋頂
  const pitch = 1.05, rise = (w / 2) * Math.tan(pitch);
  // 立體機動裝置用：陡峭屋頂以階梯方塊近似（勾得到、站得上去）
  for (let k = 1; k <= 3; k++) HOOK_BOXES.push({ x0: x0 + k * w / 8, x1: x1 - k * w / 8, z0: za2, z1: zb2, y0: h, y1: h + (k * w / 8) * Math.tan(pitch) });
  {
    const tri = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, rise)]);
    const g = new THREE.ExtrudeGeometry(tri, { depth: zb2 - za2, bevelEnabled: false }); g.translate(cx, h, za2); add(g, plaster);
    const len = (w / 2 + 0.55) / Math.cos(pitch);
    for (const s of [-1, 1]) {
      const rf = new THREE.BoxGeometry(len, 0.22, zb2 - za2 + 0.9);
      const xc = (w / 2 + 0.55) / 2; P(rf, { x: cx + s * xc, y: h + rise - xc * Math.tan(pitch) + 0.11 / Math.cos(pitch), z: (za2 + zb2) / 2, rz: -s * pitch }); add(rf, roofK);
    }
    add(P(new THREE.BoxGeometry(0.3, 0.3, zb2 - za2 + 0.9), { x: cx, y: h + rise + 0.05, z: (za2 + zb2) / 2, rz: Math.PI / 4 }), roofK);
    // 屋頂老虎窗
    if (w > 6.6) for (const s of [-1, 1]) {
      const dz = (za2 + zb2) / 2 + s * 1.8 * 0, dx = cx + s * w * 0.22, dy = h + rise * 0.38;
      box(dx - 0.55, dy, dz - 0.6, dx + 0.55, dy + 1.2, dz + 0.6, plaster);
      const dr = new THREE.BoxGeometry(0.9, 0.12, 1.5); for (const t of [-1, 1]) add(P(dr.clone(), { x: dx + t * 0.35, y: dy + 1.45, z: dz, rz: -t * 0.75 }), roofK);
    }
  }
  // 木構架（正面）：face 在 zfJ 外側 0.05
  const fz = zfJ + dir * 0.06, face = { axis: 'x', at: fz };
  const bw = 0.2, bd = 0.12;
  const floorsY = [gf, gf + (h - gf) / 2, h];
  for (const y of floorsY) box(x0 - 0.1, y - 0.14, fz - bd / 2, x1 + 0.1, y + 0.1, fz + bd / 2, 'timber');
  const nB = Math.max(3, Math.round(w / 1.6)), bwid = w / nB;
  for (let k = 0; k <= nB; k++) { const x = x0 + k * bwid; box(x - bw / 2, gf, fz - bd / 2, x + bw / 2, h, fz + bd / 2, 'timber'); }
  // 斜撐（「人字」與 K 形交替），窗戶放在中間開間
  for (let f = 0; f < 2; f++) {
    const ya = floorsY[f], yb = floorsY[f + 1];
    for (let k = 0; k < nB; k++) {
      const xa = x0 + k * bwid, xb = xa + bwid;
      const isWin = k > 0 && k < nB - 1;
      if (isWin) {
        const wy0 = ya + 0.75, wy1 = yb - 0.45, wx0 = xa + 0.28, wx1 = xb - 0.28;
        box(xa, wy0 - 0.12, fz - bd / 2, xb, wy0, fz + bd / 2, 'timber'); // 窗台橫木
        const lit = ((i * 7 + k * 3 + f * 5) % 5) < 2;
        box(wx0, wy0, Math.min(fz, fz - dir * 0.08), wx1, wy1, Math.max(fz, fz - dir * 0.08), lit ? 'glassHouse' : 'glassDarkH');
        for (const xm of [(wx0 + wx1) / 2]) box(xm - 0.03, wy0, fz - 0.04, xm + 0.03, wy1, fz + 0.04, 'timber');
        box(wx0, (wy0 + wy1) / 2 - 0.03, fz - 0.04, wx1, (wy0 + wy1) / 2 + 0.03, fz + 0.04, 'timber');
        // 百葉窗板（打開貼在兩側）
        for (const sx of [-1, 1]) { const sxx = sx < 0 ? wx0 - 0.03 : wx1 + 0.03; box(Math.min(sxx, sxx + sx * 0.34), wy0, fz + dir * 0.02, Math.max(sxx, sxx + sx * 0.34), wy1, fz + dir * 0.09, i % 2 ? 'oak' : 'oakDark'); }
        if (lit) W.glow(scene, (wx0 + wx1) / 2, (wy0 + wy1) / 2, fz + dir * 0.3, 1.6, 0xffb860, 0.3);
      } else {
        const up = (k === 0) === (f === 0);
        beamFace(face, xa + bw / 2, up ? ya : yb, xb - bw / 2, up ? yb : ya, 0.17, bd, 'timber');
      }
    }
  }
  // 山牆上的木構：沿屋頂斜邊、中柱、橫梁
  beamFace(face, x0, h, cx, h + rise, 0.2, bd, 'timber'); beamFace(face, cx, h + rise, x1, h, 0.2, bd, 'timber');
  box(cx - bw / 2, h, fz - bd / 2, cx + bw / 2, h + rise, fz + bd / 2, 'timber');
  box(x0 + w * 0.2, h + rise * 0.45 - 0.1, fz - bd / 2, x1 - w * 0.2, h + rise * 0.45 + 0.1, fz + bd / 2, 'timber');
  // 山牆上的小窗
  { const wy = h + rise * 0.15; const lit = i % 2 === 0; box(cx - 0.75, wy, Math.min(fz, fz - dir * 0.08), cx - 0.2, wy + 0.8, Math.max(fz, fz - dir * 0.08), lit ? 'glassHouse' : 'glassDarkH'); box(cx + 0.2, wy, Math.min(fz, fz - dir * 0.08), cx + 0.75, wy + 0.8, Math.max(fz, fz - dir * 0.08), lit ? 'glassHouse' : 'glassDarkH'); }
  // 一樓：拱形木門、店面窗、門燈
  const sf = zf + dir * 0.02, dxm = i % 2 ? x0 + 1.4 : x1 - 1.4;
  {
    const dw = 1.2, dh = 2.3;
    box(dxm - dw / 2 - 0.2, 0, Math.min(sf, sf + dir * 0.12), dxm + dw / 2 + 0.2, dh + 0.35, Math.max(sf, sf + dir * 0.12), 'trim');
    box(dxm - dw / 2, 0.15, Math.min(sf, sf + dir * 0.14), dxm + dw / 2, dh, Math.max(sf, sf + dir * 0.14), 'oakDark');
    for (const y of [0.6, 1.7]) box(dxm - dw / 2, y, Math.min(sf, sf + dir * 0.17), dxm + dw / 2, y + 0.07, Math.max(sf, sf + dir * 0.17), 'iron');
    const sx0 = i % 2 ? dxm + 1.2 : x0 + 0.9, sx1 = i % 2 ? x1 - 0.9 : dxm - 1.2;
    if (sx1 - sx0 > 1) {
      box(sx0 - 0.15, 0.85, Math.min(sf, sf + dir * 0.1), sx1 + 0.15, 2.65, Math.max(sf, sf + dir * 0.1), 'trim');
      box(sx0, 1.0, Math.min(sf, sf + dir * 0.14), sx1, 2.5, Math.max(sf, sf + dir * 0.14), i % 3 ? 'glassHouse' : 'glassDarkH');
      for (let x = sx0 + 0.5; x < sx1 - 0.2; x += 0.5) box(x - 0.025, 1.0, Math.min(sf, sf + dir * 0.17), x + 0.025, 2.5, Math.max(sf, sf + dir * 0.17), 'timber');
      if (i % 3) W.glow(scene, (sx0 + sx1) / 2, 1.8, sf + dir * 0.4, 2.2, 0xffb05a, 0.28);
      // 遮雨棚
      add(P(new THREE.BoxGeometry(sx1 - sx0 + 0.6, 0.05, 1.0), { x: (sx0 + sx1) / 2, y: 2.85, z: sf + dir * 0.45, rx: dir * 0.35 }), i % 2 ? 'canvasC' : 'oak');
    }
    // 門邊的壁燈
    const lx = dxm + (i % 2 ? -1 : 1) * 1.0;
    box(lx - 0.12, 2.5, Math.min(sf, sf + dir * 0.36), lx + 0.12, 2.85, Math.max(sf, sf + dir * 0.36), 'glassHouse');
    W.glow(scene, lx, 2.68, sf + dir * 0.3, 1.6, 0xffc070, 0.45);
    // 吊招牌
    if (i % 2 === 0) {
      const ax = new THREE.BoxGeometry(0.05, 0.05, 1.1); P(ax, { x: dxm + (i % 4 ? 1 : -1) * 1.6, y: 3.0, z: sf + dir * 0.55 }); add(ax, 'iron');
      add(P(new THREE.BoxGeometry(0.06, 0.6, 0.8), { x: dxm + (i % 4 ? 1 : -1) * 1.6, y: 2.6, z: sf + dir * 0.75 }), 'oak');
    }
  }
}

// ---------- 觀影館外觀 ----------
const LIGHTS = []; // 借用殿堂的光源：[{ x, y, z, d, off:[色, 強度], on:[色, 強度], flick }]
function theaterHall(scene) {
  const H = TH0, t = H.t, gz = (H.z0 + H.z1) / 2;
  // 階梯山牆的輪廓（u = z），比屋頂高出 0.7m
  const stepped = () => {
    const pts = [[H.z0, 0], [H.z1, 0], [H.z1, H.eave]];
    const N = 6, half = (H.z1 - H.z0) / 2, sw = half / (N + 0.5);
    const hAt = (z) => roofY(z) + 0.9;
    let y = H.eave;
    for (let k = 0; k < N; k++) { const z = H.z1 - k * sw; const ny = hAt(z - sw); pts.push([z, ny]); pts.push([z - sw, ny]); y = ny; }
    const apex = H.ridge + 2.2;
    pts.push([gz + sw / 2, apex]); pts.push([gz - sw / 2, apex]);
    for (let k = N - 1; k >= 0; k--) { const z = H.z0 + k * sw; const ny = hAt(z + sw); pts.push([z + sw, ny]); pts.push([z, ny]); }
    pts.push([H.z0, H.eave]);
    return { pts, N, sw, hAt, apex };
  };
  const sg = stepped();
  // 東面（入口）：圓拱大門、兩扇尖拱長窗、山牆上的圓窗
  const door = { z0: gz - 2.2, z1: gz + 2.2, ys: 4.2 };
  const winE = [[gz - 8.4, gz - 7.0], [gz + 7.0, gz + 8.4]];
  const rose = { y: 14.5, r: 1.7 };
  {
    const holes = [archPath(door.z0, door.z1, 0, door.ys, false)];
    for (const [a, b] of winE) holes.push(archPath(a, b, 3.2, 7.4, true));
    const rh = new THREE.Path(); rh.absarc(gz, rose.y, rose.r, 0, Math.PI * 2, true); holes.push(rh);
    // 門的開口碰到地面：把外框在門的位置往上折
    const o = sg.pts.slice();
    const sh = new THREE.Shape();
    sh.moveTo(H.z0, 0); sh.lineTo(door.z0, 0); sh.lineTo(door.z0, door.ys); sh.absarc(gz, door.ys, 2.2, Math.PI, 0, true); sh.lineTo(door.z1, 0);
    for (const [u, y] of o.slice(1)) sh.lineTo(u, y);
    for (const h of holes.slice(1)) sh.holes.push(h);
    const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 18 });
    g.applyMatrix4(new THREE.Matrix4().set(0, 0, -1, H.x1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1)); add(g, 'hStone');
  }
  // 西面（螢幕牆）：只有山牆上的圓窗
  {
    const rh = new THREE.Path(); rh.absarc(gz, rose.y, rose.r * 0.8, 0, Math.PI * 2, true);
    holedWall({ axis: 'z', at: H.x0 + t }, sg.pts, [rh], t, 'hStone');
  }
  // 南北側牆：尖拱長窗（北牆中間是壁爐，不開窗）
  const trussX = [-105, -110, -115, -120, -125, -130];
  const winX = [-107.5, -112.5, -122.5, -127.5];
  for (const [z, north] of [[H.z0, true], [H.z1 - t, false]]) {
    const holes = winX.map((x) => archPath(x - 0.75, x + 0.75, 3.4, 7.3, true));
    if (!north) holes.splice(2, 0, archPath(-118.25, -116.75, 3.4, 7.3, true));
    holedWall({ axis: 'x', at: z }, [[H.x0, 0], [H.x1, 0], [H.x1, H.eave], [H.x0, H.eave]], holes, t, 'hStone');
    // 扶壁
    const zo = north ? z : z + t, s = north ? -1 : 1;
    for (const x of [...trussX, H.x0 + 0.8]) {
      if (x === H.x0 + 0.8) continue;
      box(x - 0.55, 0, Math.min(zo, zo + s * 1.4), x + 0.55, 6.5, Math.max(zo, zo + s * 1.4), 'hStone', 'nocam');
      box(x - 0.55, 6.5, Math.min(zo, zo + s * 0.8), x + 0.55, 9.6, Math.max(zo, zo + s * 0.8), 'hStone', 'nocam');
      add(P(new THREE.BoxGeometry(1.15, 0.35, 1.0), { x, y: 6.55, z: zo + s * 1.0, rx: -s * 0.75 }), 'trim');
      add(P(new THREE.BoxGeometry(1.15, 0.35, 0.7), { x, y: 9.62, z: zo + s * 0.5, rx: -s * 0.75 }), 'trim');
      W.walls.push({ x0: x - 0.55, x1: x + 0.55, z0: Math.min(zo, zo + s * 1.4), z1: Math.max(zo, zo + s * 1.4), y0: 0, y1: 10 });
    }
    // 牆頂簷口、牆腳
    box(H.x0, H.eave - 0.35, Math.min(zo, zo + s * 0.35), H.x1, H.eave, Math.max(zo, zo + s * 0.35), 'trim');
    box(H.x0, 0, Math.min(zo, zo + s * 0.3), H.x1, 0.8, Math.max(zo, zo + s * 0.3), 'trim', 'nocam');
  }
  // 窗戶玻璃：外面看是暖光、裡面看是夜色
  const glass = (face, path, inOff, outOff, outFlip) => { shapePlane(face, path, outOff, outFlip, 'glassLit'); shapePlane(face, path, inOff, !outFlip, 'glassNight'); };
  for (const x of winX) { glass({ axis: 'x', at: H.z0 }, archPath(x - 0.75, x + 0.75, 3.4, 7.3, true, THREE.Shape), 0.7, 0.5, true); glass({ axis: 'x', at: H.z1 - t }, archPath(x - 0.75, x + 0.75, 3.4, 7.3, true, THREE.Shape), 0.5, 0.7, false); }
  glass({ axis: 'x', at: H.z1 - t }, archPath(-118.25, -116.75, 3.4, 7.3, true, THREE.Shape), 0.5, 0.7, false);
  for (const [a, b] of winE) glass({ axis: 'z', at: H.x1 }, archPath(a, b, 3.2, 7.4, true, THREE.Shape), 0.7, 0.5, true);
  { const c = new THREE.Shape(); c.absarc(gz, rose.y, rose.r, 0, Math.PI * 2, false); glass({ axis: 'z', at: H.x1 }, c, 0.7, 0.5, true); }
  { const c = new THREE.Shape(); c.absarc(gz, rose.y, rose.r * 0.8, 0, Math.PI * 2, false); glass({ axis: 'z', at: H.x0 + t }, c, 0.5, 0.7, false); }
  // 圓窗石框與輻條（東面）
  {
    const ring = new THREE.TorusGeometry(rose.r + 0.14, 0.2, 8, 40); P(ring, { x: H.x1 + 0.08, y: rose.y, z: gz, ry: Math.PI / 2 }); add(ring, 'trim');
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI; add(P(new THREE.BoxGeometry(0.1, rose.r * 2, 0.1), { x: H.x1 - 0.5, y: rose.y, z: gz, rx: a }), 'trim'); }
    const hub = new THREE.CylinderGeometry(0.35, 0.35, 0.2, 16); P(hub, { x: H.x1 - 0.5, y: rose.y, z: gz, rz: Math.PI / 2 }); add(hub, 'trim');
  }
  // 窗框石材（東面長窗）
  for (const [a, b] of winE) { box(H.x1, 3.0, a - 0.25, H.x1 + 0.18, 3.25, b + 0.25, 'trim'); }
  // 階梯山牆的壓頂石
  {
    const { N, sw, hAt, apex } = sg;
    for (const [x, xo] of [[H.x1, 1], [H.x0, -1]]) {
      for (let k = 0; k < N; k++) for (const [za, zb] of [[H.z1 - (k + 1) * sw, H.z1 - k * sw], [H.z0 + k * sw, H.z0 + (k + 1) * sw]]) {
        const yy = hAt(za < gz ? zb : za);
        box(Math.min(x, x - xo * t) - 0.12, yy, za - 0.08, Math.max(x, x - xo * t) + 0.12, yy + 0.25, zb + 0.08, 'trim');
      }
      box(Math.min(x, x - xo * t) - 0.12, apex, gz - sw / 2 - 0.08, Math.max(x, x - xo * t) + 0.12, apex + 0.25, gz + sw / 2 + 0.08, 'trim');
      const fin = new THREE.ConeGeometry(0.3, 1.4, 4); P(fin, { x: x - xo * t / 2, y: apex + 0.95, z: gz }); add(fin, 'trim');
    }
  }
  // 屋頂（石板瓦；室內是木板）
  for (const s of [-1, 1]) {
    const zE = s < 0 ? H.z0 - 0.7 : H.z1 + 0.7, yE = H.eave - 0.7 * ((H.ridge - H.eave) / ((H.z1 - H.z0) / 2)) + 0.35;
    const zR = gz, yR = H.ridge + 0.35;
    const dz = zR - zE, dy = yR - yE, len = Math.hypot(dz, dy), ang = -Math.atan2(dy, dz);
    add(P(new THREE.BoxGeometry(H.x1 - H.x0 - 0.6, 0.3, len), { x: (H.x0 + H.x1) / 2, y: (yE + yR) / 2 + 0.15, z: (zE + zR) / 2, rx: ang }), 'slate');
    // 室內天花木板：在屋頂下面
    const zi = s < 0 ? IN.z0 : IN.z1, yi = roofY(zi);
    const dz2 = zR - zi, dy2 = H.ridge - yi, len2 = Math.hypot(dz2, dy2);
    add(P(new THREE.BoxGeometry(IN.x1 - IN.x0 + 0.02, 0.06, len2), { x: (IN.x0 + IN.x1) / 2, y: (yi + H.ridge) / 2 - 0.03, z: (zi + zR) / 2, rx: -Math.atan2(dy2, dz2) }), 'roofWood');
  }
  add(P(new THREE.BoxGeometry(H.x1 - H.x0 - 0.6, 0.4, 0.4), { x: (H.x0 + H.x1) / 2, y: H.ridge + 0.55, z: gz, rx: Math.PI / 4 }), 'slate');
  // 屋脊上的小塔樓（鐘樓）
  {
    const x = -118, yb = H.ridge - 0.2;
    box(x - 1.2, yb, gz - 1.2, x + 1.2, yb + 3.6, gz + 1.2, 'timber');
    for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) box(x + a * 1.2 - (a ? 0.04 : 0.8), yb + 1.6, gz + b * 1.2 - (b ? 0.04 : 0.8), x + a * 1.2 + (a ? 0.04 : 0.8), yb + 3.0, gz + b * 1.2 + (b ? 0.04 : 0.8), 'soot');
    const sp = new THREE.ConeGeometry(1.9, 5.6, 8); P(sp, { x, y: yb + 3.6 + 2.8, z: gz, ry: Math.PI / 8 }); add(sp, 'slate');
    const ball = new THREE.SphereGeometry(0.2, 10, 8); P(ball, { x, y: yb + 9.6, z: gz }); add(ball, 'brass');
    add(P(new THREE.BoxGeometry(0.05, 1.2, 0.05), { x, y: yb + 10.2, z: gz }), 'iron');
  }
  // 兩座前角圓塔（錐形石板瓦頂）
  for (const z of [H.z0, H.z1]) {
    const x = H.x1, R = 2.9, th = 19;
    W.cyl(R, R + 0.25, th, x, 0, z, 'hStone', 28);
    W.cyl(R + 0.35, R + 0.35, 0.5, x, th - 0.2, z, 'trim', 28);
    for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; box(x + Math.cos(a) * R - 0.12, 2.5, z + Math.sin(a) * R - 0.12, x + Math.cos(a) * R + 0.12, 2.8, z + Math.sin(a) * R + 0.12, 'trim'); }
    const cone = new THREE.ConeGeometry(R + 0.6, 8.5, 28); P(cone, { x, y: th + 0.3 + 4.25, z }); add(cone, 'slate');
    const ball = new THREE.SphereGeometry(0.18, 10, 8); P(ball, { x, y: th + 8.85, z }); add(ball, 'brass');
    add(P(new THREE.BoxGeometry(0.06, 1.4, 0.06), { x, y: th + 9.5, z }), 'iron');
    // 箭孔窗（透出暖光）
    for (const [y, a] of [[6, 0.35], [11, -0.35], [15.4, 0]]) {
      const ax = x + Math.cos(a) * (R + 0.02), az = z + Math.sin(a) * (R + 0.02) * (z < 15 ? -1 : 1) * -1;
      add(P(new THREE.BoxGeometry(0.06, 1.3, 0.28), { x: ax, y: y + 0.65, z: az, ry: -a * (z < 15 ? -1 : 1) }), 'glassLit');
    }
    W.walls.push({ x0: x - R, x1: x + R, z0: z - R, z1: z + R, y0: 0, y1: 30, ghost: true });
    W.camBlock.push({ x0: x - R * 0.8, x1: x + R * 0.8, z0: z - R * 0.8, z1: z + R * 0.8, y0: 0, y1: 28 });
  }
  // 羅馬式大門：三層退縮的拱圈、門框、敞開的鐵件木門
  {
    for (let k = 0; k < 3; k++) {
      const rr = 2.2 + 0.32 * (k + 1), xo = H.x1 + 0.02 + k * 0.0;
      const ring = new THREE.Shape(); ring.absarc(0, 0, rr + 0.3, 0, Math.PI, false); ring.lineTo(-rr, 0); ring.absarc(0, 0, rr, Math.PI, 0, true); ring.lineTo(rr + 0.3, 0);
      const g = new THREE.ExtrudeGeometry(ring, { depth: 0.3 + (2 - k) * 0.25, bevelEnabled: false, curveSegments: 24 });
      g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, xo, 0, 1, 0, door.ys, -1, 0, 0, gz, 0, 0, 0, 1)); add(g, 'trim');
      for (const s of [-1, 1]) { const cz = gz + s * (rr + 0.15); const col = new THREE.CylinderGeometry(0.15, 0.15, door.ys, 12); P(col, { x: xo + 0.15, y: door.ys / 2, z: cz }); add(col, 'trim'); const cap = new THREE.BoxGeometry(0.5, 0.25, 0.5); P(cap, { x: xo + 0.15, y: door.ys - 0.1, z: cz }); add(cap, 'trim'); }
    }
    const lint = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 0.85), new THREE.MeshStandardMaterial({ map: T.textTexture(['MAUERHALLE'], { w: 2048, h: 240, font: '600 160px "Cinzel", serif', color: '#2f2b26', letter: 34, fit: 1900 }), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, roughness: 0.9 }));
    lint.position.set(H.x1 + 0.04, 8.25, gz); lint.rotation.y = Math.PI / 2; scene.add(lint);
    box(H.x1, 7.65, gz - 3.8, H.x1 + 0.22, 7.8, gz + 3.8, 'trim'); box(H.x1, 8.7, gz - 3.8, H.x1 + 0.22, 8.85, gz + 3.8, 'trim');
    const cr = new THREE.PlaneGeometry(2.6, 2.6); P(cr, { x: H.x1 + 0.05, y: 10.4, z: gz, ry: Math.PI / 2 }); add(cr, 'crestGold');
    // 兩扇向內敞開的門
    for (const s of [-1, 1]) {
      const zh = gz + s * 2.15, x0 = H.x1 - t - 2.1, x1 = H.x1 - t + 0.0;
      box(x0, 0.15, Math.min(zh, zh - s * 0.14), x1, 5.2, Math.max(zh, zh - s * 0.14), 'oakDark');
      for (const y of [0.8, 2.4, 4.0]) box(x0 - 0.02, y, Math.min(zh, zh - s * 0.18), x1, y + 0.12, Math.max(zh, zh - s * 0.18), 'iron');
      const ring = new THREE.TorusGeometry(0.16, 0.025, 6, 16); P(ring, { x: x0 + 0.4, y: 2.0, z: zh - s * 0.2 }); add(ring, 'iron');
    }
    // 門檻
    box(H.x1 - t, 0, door.z0, H.x1 + 0.6, 0.27, door.z1, 'trim');
    W.floors.push({ x0: H.x1 - t - 0.1, x1: H.x1 + 0.6, z0: door.z0, z1: door.z1, y: 0.27 });
  }
  // 立面上的長旗與火把
  hangBanner(scene, H.x1 + 0.35, 10.0, gz - 4.6, 1.7, 5.6, Math.PI / 2, 'bannerG', 0.04);
  hangBanner(scene, H.x1 + 0.35, 10.0, gz + 4.6, 1.7, 5.6, Math.PI / 2, 'bannerG', 0.04);
  torch(scene, H.x1, 3.6, gz - 3.3, 1, 0); torch(scene, H.x1, 3.6, gz + 3.3, 1, 0);
  // 碰撞：牆身（門留開口）
  W.walls.push({ x0: H.x0, x1: H.x0 + t, z0: H.z0, z1: H.z1, y0: 0, y1: 30, ghost: true });
  W.walls.push({ x0: H.x0, x1: H.x1, z0: H.z0, z1: H.z0 + t, y0: 0, y1: 30, ghost: true });
  W.walls.push({ x0: H.x0, x1: H.x1, z0: H.z1 - t, z1: H.z1, y0: 0, y1: 30, ghost: true });
  W.walls.push({ x0: H.x1 - t, x1: H.x1, z0: H.z0, z1: door.z0, y0: 0, y1: 30, ghost: true });
  W.walls.push({ x0: H.x1 - t, x1: H.x1, z0: door.z1, z1: H.z1, y0: 0, y1: 30 });
  W.walls.push({ x0: H.x1 - t - 2.1, x1: H.x1 - t, z0: door.z0 - 0.2, z1: door.z0 + 0.05, y0: 0, y1: 6 }, { x0: H.x1 - t - 2.1, x1: H.x1 - t, z0: door.z1 - 0.05, z1: door.z1 + 0.2, y0: 0, y1: 6 });
  for (const c of [[H.x0, H.x0 + t, H.z0, H.z1], [H.x0, H.x1, H.z0, H.z0 + t], [H.x0, H.x1, H.z1 - t, H.z1], [H.x1 - t, H.x1, H.z0, door.z0], [H.x1 - t, H.x1, door.z1, H.z1]]) W.camBlock.push({ x0: c[0], x1: c[1], z0: c[2], z1: c[3], y0: 0, y1: 30 });
  W.camBlock.push({ x0: H.x1 - t, x1: H.x1, z0: door.z0, z1: door.z1, y0: door.ys + 2.2, y1: 30 });
  // 光源（借用）：立面火把
  LIGHTS.push({ x: H.x1 + 3.2, y: 5, z: gz, d: 30, off: [0xffa858, 110], on: [0xffa858, 110], flick: 0.5 });
}

// ---------- 觀影館室內 ----------
function theaterInterior(scene) {
  const H = TH0, gz = (H.z0 + H.z1) / 2;
  // 地面：石板，中央走道鋪木板
  box(IN.x0, 0, IN.z0, IN.x1 + 0.0, 0.15, IN.z1, 'flagstone');
  W.floors.push({ x0: IN.x0, x1: IN.x1, z0: IN.z0, z1: IN.z1, y: 0.15 });
  // 內牆面：暖色石材的薄面層（不與外牆共面）、牆腳石凳、腰線
  box(IN.x0, 0.15, IN.z0, IN.x1, H.eave - 0.4, IN.z0 + 0.02, 'hStoneIn');
  box(IN.x0, 0.15, IN.z1 - 0.02, IN.x1, H.eave - 0.4, IN.z1, 'hStoneIn');
  for (const [z0, z1] of [[IN.z0, IN.z0 + 0.45], [IN.z1 - 0.45, IN.z1]]) { box(IN.x0, 0.15, z0, IN.x1, 0.6, z1, 'trim', 'nocam'); W.walls.push({ x0: IN.x0, x1: IN.x1, z0, z1, y0: 0, y1: 0.6, st: 0.55 }); }
  for (const [z0, z1] of [[IN.z0, IN.z0 + 0.12], [IN.z1 - 0.12, IN.z1]]) box(IN.x0, 2.8, z0, IN.x1, 3.0, z1, 'trim');
  // 窗洞內側的石材收邊（讓窗戶有深度）：側牆窗下的窗台
  for (const x of [-107.5, -112.5, -122.5, -127.5]) for (const [z0, z1] of [[IN.z0, IN.z0 + 0.3], [IN.z1 - 0.3, IN.z1]]) box(x - 0.95, 3.2, z0, x + 0.95, 3.4, z1, 'trim');
  box(-118.45, 3.2, IN.z1 - 0.3, -116.55, 3.4, IN.z1, 'trim');
  // 錘式木桁架
  const trussX = [-105, -110, -115, -120, -125, -130];
  const slope = (H.ridge - H.eave) / ((H.z1 - H.z0) / 2);
  for (const x of trussX) {
    for (const s of [-1, 1]) {
      const zw = s < 0 ? IN.z0 : IN.z1, k = -s; // k：往室內的方向
      const ry = roofY(zw);
      // 石牛腿
      add(P(new THREE.BoxGeometry(0.5, 0.5, 0.5), { x, y: 5.9, z: zw + k * 0.22 }), 'trim');
      add(P(new THREE.BoxGeometry(0.42, 0.3, 0.42), { x, y: 5.55, z: zw + k * 0.17 }), 'trim');
      // 牆柱
      box(x - 0.16, 6.15, Math.min(zw, zw + k * 0.32), x + 0.16, ry, Math.max(zw, zw + k * 0.32), 'timber');
      // 錘梁（水平外挑）
      const zh = zw + k * 2.4;
      box(x - 0.17, ry - 0.2, Math.min(zw, zh), x + 0.17, ry + 0.2, Math.max(zw, zh), 'timber');
      // 錘柱
      const yHP = ry + 3.0;
      box(x - 0.15, ry + 0.2, Math.min(zh, zh - k * 0.3), x + 0.15, yHP, Math.max(zh, zh - k * 0.3), 'timber');
      // 下弧形斜撐：牆柱 → 錘梁端
      curved([[x, 6.4, zw + k * 0.3], [x, ry - 0.2, zw + k * 0.3], [x, ry - 0.2, zh - k * 0.2]], 0.12, 'timber');
      // 錘梁端的垂飾（雕花）
      const pend = new THREE.CylinderGeometry(0.12, 0.05, 0.6, 8); P(pend, { x, y: ry - 0.55, z: zh }); add(pend, 'timber');
      const knob = new THREE.SphereGeometry(0.1, 8, 6); P(knob, { x, y: ry - 0.9, z: zh }); add(knob, 'brass');
      // 主椽（沿屋面）
      beamZY(x, zw, ry - 0.25, gz, H.ridge - 0.25, 0.3, 0.3, 'timber');
      // 上弧形斜撐：錘柱頂 → 領梁
      const yC = H.ridge - 6.2, zC = gz + (s < 0 ? -1 : 1) * ((H.ridge - 0.3 - yC) / slope);
      curved([[x, yHP, zh - k * 0.15], [x, yC, zh - k * 0.15], [x, yC - 0.1, gz]], 0.13, 'timber');
      void zC;
    }
    // 領梁、中柱
    const yC = H.ridge - 6.2, half = (H.ridge - 0.3 - yC) / slope;
    box(x - 0.17, yC - 0.2, gz - half, x + 0.17, yC + 0.2, gz + half, 'timber');
    box(x - 0.13, yC + 0.2, gz - 0.13, x + 0.13, H.ridge - 0.2, gz + 0.13, 'timber');
    for (const s of [-1, 1]) beamZY(x, gz, yC + 1.6, gz + s * half * 0.6, yC + 0.2, 0.16, 0.16, 'timber');
  }
  // 檁條（沿 x 方向）與脊梁
  for (const s of [-1, 1]) for (const f of [0.22, 0.48, 0.74]) {
    const z = s < 0 ? IN.z0 + f * (gz - IN.z0) : IN.z1 - f * (IN.z1 - gz); const y = roofY(z) - 0.2;
    box(IN.x0, y - 0.16, z - 0.15, IN.x1, y + 0.12, z + 0.15, 'timber');
  }
  box(IN.x0, H.ridge - 0.6, gz - 0.2, IN.x1, H.ridge - 0.1, gz + 0.2, 'timber');
  box(IN.x0, H.eave - 0.5, IN.z0, IN.x1, H.eave + 0.3, IN.z0 + 0.35, 'timber'); box(IN.x0, H.eave - 0.5, IN.z1 - 0.35, IN.x1, H.eave + 0.3, IN.z1, 'timber');
  // 東西兩端的內牆面（暖色石材）
  box(IN.x0, 0.15, IN.z0, IN.x0 + 0.02, H.eave + 2, IN.z1, 'hStoneIn');

  // ---- 兩台螢幕（西牆）：橡木外框、鐵角片與鉚釘、上方的橫楣與編號牌 ----
  const xs = IN.x0 + 0.4;
  // 平台（比地面高 0.4m，可走上去）
  box(IN.x0, 0.15, IN.z0 + 0.45, IN.x0 + 2.6, 0.55, IN.z1 - 0.45, 'oak');
  box(IN.x0 + 2.6, 0.15, IN.z0 + 0.45, IN.x0 + 2.68, 0.58, IN.z1 - 0.45, 'timber');
  W.floors.push({ x0: IN.x0, x1: IN.x0 + 2.68, z0: IN.z0 + 0.45, z1: IN.z1 - 0.45, y: 0.55 });
  // 兩台螢幕中間的石柱
  box(IN.x0, 0.55, gz - 0.62, IN.x0 + 0.75, H.eave - 0.5, gz + 0.62, 'trim', true);
  add(P(new THREE.BoxGeometry(0.95, 0.35, 1.5), { x: IN.x0 + 0.42, y: H.eave - 0.55, z: gz }), 'trim');
  for (const S of TS0) {
    const z0 = S.z - S.w / 2, z1 = S.z + S.w / 2, y0 = S.y - S.h / 2, y1 = S.y + S.h / 2, fw = 0.3;
    box(IN.x0, y0, z0, xs - 0.01, y1, z1, 'screenBlack'); // 螢幕背板
    // 外框
    box(IN.x0, y0 - fw, z0 - fw, xs + 0.14, y0, z1 + fw, 'oakDark'); box(IN.x0, y1, z0 - fw, xs + 0.14, y1 + fw, z1 + fw, 'oakDark');
    box(IN.x0, y0, z0 - fw, xs + 0.14, y1, z0, 'oakDark'); box(IN.x0, y0, z1, xs + 0.14, y1, z1 + fw, 'oakDark');
    box(xs + 0.14, y0 - 0.06, z0 - 0.06, xs + 0.18, y0, z1 + 0.06, 'brass'); box(xs + 0.14, y1, z0 - 0.06, xs + 0.18, y1 + 0.06, z1 + 0.06, 'brass');
    box(xs + 0.14, y0, z0 - 0.06, xs + 0.18, y1, z0, 'brass'); box(xs + 0.14, y0, z1, xs + 0.18, y1, z1 + 0.06, 'brass');
    // 鐵角片＋鉚釘
    for (const [cz, cy] of [[z0, y0], [z1, y0], [z0, y1], [z1, y1]]) {
      const sz = cz === z0 ? 1 : -1, sy = cy === y0 ? 1 : -1;
      box(xs + 0.14, cy - sy * fw, Math.min(cz - sz * fw, cz + sz * 0.5), xs + 0.2, cy + sy * 0.0 - sy * fw + sy * 0.12, Math.max(cz - sz * fw, cz + sz * 0.5), 'iron');
      box(xs + 0.14, Math.min(cy - sy * fw, cy + sy * 0.5), Math.min(cz - sz * fw, cz - sz * fw + sz * 0.12), xs + 0.2, Math.max(cy - sy * fw, cy + sy * 0.5), Math.max(cz - sz * fw, cz - sz * fw + sz * 0.12), 'iron');
      for (const [a, b] of [[0.15, 0.06], [0.35, 0.06], [0.06, 0.25], [0.06, 0.42]]) { const n = new THREE.SphereGeometry(0.03, 6, 4); P(n, { x: xs + 0.21, y: cy - sy * fw + sy * b, z: cz - sz * fw + sz * a }); add(n, 'iron'); }
    }
    // 上方的橫楣與編號牌（I／II）
    box(IN.x0, y1 + fw, z0 - 0.5, xs + 0.35, y1 + fw + 0.45, z1 + 0.5, 'oakDark');
    for (let k = 0; k <= 12; k++) { const z = z0 - 0.3 + k * (S.w + 0.6) / 12; const c = new THREE.BoxGeometry(0.2, 0.18, 0.2); P(c, { x: xs + 0.25, y: y1 + fw - 0.06, z }); add(c, 'oakDark'); }
    const label = S.key === 'a' ? 'I' : 'II';
    const lt = T.textTexture([label], { w: 256, h: 160, font: '700 120px "Cinzel", serif', color: '#e2c27a', letter: 10, fit: 220 });
    const lm = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.56), new THREE.MeshStandardMaterial({ map: lt, transparent: true, depthWrite: false, metalness: 0.7, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    lm.position.set(xs + 0.36, y1 + fw + 0.225, S.z); lm.rotation.y = Math.PI / 2; scene.add(lm);
    // 螢幕下緣的燭台（兩端）
    for (const z of [z0 + 0.5, z1 - 0.5]) {
      W.cyl(0.12, 0.18, 0.12, IN.x0 + 1.6, 0.55, z, 'brass', 10); W.cyl(0.03, 0.04, 1.0, IN.x0 + 1.6, 0.67, z, 'brass', 8); W.cyl(0.12, 0.08, 0.06, IN.x0 + 1.6, 1.67, z, 'brass', 10);
      W.cyl(0.045, 0.045, 0.32, IN.x0 + 1.6, 1.73, z, 'wax', 8); fire(scene, IN.x0 + 1.6, 2.06, z, 0.5, 1.0, 0.45);
      W.walls.push({ x0: IN.x0 + 1.4, x1: IN.x0 + 1.8, z0: z - 0.2, z1: z + 0.2, y0: 0, y1: 2 });
    }
  }
  // 螢幕上方：大型鍍金紋章與兩面長旗
  { const cr = new THREE.PlaneGeometry(4.2, 4.2); P(cr, { x: IN.x0 + 0.04, y: 12.4, z: gz, ry: Math.PI / 2 }); add(cr, 'crestGold'); }
  hangBanner(scene, IN.x0 + 0.8, H.eave - 0.8, gz, 1.0, 5.6, Math.PI / 2, 'bannerG', 0.015);
  // 側牆的長旗（窗與窗之間）與火把
  for (const x of [-110, -120, -130]) for (const [z, ry, nz] of [[IN.z0 + 0.12, 0, 1], [IN.z1 - 0.12, Math.PI, -1]]) {
    torch(scene, x, 4.3, z - nz * 0.1, 0, nz);
  }
  for (const x of [-105, -115, -125]) for (const [z, ry] of [[IN.z0 + 0.36, 0], [IN.z1 - 0.36, Math.PI]]) if (z < gz && x !== -115) hangBanner(scene, x, 5.5, z, 1.3, 3.4, ry, 'bannerG', 0.015);
  // 南牆：三道城牆之名的女神肖像（原創古典油畫，靠螢幕依序是席娜、羅塞、瑪利亞）
  for (const [x, n] of [[-127.5, 'sina'], [-117.5, 'rose'], [-107.5, 'maria']]) portrait(scene, x, IN.z1, n);

  // ---- 壁爐（北牆中央） ----
  {
    const x = -117.5, z = IN.z0;
    box(x - 2.1, 0.15, z, x + 2.1, 0.45, z + 1.5, 'trim', 'nocam');
    box(x - 2.0, 0.45, z, x - 1.4, 2.5, z + 1.1, 'trim'); box(x + 1.4, 0.45, z, x + 2.0, 2.5, z + 1.1, 'trim');
    box(x - 2.2, 2.5, z, x + 2.2, 2.9, z + 1.25, 'trim');
    box(x - 1.4, 0.45, z, x + 1.4, 2.5, z + 0.25, 'soot');
    // 煙罩（往上收）
    const hood = new THREE.CylinderGeometry(0.9, 1.6, 4.2, 4, 1, false); hood.rotateY(Math.PI / 4); hood.scale(1.35, 1, 0.6); P(hood, { x, y: 5.0, z: z + 0.55 }); add(hood, 'hStoneIn');
    box(x - 0.9, 7.1, z, x + 0.9, H.eave - 0.4, z + 0.75, 'hStoneIn');
    for (const [a, b] of [[-0.6, 0.2], [0.5, -0.25]]) { const lg = new THREE.CylinderGeometry(0.11, 0.11, 1.3, 8); P(lg, { x: x + a * 0.3, y: 0.58, z: z + 0.6, rz: Math.PI / 2, ry: b }); add(lg, 'oakDark'); }
    box(x - 0.8, 0.45, z + 0.3, x + 0.8, 0.5, z + 0.95, 'ember');
    for (const dx of [-0.45, 0, 0.45]) fire(scene, x + dx, 0.55, z + 0.62, 2.6 - Math.abs(dx) * 1.5, 0, 0);
    W.glow(scene, x, 1.2, z + 0.9, 4.2, 0xff8a3a, 0.55);
    W.walls.push({ x0: x - 2.2, x1: x + 2.2, z0: z, z1: z + 1.55, y0: 0, y1: 3 });
    // 壁爐上方掛的交叉長槍與盾（原創紋章盾）
    const sh = new THREE.PlaneGeometry(1.5, 1.5); P(sh, { x, y: 4.1, z: z + 0.9 }); add(sh, 'crestGold');
  }

  // ---- 鐵環吊燈（三盞，懸在領梁下） ----
  for (const x of [-107.5, -117.5, -127.5]) {
    const y = 8.4;
    W.cyl(0.02, 0.02, H.ridge - 6.4 - y, x, y + 0.6, gz, 'iron', 4);
    for (const [r, t] of [[1.5, 0.05], [0.8, 0.04]]) { const rg = new THREE.TorusGeometry(r, t, 6, 40); P(rg, { x, y: r > 1 ? y : y + 0.35, z: gz, rx: Math.PI / 2 }); add(rg, 'iron'); }
    for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2; const ch = new THREE.CylinderGeometry(0.012, 0.012, 1.9, 4); const dx = Math.cos(a) * 0.75, dz = Math.sin(a) * 0.75; P(ch, { x: x + dx, y: y + 0.85, z: gz + dz, rz: -Math.atan2(Math.cos(a) * 1.5, 1.7) * 0.5 * 0 }); add(ch, 'iron'); }
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2, cx = x + Math.cos(a) * 1.5, cz = gz + Math.sin(a) * 1.5;
      W.cyl(0.07, 0.05, 0.05, cx, y + 0.04, cz, 'iron', 6);
      W.cyl(0.035, 0.035, 0.24, cx, y + 0.08, cz, 'wax', 6);
      fire(scene, cx, y + 0.34, cz, 0.42, 0.9, 0.35); FLAMES[FLAMES.length - 1].lamp = true;
    }
    LAMP_GLOWS.push(W.glow(scene, x, y + 0.4, gz, 5.5, 0xffb060, 0.22));
    LIGHTS.push({ x, y: y - 0.3, z: gz, d: 22, off: [0xff8a40, 0], on: [0xffd8a8, 70], flick: 0.4 });
  }
  // 其他借用光源：壁爐、兩側火把、入口
  LIGHTS.push({ x: -117.5, y: 1.4, z: IN.z0 + 1.6, d: 14, off: [0xff7a2a, 30], on: [0xff8a3a, 26], flick: 1 });
  LIGHTS.push({ x: -120, y: 4.4, z: IN.z1 - 1.0, d: 14, off: [0xff8a38, 22], on: [0xffb070, 14], flick: 1 });
  LIGHTS.push({ x: -110, y: 4.4, z: IN.z0 + 1.0, d: 14, off: [0xff8a38, 22], on: [0xffb070, 14], flick: 1 });
  LIGHTS.push({ x: -103, y: 7, z: gz, d: 18, off: [0xffa060, 8], on: [0xffe0c0, 40], flick: 0 });

  // ---- 座位：螢幕前 7 排長椅（面向螢幕），後方兩張長餐桌 ----
  const rowX = [-129.2, -127.6, -126.0, -124.4, -122.8, -121.2, -119.6];
  for (const x of rowX) for (const [z0, z1] of [[IN.z0 + 1.0, gz - 1.2], [gz + 1.2, IN.z1 - 1.0]]) pew(x, z0, z1);
  for (const z of [gz - 4.6, gz + 4.6]) messTable(scene, -116.4, -104.2, z);
  // 道具：木桶、木箱、武器架
  barrel(IN.x1 - 0.6, 0.15, IN.z0 + 0.9); barrel(IN.x1 - 1.4, 0.15, IN.z0 + 0.8, 0.34, 0.85); crate(IN.x1 - 0.7, 0.15, IN.z0 + 2.0, 0.8, 0.2);
  barrel(IN.x1 - 0.6, 0.15, IN.z1 - 0.9); crate(IN.x1 - 1.6, 0.15, IN.z1 - 0.8, 0.85, -0.15); crate(IN.x1 - 1.6, 1.0, IN.z1 - 0.8, 0.6, 0.3);
  weaponRack(IN.x1 - 4.2, IN.z1 - 0.55);
  weaponRack(IN.x1 - 4.2, IN.z0 + 0.55);
}

// 長椅（有靠背）：在 x 這一排，從 z0 到 z1；坐的人面向 -x（螢幕）
let pewTpl = null;
function pew(x, z0, z1) {
  const L = z1 - z0, zc = (z0 + z1) / 2, sy = 0.15;
  box(x - 0.22, sy + 0.42, z0, x + 0.22, sy + 0.48, z1, 'oak'); // 座板
  box(x + 0.2, sy + 0.5, z0, x + 0.26, sy + 0.98, z1, 'oak'); // 靠背板
  box(x + 0.18, sy + 0.96, z0 - 0.02, x + 0.29, sy + 1.03, z1 + 0.02, 'oakDark'); // 靠背頂
  box(x - 0.2, sy + 0.12, z0 + 0.2, x + 0.2, sy + 0.18, z1 - 0.2, 'oakDark'); // 下方擱腳橫木
  // 兩端的側板（上緣圓弧）
  pewTpl ||= (() => {
    const s = new THREE.Shape(); s.moveTo(-0.26, 0); s.lineTo(0.3, 0); s.lineTo(0.3, 1.02); s.quadraticCurveTo(0.3, 1.18, 0.14, 1.18); s.lineTo(0.06, 1.18); s.quadraticCurveTo(-0.02, 0.7, -0.26, 0.62); s.lineTo(-0.26, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false, curveSegments: 6 }); g.translate(0, 0, -0.035); return g;
  })();
  for (const z of [z0, z1]) add(P(pewTpl.clone(), { x, y: sy, z: z + (z === z0 ? 0.035 : -0.035) }), 'oakDark');
  const n = Math.max(1, Math.floor(L / 0.72));
  for (let k = 0; k < n; k++) W.seats.push({ x: x - 0.02, y: sy + 0.5, z: z0 + (k + 0.5) * (L / n), ry: -Math.PI / 2 });
  W.walls.push({ x0: x - 0.24, x1: x + 0.3, z0, z1, y0: sy, y1: sy + 1.6, chair: true });
  void zc;
}
// 長餐桌＋兩側長凳（坐的人面向桌子）
function messTable(scene, x0, x1, z) {
  const ty = 0.15 + 0.78;
  box(x0, ty - 0.08, z - 0.55, x1, ty, z + 0.55, 'oak');
  for (const x of [x0 + 0.4, (x0 + x1) / 2, x1 - 0.4]) { box(x - 0.08, 0.15, z - 0.42, x + 0.08, ty - 0.08, z - 0.3, 'oakDark'); box(x - 0.08, 0.15, z + 0.3, x + 0.08, ty - 0.08, z + 0.42, 'oakDark'); box(x - 0.06, 0.4, z - 0.42, x + 0.06, 0.48, z + 0.42, 'oakDark'); }
  W.walls.push({ x0, x1, z0: z - 0.55, z1: z + 0.55, y0: 0, y1: 1.6 });
  for (const s of [-1, 1]) {
    const bz = z + s * 0.95;
    box(x0 + 0.2, 0.15 + 0.4, bz - 0.17, x1 - 0.2, 0.15 + 0.46, bz + 0.17, 'oak');
    for (const x of [x0 + 0.5, (x0 + x1) / 2, x1 - 0.5]) box(x - 0.06, 0.15, bz - 0.14, x + 0.06, 0.55, bz + 0.14, 'oakDark');
    const n = Math.floor((x1 - x0 - 0.4) / 0.78);
    for (let k = 0; k < n; k++) W.seats.push({ x: x0 + 0.2 + (k + 0.5) * ((x1 - x0 - 0.4) / n), y: 0.15 + 0.5, z: bz, ry: s < 0 ? 0 : Math.PI });
    W.walls.push({ x0: x0 + 0.2, x1: x1 - 0.2, z0: bz - 0.17, z1: bz + 0.17, y0: 0.15, y1: 1.75, chair: true });
  }
  // 桌上的燭台、木杯、攤開的地圖
  for (const x of [x0 + 1.6, (x0 + x1) / 2, x1 - 1.6]) {
    W.cyl(0.08, 0.1, 0.05, x, ty, z, 'brass', 10); W.cyl(0.035, 0.035, 0.22, x, ty + 0.05, z, 'wax', 8);
    fire(scene, x, ty + 0.28, z, 0.38, 0.9, 0.4);
  }
  for (let k = 0; k < 7; k++) { const x = x0 + 0.9 + k * (x1 - x0 - 1.8) / 6, zz = z + ((k % 2) ? 0.32 : -0.32); W.cyl(0.055, 0.05, 0.14, x, ty, zz, 'oakDark', 8); }
  add(P(new THREE.BoxGeometry(1.1, 0.01, 0.7), { x: (x0 + x1) / 2 + 2.4, y: ty + 0.005, z, ry: 0.2 }), 'canvasC');
}
// 武器架（長槍）：靠在牆邊
function weaponRack(x, z) {
  const dz = z < 15 ? 1 : -1;
  box(x - 1.2, 0.15, z - 0.1, x + 1.2, 0.3, z + 0.1, 'oakDark');
  box(x - 1.2, 1.6, z - 0.06, x + 1.2, 1.7, z + 0.06, 'oakDark');
  for (const s of [-1, 1]) box(x + s * 1.15 - 0.05, 0.15, z - 0.06, x + s * 1.15 + 0.05, 1.8, z + 0.06, 'oakDark');
  for (let k = 0; k < 6; k++) {
    const xx = x - 0.95 + k * 0.38;
    const sp = new THREE.CylinderGeometry(0.022, 0.022, 2.6, 6); P(sp, { x: xx, y: 1.45, z: z + dz * 0.02, rx: -dz * 0.06 }); add(sp, 'oak');
    const tip = new THREE.ConeGeometry(0.045, 0.32, 4); P(tip, { x: xx, y: 2.9, z: z - dz * 0.06 }); add(tip, 'iron');
  }
  W.walls.push({ x0: x - 1.25, x1: x + 1.25, z0: z - 0.2, z1: z + 0.2, y0: 0, y1: 3 });
}

// ---------- 壁上昇降機（外城牆內側，裝備庫北邊）----------
// 作品裡城牆上用來運送人員、砲彈的木造昇降台：牆頂有吊臂與絞盤，兩根導柱貼著牆面
// 每個瀏覽器各自模擬（不經伺服器）：站上去約 1 秒就往另一端走，人在另一端靠近時會自動開過來
let WATER_T = null;
export const LIFT = { x0: -76.4, x1: -73.5, z0: -2.8, z1: 0.2, bot: 0.35, top: RINGS[0].h + 0.06, gx1: RINGS[0].x0 + 0.82 };
const LIFT_V = 4.2, LIFT_WAIT = 1.0;
const LS = { y: LIFT.bot, dir: 0, ride: 0, mesh: null, ropes: [], wheel: [] };
function wallLift(scene) {
  const L = LIFT, cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2, w = L.x1 - L.x0, d = L.z1 - L.z0, top = RINGS[0].h;
  const mat = (k) => W.mats[k].mat;
  // 牆面上的兩根導柱與每 5m 一道的固定鐵件
  for (const z of [L.z0 - 0.22, L.z1 + 0.22]) {
    box(L.x1 + 0.05, 0, z - 0.17, L.x1 + 0.4, top + 0.4, z + 0.17, 'tWoodD');
    for (let y = 2; y < top; y += 5) box(L.x1 + 0.38, y, z - 0.22, L.x1 + 0.5, y + 0.25, z + 0.22, 'gunIron');
    W.walls.push({ x0: L.x1 + 0.05, x1: L.x1 + 0.4, z0: z - 0.17, z1: z + 0.17, y0: 0, y1: top + 0.4 });
  }
  // 底部：石砌台座＋木牌
  box(L.x0 - 0.2, 0.15, L.z0 - 0.4, L.x1 + 0.05, 0.2, L.z1 + 0.4, 'trim');
  {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.5), new THREE.MeshStandardMaterial({ map: T.textTexture([{ t: '昇降機', font: '700 150px "Noto Serif TC", "PMingLiU", serif' }], { w: 900, h: 260, font: '700 150px "Noto Serif TC", serif', color: '#ecd9a6', letter: 26, bg: '#3a2617', border: '#b8954a', fit: 780 }), roughness: 0.85, emissive: 0xffffff, emissiveIntensity: 0.25 }));
    sign.material.emissiveMap = sign.material.map;
    sign.position.set(L.x0 - 0.05, 3.1, L.z1 + 0.62); sign.rotation.y = -Math.PI / 2; scene.add(sign);
    W.cyl(0.07, 0.07, 3.3, L.x0 - 0.05, 0.15, L.z1 + 0.62, 'oakDark', 6);
  }
  // 牆頂：兩座 A 字吊架＋往城內伸出的吊臂、滑輪，旁邊是絞盤
  const ay = top + 0.06, armY = top + 5.2;
  for (const z of [L.z0 - 0.1, L.z1 + 0.1]) {
    for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(0.26, 5.4, 0.26); P(g, { x: -71.4 + s * 0.7, y: ay + 2.6, z, rz: -s * 0.14 }); add(g, 'tWoodD'); }
    box(-72.2, ay, z - 0.15, -70.6, ay + 0.3, z + 0.15, 'tWoodD');
    W.walls.push({ x0: -72.2, x1: -70.6, z0: z - 0.2, z1: z + 0.2, y0: ay, y1: ay + 5 });
  }
  box(cx - 0.2, armY - 0.2, L.z0 - 0.3, -70.3, armY + 0.2, L.z0 + 0.05, 'tWoodD');
  box(cx - 0.2, armY - 0.2, L.z1 - 0.05, -70.3, armY + 0.2, L.z1 + 0.3, 'tWoodD');
  box(cx - 0.3, armY + 0.2, L.z0 - 0.3, cx + 0.3, armY + 0.4, L.z1 + 0.3, 'tWoodD');
  for (const z of [L.z0 + 0.2, L.z1 - 0.2]) { const g = new THREE.CylinderGeometry(0.3, 0.3, 0.12, 16); P(g, { x: cx, y: armY - 0.35, z, rx: Math.PI / 2 }); add(g, 'gunIron'); }
  // 絞盤：大木輪（會隨昇降轉動）
  for (const z of [L.z0 + 0.1, L.z1 - 0.1]) {
    const wheel = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.09, 6, 24), mat('tWood')); wheel.add(rim);
    for (let k = 0; k < 4; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.1, 0.1), mat('tWoodD')); sp.rotation.z = k * Math.PI / 4; wheel.add(sp); }
    wheel.position.set(-68.4, ay + 1.45, z); scene.add(wheel); LS.wheel.push(wheel);
  }
  { const g = new THREE.CylinderGeometry(0.14, 0.14, d + 0.4, 10); P(g, { x: -68.4, y: ay + 1.45, z: cz, rx: Math.PI / 2 }); add(g, 'gunIron'); }
  for (const z of [L.z0 - 0.15, L.z1 + 0.15]) box(-68.55, ay, z - 0.12, -68.25, ay + 1.5, z + 0.12, 'tWoodD');
  W.walls.push({ x0: -69.8, x1: -67, z0: L.z0 - 0.3, z1: L.z1 + 0.3, y0: ay, y1: ay + 2.8 });
  // 牆頂到吊臂的吊索（固定）
  { const g = new THREE.CylinderGeometry(0.03, 0.03, Math.hypot(cx + 68.4, armY - ay - 1.45), 4); P(g, { x: (cx - 68.4) / 2, y: (armY + ay + 1.45) / 2, z: cz, rz: Math.atan2(cx + 68.4, armY - ay - 1.45) }); add(g, 'straw'); }
  // 昇降台本體（會動）：木甲板＋鐵框＋兩側欄杆＋頂上吊架
  const plat = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), mat('tWood')); deck.position.y = -0.1; plat.add(deck);
  for (const s of [-1, 1]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.14, 0.1), mat('gunIron')); edge.position.set(0, -0.14, s * (d / 2 + 0.02)); plat.add(edge);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 0.1), mat('tWoodD')); rail.position.set(0, 1.05, s * (d / 2 - 0.05)); plat.add(rail);
    const mid = rail.clone(); mid.position.y = 0.55; plat.add(mid);
    for (const u of [-w / 2 + 0.05, 0, w / 2 - 0.05]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.1), mat('tWoodD')); p.position.set(u, 0.55, s * (d / 2 - 0.05)); plat.add(p); }
    const up = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.5, 0.12), mat('gunIron')); up.position.set(0, 1.25, s * (d / 2 - 0.05)); plat.add(up);
  }
  const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, d), mat('gunIron')); yoke.position.set(0, 2.5, 0); plat.add(yoke);
  plat.position.set(cx, LS.y, cz); scene.add(plat); LS.mesh = plat;
  // 牆頂跳板（昇降台到步道）
  box(L.x1, top - 0.14, L.z0, -71.6, top + 0.06, L.z1, 'tWood');
  W.floors.push({ x0: L.x1 - 0.05, x1: -71.4, z0: L.z0, z1: L.z1, y: L.top });
  // 吊索（每幀依高度拉長）：從昇降台頂上吊架到吊臂滑輪
  for (const z of [L.z0 + 0.2, L.z1 - 0.2]) {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 4), mat('straw'));
    r.position.set(cx, 0, z); scene.add(r); LS.ropes.push(r);
  }
  LS.armY = armY - 0.35;
  posLift();
}
function posLift() {
  if (!LS.mesh) return;
  LS.mesh.position.y = LS.y;
  const y0 = LS.y + 2.5, len = Math.max(0.1, LS.armY - y0);
  for (const r of LS.ropes) { r.scale.y = len; r.position.y = y0 + len / 2; }
  for (const w of LS.wheel) w.rotation.z = -LS.y * 0.8;
}
const onDeck = (p, m = 0) => p.x > LIFT.x0 - m && p.x < LIFT.x1 + m && p.z > LIFT.z0 - m && p.z < LIFT.z1 + m;
// 腳下的高度（昇降台甲板），站不到就回傳 -Infinity
export function liftGround(x, z, y) {
  if (x > LIFT.x0 && x < LIFT.x1 && z > LIFT.z0 && z < LIFT.z1 && LS.y <= y + 0.55) return LS.y;
  return -Infinity;
}
// 牆頂步道的「不擋」範圍：吊臂下的跳板與昇降台
export const liftExempt = (p) => p.x < LIFT.gx1 + 0.05 && p.x > LIFT.x0 - 0.5 && p.z > LIFT.z0 - 0.3 && p.z < LIFT.z1 + 0.3 && p.y > LIFT.top - 1.5;
// p：自己的位置；flying：正在用立體機動裝置飛（不搭載、不限制）
export function stepLift(dt, p, flying) {
  if (!LS.mesh) return;
  const L = LIFT, riding = !flying && onDeck(p) && Math.abs(p.y - LS.y) < 0.6;
  const atBot = LS.y <= L.bot + 1e-3, atTop = LS.y >= L.top - 1e-3;
  if (LS.dir === 0) {
    // 到站後要先下台再上來才會再開（不會把人又載回去）
    if (riding && !LS.hold && (atBot || atTop)) { LS.ride += dt; if (LS.ride > LIFT_WAIT) { LS.dir = atBot ? 1 : -1; LS.ride = 0; LS.hold = true; } }
    else if (!riding) {
      LS.ride = 0; LS.hold = false;
      // 呼叫：人在另一端的乘降處附近
      const near = Math.abs(p.z - (L.z0 + L.z1) / 2) < 5 && p.x > L.x0 - 5 && p.x < L.gx1 + 0.5;
      if (!flying && near && atTop && p.y < 3) LS.dir = -1;
      else if (!flying && near && atBot && Math.abs(p.y - L.top) < 0.8) LS.dir = 1;
    }
  }
  if (LS.dir) {
    const prev = LS.y;
    // 起步與到站時放慢
    const k = Math.min(1, 0.3 + Math.min(LS.y - L.bot, L.top - LS.y) / 3);
    LS.y = Math.max(L.bot, Math.min(L.top, LS.y + LS.dir * LIFT_V * k * dt));
    if (LS.y === L.bot || LS.y === L.top) LS.dir = 0;
    if (riding) p.y += LS.y - prev;
  }
  posLift();
}
// 走路之後呼叫：欄杆限制
export function liftConstrain(p, flying) {
  if (!LS.mesh || flying) return;
  const L = LIFT, riding = onDeck(p) && Math.abs(p.y - LS.y) < 0.6;
  // 在台上：兩側欄杆擋住；靠城內那側只在底部開、靠牆那側只在頂端開（跳板）
  if (riding || (p.y > L.top - 1.5 && liftExempt(p))) {
    const m = 0.28;
    p.z = Math.max(L.z0 + m, Math.min(L.z1 - m, p.z));
    const open0 = riding ? Math.abs(LS.y - L.bot) < 0.05 : false;
    const top = p.y > L.top - 1.5, deckHere = Math.abs(LS.y - L.top) < 0.05;
    if (!open0) p.x = Math.max(!riding && top && !deckHere ? L.x1 + 0.1 : L.x0 + m, p.x);
    if (riding && !deckHere) p.x = Math.min(L.x1 - m, p.x);
  }
}
export const liftState = () => ({ y: LS.y, dir: LS.dir });

// ---------- 運河與石拱橋（城西：外城牆→中城牆、中城牆→內城牆，兩端是有鐵柵的水門）----------
export const CANAL = { z0: 12, z1: 18, segs: [[-284.3, -256.3], [-247.3, -225.5]], bridges: [-279, -271.5, -236.5] };
const CANAL_WATER = -0.6, CANAL_BED = -1.5;
export const inCanalZone = (x, z, m = 0) => z > CANAL.z0 - 0.6 - m && z < CANAL.z1 + 0.6 + m && CANAL.segs.some(([a, b]) => x > a - m && x < b + m);
function canal(scene, anim) {
  const { z0, z1 } = CANAL, zc = (z0 + z1) / 2;
  const wmat = new THREE.MeshStandardMaterial({ map: WATER_T, color: 0xbfd2cc, roughness: 0.18, metalness: 0.35, emissive: 0xffffff, emissiveMap: WATER_T, emissiveIntensity: 0.18, transparent: true, opacity: 0.94 });
  WATER_T.repeat.set(1, 1);
  for (const [xa, xb] of CANAL.segs) {
    // 河道：兩側石砌護岸、河床、水面
    box(xa, CANAL_BED, z0 - 0.5, xb, 0.05, z0, 'brStone'); box(xa, CANAL_BED, z1, xb, 0.05, z1 + 0.5, 'brStone');
    box(xa, CANAL_BED - 0.1, z0, xb, CANAL_BED, z1, 'moss');
    for (const [ze, s] of [[z0, -1], [z1, 1]]) box(xa, CANAL_WATER - 0.08, ze - (s < 0 ? 0 : 0.06), xb, CANAL_WATER + 0.02, ze + (s < 0 ? 0.06 : 0), 'moss'); // 水線的青苔
    const wg = new THREE.PlaneGeometry(xb - xa, z1 - z0); wg.rotateX(-Math.PI / 2);
    const uv = wg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (xb - xa) / 8, uv.getY(i) * (z1 - z0) / 8);
    const wm = new THREE.Mesh(wg, wmat); wm.position.set((xa + xb) / 2, CANAL_WATER, zc); scene.add(wm);
    W.floors.push({ x0: xa, x1: xb, z0, z1, y: CANAL_WATER + 0.05 }); // 掉下去會站在水裡（及膝）
    // 岸邊矮護牆＋壓頂石（橋的位置斷開）；碰撞一起
    const cuts = CANAL.bridges.filter((b) => b > xa && b < xb).sort((a, b) => a - b);
    let x = xa;
    for (const b of [...cuts, null]) {
      const xe = b === null ? xb : b - 1.95;
      if (xe - x > 0.3) for (const [za, zb] of [[z0 - 0.55, z0 + 0.05], [z1 - 0.05, z1 + 0.55]]) {
        box(x, 0.05, za, xe, 0.62, zb, 'brStone'); box(x - 0.02, 0.62, za - 0.06, xe + 0.02, 0.76, zb + 0.06, 'trim');
        W.walls.push({ x0: x, x1: xe, z0: za, z1: zb, y0: -2, y1: 0.76 });
      }
      if (b !== null) x = b + 1.95;
    }
    // 兩端的水門：石拱框＋鐵柵（後面是暗的水道）
    for (const [xe, dir] of [[xa, 1], [xb, -1]]) waterGate(xe, dir);
  }
  for (const bx of CANAL.bridges) archBridge(bx);
  anim.push((t) => { if (!W.zone.wall) return; WATER_T.offset.set(t * 0.012, Math.sin(t * 0.3) * 0.01); });
}
function waterGate(xe, dir) {
  const { z0, z1 } = CANAL, zc = (z0 + z1) / 2, f = xe + dir * 0.05;
  // 暗色水道口
  box(xe - (dir > 0 ? 0.6 : 0), CANAL_BED, z0, xe + (dir > 0 ? 0 : 0.6), 2.2, z1, 'soot');
  // 石墩與拱
  for (const [za, zb] of [[z0 - 0.9, z0], [z1, z1 + 0.9]]) box(Math.min(f, f + dir * 0.6), CANAL_BED, za, Math.max(f, f + dir * 0.6), 2.4, zb, 'brStone');
  const arch = new THREE.TorusGeometry((z1 - z0) / 2 + 0.45, 0.45, 6, 18, Math.PI); arch.scale(1, 0.55, 1.35);
  P(arch, { x: f + dir * 0.3, y: 2.2, z: zc, ry: Math.PI / 2 }); add(arch, 'brStone');
  box(Math.min(f, f + dir * 0.6), 2.4, z0 - 0.9, Math.max(f, f + dir * 0.6), 4.3, z1 + 0.9, 'brStone');
  box(Math.min(f, f + dir * 0.7), 4.3, z0 - 1.0, Math.max(f, f + dir * 0.7), 4.5, z1 + 1.0, 'trim');
  // 鐵柵（直條＋兩道橫條）
  const gx = f + dir * 0.35;
  for (let z = z0 + 0.3; z < z1 - 0.1; z += 0.42) box(gx - 0.04, CANAL_BED, z - 0.04, gx + 0.04, 2.3 + 0.9 * Math.sin(Math.PI * (z - z0) / (z1 - z0)), z + 0.04, 'gateIron');
  for (const y of [0.2, 1.6]) box(gx - 0.06, y, z0, gx + 0.06, y + 0.1, z1, 'gateIron');
}
// 石拱橋（沿 z 跨過運河）：弧形拱券＋隆起的橋面＋兩側矮護欄；橋面是兩段坡道
function archBridge(bx) {
  const { z0, z1 } = CANAL, zc = (z0 + z1) / 2, hw = 1.75, top = 1.1, za = z0 - 3.5, zb = z1 + 3.5;
  const rise = 1.2, c = (z1 - z0) / 2, R = (c * c + rise * rise) / (2 * rise), cy = CANAL_WATER + rise - R;
  const a0 = Math.atan2(CANAL_WATER - cy, -c), a1 = Math.atan2(CANAL_WATER - cy, c);
  const sh = new THREE.Shape();
  sh.moveTo(za, -0.02); sh.lineTo(z0 - 0.5, -0.02); sh.lineTo(z0 - 0.5, CANAL_WATER - 0.2); sh.lineTo(z0, CANAL_WATER - 0.2); sh.lineTo(z0, CANAL_WATER);
  sh.absarc(zc, cy, R, a0, a1, true);
  sh.lineTo(z1, CANAL_WATER - 0.2); sh.lineTo(z1 + 0.5, CANAL_WATER - 0.2); sh.lineTo(z1 + 0.5, -0.02); sh.lineTo(zb, -0.02);
  sh.lineTo(zb, 0.12); sh.lineTo(zc + 1.5, top); sh.lineTo(zc - 1.5, top); sh.lineTo(za, 0.12); sh.lineTo(za, -0.02);
  const g = new THREE.ExtrudeGeometry(sh, { depth: hw * 2, bevelEnabled: false, curveSegments: 20 });
  g.applyMatrix4(new THREE.Matrix4().set(0, 0, -1, bx + hw, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1)); add(g, 'brStone');
  // 拱券石（拱外緣一圈凸出的券石帶）
  const ring = new THREE.TorusGeometry(R + 0.12, 0.16, 4, 24, a0 - a1); ring.rotateZ(a1);
  for (const s of [-1, 1]) { const r2 = ring.clone(); r2.rotateY(Math.PI / 2); r2.translate(bx + s * (hw + 0.04), cy, zc); add(r2, 'trim'); }
  // 坡道
  W.floors.push({ x0: bx - hw, x1: bx + hw, z0: za, z1: zc - 1.5, ya: 0.12, yb: top });
  W.floors.push({ x0: bx - hw, x1: bx + hw, z0: zc - 1.5, z1: zc + 1.5, y: top });
  W.floors.push({ x0: bx - hw, x1: bx + hw, z0: zc + 1.5, z1: zb, ya: top, yb: 0.12 });
  // 護欄（跟著橋面起伏）
  const prof = [[za, 0.12], [zc - 1.5, top], [zc + 1.5, top], [zb, 0.12]];
  for (const s of [-1, 1]) {
    const x = bx + s * (hw - 0.2);
    for (let i = 0; i < 3; i++) {
      const [zA, yA] = prof[i], [zB, yB] = prof[i + 1];
      beamZY(x, zA, yA + 0.32, zB, yB + 0.32, 0.64, 0.4, 'brStone');
      beamZY(x, zA, yA + 0.7, zB, yB + 0.7, 0.12, 0.5, 'trim');
    }
    W.walls.push({ x0: x - 0.2, x1: x + 0.2, z0: za + 0.3, z1: zb - 0.3, y0: -2, y1: top + 0.8 });
    for (const zz of [za, zb]) W.cyl(0.32, 0.36, 1.0, x, 0.1, zz + (zz < zc ? 0.3 : -0.3), 'brStone', 10);
  }
  // 橋頭的石板路
  for (const [p, q] of [[za - 6, za], [zb, zb + 6]]) box(bx - hw + 0.2, 0.05, p, bx + hw - 0.2, 0.1, q, 'flagstone');
}

// ---------- 補給所（瓦斯儲氣槽、氣瓶架、補給箱）：靠近就把立體機動裝置的瓦斯補滿 ----------
export const DEPOTS = [];
function gasTank(x, y, z, L, r, ry) {
  // 臥式鉚釘儲氣槽：圓筒＋兩端圓頂，木製鞍座
  const c = Math.cos(ry), s = Math.sin(ry);
  const body = new THREE.CylinderGeometry(r, r, L, 20, 1, true); body.rotateZ(Math.PI / 2);
  P(body, { x, y: y + r + 0.35, z, ry }); add(body, 'tankIron');
  for (const e of [-1, 1]) {
    const cap = new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2); cap.scale(0.45, 1, 1); cap.rotateZ(-e * Math.PI / 2);
    P(cap, { x: x + c * e * L / 2, y: y + r + 0.35, z: z - s * e * L / 2, ry }); add(cap, 'tankIron');
    const band = new THREE.TorusGeometry(r + 0.02, 0.035, 5, 24); band.rotateY(Math.PI / 2);
    P(band, { x: x + c * e * (L / 2 - 0.15), y: y + r + 0.35, z: z - s * e * (L / 2 - 0.15), ry }); add(band, 'tankIron');
  }
  for (let k = -2; k <= 2; k++) { const band = new THREE.TorusGeometry(r + 0.012, 0.018, 4, 24); band.rotateY(Math.PI / 2); P(band, { x: x + c * k * L / 5, y: y + r + 0.35, z: z - s * k * L / 5, ry }); add(band, 'gunIron'); }
  for (const e of [-0.32, 0.32]) { const sd = new THREE.BoxGeometry(0.3, 0.55, r * 1.8); P(sd, { x: x + c * e * L, y: y + 0.27, z: z - s * e * L, ry }); add(sd, 'tWoodD'); }
  // 頂上的閥門與壓力錶
  W.cyl(0.07, 0.07, 0.35, x, y + 2 * r + 0.33, z, 'tankBrass', 8);
  const wheel = new THREE.TorusGeometry(0.16, 0.025, 4, 12); P(wheel, { x, y: y + 2 * r + 0.7, z, rx: Math.PI / 2 }); add(wheel, 'tankBrass');
  const gauge = new THREE.CylinderGeometry(0.11, 0.11, 0.05, 14); P(gauge, { x: x + c * 0.4, y: y + 2 * r + 0.42, z: z - s * 0.4, rx: Math.PI / 2, ry }); add(gauge, 'tankBrass');
  const hw = Math.abs(c) * L / 2 + Math.abs(s) * r + 0.2, hd = Math.abs(s) * L / 2 + Math.abs(c) * r + 0.2;
  W.walls.push({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, y0: y, y1: y + 2 * r + 0.4 });
}
// 立體機動裝置用的氣瓶架：成對的小氣瓶插在木架上
function canisterRack(x, y, z, ry, n = 4) {
  const c = Math.cos(ry), s = Math.sin(ry), o = (u, v) => ({ x: x + c * u + s * v, z: z - s * u + c * v });
  for (const h of [0.35, 1.0]) { const g = new THREE.BoxGeometry(n * 0.42 + 0.3, 0.08, 0.5); const q = o(0, 0); P(g, { x: q.x, y: y + h, z: q.z, ry }); add(g, 'tWood'); }
  for (const u of [-1, 1]) { const g = new THREE.BoxGeometry(0.08, 1.15, 0.5); const q = o(u * (n * 0.21 + 0.15), 0); P(g, { x: q.x, y: y + 0.58, z: q.z, ry }); add(g, 'tWoodD'); }
  for (let i = 0; i < n; i++) {
    const q = o((i - (n - 1) / 2) * 0.42, 0);
    const g = new THREE.CylinderGeometry(0.12, 0.12, 0.85, 12); P(g, { x: q.x, y: y + 0.4 + 0.42, z: q.z }); add(g, i % 3 ? 'tankIron' : 'gunIron');
    const cap = new THREE.SphereGeometry(0.12, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); P(cap, { x: q.x, y: y + 1.27, z: q.z }); add(cap, 'tankIron');
    W.cyl(0.03, 0.03, 0.1, q.x, y + 1.36, q.z, 'tankBrass', 6);
  }
  const hw = Math.abs(c) * (n * 0.21 + 0.25) + Math.abs(s) * 0.3, hd = Math.abs(s) * (n * 0.21 + 0.25) + Math.abs(c) * 0.3;
  W.walls.push({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, y0: y, y1: y + 1.4 });
}
function depotSign(scene, x, y, z, ry, w = 2.2) {
  const m = new THREE.MeshStandardMaterial({ map: T.textTexture([{ t: '補給所', font: '700 150px "Noto Serif TC", "PMingLiU", serif' }], { w: 900, h: 300, font: '700 150px "Noto Serif TC", serif', color: '#ecd9a6', letter: 26, bg: '#3a2617', border: '#b8954a', fit: 780 }), roughness: 0.85, emissive: 0xffffff, emissiveIntensity: 0.25 });
  m.emissiveMap = m.map;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.33), m); sign.position.set(x, y, z); sign.rotation.y = ry; scene.add(sign);
}
// 城內的補給所：開放式木造棚屋（紅瓦）、三座儲氣槽、氣瓶架、補給木箱
function supplyDepot(scene, cx, cz) {
  const x0 = cx - 6, x1 = cx + 6, z0 = cz - 4, z1 = cz + 4, h = 3.6;
  box(x0 - 0.5, 0.05, z0 - 0.5, x1 + 0.5, 0.2, z1 + 1.8, 'flagstone'); W.floors.push({ x0: x0 - 0.5, x1: x1 + 0.5, z0: z0 - 0.5, z1: z1 + 1.8, y: 0.2 });
  box(x0, 0.2, z0, x1, h, z0 + 0.35, 'limeW', true); // 後牆
  for (const x of [x0, x1]) box(x - 0.18, 0.2, z0, x + 0.18, h, z1, 'limeW', true); // 側牆
  for (let x = x0; x <= x1 + 0.01; x += 3) { box(x - 0.14, 0.2, z1 - 0.14, x + 0.14, h, z1 + 0.14, 'tWoodD'); W.walls.push({ x0: x - 0.14, x1: x + 0.14, z0: z1 - 0.14, z1: z1 + 0.14, y0: 0, y1: h }); }
  box(x0, h - 0.3, z1 - 0.18, x1, h, z1 + 0.18, 'tWoodD');
  // 單斜屋頂（前低後高）
  { const dz = z1 + 1.2 - (z0 - 0.4), dy = 1.6, len = Math.hypot(dz, dy); const g = new THREE.BoxGeometry(x1 - x0 + 1.2, 0.18, len); P(g, { x: cx, y: h + 0.8, z: (z0 - 0.4 + z1 + 1.2) / 2, rx: Math.atan2(dy, dz) }); add(g, 'tileRn'); W.camBlock.push({ x0: x0 - 0.6, x1: x1 + 0.6, z0: z0 - 0.4, z1: z1 + 1.2, y0: h, y1: h + 1.7 }); HOOK_BOXES.push({ x0: x0 - 0.6, x1: x1 + 0.6, z0: z0 - 0.4, z1: z1 + 1.2, y0: h, y1: h + 1.7 }); }
  // 儲氣槽與氣瓶
  gasTank(cx - 2.6, 0.2, z0 + 1.35, 4.2, 0.85, 0);
  gasTank(cx + 2.6, 0.2, z0 + 1.35, 4.2, 0.85, 0);
  canisterRack(x0 + 1.0, 0.2, cz + 1.6, Math.PI / 2, 4);
  canisterRack(x1 - 1.0, 0.2, cz + 1.6, Math.PI / 2, 4);
  // 補給木箱（刀刃箱、瓦斯罐箱）
  crate(cx - 1.0, 0.2, cz + 2.2, 0.85, 0.1); crate(cx - 0.1, 0.2, cz + 2.4, 0.85, -0.15); crate(cx - 0.6, 1.05, cz + 2.3, 0.7, 0.3);
  crate(cx + 1.2, 0.2, cz + 2.2, 0.75, 0.4);
  barrel(cx + 3.2, 0.2, z1 + 1.0); barrel(cx + 3.9, 0.2, z1 + 0.7, 0.34, 0.85);
  depotSign(scene, cx, h + 0.2, z1 + 0.22, 0);
  W.glow(scene, cx - 3, h - 0.5, z1 + 0.3, 2.2, 0xffc070, 0.5);
  LIGHTS.push({ x: cx, y: h - 0.4, z: z1, d: 16, off: [0xffb46a, 28], on: [0xffb46a, 28], flick: 0.2 });
  DEPOTS.push({ x: cx, z: cz + 2, y: 0.2, r: 7.5 });
}
// 牆頂的小補給點（外城牆最西端，飛去巨木森林前後可以補氣）
function wallCache(scene, a) {
  const g = RINGS[0], r = g.R - 1.2, x = RC.x + Math.cos(a) * r, z = RC.z + Math.sin(a) * r, y = g.h + 0.08, ry = -a + Math.PI / 2;
  canisterRack(x + Math.sin(a) * 1.4, y, z - Math.cos(a) * 1.4, ry, 4);
  crate(x - Math.sin(a) * 1.0, y, z + Math.cos(a) * 1.0, 0.8, ry, 'tWood', 'tWoodD'); crate(x - Math.sin(a) * 1.0, y + 0.8, z + Math.cos(a) * 1.0, 0.65, ry + 0.3, 'tWood', 'tWoodD');
  crate(x - Math.sin(a) * 2.0, y, z + Math.cos(a) * 2.0, 0.75, ry + 0.2, 'tWood', 'tWoodD');
  depotSign(scene, x + Math.sin(a) * 1.4 + Math.cos(a) * 0.4, y + 1.8, z - Math.cos(a) * 1.4 + Math.sin(a) * 0.4, ry - Math.PI / 2, 1.4);
  DEPOTS.push({ x, z, y, r: 6 });
}
// 森林邊的補給馬車
function supplyWagon(scene, x, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry), o = (u, v) => ({ x: x + c * u + s * v, z: z - s * u + c * v });
  { const g = new THREE.BoxGeometry(3.6, 0.14, 1.7); P(g, { x, y: 0.95, z, ry }); add(g, 'tWood'); }
  for (const v of [-0.85, 0.85]) { const g = new THREE.BoxGeometry(3.6, 0.5, 0.08); const q = o(0, v); P(g, { x: q.x, y: 1.27, z: q.z, ry }); add(g, 'tWoodD'); }
  for (const u of [-1.1, 1.1]) for (const v of [-0.95, 0.95]) { const w = new THREE.CylinderGeometry(0.6, 0.6, 0.1, 16); w.rotateX(Math.PI / 2); const q = o(u, v); P(w, { x: q.x, y: 0.62, z: q.z, ry }); add(w, 'tWoodD'); const t = new THREE.TorusGeometry(0.6, 0.04, 4, 20); const q2 = o(u, v * 1.04); P(t, { x: q2.x, y: 0.62, z: q2.z, ry }); add(t, 'gunIron'); }
  { const g = new THREE.BoxGeometry(2.4, 0.08, 0.08); for (const v of [-0.45, 0.45]) { const q = o(2.9, v); P(g.clone(), { x: q.x, y: 0.7, z: q.z, ry, rz: 0.18 }); add(P(g.clone(), { x: q.x, y: 0.7, z: q.z, ry, rz: 0.18 }), 'tWood'); } }
  // 車上的氣瓶與帆布
  for (let i = 0; i < 6; i++) { const q = o(-1.3 + i * 0.32, -0.35); const g = new THREE.CylinderGeometry(0.12, 0.12, 0.8, 10); P(g, { x: q.x, y: 1.42, z: q.z }); add(g, 'tankIron'); }
  { const q = o(0.7, 0.2); crate(q.x, 1.02, q.z, 0.7, ry, 'tWood', 'tWoodD'); const q2 = o(-0.4, 0.4); crate(q2.x, 1.02, q2.z, 0.6, ry + 0.3, 'tWood', 'tWoodD'); }
  const tarp = new THREE.CylinderGeometry(0.95, 0.95, 1.6, 12, 1, true, -Math.PI / 2, Math.PI); tarp.rotateZ(Math.PI / 2); const q = o(1.0, 0); P(tarp, { x: q.x, y: 1.25, z: q.z, ry }); add(tarp, 'canvasC');
  const hw = Math.abs(c) * 1.9 + Math.abs(s) * 1.1, hd = Math.abs(s) * 1.9 + Math.abs(c) * 1.1;
  W.walls.push({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, y0: 0, y1: 2.2 });
  depotSign(scene, x, 2.7, z, ry, 1.4);
  W.cyl(0.06, 0.06, 2.2, x - s * 0.9, 0.95, z - c * 0.9, 'tWoodD', 6);
  DEPOTS.push({ x, z, y: 0.05, r: 6 });
}

// ---------- 巨木森林（外城牆西側的牆外）：高 70–90 m 的巨樹，可以用立體機動裝置在樹間擺盪 ----------
export const FOREST = { x0: -385, x1: -302, z0: -55, z1: 85 };
function giantTree(x, z, s, rng) {
  const r = (2.6 + rng() * 1.2) * s, H = (64 + rng() * 18) * s, lean = (rng() - 0.5) * 0.03, ry = rng() * 6.28;
  // 樹幹：底部粗、往上收；表面加一點起伏
  const tg = new THREE.CylinderGeometry(r * 0.42, r, H, 18, 14); const p = tg.attributes.position;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Zp = p.getZ(i), a = Math.atan2(Zp, X); const k = 1 + Math.sin(a * 5 + Y * 0.05) * 0.06 + Math.sin(a * 11 - Y * 0.11) * 0.03; p.setX(i, X * k); p.setZ(i, Zp * k); }
  tg.computeVertexNormals(); tg.translate(0, H / 2, 0); P(tg, { x, y: 0, z, rz: lean, ry }); add(tg, 'gBark');
  // 板根（往外撐開的根）
  const nr = 5 + Math.floor(rng() * 3);
  for (let i = 0; i < nr; i++) {
    const a = ry + i / nr * 6.28 + rng() * 0.3, L = r * (1.1 + rng() * 0.7), hh = r * (1.4 + rng() * 0.9);
    // 板根：從樹幹往外斜下到地面的三角形薄板（凹弧斜邊）
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(r * 0.7 + L, 0); sh.quadraticCurveTo(r * 0.75 + L * 0.25, hh * 0.18, r * 0.7, hh); sh.lineTo(0, hh); sh.lineTo(0, 0);
    const th = r * (0.28 + rng() * 0.12);
    const g = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: true, bevelThickness: th * 0.3, bevelSize: th * 0.25, bevelSegments: 2, curveSegments: 8 });
    g.translate(0, 0, -th / 2); g.rotateY(-a); g.translate(x, -0.05, z); add(g, 'gBark');
    const cl = { x: x + Math.cos(a) * (r + L * 0.25), z: z + Math.sin(a) * (r + L * 0.25) }, rr = r * 0.3;
    W.walls.push({ x0: cl.x - rr, x1: cl.x + rr, z0: cl.z - rr, z1: cl.z + rr, y0: 0, y1: hh * 0.4 });
  }
  // 碰撞＋勾鎖目標：分段的方柱（勾鎖只認 55m 以下的方塊）
  for (let y = 0; y < 54; y += 18) { const rk = r * (1 - 0.58 * (y + 9) / H) * 0.85; W.walls.push({ x0: x - rk, x1: x + rk, z0: z - rk, z1: z + rk, y0: y, y1: Math.min(54, y + 18) }); }
  // 大枝：從 22–48 m 往外伸，可以站上去
  const nb = 5 + Math.floor(rng() * 3), tips = [];
  for (let i = 0; i < nb; i++) {
    const a = ry + i / nb * 6.28 + rng() * 0.5, y = 22 + (i / nb) * 26 + rng() * 4, L = (9 + rng() * 7) * s, rise = 0.25 + rng() * 0.2;
    const rb = r * (0.32 - 0.12 * i / nb);
    const g = new THREE.CylinderGeometry(rb * 0.35, rb, L, 9, 3); g.translate(0, L / 2, 0); g.rotateZ(-(Math.PI / 2 - rise)); g.rotateY(-a);
    g.translate(x, y, z); add(g, 'gBark');
    const ex = Math.cos(a) * Math.cos(rise) * L, ez = Math.sin(a) * Math.cos(rise) * L, ey = Math.sin(rise) * L;
    tips.push({ x: x + ex, y: y + ey, z: z + ez });
    for (let k = 1; k <= 3; k++) { // 枝上的落腳點
      const f = k / 4, cx = x + ex * f, cz = z + ez * f, cy = y + ey * f + rb * (1 - f * 0.6) * 0.6, w = Math.max(0.35, rb * (1 - f * 0.65) * 0.7);
      if (cy > 54) continue;
      const bx = { x0: cx - w, x1: cx + w, z0: cz - w, z1: cz + w, y0: cy - w * 1.6, y1: cy };
      HOOK_BOXES.push(bx);
    }
  }
  // 樹冠：從 40 m 到樹頂的大葉團（集中在枝端與樹幹上段）
  const blobs = [...tips.map((t) => ({ ...t, s: 7 + rng() * 3 })), { x, y: H - 4 * s, z, s: 10 * s }];
  for (let i = 0; i < 6; i++) { const a = rng() * 6.28, d = r + 2 + rng() * 6; blobs.push({ x: x + Math.cos(a) * d, y: H * (0.68 + rng() * 0.25), z: z + Math.sin(a) * d, s: 7 + rng() * 4 }); }
  for (const b of blobs) {
    for (let j = 0; j < 3; j++) {
      const g = crownGeo().clone(), ss = b.s * (j ? 0.65 + rng() * 0.25 : 1);
      P(g, { x: b.x + (j ? (rng() - 0.5) * b.s : 0), y: b.y + 2 + (j ? (rng() - 0.3) * b.s * 0.5 : 0), z: b.z + (j ? (rng() - 0.5) * b.s : 0), sx: ss * 1.1, sy: ss * 0.62, sz: ss, ry: rng() * 3 });
      add(g, (i => i % 3 ? 'leafD' : 'leaf')(j + Math.floor(b.x)));
    }
  }
}
function giantForest(scene) {
  const F = FOREST, rng = mulberry(31);
  // 林地：較暗的苔蘚地面
  box(F.x0 - 8, 0.05, F.z0 - 6, F.x1 + 2, 0.07, F.z1 + 6, 'moss');
  const pts = [];
  for (let k = 0; k < 400 && pts.length < 22; k++) {
    const x = F.x0 + 6 + rng() * (F.x1 - F.x0 - 10), z = F.z0 + 6 + rng() * (F.z1 - F.z0 - 12);
    if (pts.some((p) => Math.hypot(p.x - x, p.z - z) < 21)) continue;
    if (Math.abs(x - (-308)) < 10 && Math.abs(z - 15) < 14) continue; // 牆邊的空地（補給馬車、傳送點）
    pts.push({ x, z });
  }
  for (const p of pts) giantTree(p.x, p.z, 0.92 + rng() * 0.2, rng);
  // 林下：倒木、蕨叢、岩石
  for (let i = 0; i < 70; i++) {
    const x = F.x0 + rng() * (F.x1 - F.x0), z = F.z0 + rng() * (F.z1 - F.z0);
    if (pts.some((p) => Math.hypot(p.x - x, p.z - z) < 7)) continue;
    const t = rng();
    if (t < 0.6) { const g = crownGeo().clone(), s = 0.8 + rng() * 1.2; P(g, { x, y: 0.2, z, sx: s * 1.3, sy: s * 0.55, sz: s, ry: rng() * 3 }); add(g, rng() < 0.5 ? 'leaf' : 'leafD'); }
    else if (t < 0.8) { const g = new THREE.DodecahedronGeometry(0.6 + rng() * 1.2, 0); g.scale(1.3, 0.7, 1); P(g, { x, y: 0.2, z, ry: rng() * 3 }); add(g, 'brStone'); }
    else {
      const L = 6 + rng() * 8, rr = 0.5 + rng() * 0.4, a = rng() * 3.14;
      const g = new THREE.CylinderGeometry(rr * 0.8, rr, L, 10); g.rotateZ(Math.PI / 2); P(g, { x, y: rr + 0.05, z, ry: a }); add(g, 'gBark');
      const hw = Math.abs(Math.cos(a)) * L / 2 + rr, hd = Math.abs(Math.sin(a)) * L / 2 + rr;
      W.walls.push({ x0: x - hw * 0.8, x1: x + hw * 0.8, z0: z - hd * 0.8, z1: z + hd * 0.8, y0: 0, y1: rr * 2 });
    }
  }
  supplyWagon(scene, -306, 6, 0.2);
}
