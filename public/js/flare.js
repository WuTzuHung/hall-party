// 信號煙彈（城牆區）：Q 往天空打出彩色煙柱，Z 換顏色；所有人都看得到（伺服器轉發）
// 作品裡調查兵團用的信號彈：發射後拖出一道粗煙柱，在空中停留很久、慢慢被風吹散
import * as THREE from 'three';

export const FLARE_COLORS = [
  { key: 'red', name: '紅', hex: 0xd8352a, css: '#d8352a' },
  { key: 'green', name: '綠', hex: 0x41b04c, css: '#41b04c' },
  { key: 'yellow', name: '黃', hex: 0xe6c53c, css: '#e6c53c' },
  { key: 'black', name: '黑', hex: 0x1e1e20, css: '#2a2a2e' },
  { key: 'purple', name: '紫', hex: 0x8a4cc8, css: '#8a4cc8' },
];
const CD = 5, RISE = 2.3, SPEED = 34, LIFE = 24, MAX = 700;
const inZone = (x) => x < -69;

// 煙團貼圖：不規則的柔邊雲團（白色，用材質顏色上色）
function puffTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    const x = 64 + (r() - 0.5) * 50, y = 64 + (r() - 0.5) * 50, rad = 18 + r() * 26;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(255,255,255,0.32)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.14)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
  // 邊緣淡出
  const id = g.getImageData(0, 0, 128, 128), d = id.data;
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const k = Math.max(0, 1 - Math.hypot(x - 64, y - 64) / 64); d[(y * 128 + x) * 4 + 3] *= Math.min(1, k * 1.6); }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.25, 'rgba(255,230,180,0.8)'); gr.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}

