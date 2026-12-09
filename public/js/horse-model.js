// 馬（原創程序化模型）：調查兵團式的軍馬比例——胸深、頸長、腿細，皮革馬鞍、馬鞍毯與韁繩
// 座標：蹄底在 y = 0、面向 +z；鬐甲高約 1.5 m。update() 依速度切換站立／慢步／快步／襲步的步法
import * as THREE from 'three';

export const SADDLE_Y = 1.64; // 騎手坐的位置（馬鞍上緣）
export const COATS = [
  { key: 'bay', coat: 0x6e4229, mane: 0x1b1512, sock: 0x1f1915 }, // 栗褐（黑鬃黑腳）
  { key: 'chestnut', coat: 0x8f4c23, mane: 0x6a3417, sock: 0x8f4c23 },
  { key: 'black', coat: 0x26201d, mane: 0x141110, sock: 0x26201d },
  { key: 'grey', coat: 0xa9a49b, mane: 0xe6e1d6, sock: 0x8e8980 },
  { key: 'palomino', coat: 0xc4995c, mane: 0xf0e4c6, sock: 0xc4995c },
  { key: 'darkbay', coat: 0x48291a, mane: 0x15100e, sock: 0x15100e },
];

let G;
const NECK = 0.8, HEAD = 1.55; // 脖子往前傾、頭往下（相對脖子）
function geos() {
  if (G) return G;
  // 軀幹：沿 z 的膠囊，再壓成上寬下深的橢圓斷面
  const barrel = new THREE.CapsuleGeometry(0.33, 1.08, 10, 20); barrel.rotateX(Math.PI / 2); barrel.scale(0.88, 1.06, 1);
  const chest = new THREE.SphereGeometry(0.33, 20, 14); chest.scale(0.86, 1.06, 1);
  const rump = new THREE.SphereGeometry(0.35, 20, 14); rump.scale(0.98, 1, 1.08);
  const withers = new THREE.SphereGeometry(0.2, 14, 10); withers.scale(0.7, 0.8, 1.6);
  // 脖子：根部粗、往上收細，左右壓扁
  const neck = new THREE.CylinderGeometry(0.13, 0.25, 0.86, 18, 4); neck.translate(0, 0.43, 0); neck.scale(0.62, 1, 1);
  const head = new THREE.CylinderGeometry(0.075, 0.12, 0.5, 14, 3); head.translate(0, 0.3, 0); head.scale(0.85, 1, 1.15);
  const muzzle = new THREE.SphereGeometry(0.1, 14, 10); muzzle.scale(0.85, 0.9, 1.1);
  const jaw = new THREE.SphereGeometry(0.16, 14, 10); jaw.scale(0.62, 1.1, 1);
  const ear = new THREE.ConeGeometry(0.045, 0.16, 8);
  const upper = new THREE.CapsuleGeometry(0.095, 0.36, 6, 12); upper.scale(0.85, 1, 1.15);
  const thigh = new THREE.CapsuleGeometry(0.15, 0.22, 6, 12); thigh.scale(0.72, 1, 1.35);
  const gaskin = new THREE.CylinderGeometry(0.06, 0.11, 0.36, 10); gaskin.scale(0.75, 1, 1.25);
  const lower = new THREE.CylinderGeometry(0.045, 0.05, 0.4, 10);
  const fetlock = new THREE.SphereGeometry(0.06, 10, 8);
  const hoof = new THREE.CylinderGeometry(0.058, 0.075, 0.1, 12);
  const tail = new THREE.ConeGeometry(0.13, 0.95, 12, 4); tail.rotateX(Math.PI); tail.translate(0, -0.47, 0); tail.scale(0.75, 1, 1);
  const tailTop = new THREE.CylinderGeometry(0.06, 0.07, 0.22, 8); tailTop.translate(0, -0.08, 0);
  const maneG = new THREE.BoxGeometry(0.06, 0.16, 0.12);
  const forelock = new THREE.ConeGeometry(0.06, 0.18, 6);
  const seat = new THREE.SphereGeometry(0.3, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2); seat.scale(0.9, 0.32, 1.25);
  const cantle = new THREE.TorusGeometry(0.15, 0.035, 6, 16, Math.PI); cantle.scale(1, 0.45, 1); // 後鞍橋
  const pommel = new THREE.TorusGeometry(0.12, 0.035, 6, 14, Math.PI); pommel.scale(1, 0.55, 1);
  const blanket = new THREE.CylinderGeometry(0.37, 0.37, 0.8, 22, 1, true, Math.PI - 1.2, 2.4); blanket.rotateX(Math.PI / 2); // 從上方蓋住背部的弧面
  const flap = new THREE.BoxGeometry(0.02, 0.36, 0.3);
  const stirrup = new THREE.TorusGeometry(0.06, 0.012, 4, 12);
  const strapV = new THREE.BoxGeometry(0.02, 0.44, 0.03);
  const girth = new THREE.TorusGeometry(0.37, 0.025, 4, 28); girth.scale(0.9, 1.06, 1);
  const band = new THREE.TorusGeometry(0.135, 0.012, 4, 18);
  const rein = new THREE.CylinderGeometry(0.008, 0.008, 1, 4); rein.translate(0, 0.5, 0);
  const eye = new THREE.SphereGeometry(0.022, 8, 6);
  const nostril = new THREE.SphereGeometry(0.018, 6, 4);
  const shadow = new THREE.PlaneGeometry(1.1, 2.6); shadow.rotateX(-Math.PI / 2);
  G = { barrel, chest, rump, withers, gaskin, neck, head, muzzle, jaw, ear, upper, thigh, lower, fetlock, hoof, tail, tailTop, maneG, forelock, seat, cantle, pommel, blanket, flap, stirrup, strapV, girth, band, rein, eye, nostril, shadow };
  return G;
}
const MATS = {};
function mats(c) {
  if (MATS[c.key]) return MATS[c.key];
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const shared = MATS._s ||= {
    leather: std({ color: 0x4b2d1a, roughness: 0.6, metalness: 0.05 }),
    leatherD: std({ color: 0x2c1a10, roughness: 0.7 }),
    blanket: std({ color: 0x2f3b2c, roughness: 0.95, side: THREE.DoubleSide }), // 墨綠鞍毯
    trimB: std({ color: 0xa88a52, roughness: 0.6, metalness: 0.4 }),
    iron: std({ color: 0x8d9298, roughness: 0.35, metalness: 0.85 }),
    hoof: std({ color: 0x2a2420, roughness: 0.7 }),
    eye: std({ color: 0x0b0908, roughness: 0.15, metalness: 0.2 }),
    shadow: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
  };
  return (MATS[c.key] = {
    ...shared,
    coat: new THREE.MeshPhysicalMaterial({ color: c.coat, roughness: 0.5, sheen: 0.6, sheenColor: new THREE.Color(0xfff1dc), sheenRoughness: 0.45, clearcoat: 0.12, clearcoatRoughness: 0.5 }),
    mane: std({ color: c.mane, roughness: 0.85 }),
    sock: std({ color: c.sock, roughness: 0.6 }),
  });
}
const M = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };

