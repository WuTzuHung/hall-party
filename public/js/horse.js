// 馬：在城牆區外城廣場的馬廄牽馬（H／手機「騎馬」），騎著在城牆區裡跑；再按 H 下馬，馬自己回馬廄
// 伺服器管理六匹馬的借用狀態（誰騎哪一匹），大家依此把馬畫在騎手底下；步法由各自看到的移動速度決定
// 操作：WASD／搖桿＝方向（相機方向為準，馬會轉過去）、Shift＝襲步、空白鍵＝跳躍（跳得過田邊柵欄）
import * as THREE from 'three';
import { Horse, SADDLE_Y } from './horse-model.js';
import { STABLE } from './district.js';

const WALK = 4.4, GALLOP = 13.5, ACC = 7, DEC = 9, TURN_WALK = 3.4, TURN_GAL = 2.2;
const JUMP_V = 7.2, GRAV = 22;
const inZone = (x) => x < -69; // 只能在城牆區騎
const r2 = (v) => Math.round(v * 100) / 100;

export function initHorses(ctx) {
  const { scene, me, keys, isTouch, toast, send, collide, groundAt, inTheater, hud } = ctx;
  const S = { on: false, slot: -1, v: 0, vy: 0, air: false, lastHint: 0 };
  const occ = new Map(); // 格位 -> 騎手 id
  const horses = STABLE.slots.map((sl, i) => {
    const h = new Horse(i); h.home = sl; h.vel = 0; h.lp = new THREE.Vector3(sl.x, 0, sl.z);
    h.root.position.set(sl.x, 0.12, sl.z); h.root.rotation.y = sl.ry; scene.add(h.root); return h;
  });
  const atHome = (h) => { h.root.position.set(h.home.x, 0.12, h.home.z); h.root.rotation.set(0, h.home.ry, 0); h.vel = 0; h.lp.copy(h.root.position); };

  const nearStable = () => { const A = STABLE; return me.pos.x > A.x0 - 3.2 && me.pos.x < A.x1 && me.pos.z > A.z0 - 0.6 && me.pos.z < A.z1 + 0.6 && me.pos.y < 1.5; };
  let pending = false;
  function toggle() {
    if (S.on) { dismount(); return; }
    if (!nearStable()) return;
    if (pending) return;
    if (me.seat) return;
    if (ctx.gearFlying()) return;
    ctx.flush();
    let slot = -1, bd = Infinity;
    STABLE.slots.forEach((sl, i) => { if (occ.has(i)) return; const d = Math.hypot(sl.x - me.pos.x, sl.z - me.pos.z); if (d < bd) { bd = d; slot = i; } });
    if (slot < 0) { toast('六匹馬都被騎走了，等其他人下馬'); return; }
    pending = true; send({ t: 'horse', take: slot }); setTimeout(() => { pending = false; }, 3000);
  }
  function mount(slot, quiet) {
    S.on = true; S.slot = slot; S.v = 0; S.vy = 0; S.air = false;
    const h = horses[slot];
    // 從馬房牽出來：放到馬房前方，朝廣場
    if (!quiet) { me.pos.x = Math.min(me.pos.x, STABLE.x0 - 1.6); me.ry = -Math.PI / 2; }
    h.root.position.set(me.pos.x, me.pos.y, me.pos.z);
    if (!quiet) toast(isTouch ? '上馬了！用搖桿控制方向，推到底就是全速奔馳；「跳」可以跳過柵欄，「下馬」讓馬自己回馬廄' : '上馬了！WASD 控制方向、按住 Shift 全速奔馳、空白鍵跳過柵欄；再按 H 下馬（馬會自己回馬廄）', 8000);
    ui();
  }
  function dismount(quiet, why) {
    if (!S.on) return;
    const h = horses[S.slot];
    S.on = false; S.slot = -1;
    // 下到馬的左側
    const sx = Math.cos(me.ry), sz = -Math.sin(me.ry);
    me.pos.x += sx * 0.9; me.pos.z += sz * 0.9; collide(me.pos);
    if (h) atHome(h);
    unseat(me.avatar);
    send({ t: 'horse', ret: 1 });
    if (!quiet) toast(why || '下馬了，馬自己回馬廄了', 3500);
    ui();
  }
  function onMsg(m) {
    if (m.t === 'horses') {
      occ.clear(); for (const [i, id] of m.s || []) occ.set(Number(i), String(id));
      horses.forEach((h, i) => { if (!occ.has(i)) atHome(h); });
      if (S.on && occ.get(S.slot) !== me.id) { S.on = false; S.slot = -1; unseat(me.avatar); ui(); }
      return;
    }
    if (m.t === 'horseOk') { pending = false; if (m.slot >= 0 && !S.on) mount(m.slot); return; }
    if (m.t === 'horseNo') { pending = false; toast(m.why === 'taken' ? '這匹剛被別人牽走了，再按一次換一匹' : m.why === 'far' ? '要站在馬廄前面才能牽馬' : '現在不能騎馬'); }
  }
  function welcome(list) {
    occ.clear(); for (const [i, id] of list || []) occ.set(Number(i), String(id));
    horses.forEach((h, i) => { if (!occ.has(i)) atHome(h); });
    const mine = [...occ.entries()].find(([, id]) => id === me.id);
    if (mine && !S.on) mount(mine[0], true); else if (!mine && S.on) { S.on = false; S.slot = -1; }
  }

  // ---------- 騎乘移動：main.js 的 updateMe 呼叫；回傳 true 代表這一幀的移動由馬接手 ----------
  const _p = new THREE.Vector3();
  function stepMe(dt, ix, iz, yaw, run, jump) {
    if (!S.on) return false;
    if (!inZone(me.pos.x)) { dismount(false, '馬只能在城牆區裡騎，已經下馬了'); return false; }
    const il = Math.hypot(ix, iz);
    let want = null;
    if (il > 0.05) { const sin = Math.sin(yaw), cos = Math.cos(yaw), wx = ix * cos + iz * sin, wz = -ix * sin + iz * cos; want = Math.atan2(wx, wz); }
    // 轉向：馬頭轉向輸入方向（速度越快轉得越慢）；方向幾乎相反時先原地掉頭
    if (want !== null) {
      let d = want - me.ry; d = Math.atan2(Math.sin(d), Math.cos(d));
      const rate = TURN_WALK + (TURN_GAL - TURN_WALK) * Math.min(1, S.v / GALLOP);
      me.ry += Math.max(-rate * dt, Math.min(rate * dt, d));
      const align = Math.max(0, Math.cos(d));
      const target = (run ? GALLOP : WALK) * Math.min(1, il) * (0.25 + 0.75 * align);
      S.v += Math.max(-DEC * dt, Math.min(ACC * dt * (run ? 1.4 : 1), target - S.v));
    } else S.v = Math.max(0, S.v - DEC * dt);
    // 跳躍
    if (jump && !S.air) { S.vy = JUMP_V; S.air = true; }
    const fx = Math.sin(me.ry), fz = Math.cos(me.ry);
    const ox = me.pos.x, oz = me.pos.z;
    me.pos.x += fx * S.v * dt; me.pos.z += fz * S.v * dt;
    // 碰撞：身體中心＋馬頭＋馬尾三點（馬身長，避免頭穿進牆裡）
    collide(me.pos);
    for (const k of [0.95, -0.85]) {
      _p.set(me.pos.x + fx * k, me.pos.y, me.pos.z + fz * k); const bx = _p.x, bz = _p.z;
      collide(_p); me.pos.x += _p.x - bx; me.pos.z += _p.z - bz;
    }
    // 觀影館裡不能騎：撞到門口就停住
    if (inTheater(me.pos.x, me.pos.z)) { me.pos.x = ox; me.pos.z = oz; S.v = 0; hint('觀影館裡不能騎馬，請先下馬（H）'); }
    const moved = Math.hypot(me.pos.x - ox, me.pos.z - oz) / Math.max(dt, 1e-3);
    if (moved < S.v * 0.4 && S.v > 2) S.v = Math.max(moved, S.v * 0.5); // 撞牆就慢下來
    // 垂直：與走路一樣的地面判定（台階 0.55m 以內直接踩上去）
    const g = groundAt(me.pos.x, me.pos.z, me.pos.y);
    if (S.vy > 0 || me.pos.y > g + (S.air ? 0.001 : 0.5)) {
      S.vy -= GRAV * dt; me.pos.y += S.vy * dt;
      if (me.pos.y <= g) { me.pos.y = g; S.vy = 0; S.air = false; } else S.air = true;
    } else { me.pos.y = me.pos.y > g ? Math.max(g, me.pos.y - Math.max(0.02, dt * 7)) : g; S.vy = 0; S.air = false; }
    me.onGround = !S.air; me.jumping = S.air; me.airT = 0; me.vy = 0;
    me.speed = Math.min(3.9, S.v / 3.2);
    return true;
  }
  function hint(t) { const now = performance.now(); if (now - S.lastHint > 4000) { S.lastHint = now; toast(t); } }

  // ---------- 姿勢：騎手坐在馬鞍上（雙腳跨開、手握韁繩） ----------
  function seatRider(av, h) {
    av.root.position.copy(h.root.position); av.root.position.y += SADDLE_Y - 0.08 + h.body.position.y;
    av.root.rotation.set(h.body.rotation.x * 0.6, h.root.rotation.y, 0);
    av.legGroupL.rotation.set(-1.0, 0, -0.55); av.legGroupR.rotation.set(-1.0, 0, 0.55);
    av.armL.rotation.x = -0.95; av.armR.rotation.x = -0.95; av.armL.rotation.z = -0.15; av.armR.rotation.z = 0.15;
    av.pivot.position.y = -0.3 + h.body.position.y * 0.5;
    av.shadow.visible = false;
  }
  function unseat(av) { if (!av) return; av.legGroupL.rotation.z = 0; av.legGroupR.rotation.z = 0; av.root.rotation.x = 0; av.root.rotation.z = 0; }
  function moveHorse(h, x, y, z, ry, dt, t) {
    h.root.position.set(x, y, z); h.root.rotation.y = ry;
    const sp = Math.hypot(x - h.lp.x, z - h.lp.z) / Math.max(dt, 1e-3);
    h.vel += (Math.min(sp, 20) - h.vel) * Math.min(1, dt * 6);
    h.lp.set(x, y, z);
    const g = groundAt(x, z, y + 0.3);
    h.update(dt, h.vel < 0.25 ? 0 : h.vel, t, y > g + 0.25 ? 1 : 0);
  }
  // main.js：自己的角色 update 之後呼叫
  function poseMe(dt, t) {
    if (!S.on || !me.avatar) return;
    const h = horses[S.slot]; if (!h) return;
    moveHorse(h, me.pos.x, me.pos.y, me.pos.z, me.ry, dt, t);
    me.avatar.update(dt, 0, true, t, false);
    seatRider(me.avatar, h);
  }
  // main.js：每個遠端玩家；回傳 true 代表姿勢已處理（騎著馬）
  function poseRemote(id, r, dt, t) {
    let slot = -1; for (const [i, pid] of occ) if (pid === id) { slot = i; break; }
    if (slot < 0) { if (r.onHorse) { r.onHorse = false; unseat(r.av); } return false; }
    const h = horses[slot], p = r.av.root.position;
    if (!r.onHorse) { r.onHorse = true; h.lp.set(r.tx, r.ty, r.tz); }
    // 遠端的高度直接用伺服器位置（不加坐下的 0.55）
    moveHorse(h, p.x, r.ty, p.z, r.ry, dt, t);
    r.av.update(dt, 0, true, t, false);
    seatRider(r.av, h);
    return true;
  }
  // 沒人騎的馬：站在馬房裡（甩尾、低頭吃草）
  function frame(dt, t, zoneWall) {
    if (!zoneWall) return;
    horses.forEach((h, i) => { if (!occ.has(i)) h.update(dt, 0, t, 0); });
    ui();
  }

  // ---------- 介面：牽馬／下馬按鈕 ----------
  const btn = document.createElement('button'); btn.id = 'btn-horse'; btn.className = 'hidden'; hud.appendChild(btn);
  btn.addEventListener('click', (e) => { e.preventDefault(); btn.blur(); toggle(); });
  let lbl0 = '';
  function ui() {
    const near = !S.on && nearStable() && inZone(me.pos.x) && !me.seat;
    btn.classList.toggle('hidden', !(S.on || near));
    btn.classList.toggle('riding', S.on);
    document.body.classList.toggle('riding', S.on);
    const lbl = S.on ? (isTouch ? '下馬' : '下馬（H）') : (isTouch ? '牽一匹馬' : '牽一匹馬來騎（H）');
    if (lbl !== lbl0) { lbl0 = lbl; btn.textContent = lbl; }
  }
  function key(e) {
    if (e.code !== 'KeyH' || e.repeat) return false;
    if (!S.on && !nearStable()) return false;
    toggle(); return true;
  }
  function reset() { if (S.on) dismount(true); }

  return {
    get riding() { return S.on; }, get speed() { return S.on ? S.v : 0; }, get nearStable() { return nearStable(); },
    stepMe, poseMe, poseRemote, frame, onMsg, welcome, key, toggle, dismount, reset, horses, state: S,
  };
}
