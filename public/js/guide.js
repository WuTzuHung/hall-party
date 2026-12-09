// 城牆區的指引：讓人一進城門就找得到「裝備庫（立體機動裝置）」與「馬廄」
// - 遠處看得到的懸浮招牌＋光柱（自己正在用的那一項會隱藏）
// - 第一道城門內側的木製路標
// - 第一次走進城牆區的提示
// - 走近裝備庫／馬廄時，右側出現簡短教學卡（可關閉；走遠再回來會再出現）
import * as THREE from 'three';
import { ARMORY, STABLE } from './district.js';

const SITES = [
  {
    key: 'gear', title: '立體機動裝置', sub: 'ODM GEAR · 裝備庫', color: '#f2cf7a',
    at: { x: ARMORY.stand.x, z: ARMORY.stand.z }, beacon: { x: -75.6, y: 7.6, z: 6.1 },
    desk: [
      ['G', '站在木架前借用／歸還'],
      ['滑鼠左／右鍵', '按住射出左／右勾鎖，放開收回'],
      ['空白鍵', '在空中噴瓦斯加速'],
      ['WASD', '空中調整方向；勾著牆撞上去會貼牆，拉到頂端翻上城牆'],
    ],
    touch: [
      ['借用', '站在木架前點「借用立體機動裝置」'],
      ['左勾／右勾', '按住射出勾鎖，放開收回'],
      ['噴氣', '在空中加速'],
      ['搖桿', '空中調整方向；拉到牆頂會翻上城牆'],
    ],
    tip: '先點畫面鎖定滑鼠，準心亮起代表勾得到',
  },
  {
    key: 'horse', title: '騎馬', sub: 'STABLE · 馬廄', color: '#e9b98a',
    at: { x: STABLE.stand.x, z: STABLE.stand.z }, beacon: { x: -76.2, y: 7.6, z: 26 },
    desk: [
      ['H', '站在馬廄前牽一匹馬／隨時下馬'],
      ['WASD', '控制方向（馬會轉向你看的方向）'],
      ['按住 Shift', '全速奔馳'],
      ['空白鍵', '跳躍，跳得過田邊柵欄'],
    ],
    touch: [
      ['牽一匹馬', '站在馬廄前點按鈕上馬'],
      ['搖桿', '控制方向，推到底就是全速奔馳'],
      ['跳', '跳過田邊柵欄'],
      ['下馬', '隨時下馬，馬會自己回馬廄'],
    ],
    tip: '只能在城牆區裡騎；觀影館裡要先下馬',
  },
];