export function initFlares(ctx) {
  const { scene, me, isTouch, hud, toast, send, inTheater, camera } = ctx;
  const PT = puffTexture(), GT = glowTexture();
  const puffs = [], shells = [];
  let color = 0, last = -1e9, ac = null;

  function spawnPuff(x, y, z, c, s0, s1, life, vy, dark) {
    let p = puffs.find((q) => !q.alive);
    if (!p) {
      if (puffs.length >= MAX) p = puffs.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b)); // 滿了就重用最舊的
      else { const m = new THREE.SpriteMaterial({ map: PT, transparent: true, depthWrite: false, fog: true }); p = { sp: new THREE.Sprite(m) }; scene.add(p.sp); puffs.push(p); }
    }
    Object.assign(p, { alive: true, age: 0, life, s0, s1, vy, x, y, z, dark, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.15 });
    const col = new THREE.Color(c);
    // 煙色帶一點灰（比較像煙，不像顏料）
    if (!dark) col.lerp(new THREE.Color(0xd8d4cc), 0.12);
    p.sp.material.color.copy(col); p.sp.material.rotation = p.rot; p.sp.visible = true;
    p.sp.position.set(x, y, z); p.sp.scale.setScalar(s0);
  }

  function launch(x, y, z, dx, dz, c, mine) {
    const col = FLARE_COLORS[c] || FLARE_COLORS[0];
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: GT, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    core.scale.setScalar(1.6); core.position.set(x, y, z); scene.add(core);
    const h = Math.hypot(dx, dz) || 1;
    // 往上、稍微往前（面向的方向）
    const v = new THREE.Vector3(dx / h * 0.22, 1, dz / h * 0.22).normalize().multiplyScalar(SPEED);
    shells.push({ core, p: new THREE.Vector3(x, y, z), v, t: 0, emit: 0, col: col.hex, dark: col.key === 'black' });
    // 發射口的一團煙
    for (let i = 0; i < 4; i++) spawnPuff(x + (Math.random() - 0.5) * 0.8, y + Math.random() * 0.6, z + (Math.random() - 0.5) * 0.8, col.hex, 0.8, 3.2, 6, 0.4, col.key === 'black');
    sound(x, y, z, mine);
  }

  function sound(x, y, z, mine) {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state !== 'running') return;
      const d = Math.hypot(x - me.pos.x, z - me.pos.z), vol = (mine ? 0.5 : 0.35) / (1 + d / 25);
      if (vol < 0.01) return;
      const t0 = ac.currentTime;
      // 「砰」：低頻衝擊＋「咻」：向上的嘶聲
      const o = ac.createOscillator(), og = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(140, t0); o.frequency.exponentialRampToValueAtTime(40, t0 + 0.18);
      og.gain.setValueAtTime(vol, t0); og.gain.exponentialRampToValueAtTime(0.001, t0 + 0.25); o.connect(og).connect(ac.destination); o.start(t0); o.stop(t0 + 0.3);
      const n = ac.createBufferSource(), buf = ac.createBuffer(1, ac.sampleRate * 1.4, ac.sampleRate), dd = buf.getChannelData(0);
      for (let i = 0; i < dd.length; i++) dd[i] = (Math.random() * 2 - 1) * (1 - i / dd.length);
      n.buffer = buf; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(900, t0); f.frequency.exponentialRampToValueAtTime(3200, t0 + 1.3); f.Q.value = 1.2;
      const ng = ac.createGain(); ng.gain.setValueAtTime(vol * 0.5, t0); ng.gain.exponentialRampToValueAtTime(0.001, t0 + 1.4);
      n.connect(f).connect(ng).connect(ac.destination); n.start(t0);
    } catch (_) { }
  }

  function fire() {
    if (!inZone(me.pos.x)) { toast('信號煙彈只能在城牆區使用'); return; }
    if (inTheater(me.pos.x, me.pos.z)) { toast('觀影館裡不能打信號彈'); return; }
    const now = performance.now();
    if (now - last < CD * 1000) { toast(`信號彈裝填中（${Math.ceil(CD - (now - last) / 1000)} 秒）`, 1500); return; }
    last = now;
    try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (_) { }
    const d = new THREE.Vector3(); camera.getWorldDirection(d);
    const x = me.pos.x + d.x * 0.4, y = me.pos.y + 1.7, z = me.pos.z + d.z * 0.4;
    launch(x, y, z, d.x, d.z, color, true);
    send({ t: 'flare', x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), dx: +d.x.toFixed(3), dz: +d.z.toFixed(3), c: color });
    refresh();
  }
  function cycle(n = 1) { color = (color + n + FLARE_COLORS.length) % FLARE_COLORS.length; refresh(); }

  // ---------- 介面：右下角的信號彈（顏色＋發射） ----------
  const el = document.createElement('div'); el.id = 'flare'; el.className = 'hidden';
  el.innerHTML = '<button class="fl-c" title="換顏色（Z）"></button><button class="fl-go"></button>';
  hud.appendChild(el);
  const bc = el.querySelector('.fl-c'), bg = el.querySelector('.fl-go');
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  bc.addEventListener('pointerdown', (e) => { stop(e); cycle(1); });
  bg.addEventListener('pointerdown', (e) => { stop(e); fire(); });
  for (const b of [bc, bg]) { b.addEventListener('click', stop); b.addEventListener('contextmenu', stop); }
  function refresh() {
    const c = FLARE_COLORS[color];
    bc.style.setProperty('--fc', c.css); bc.textContent = c.name;
    bg.textContent = isTouch ? '信號彈' : '信號彈 Q';
  }
  refresh();

  function key(e) {
    if (e.repeat || !inZone(me.pos.x)) return false;
    if (e.code === 'KeyQ') { fire(); return true; }
    if (e.code === 'KeyZ') { cycle(e.shiftKey ? -1 : 1); toast(`信號彈顏色：${FLARE_COLORS[color].name}色`, 1500); return true; }
    return false;
  }
  function onMsg(m) { if (m.t === 'flare' && m.id !== me.id) launch(m.x, m.y, m.z, m.dx, m.dz, m.c | 0, false); }

  const wind = new THREE.Vector3(0.9, 0, 0.35);
  function frame(dt, zoneWall) {
    el.classList.toggle('hidden', !zoneWall || inTheater(me.pos.x, me.pos.z));
    // 飛行中的彈頭：往上減速，一路拖出煙
    for (let i = shells.length - 1; i >= 0; i--) {
      const s = shells[i];
      s.t += dt; s.v.y -= 9 * dt; s.v.multiplyScalar(1 - 0.35 * dt); s.p.addScaledVector(s.v, dt);
      s.core.position.copy(s.p); s.core.material.opacity = Math.max(0, 1 - s.t / (RISE + 0.6));
      s.emit += dt;
      while (s.emit > 0.035 && s.t < RISE) {
        s.emit -= 0.035;
        const k = s.t / RISE;
        spawnPuff(s.p.x + (Math.random() - 0.5) * 0.4, s.p.y, s.p.z + (Math.random() - 0.5) * 0.4, s.col, 1.0 + k * 0.6, 4.5 + k * 3 + Math.random() * 1.5, LIFE * (0.75 + Math.random() * 0.4), 0.15, s.dark);
      }
      if (s.t >= RISE && !s.burst) { // 頂端散開一團
        s.burst = true;
        for (let j = 0; j < 9; j++) spawnPuff(s.p.x + (Math.random() - 0.5) * 3, s.p.y + (Math.random() - 0.3) * 2, s.p.z + (Math.random() - 0.5) * 3, s.col, 2.5, 8 + Math.random() * 3, LIFE, 0.25, s.dark);
      }
      if (s.t > RISE + 0.7) { scene.remove(s.core); s.core.material.dispose(); shells.splice(i, 1); }
    }
    for (const p of puffs) {
      if (!p.alive) continue;
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) { p.alive = false; p.sp.visible = false; continue; }
      const grow = 1 - Math.pow(1 - Math.min(1, p.age / 6), 2); // 前 6 秒快速膨脹
      p.x += wind.x * dt * (0.3 + k); p.z += wind.z * dt * (0.3 + k); p.y += p.vy * dt;
      p.sp.position.set(p.x, p.y, p.z);
      p.sp.scale.setScalar(p.s0 + (p.s1 - p.s0) * grow + k * 3);
      p.rot += p.vr * dt; p.sp.material.rotation = p.rot;
      const a = (p.dark ? 0.95 : 0.85) * Math.min(1, p.age / 0.25) * (1 - Math.pow(k, 2.2));
      p.sp.material.opacity = a;
    }
  }
  return { key, onMsg, frame, fire, cycle, get color() { return color; }, get active() { return puffs.filter((p) => p.alive).length; } };
}