export class Horse {
  constructor(coatIndex = 0) {
    const g = geos(), c = COATS[coatIndex % COATS.length], m = mats(c);
    this.root = new THREE.Group(); this.root.name = 'horse';
    this.body = new THREE.Group(); this.root.add(this.body); // 隨步法起伏、前後擺動
    const B = this.body;
    B.add(M(g.barrel, m.coat, 0, 1.3, -0.02), M(g.chest, m.coat, 0, 1.3, 0.56), M(g.rump, m.coat, 0, 1.36, -0.6), M(g.withers, m.coat, 0, 1.52, 0.42));
    // 脖子與頭（脖子根部為樞紐，可以點頭）
    this.neck = new THREE.Group(); this.neck.position.set(0, 1.4, 0.66); this.neck.rotation.x = NECK; B.add(this.neck);
    this.neck.add(M(g.neck, m.coat));
    for (let i = 0; i < 7; i++) this.neck.add(M(g.maneG, m.mane, 0, 0.14 + i * 0.105, -0.2 + i * 0.013 * 1.0 + 0.0, 0.08)); // 鬃毛
    this.head = new THREE.Group(); this.head.position.set(0, 0.84, -0.02); this.head.rotation.x = HEAD; this.neck.add(this.head);
    const H = this.head;
    H.add(M(g.jaw, m.coat, 0, 0.04, 0.03), M(g.head, m.coat, 0, 0.0, 0.0), M(g.muzzle, m.coat, 0, 0.56, 0.03));
    H.add(M(g.forelock, m.mane, 0, -0.04, -0.11, -2.4));
    for (const s of [-1, 1]) {
      H.add(M(g.ear, m.coat, s * 0.055, -0.04, -0.13, -2.5, 0, s * 0.22));
      H.add(M(g.eye, m.eye, s * 0.088, 0.1, -0.04));
      H.add(M(g.nostril, m.eye, s * 0.042, 0.62, 0.04));
    }
    // 籠頭（鼻帶、頰帶）
    H.add(M(g.band, m.leatherD, 0, 0.4, 0.0, Math.PI / 2, 0, 0));
    for (const s of [-1, 1]) H.add(M(g.strapV, m.leatherD, s * 0.1, 0.18, 0.0));
    this.bit = [new THREE.Object3D(), new THREE.Object3D()];
    this.bit.forEach((o, i) => { o.position.set((i ? 1 : -1) * 0.09, 0.48, 0.04); H.add(o); });
    // 馬鞍、鞍毯、肚帶、馬鐙
    B.add(M(g.blanket, m.blanket, 0, 1.3, -0.06));
    B.add(M(g.seat, m.leather, 0, 1.62, -0.06));
    B.add(M(g.cantle, m.leather, 0, 1.63, -0.34), M(g.pommel, m.leather, 0, 1.63, 0.2));
    B.add(M(g.girth, m.leatherD, 0, 1.3, 0.14, 0, Math.PI / 2, 0));
    for (const s of [-1, 1]) {
      B.add(M(g.flap, m.leather, s * 0.31, 1.46, -0.04, 0, 0, s * 0.2));
      B.add(M(g.strapV, m.leatherD, s * 0.33, 1.2, 0.06, 0, 0, s * 0.05));
      B.add(M(g.stirrup, m.iron, s * 0.34, 0.96, 0.06, 0, Math.PI / 2, 0));
    }
    // 韁繩：從銜鐵拉到馬鞍前方（每幀更新）
    this.reins = [0, 1].map(() => { const r = M(g.rein, m.leatherD); this.root.add(r); return r; });
    this.reinEnd = [new THREE.Vector3(-0.1, 1.74, 0.24), new THREE.Vector3(0.1, 1.74, 0.24)];
    // 尾巴
    this.tail = new THREE.Group(); this.tail.position.set(0, 1.5, -0.94); this.tail.rotation.x = -0.3; B.add(this.tail);
    this.tail.add(M(g.tailTop, m.coat), M(g.tail, m.mane, 0, -0.12, 0));
    // 四條腿：肩／髖為樞紐，膝（飛節）再一個樞紐；前腿 z +0.55、後腿 z -0.6
    this.legs = [];
    for (const [x, z, hind] of [[-0.16, 0.58, 0], [0.16, 0.58, 0], [-0.18, -0.64, 1], [0.18, -0.64, 1]]) {
      const top = new THREE.Group(); top.position.set(x, hind ? 1.2 : 1.14, z); B.add(top);
      top.add(M(hind ? g.thigh : g.upper, m.coat, 0, hind ? -0.1 : -0.25, hind ? 0.02 : 0));
      if (hind) top.add(M(g.gaskin, m.coat, 0, -0.38, -0.07, 0.06));
      const knee = new THREE.Group(); knee.position.set(0, hind ? -0.58 : -0.54, hind ? -0.1 : 0); top.add(knee);
      knee.add(M(g.lower, m.sock, 0, -0.2, 0), M(g.fetlock, m.sock, 0, -0.42, 0), M(g.hoof, m.hoof, 0, -0.5, 0.01));
      // 後腿的飛節往後折，讓蹄落在髖的正下方
      if (hind) { top.rotation.x = 0.12; knee.rotation.x = -0.14; }
      this.legs.push({ top, knee, hind, rx0: top.rotation.x, kx0: knee.rotation.x });
    }
    const sh = M(g.shadow, m.shadow, 0, 0.02, -0.02); sh.renderOrder = 1; this.root.add(sh);
    this.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    this.phase = Math.random() * 10; this.idle = Math.random() * 10; this.gait = 0; this.air = 0;
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3();
  }
  // speed：水平速度（m/s）；air：0..1 跳躍中
  update(dt, speed, t, air = 0) {
    const sp = Math.abs(speed), gal = Math.min(1, Math.max(0, (sp - 6) / 3)); // 0 慢步／快步 → 1 襲步
    this.gait += ((sp > 0.3 ? 1 : 0) - this.gait) * Math.min(1, dt * 5);
    this.air += (air - this.air) * Math.min(1, dt * 10);
    const freq = sp < 0.3 ? 0 : 1.3 + Math.min(sp, 14) * 0.17 * (1 - gal * 0.35);
    this.phase += dt * freq * Math.PI * 2;
    this.idle += dt;
    const g = this.gait, ph = this.phase, j = this.air;
    // 步法相位：慢步／快步是四拍（左後、左前、右後、右前）；襲步是後腿一組、前腿一組
    const walkOff = [0.25, 0.75, 0, 0.5], galOff = [0.55, 0.65, 0.0, 0.1];
    const amp = (0.34 + gal * 0.2) * g;
    this.legs.forEach((L, i) => {
      const o = (walkOff[i] * (1 - gal) + galOff[i] * gal) * Math.PI * 2;
      const s = Math.sin(ph + o), lift = Math.max(0, Math.cos(ph + o));
      // 跳躍：前腿收起、後腿往後伸
      const jr = L.hind ? 0.55 * j : -0.9 * j, jk = L.hind ? -0.3 * j : 1.5 * j;
      L.top.rotation.x = L.rx0 - s * amp + jr;
      L.knee.rotation.x = L.kx0 + (L.hind ? -lift * 0.75 * g : lift * 0.95 * g) * (0.6 + gal * 0.2) + jk;
    });
    // 軀幹起伏與前後擺動（襲步時像搖椅）
    const bob = g * (Math.abs(Math.sin(ph)) * (0.025 + gal * 0.03)) + Math.sin(this.idle * 1.6) * 0.006 * (1 - g);
    this.body.position.y = bob;
    this.body.rotation.x = Math.sin(ph + 0.6) * 0.05 * gal * g - j * 0.18;
    // 脖子與頭：走路時點頭，站著時偶爾低頭、甩頭
    const graze = Math.max(0, Math.sin(this.idle * 0.23 + 1.3)) ** 6 * (1 - g);
    this.neck.rotation.x = NECK + Math.sin(ph * (gal > 0.5 ? 1 : 2)) * 0.07 * g - gal * 0.12 + graze * 0.55 + j * 0.15;
    this.head.rotation.x = HEAD - graze * 0.2 + Math.sin(this.idle * 0.7) * 0.03;
    this.head.rotation.z = Math.sin(this.idle * 0.37) * 0.06 * (1 - g);
    // 尾巴：甩動；跑起來往後揚
    this.tail.rotation.x = -0.35 - gal * g * 0.7 - j * 0.4 + Math.sin(this.idle * 2.1) * 0.05;
    this.tail.rotation.z = Math.sin(this.idle * (g > 0.5 ? 5 : 1.4)) * (0.12 + 0.1 * (1 - g)) * (Math.sin(this.idle * 0.5) > 0.2 || g > 0.5 ? 1 : 0.25);
    // 韁繩
    this.root.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const a = this.bit[i].getWorldPosition(this._a); this.root.worldToLocal(a);
      const b = this._b.copy(this.reinEnd[i]); b.y += this.body.position.y;
      const r = this.reins[i], d = b.clone().sub(a), L = d.length();
      r.position.copy(a); r.scale.set(1, L, 1);
      r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    }
  }
  dispose() { this.root.removeFromParent(); }
}