function badgeTexture(site) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 300;
  const g = c.getContext('2d');
  const r = 46, x0 = 14, y0 = 14, w = 740, h = 210;
  g.beginPath(); g.moveTo(x0 + r, y0); g.arcTo(x0 + w, y0, x0 + w, y0 + h, r); g.arcTo(x0 + w, y0 + h, x0, y0 + h, r); g.arcTo(x0, y0 + h, x0, y0, r); g.arcTo(x0, y0, x0 + w, y0, r); g.closePath();
  g.fillStyle = 'rgba(28,20,12,0.86)'; g.fill();
  g.lineWidth = 8; g.strokeStyle = site.color; g.stroke();
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,240,200,0.35)'; g.strokeRect(x0 + 22, y0 + 22, w - 44, h - 44);
  // 往下的箭頭
  g.fillStyle = site.color; g.beginPath(); g.moveTo(384 - 34, y0 + h - 2); g.lineTo(384 + 34, y0 + h - 2); g.lineTo(384, 292); g.closePath(); g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#fff3d6'; g.font = '700 92px "Noto Serif TC", "Noto Sans TC", "PMingLiU", serif';
  g.fillText(site.title, 384, 98);
  g.fillStyle = site.color; g.font = '600 40px "Cinzel", "Noto Serif TC", serif';
  g.fillText(site.sub, 384, 176);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function pillarTexture(color) {
  const c = document.createElement('canvas'); c.width = 8; c.height = 256;
  const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, color + '55'); gr.addColorStop(1, color + 'cc');
  g.fillStyle = gr; g.fillRect(0, 0, 8, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 木製路標：一根柱子、兩塊箭頭板（面向 +x，給剛走進城門的人看）
function signBoard(text, dir) {
  const c = document.createElement('canvas'); c.width = 640; c.height = 150;
  const g = c.getContext('2d');
  g.fillStyle = '#5a3b22'; g.beginPath();
  if (dir > 0) { g.moveTo(10, 14); g.lineTo(540, 14); g.lineTo(630, 75); g.lineTo(540, 136); g.lineTo(10, 136); }
  else { g.moveTo(630, 14); g.lineTo(100, 14); g.lineTo(10, 75); g.lineTo(100, 136); g.lineTo(630, 136); }
  g.closePath(); g.fill();
  g.lineWidth = 6; g.strokeStyle = '#b8954a'; g.stroke();
  for (let i = 0; i < 6; i++) { g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 2; g.beginPath(); g.moveTo(20, 30 + i * 18); g.lineTo(600, 32 + i * 18); g.stroke(); }
  g.fillStyle = '#f3e2b4'; g.font = '700 70px "Noto Serif TC", "PMingLiU", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, dir > 0 ? 290 : 350, 78);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.45), new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.5, roughness: 0.8 }));
}

export function initGuide(ctx) {
  const { scene, me, isTouch, hud, gear, horse, toast, inTheater } = ctx;
  // ---------- 懸浮招牌＋光柱 ----------
  const beacons = SITES.map((s) => {
    const grp = new THREE.Group(); grp.position.set(s.beacon.x, s.beacon.y, s.beacon.z);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTexture(s), transparent: true, depthWrite: false }));
    sp.scale.set(4.6, 1.8, 1); sp.renderOrder = 5; grp.add(sp);
    const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 7, 20, 1, true), new THREE.MeshBasicMaterial({ map: pillarTexture(s.color), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    pil.position.set(0, -4.1, 0); pil.renderOrder = 4; grp.add(pil);
    grp.visible = false; scene.add(grp);
    return { s, grp, sp, pil };
  });
  // ---------- 第一道城門內側的路標 ----------
  {
    const x = -79.6, z = 9.85;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.1, 8), new THREE.MeshStandardMaterial({ color: 0x3a281c, roughness: 0.9 }));
    post.position.set(x, 1.55 + 0.1, z); scene.add(post);
    // 兩面都有字：面向 -x 走進來的人右手邊是 -z（裝備庫），左手邊是 +z（馬廄）；往外走的人看到的方向相反
    for (const [txt, zo, y, dIn] of [['裝備庫', -0.55, 2.65, 1], ['馬廄', 0.55, 2.1, -1]]) {
      const f = signBoard(txt, dIn); f.position.set(x + 0.1, y, z + zo); f.rotation.y = Math.PI / 2; scene.add(f);
      const bk = signBoard(txt, -dIn); bk.position.set(x + 0.08, y, z + zo); bk.rotation.y = -Math.PI / 2; scene.add(bk);
    }
  }

  // ---------- 教學卡 ----------
  const card = document.createElement('div'); card.id = 'guide-card'; card.className = 'hidden';
  hud.appendChild(card);
  let shown = null; const dismissed = new Set();
  card.addEventListener('pointerdown', (e) => e.stopPropagation());
  card.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target.closest('.gc-x')) { if (shown) dismissed.add(shown.key); hide(); return; }
    if (e.target.closest('.gc-go') && shown) { (shown.key === 'gear' ? gear.toggleGear : horse.toggle)(); }
  });
  function render(s) {
    const rows = (isTouch ? s.touch : s.desk).map(([k, v]) => `<li><kbd>${k}</kbd><span>${v}</span></li>`).join('');
    const go = s.key === 'gear' ? (isTouch ? '借用立體機動裝置' : '借用（G）') : (isTouch ? '牽一匹馬' : '牽馬（H）');
    card.innerHTML = `<button class="gc-x" aria-label="關閉">×</button><div class="gc-k">${s.sub}</div><h3>${s.title}・怎麼操作</h3><ul>${rows}</ul><p>${s.tip}</p><button class="gc-go">${go}</button>`;
    card.style.setProperty('--gc', s.color);
  }
  function show(s) { if (shown === s) return; shown = s; render(s); card.classList.remove('hidden'); }
  function hide() { shown = null; card.classList.add('hidden'); }

  let wasIn = false, welcomed = false;
  function frame(dt, t, zoneWall) {
    const inWall = zoneWall && me.pos.x < -69;
    // 第一次走進城牆區
    if (inWall && !wasIn && !welcomed) {
      welcomed = true;
      toast(isTouch ? '歡迎來到城牆區！進城門右手邊是裝備庫（立體機動裝置）、左手邊是馬廄；看金色招牌，或點「傳送」直接過去' : '歡迎來到城牆區！進城門右手邊是裝備庫（立體機動裝置）、左手邊是馬廄；跟著金色招牌走，或按 F 直接傳送', 9000);
    }
    wasIn = inWall;
    for (const b of beacons) {
      const using = b.s.key === 'gear' ? gear.on : horse.riding;
      const d = Math.hypot(me.pos.x - b.s.at.x, me.pos.z - b.s.at.z);
      b.grp.visible = inWall && !using && d > 3.5;
      if (!b.grp.visible) continue;
      b.grp.position.y = b.s.beacon.y + Math.sin(t * 1.6 + (b.s.key === 'gear' ? 0 : 1.7)) * 0.18;
      const k = Math.min(1, Math.max(0.55, d / 25)); // 遠一點放大，近處不要太大
      b.sp.scale.set(4.6 * k * 1.25, 1.8 * k * 1.25, 1);
      b.pil.material.opacity = 0.6 + Math.sin(t * 2.4) * 0.15;
    }
    // 教學卡：最靠近的那一個（8 m 內），正在使用的不顯示
    let best = null, bd = 8;
    if (inWall && !me.seat && !inTheater(me.pos.x, me.pos.z)) for (const s of SITES) {
      const d = Math.hypot(me.pos.x - s.at.x, me.pos.z - s.at.z);
      if (d > 14) dismissed.delete(s.key);
      const using = s.key === 'gear' ? gear.on : horse.riding;
      if (!using && !dismissed.has(s.key) && d < bd) { bd = d; best = s; }
    }
    if (best) show(best); else if (shown) hide();
  }
  return { frame, SITES };
}
