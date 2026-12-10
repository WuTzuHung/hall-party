// 光之殿堂 觀賽派對 — 多人同步伺服器
// 功能：靜態檔案、WebSocket 位置同步、同時在線人數上限與排隊、YouTube 播放狀態同步、管理員 API
//       大廳音樂／比賽模式、開賽倒數、重新連線保留位置（簽章 token）、一人一椅、版本更新通知
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { filterChat } = require('./public/js/chat-filter.js');
const { DEFAULT_CHANNELS, parseChannelInput, createChannels } = require('./channels.js');

const PORT = Number(process.env.PORT || 3000);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'changeme';
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'state.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const TICK_MS = 100; // 每秒 10 次廣播位置
const RESERVE_MS = Number(process.env.RESERVE_MS || 120000); // 斷線後保留名額（與座位）的時間；測試時可用環境變數縮短
const BOOT_GRACE_MS = Number(process.env.BOOT_GRACE_MS || 120000); // 伺服器重啟後這段時間內，持有有效 token 的人優先進場
const TOKEN_PRIORITY_AGE = 24 * 3600 * 1000; // 重啟後優先進場：token 須在 24 小時內簽發
const TOKEN_MAX_AGE = 7 * 24 * 3600 * 1000; // token 可用來認回同一個身分的最長時間
const BOOT_AT = Date.now();

if (!process.env.ADMIN_PASSWORD) {
  console.warn('[警告] 尚未設定 ADMIN_PASSWORD 環境變數，目前管理密碼為預設值 changeme，請務必在部署時設定。');
}

// ---------- 版本（用來提示用戶端「有新版本」） ----------
function computeVersion() {
  if (process.env.RENDER_GIT_COMMIT) return String(process.env.RENDER_GIT_COMMIT).slice(0, 12);
  const h = crypto.createHash('sha256');
  const walk = (dir) => {
    let names = []; try { names = fs.readdirSync(dir).sort(); } catch (_) { return; }
    for (const n of names) {
      const f = path.join(dir, n); let st; try { st = fs.statSync(f); } catch (_) { continue; }
      if (st.isDirectory()) walk(f); else { h.update(path.relative(PUBLIC_DIR, f)); try { h.update(fs.readFileSync(f)); } catch (_) { } }
    }
  };
  walk(PUBLIC_DIR);
  try { h.update(fs.readFileSync(__filename)); } catch (_) { }
  return h.digest('hex').slice(0, 12);
}
const VERSION = process.env.APP_VERSION || computeVersion();

// ---------- 持久化設定 ----------
const defaults = {
  maxUsers: Number(process.env.MAX_USERS || 60),
  mode: 'music', // 'music' 大廳音樂 | 'match' 比賽（影片／直播）；兩者不會同時播放
  seq: 1, // 每換一首歌／一支比賽影片就 +1，用來辨識「哪一次播放」（結束回報去重、淡入淡出）
  video: {
    id: 'jfKfPfyJRdk', // 預設：一支 24 小時直播，管理員可隨時更換
    live: true,
    title: '',
    playing: true,
    // 非直播影片：以「伺服器時間起點」計算目前進度，所有人一致
    startedAt: Date.now(), // ms，播放中時：進度 = (now - startedAt)/1000
    pausedAt: 0, // 秒，暫停時的進度
    dur: 0, seq: 1,
  },
  music: {
    // 預設大廳歌單（重新部署後免費方案資料會清空，所以寫在程式裡）
    list: [{ id: 'HYsz1hP0BFo', title: '' }, { id: 'C3GouGa0noM', title: '' }, { id: '5FrhtahQiRc', title: '' }], // [{ id, title, live?, dur? }]
    index: -1, loop: 'all', shuffle: false, display: 'card',
    playing: true, startedAt: Date.now(), pausedAt: 0, seq: 0,
  },
  countdown: null, // { at, id, start, live, title }
  lights: true, // 室內燈（管理員控制，所有人同步）
  tlights: true, // 城牆觀影館的燈（同時視聽後台控制；關燈時只留牆上火把與壁爐）
  // 城牆區觀影館：兩台螢幕各自獨立的播放時鐘（同時視聽：A＝作品畫面、B＝實況）
  theater: { a: null, b: null }, // { id, live, title, playing, startedAt, pausedAt, dur, seq, gain }
  // 研究所（秋葉原老樓二樓）：一台映像管電視，研究所裡的人一起看；片庫由研究所後台管理，觀眾可用遙控器選集（可鎖定）
  lab: { tv: null, list: [], lock: false, auto: true }, // tv: { id, live, title, playing, startedAt, pausedAt, dur, seq, gain, idx }
  llights: true, // 研究所的日光燈（研究所後台控制）
  // 「我的螢幕」頻道選單（觀眾個人播放用）：[{ id?, handle?, name, tag }]
  channels: DEFAULT_CHANNELS,
};
const LAB_LIST_MAX = 120;
// 研究所房間（二樓）的範圍：與 public/js/lab.js 的 LAB_ROOM 一致；觀眾要站在這裡面才能用遙控器
const LAB_ROOM = { x0: 66.2, x1: 75.8, z0: -10.8, z1: -0.2, y0: 3.0 };
const inLabRoom = (p) => p.x > LAB_ROOM.x0 && p.x < LAB_ROOM.x1 && p.z > LAB_ROOM.z0 && p.z < LAB_ROOM.z1 && p.y > LAB_ROOM.y0;
let state = structuredClone(defaults);
try {
  const saved = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  state = { ...state, ...saved, video: { ...state.video, ...(saved.video || {}) }, music: { ...state.music, ...(saved.music || {}) } };
  if (!Array.isArray(state.music.list)) state.music.list = [];
  if (state.mode !== 'match') state.mode = 'music';
  if (typeof state.lights !== 'boolean') state.lights = true;
  if (typeof state.tlights !== 'boolean') state.tlights = true;
  if (typeof state.llights !== 'boolean') state.llights = true;
  state.lab = { ...structuredClone(defaults.lab), ...(state.lab && typeof state.lab === 'object' ? state.lab : {}) };
  if (!Array.isArray(state.lab.list)) state.lab.list = [];
  state.lab.list = state.lab.list.filter(x => x && /^[\w-]{11}$/.test(x.id)).slice(0, LAB_LIST_MAX);
  if (!state.lab.tv || !state.lab.tv.id) state.lab.tv = null;
  state.lab.lock = !!state.lab.lock; state.lab.auto = state.lab.auto !== false;
  if (!state.theater || typeof state.theater !== 'object') state.theater = { a: null, b: null };
  for (const k of ['a', 'b']) if (!state.theater[k] || !state.theater[k].id) state.theater[k] = null;
  if (!Array.isArray(state.channels)) state.channels = structuredClone(DEFAULT_CHANNELS);
  if (state.music.index >= state.music.list.length) state.music.index = state.music.list.length ? 0 : -1;
} catch (_) { /* 第一次啟動 */ }
if (state.mode === 'music' && state.music.list.length && state.music.index < 0) startTrack(0);
let saveT = null;
function saveNow() {
  clearTimeout(saveT); saveT = null;
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2));
  } catch (e) { console.error('save failed', e.message); }
}
function save() { if (!saveT) saveT = setTimeout(saveNow, 50); } // 合併短時間內的多次寫入
// 部署重啟（SIGTERM）時先把還沒寫入的設定存好
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { if (saveT) saveNow(); process.exit(0); });

// ---------- YouTube 網址解析 ----------
function parseYouTube(input) {
  if (!input) return null;
  input = String(input).trim();
  if (/^[\w-]{11}$/.test(input)) return { id: input, start: 0, live: false };
  let u;
  try { u = new URL(input); } catch (_) { return null; }
  let id = null;
  const host = u.hostname.replace(/^www\.|^m\.|^music\./, '');
  if (host === 'youtu.be') id = u.pathname.slice(1, 12);
  else if (host.endsWith('youtube.com') || host === 'youtube-nocookie.com') {
    if (u.searchParams.get('v')) id = u.searchParams.get('v');
    else {
      const m = u.pathname.match(/\/(embed|live|shorts|v)\/([\w-]{11})/);
      if (m) id = m[2];
    }
  }
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const t = u.searchParams.get('t') || u.searchParams.get('start') || '0';
  let start = 0;
  const hms = t.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?/);
  if (/^\d+$/.test(t)) start = Number(t);
  else if (hms) start = (Number(hms[1] || 0) * 3600) + (Number(hms[2] || 0) * 60) + Number(hms[3] || 0);
  return { id, start, live: /\/live\//.test(u.pathname) };
}

// 名字／聊天文字清理：去掉控制字元、雙向覆寫與零寬字元、角括號，合併空白，依「字」（code point）截斷
const BAD_CHARS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb<>]/g;
function cleanText(v, max) {
  const s = String(v ?? '').replace(BAD_CHARS, '').replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, max).join('').trim();
}

// ---------- 播放時鐘（比賽影片與大廳音樂共用） ----------
function clockPos(c) { return c.playing ? (Date.now() - c.startedAt) / 1000 : c.pausedAt; }
function clockSet(c, s) { s = Math.max(0, s); c.startedAt = Date.now() - s * 1000; c.pausedAt = s; }
function videoPosition() { const v = state.video; return v.live ? 0 : clockPos(v); }
function publicVideo() {
  const { dur, errAt, ...v } = state.video;
  return { ...v, position: videoPosition(), serverTime: Date.now() };
}
const curTrack = () => { const m = state.music; return m.index >= 0 && m.index < m.list.length ? m.list[m.index] : null; };
// 目前正在播的媒體：{ kind, item（存 dur/title 的地方）, clock, live, seq }；大廳音樂沒有歌單時為 null（大螢幕顯示待機畫面）
function currentMedia() {
  if (state.mode === 'match') { const v = state.video; return { kind: 'match', item: v, clock: v, live: !!v.live, seq: v.seq, id: v.id }; }
  const t = curTrack(); if (!t) return null;
  return { kind: 'music', item: t, clock: state.music, live: !!t.live, seq: state.music.seq, id: t.id };
}
function theaterPos(c, now) { return c.playing ? (now - c.startedAt) / 1000 : c.pausedAt; }
function theaterSet(c, seconds, now) {
  const pos = Math.max(0, Math.min(c.dur || Infinity, seconds));
  c.startedAt = now - pos * 1000; c.pausedAt = pos;
  // 既有播放器對同一 seq 容忍 2 秒誤差；換 seq 才會確實套用 ±0.5 秒等小幅跳轉。
  c.seq = ++state.seq;
}
function publicTheaterCh(c, now) {
  if (!c) return null;
  return { id: c.id, live: !!c.live, title: c.title || '', playing: !!c.playing, position: c.live ? 0 : theaterPos(c, now), seq: c.seq, gain: c.gain ?? 100, dur: c.dur || 0 };
}
// 管理員操作直播後台（大螢幕）時：所有觀眾的「我的螢幕」個人播放立刻結束，並鎖住一段時間（連續操作會延長）
const HALL_LOCK_MS = Number(process.env.HALL_LOCK_MS || 60000);
const hallAdmin = { epoch: 0, lockUntil: 0 };
function touchHallAdmin() { hallAdmin.epoch++; hallAdmin.lockUntil = Date.now() + HALL_LOCK_MS; }
function publicLab() {
  const L = state.lab, now = Date.now();
  const tv = L.tv ? { ...publicTheaterCh(L.tv, now), idx: L.tv.idx ?? -1 } : null;
  return { tv, list: L.list.map(x => ({ id: x.id, title: x.title || '', live: !!x.live })), lock: L.lock, auto: L.auto };
}
// 研究所電視換片：idx 是片庫裡的第幾集（-1 = 直接貼網址播的）
function labPlay(item, idx, start = 0) {
  const gain = state.lab.tv?.gain ?? 100, now = Date.now();
  state.lab.tv = { id: item.id, live: !!item.live, title: item.title || '', playing: true, startedAt: now - start * 1000, pausedAt: start, dur: item.dur || 0, seq: ++state.seq, gain, idx };
}
// 研究所電視的操作（管理員與觀眾的遙控器共用）；回傳錯誤訊息或空字串
function labAction(a, body) {
  const L = state.lab, c = L.tv, now = Date.now();
  const num = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)) && Math.abs(Number(v)) < 1e7;
  switch (a) {
    case 'pick': {
      const i = int(body.index);
      if (!(i >= 0 && i < L.list.length)) return '片庫裡沒有這一集';
      labPlay(L.list[i], i); return '';
    }
    case 'next': case 'prev': {
      if (!L.list.length) return '片庫是空的';
      const cur = c && c.idx >= 0 ? c.idx : (a === 'next' ? -1 : L.list.length);
      const i = cur + (a === 'next' ? 1 : -1);
      if (i < 0 || i >= L.list.length) return a === 'next' ? '已經是最後一集' : '已經是第一集';
      labPlay(L.list[i], i); return '';
    }
    case 'play': if (!c) return '電視還沒有片子'; if (!c.playing) { c.playing = true; c.startedAt = now - c.pausedAt * 1000; } return '';
    case 'pause': if (!c) return '電視還沒有片子'; if (c.playing) { c.playing = false; c.pausedAt = theaterPos(c, now); } return '';
    case 'toggle': return labAction(c && c.playing ? 'pause' : 'play', body);
    case 'restart': if (!c) return '電視還沒有片子'; theaterSet(c, 0, now); c.playing = true; return '';
    case 'seek': if (!c) return '電視還沒有片子'; if (!num(body.seconds)) return '進度需為有效秒數'; if (c.live) return '直播不能跳轉'; theaterSet(c, Number(body.seconds), now); return '';
    case 'skip': if (!c) return '電視還沒有片子'; if (!num(body.seconds)) return '進度需為有效秒數'; if (c.live) return '直播不能跳轉'; theaterSet(c, theaterPos(c, now) + Number(body.seconds), now); return '';
  }
  return 'unknown action';
}
function publicTheater() { const now = Date.now(); return { a: publicTheaterCh(state.theater.a, now), b: publicTheaterCh(state.theater.b, now) }; }
function publicMedia() {
  const m = state.music, t = curTrack(), cd = state.countdown;
  return {
    theater: publicTheater(),
    lab: publicLab(),
    hallAdmin: { ...hallAdmin },
    mode: state.mode, serverTime: Date.now(),
    video: publicVideo(),
    music: {
      track: t ? { id: t.id, title: t.title || '', live: !!t.live } : null,
      index: m.index, count: m.list.length, loop: m.loop, shuffle: m.shuffle, display: m.display,
      playing: m.playing, position: t && !t.live ? clockPos(m) : 0, seq: m.seq, dur: t ? t.dur || 0 : 0,
    },
    countdown: cd ? { at: cd.at, title: cd.title || '', live: !!cd.live } : null,
  };
}
function adminState() {
  let connected = 0, reserved = 0;
  for (const p of players.values()) if (p.ws) connected++; else reserved++;
  return {
    ok: true, video: publicVideo(), maxUsers: state.maxUsers, online: connected, reserved, queue: queue.length,
    mode: state.mode, serverTime: Date.now(), version: VERSION,
    music: { ...publicMedia().music, list: state.music.list.map(x => ({ id: x.id, title: x.title || '', live: !!x.live, dur: x.dur || 0 })) },
    countdown: state.countdown ? { ...state.countdown } : null,
    lights: state.lights, tlights: state.tlights, llights: state.llights,
    theater: publicTheater(),
    lab: publicLab(),
    channels: state.channels,
  };
}
function broadcastMedia() { broadcast({ t: 'media', m: publicMedia() }); }

function startTrack(i) {
  const m = state.music;
  if (!m.list.length) { m.index = -1; m.seq = ++state.seq; return; }
  m.index = Math.max(0, Math.min(m.list.length - 1, i));
  m.seq = ++state.seq; m.playing = true; clockSet(m, 0);
  delete m.list[m.index].errAt;
}
// 下一首：shuffle → 隨機另一首；否則依序（最後一首後回到第一首）。forceNext 為 true 時忽略「單曲循環」
function nextIndex(forceNext) {
  const m = state.music, n = m.list.length;
  if (!n) return -1;
  if (m.index < 0) return 0;
  if (m.loop === 'one' && !forceNext) return m.index;
  if (m.shuffle && n > 1) { let k; do { k = Math.floor(Math.random() * n); } while (k === m.index); return k; }
  return (m.index + 1) % n;
}
function startMatch({ id, start = 0, live = false, title = '' }) {
  state.mode = 'match';
  state.video = { id, live: !!live, title: String(title || '').slice(0, 120), playing: true, startedAt: Date.now() - start * 1000, pausedAt: start, dur: 0, seq: ++state.seq };
}
function backToMusic() {
  state.mode = 'music';
  const m = state.music;
  if (!m.list.length) { m.index = -1; m.seq = ++state.seq; return; }
  startTrack(m.index < 0 ? 0 : nextIndex(true));
}
// 目前媒體播完：比賽影片 → 回到大廳音樂（下一首）；音樂 → 依循環／隨機設定前進
function handleEnd(reason) {
  const cur = currentMedia(); if (!cur) return;
  if (cur.kind === 'match') { if (cur.live) return; backToMusic(); }
  else startTrack(nextIndex(false));
  console.log(`[media] ${cur.kind} ${cur.id} seq ${cur.seq} ended (${reason}) -> mode ${state.mode} seq ${state.mode === 'match' ? state.video.seq : state.music.seq}`);
  save(); broadcastMedia();
}

// ---------- 重新連線 token（HMAC-SHA256） ----------
const TOKEN_SECRET = process.env.TOKEN_SECRET || crypto.createHash('sha256').update(ADMIN_PASSWORD + '|hall-party-rejoin-v1').digest();
const b64u = (b) => Buffer.from(b).toString('base64url');
function signToken(uid) {
  const body = b64u(JSON.stringify({ u: uid, i: Date.now() }));
  return body + '.' + b64u(crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest());
}
function verifyToken(tok) {
  if (typeof tok !== 'string' || tok.length > 300) return null;
  const [body, sig] = tok.split('.'); if (!body || !sig) return null;
  const want = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest();
  let got; try { got = Buffer.from(sig, 'base64url'); } catch (_) { return null; }
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  let d; try { d = JSON.parse(Buffer.from(body, 'base64url').toString()); } catch (_) { return null; }
  if (!d || typeof d.u !== 'string' || !/^[\w-]{8,40}$/.test(d.u) || !Number.isFinite(d.i)) return null;
  const age = Date.now() - d.i; if (age < -60000 || age > TOKEN_MAX_AGE) return null;
  return { uid: d.u, iat: d.i };
}

// ---------- 連線管理 ----------
// players：已進場（佔名額）的玩家。p.ws 為 null 表示「斷線保留中」：不顯示角色、不算在線人數，但仍佔名額與座位直到 reservedUntil
const players = new Map(); // id -> { id, uid, ws, color, name, x,y,z, ry, anim, reservedUntil }
const byUid = new Map(); // uid -> player
const queue = []; // 等候進場的 ws（ws._prio 為 true 的排在前面）
const seats = new Map(); // seatIndex -> player id（一人一椅，伺服器為準）
// 立體機動裝置：城牆區裝備庫的六組裝備，一人最多借一組（伺服器為準）；離線（保留期過後）自動歸還
const GEAR_MAX = 6;
const ARMORY = { x: -75.6, z: 6.1 }; // 借用／歸還要站在裝備庫附近
const gears = new Map(); // slot -> player id
// 馬：城牆區馬廄的六匹馬，一人一匹；牽馬要在馬廄附近，下馬在哪裡都可以（馬自己回馬廄）；離線自動歸還
const HORSE_MAX = 6;
const STABLE = { x: -77.4, z: 26 };
const horses = new Map(); // slot -> player id
let nextId = 1;

const connectedCount = () => { let n = 0; for (const p of players.values()) if (p.ws) n++; return n; };
// 管理員不佔名額：人數上限只計算一般玩家（含保留中的名額）
const slotsUsed = () => { let n = 0; for (const p of players.values()) if (!p.admin) n++; return n; };
const roomFree = () => slotsUsed() < state.maxUsers;
// 管理員入場券：用管理密碼向 /api/admin/ticket 換一張 2 分鐘有效的簽章，hello 時帶上，密碼本身不經過 WebSocket
const ADMIN_TICKET_AGE = 120000;
function signTicket() { const body = b64u(JSON.stringify({ adm: 1, i: Date.now() })); return body + '.' + b64u(crypto.createHmac('sha256', TOKEN_SECRET).update('ticket|' + body).digest()); }
function verifyTicket(t) {
  if (typeof t !== 'string' || t.length > 200) return false;
  const [body, sig] = t.split('.'); if (!body || !sig) return false;
  const want = crypto.createHmac('sha256', TOKEN_SECRET).update('ticket|' + body).digest();
  let got; try { got = Buffer.from(sig, 'base64url'); } catch (_) { return false; }
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return false;
  try { const d = JSON.parse(Buffer.from(body, 'base64url').toString()); const age = Date.now() - d.i; return d.adm === 1 && age > -60000 && age < ADMIN_TICKET_AGE; } catch (_) { return false; }
}
function send(ws, msg) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}
function broadcast(msg, except) {
  const s = JSON.stringify(msg);
  for (const p of players.values()) if (p.ws && p.ws !== except && p.ws.readyState === 1) p.ws.send(s);
}
function broadcastQueue() {
  const online = connectedCount();
  queue.forEach((ws, i) => send(ws, { t: 'queue', position: i + 1, online, max: state.maxUsers }));
}
const seatList = () => [...seats.entries()];
function broadcastSeats() { broadcast({ t: 'seats', s: seatList() }); }
const gearList = () => [...gears.entries()];
function broadcastGears() { broadcast({ t: 'gears', s: gearList() }); }
function freeGearOf(id) { let c = false; for (const [i, pid] of gears) if (pid === id) { gears.delete(i); c = true; } return c; }
const horseList = () => [...horses.entries()];
function broadcastHorses() { broadcast({ t: 'horses', s: horseList() }); }
function freeHorseOf(id) { let c = false; for (const [i, pid] of horses) if (pid === id) { horses.delete(i); c = true; } return c; }
const nearStable = (p) => Math.hypot(p.x - STABLE.x, p.z - STABLE.z) < 9;
const nearArmory = (p) => Math.hypot(p.x - ARMORY.x, p.z - ARMORY.z) < 7;
// 位置訊息裡的裝備狀態：[旗標, 左勾 x,y,z, 右勾 x,y,z, 貼牆法線 nx, nz]
function cleanGear(g) {
  if (!Array.isArray(g) || !g.length || g.length > 9) return 0;
  const out = [];
  for (const v of g) { if (!Number.isFinite(v)) return 0; out.push(Math.round(Math.max(-400, Math.min(400, v)) * 100) / 100); }
  return out;
}
function freeSeatsOf(id) {
  let changed = false;
  for (const [i, pid] of seats) if (pid === id) { seats.delete(i); changed = true; }
  return changed;
}
// 這個 ws 目前代表的玩家（被另一個分頁取代後就不再是）
function playerOf(ws) { const p = ws._playerId && players.get(ws._playerId); return p && p.ws === ws ? p : null; }

function admit(ws) {
  const uid = ws._uid || crypto.randomBytes(12).toString('base64url');
  let p = byUid.get(uid);
  const name = ws._name || (p && p.name) || ('訪客' + String(1000 + Math.floor(Math.random() * 9000)));
  if (p) {
    // 同一個身分：重新整理／重新連線（保留中）或另一個分頁（仍在線，把舊分頁關掉）
    const old = p.ws;
    p.ws = ws; p.reservedUntil = 0;
    if (old && old !== ws) {
      send(old, { t: 'kicked', reason: '你在另一個分頁開啟了殿堂' });
      try { old.close(4001, 'replaced'); } catch (_) { }
      broadcast({ t: 'leave', id: p.id }, ws); // 先讓其他人移除舊角色，下面再以新名字／顏色加入
    }
    p.color = ws._color; p.name = name; p.keep = !!ws._keep; p.admin = !!ws._admin;
  } else {
    p = { id: String(nextId++), uid, ws, color: ws._color, name, x: 0, y: 0, z: 30, ry: Math.PI, anim: 0, keep: !!ws._keep, reservedUntil: 0, admin: !!ws._admin };
    players.set(p.id, p); byUid.set(uid, p);
  }
  ws._playerId = p.id;
  send(ws, {
    t: 'welcome', id: p.id, name, serverTime: Date.now(), media: publicMedia(), video: publicVideo(), max: state.maxUsers,
    token: signToken(uid), version: VERSION, seats: seatList(), gears: gearList(), horses: horseList(), lights: state.lights, tlights: state.tlights, llights: state.llights,
    players: [...players.values()].filter(o => o.id !== p.id && o.ws).map(o => ({ id: o.id, c: o.color, n: o.name, x: o.x, y: o.y, z: o.z, ry: o.ry, a: o.anim, g: o.g || 0 })),
  });
  broadcast({ t: 'join', id: p.id, c: p.color, n: name, x: p.x, y: p.y, z: p.z, ry: p.ry }, ws);
}
function enqueue(ws) {
  if (ws._prio) { let i = queue.findIndex(q => !q._prio); if (i < 0) i = queue.length; queue.splice(i, 0, ws); }
  else queue.push(ws);
  broadcastQueue();
}
function tryAdmitQueue() {
  while (queue.length && roomFree()) {
    const ws = queue.shift();
    if (ws.readyState === 1) admit(ws);
  }
  broadcastQueue();
}
function dropPlayer(p) {
  players.delete(p.id); if (byUid.get(p.uid) === p) byUid.delete(p.uid);
  if (freeSeatsOf(p.id)) broadcastSeats();
  if (freeGearOf(p.id)) broadcastGears();
  if (freeHorseOf(p.id)) broadcastHorses();
}

// ---------- HTTP ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
function checkAdmin(req) {
  const h = req.headers['authorization'] || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : (req.headers['x-admin-password'] || '');
  const a = Buffer.from(String(token)); const b = Buffer.from(ADMIN_PASSWORD);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function readBody(req) {
  return new Promise((resolve) => {
    let d = ''; req.on('data', c => { d += c; if (d.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch (_) { resolve({}); } });
  });
}
function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
const channels = createChannels({ onResolved: () => save() });
const int = (v) => (Number.isInteger(Number(v)) ? Number(v) : NaN);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  // 公開狀態（人數）與版本
  if (p === '/api/status' && req.method === 'GET') {
    return json(res, 200, { online: connectedCount(), queue: queue.length, max: state.maxUsers });
  }
  if (p === '/api/version' && req.method === 'GET') return json(res, 200, { version: VERSION });
  // 「我的螢幕」頻道選單：各頻道最新影片（伺服器快取）
  if (p === '/api/channels' && req.method === 'GET') {
    try { return json(res, 200, { channels: await channels.list(state.channels) }); }
    catch (e) { return json(res, 500, { error: '頻道清單暫時無法取得' }); }
  }

  // ----- 管理員 API -----
  if (p.startsWith('/api/admin/')) {
    if (!checkAdmin(req)) return json(res, 401, { error: '密碼錯誤' });
    if (req.method === 'GET' && p === '/api/admin/state') return json(res, 200, adminState());
    if (req.method !== 'POST') return json(res, 405, { error: 'method' });
    if (p === '/api/admin/ticket') return json(res, 200, { ticket: signTicket() });
    const body = await readBody(req);
    if (['/api/admin/video', '/api/admin/control', '/api/admin/music', '/api/admin/mode', '/api/admin/countdown'].includes(p)) touchHallAdmin();
    if (p === '/api/admin/lights') {
      // 室內燈：{ on: true|false } 或 { toggle: true }；zone: 'wall' 是城牆觀影館的燈（廣播 t:'tlights'），否則是殿堂（t:'lights'）；不動播放狀態
      const k = body.zone === 'wall' ? 'tlights' : body.zone === 'lab' ? 'llights' : 'lights';
      if (body.toggle === true) state[k] = !state[k];
      else if (typeof body.on === 'boolean') state[k] = body.on;
      else return json(res, 400, { error: '請提供 on（true／false）或 toggle: true' });
      save();
      broadcast({ t: k, on: state[k] });
      return json(res, 200, adminState());
    }
    if (p === '/api/admin/lab') {
      // 研究所後台：電視（set／pick／next／prev／play／pause／toggle／restart／seek／skip／clear／gain）、片庫（add／remove／move／clearList）、遙控器（lock／auto）
      const L = state.lab, a = String(body.action || '');
      let err = '';
      if (a === 'set') {
        const parsed = parseYouTube(body.url);
        if (!parsed) return json(res, 400, { error: '無法辨識的 YouTube 網址' });
        const start = Number(body.start ?? parsed.start);
        labPlay({ id: parsed.id, live: !!(body.live ?? parsed.live), title: cleanText(body.title, 120) }, -1, Number.isFinite(start) && start > 0 ? start : 0);
      } else if (a === 'clear') L.tv = null;
      else if (a === 'gain') {
        const g = Number(body.gain);
        if (!L.tv) err = '電視還沒有片子'; else if (!Number.isFinite(g) || g < 0 || g > 100) err = '音量需為 0–100'; else L.tv.gain = Math.round(g);
      } else if (a === 'add') {
        const parsed = parseYouTube(body.url);
        if (!parsed) return json(res, 400, { error: '無法辨識的 YouTube 網址' });
        if (L.list.length >= LAB_LIST_MAX) return json(res, 400, { error: `片庫最多 ${LAB_LIST_MAX} 集` });
        L.list.push({ id: parsed.id, title: cleanText(body.title, 120), live: !!(body.live ?? parsed.live) });
      } else if (a === 'remove' || a === 'move') {
        const i = int(body.index);
        if (!(i >= 0 && i < L.list.length)) return json(res, 400, { error: '沒有這一集' });
        let j = i;
        if (a === 'remove') L.list.splice(i, 1);
        else { j = i + (Number(body.dir) < 0 ? -1 : 1); if (j < 0 || j >= L.list.length) return json(res, 200, adminState()); [L.list[i], L.list[j]] = [L.list[j], L.list[i]]; }
        // 電視正在播的那一集跟著移動，避免「下一集」跳錯
        if (L.tv && L.tv.idx >= 0) {
          if (a === 'remove') { if (L.tv.idx === i) L.tv.idx = -1; else if (L.tv.idx > i) L.tv.idx--; }
          else if (L.tv.idx === i) L.tv.idx = j; else if (L.tv.idx === j) L.tv.idx = i;
        }
      } else if (a === 'rename') {
        const i = int(body.index);
        if (!(i >= 0 && i < L.list.length)) return json(res, 400, { error: '沒有這一集' });
        L.list[i].title = cleanText(body.title, 120);
      } else if (a === 'clearList') { L.list = []; if (L.tv) L.tv.idx = -1; }
      else if (a === 'lock') L.lock = !!body.on;
      else if (a === 'auto') L.auto = !!body.on;
      else err = labAction(a, body);
      if (err) return json(res, 400, { error: err });
      save(); broadcastMedia();
      return json(res, 200, adminState());
    }
    if (p === '/api/admin/theater') {
      // 觀影館兩台螢幕：screen 'a' | 'b' | 'both'
      // set 可帶 offset，在同一時間點換片並以 I 對齊 II；align 只調整 II，保留播放／暫停狀態
      const keys = body.screen === 'both' ? ['a', 'b'] : body.screen === 'a' || body.screen === 'b' ? [body.screen] : null;
      if (!keys) return json(res, 400, { error: 'screen 必須是 a、b 或 both' });
      const T = state.theater, now = Date.now();
      const finite = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)) && Math.abs(Number(v)) <= Number.MAX_SAFE_INTEGER / 1000;
      const hasOffset = body.action === 'align' || (body.action === 'set' && body.offset !== undefined);
      if (hasOffset && !finite(body.offset)) return json(res, 400, { error: '偏移需為有效秒數，可為負數或小數' });
      const offset = Number(body.offset);
      const liveNotice = '直播沒有可對齊的進度，已略過對齊';
      let notice = '';
      if (body.action === 'align') {
        if (body.screen === 'a') return json(res, 400, { error: '對齊只會以 I 為準調整 II，screen 請用 b 或 both' });
        if (!T.a || !T.b) return json(res, 400, { error: '請先設定 I 與 II 的影片' });
        if (T.a.live || T.b.live) return json(res, 200, { ...adminState(), skipped: true, message: liveNotice });
        theaterSet(T.b, theaterPos(T.a, now) + offset, now);
      } else if (body.action === 'set') {
        if (hasOffset && (body.screen !== 'both' || !body.urlA || !body.urlB)) return json(res, 400, { error: '套用偏移時請同時提供 I 與 II 的網址' });
        const items = [];
        for (const k of keys) {
          const url = keys.length > 1 ? body['url' + k.toUpperCase()] : body.url;
          if (keys.length > 1 && !url) continue; // 同時開始時可以只換其中一台
          const parsed = parseYouTube(url);
          if (!parsed) return json(res, 400, { error: `螢幕 ${k.toUpperCase()}：無法辨識的 YouTube 網址` });
          const start = (keys.length > 1 ? body['start' + k.toUpperCase()] : body.start) ?? parsed.start;
          if (!finite(start)) return json(res, 400, { error: '起始進度需為有效秒數' });
          items.push([k, parsed, Math.max(0, Number(start))]);
        }
        if (!items.length) return json(res, 400, { error: '請提供網址' });
        for (const [k, parsed, start] of items) {
          const live = !!((keys.length > 1 ? body['live' + k.toUpperCase()] : body.live) ?? parsed.live);
          const title = cleanText(keys.length > 1 ? body['title' + k.toUpperCase()] : body.title, 120);
          const gain = T[k]?.gain ?? 100;
          T[k] = { id: parsed.id, live, title, playing: true, startedAt: now - start * 1000, pausedAt: start, dur: 0, seq: ++state.seq, gain };
        }
        if (hasOffset) {
          if (T.a.live || T.b.live) notice = liveNotice;
          else theaterSet(T.b, theaterPos(T.a, now) + offset, now);
        }
      } else {
        if (!['play', 'pause', 'restart', 'seek', 'skip', 'clear', 'gain'].includes(body.action)) return json(res, 400, { error: 'unknown action' });
        if (['seek', 'skip'].includes(body.action) && !finite(body.seconds)) return json(res, 400, { error: '進度需為有效秒數' });
        if (body.action === 'gain' && (!finite(body.gain) || Number(body.gain) < 0 || Number(body.gain) > 100)) return json(res, 400, { error: '音量需為 0–100' });
        for (const k of keys) {
          const c = T[k];
          if (body.action === 'clear') { T[k] = null; continue; }
          if (!c) { if (keys.length > 1) continue; return json(res, 400, { error: `螢幕 ${k.toUpperCase()} 還沒有設定影片` }); }
          const pos = theaterPos(c, now);
          switch (body.action) {
            // 同時開始／暫停時用同一個時間點，兩台的進度才會一致
            case 'play': if (!c.playing) { c.playing = true; c.startedAt = now - c.pausedAt * 1000; } break;
            case 'pause': if (c.playing) { c.playing = false; c.pausedAt = pos; } break;
            case 'restart': theaterSet(c, 0, now); c.playing = true; break;
            case 'seek': theaterSet(c, Number(body.seconds), now); break;
            case 'skip': theaterSet(c, pos + Number(body.seconds), now); break;
            case 'gain': c.gain = Math.round(Number(body.gain)); break;
          }
        }
      }
      save(); broadcastMedia();
      return json(res, 200, { ...adminState(), ...(notice ? { skipped: true, message: notice } : {}) });
    } else if (p === '/api/admin/video') {
      // 開始比賽：自動切到比賽模式，大廳音樂停止
      const parsed = parseYouTube(body.url);
      if (!parsed) return json(res, 400, { error: '無法辨識的 YouTube 網址' });
      const start = Number(body.start ?? parsed.start) || 0;
      startMatch({ id: parsed.id, start, live: !!body.live, title: body.title });
    } else if (p === '/api/admin/control') {
      // 控制「目前模式」正在播的東西（比賽影片或大廳音樂）
      const cur = currentMedia();
      if (!cur) return json(res, 400, { error: '目前沒有播放中的內容' });
      const c = cur.clock; const pos = clockPos(c);
      switch (body.action) {
        case 'play': if (!c.playing) { c.playing = true; c.startedAt = Date.now() - c.pausedAt * 1000; } break;
        case 'pause': if (c.playing) { c.playing = false; c.pausedAt = pos; } break;
        case 'restart': clockSet(c, 0); break;
        case 'seek': clockSet(c, Number(body.seconds) || 0); break;
        case 'skip': clockSet(c, pos + (Number(body.seconds) || 0)); break;
        default: return json(res, 400, { error: 'unknown action' });
      }
    } else if (p === '/api/admin/settings') {
      const m = Math.round(Number(body.maxUsers));
      if (m >= 1 && m <= 500) state.maxUsers = m;
      tryAdmitQueue();
    } else if (p === '/api/admin/music') {
      const m = state.music, n = m.list.length;
      switch (body.action) {
        case 'add': {
          const parsed = parseYouTube(body.url);
          if (!parsed) return json(res, 400, { error: '無法辨識的 YouTube 網址' });
          if (n >= 200) return json(res, 400, { error: '歌單最多 200 首' });
          m.list.push({ id: parsed.id, title: cleanText(body.title, 120), live: !!(body.live ?? parsed.live) });
          if (state.mode === 'music' && m.index < 0) startTrack(m.list.length - 1);
          break;
        }
        case 'remove': {
          const i = int(body.index); if (!(i >= 0 && i < n)) return json(res, 400, { error: 'index' });
          m.list.splice(i, 1);
          if (i < m.index) m.index--;
          else if (i === m.index) {
            if (!m.list.length) { m.index = -1; m.seq = ++state.seq; }
            else if (state.mode === 'music') startTrack(i % m.list.length);
            else m.index = i % m.list.length;
          }
          break;
        }
        case 'move': {
          const f = int(body.from), t = int(body.to);
          if (!(f >= 0 && f < n && t >= 0 && t < n)) return json(res, 400, { error: 'index' });
          const curItem = curTrack();
          const [it] = m.list.splice(f, 1); m.list.splice(t, 0, it);
          if (curItem) m.index = m.list.indexOf(curItem);
          break;
        }
        case 'play': {
          if (!n) return json(res, 400, { error: '歌單是空的' });
          if (body.index !== undefined && body.index !== null) {
            const i = int(body.index); if (!(i >= 0 && i < n)) return json(res, 400, { error: 'index' });
            state.mode = 'music'; startTrack(i);
          } else if (state.mode === 'match') backToMusic();
          else if (!m.playing) { m.playing = true; m.startedAt = Date.now() - m.pausedAt * 1000; }
          break;
        }
        case 'next':
          if (state.mode !== 'music') return json(res, 400, { error: '比賽進行中，請先回到大廳音樂' });
          if (!n) return json(res, 400, { error: '歌單是空的' });
          startTrack(nextIndex(true));
          break;
        case 'settings':
          if (body.loop === 'all' || body.loop === 'one') m.loop = body.loop;
          if (typeof body.shuffle === 'boolean') m.shuffle = body.shuffle;
          if (body.musicDisplay === 'video' || body.musicDisplay === 'card') m.display = body.musicDisplay;
          break;
        default: return json(res, 400, { error: 'unknown action' });
      }
    } else if (p === '/api/admin/channels') {
      // 我的螢幕頻道：add（頻道網址、@帳號、頻道 ID 或該頻道任一支影片網址）／remove／move／reset
      const C = state.channels;
      if (body.action === 'add') {
        const spec = parseChannelInput(body.input);
        if (!spec) return json(res, 400, { error: '請貼頻道網址、@帳號，或該頻道的影片網址' });
        let info; try { info = await channels.resolve(spec); } catch (e) { return json(res, 400, { error: '找不到這個頻道：' + e.message }); }
        if (C.some((c) => c.id === info.id)) return json(res, 400, { error: '這個頻道已經在清單裡了' });
        if (C.length >= 8) return json(res, 400, { error: '最多 8 個頻道' });
        const name = cleanText(body.name, 40) || cleanText(info.name, 40) || (await channels.feed(info.id)).name || info.id;
        C.push({ id: info.id, name: cleanText(name, 40), tag: cleanText(body.tag, 12) });
      } else if (body.action === 'remove') {
        const i = int(body.index); if (!(i >= 0 && i < C.length)) return json(res, 400, { error: 'index' });
        C.splice(i, 1);
      } else if (body.action === 'move') {
        const i = int(body.index), j = i + (body.dir < 0 ? -1 : 1);
        if (!(i >= 0 && i < C.length && j >= 0 && j < C.length)) return json(res, 400, { error: 'index' });
        [C[i], C[j]] = [C[j], C[i]];
      } else if (body.action === 'reset') state.channels = structuredClone(DEFAULT_CHANNELS);
      else return json(res, 400, { error: 'unknown action' });
      save();
      return json(res, 200, adminState());
    } else if (p === '/api/admin/mode') {
      if (body.mode === 'music') { if (state.mode !== 'music' || !curTrack()) backToMusic(); }
      else if (body.mode === 'match') { if (state.mode !== 'match') { state.mode = 'match'; state.video.seq = ++state.seq; } }
      else return json(res, 400, { error: 'mode' });
    } else if (p === '/api/admin/countdown') {
      if (body.cancel) state.countdown = null;
      else {
        const at = Number(body.at);
        if (!Number.isFinite(at) || at < Date.now() - 1000 || at > Date.now() + 60 * 86400e3) return json(res, 400, { error: '開賽時間不正確' });
        const parsed = parseYouTube(body.url);
        if (!parsed) return json(res, 400, { error: '無法辨識的 YouTube 網址' });
        state.countdown = { at: Math.round(at), id: parsed.id, start: parsed.start, live: !!(body.live ?? parsed.live), title: cleanText(body.title, 120) };
      }
    } else return json(res, 404, { error: 'not found' });
    save();
    broadcastMedia();
    broadcastQueue();
    return json(res, 200, adminState());
  }

  // ----- 靜態檔案 -----
  // /admin/hall（光之殿堂工作台）、/admin/theater（城牆觀影館工作台）都是同一頁，由前端依網址切換
  let file = p === '/' ? '/index.html' : /^\/admin(\/(hall|theater|wall|lab))?\/?$/.test(p) ? '/admin.html' : p;
  if (file.startsWith('/vendor/three/')) {
    file = path.join(__dirname, 'node_modules', 'three', file.slice('/vendor/three/'.length));
    if (!file.startsWith(path.join(__dirname, 'node_modules', 'three'))) return json(res, 403, {});
  } else {
    file = path.join(PUBLIC_DIR, path.normalize(file));
    if (!file.startsWith(PUBLIC_DIR)) return json(res, 403, {});
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(file);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': file.includes('node_modules') ? 'public, max-age=86400' : 'no-cache',
    });
    res.end(data);
  });
});

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
const CHAT_MAX = 120, NAME_MAX = 16, SEAT_MAX = 2000;
wss.on('connection', (ws) => {
  ws._seen = Date.now();
  ws._chat = []; // 最近送出聊天的時間（只用來限流，不存內容）
  ws.on('pong', () => { ws._seen = Date.now(); });
  ws.on('message', (raw) => {
    ws._seen = Date.now();
    let m; try { m = JSON.parse(raw); } catch (_) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') {
      if (ws._playerId || queue.includes(ws)) return;
      ws._color = m.color === 'blue' ? 'blue' : 'pink';
      ws._name = cleanText(m.name, NAME_MAX);
      { const nm = filterChat(ws._name); ws._name = nm.ok ? nm.text : ''; } // 空白會由 admit 產生預設訪客名稱
      ws._keep = !!m.keep; // 用戶端會保存 token、支援重新整理後回到原位：斷線時才保留名額
      ws._admin = verifyTicket(m.adm);
      const tok = verifyToken(m.token);
      if (tok) ws._uid = tok.uid;
      const known = tok && byUid.get(tok.uid);
      if (known || ws._admin) { admit(ws); if (ws._admin) tryAdmitQueue(); } // 名額（與座位）還保留著，或另一個分頁仍在線：直接進場
      else if (roomFree() && !queue.length) admit(ws);
      else if (tok && Date.now() - BOOT_AT < BOOT_GRACE_MS && Date.now() - tok.iat < TOKEN_PRIORITY_AGE) {
        // 伺服器剛重啟：原本在場內的人優先（仍遵守人數上限，但排在沒有 token 的人前面）
        ws._prio = true;
        if (roomFree()) admit(ws); else enqueue(ws);
      } else enqueue(ws);
      return;
    }
    if (m.t === 'ping') { send(ws, { t: 'pong', c: m.c, s: Date.now() }); return; }
    const p = playerOf(ws); if (!p) return;
    if (m.t === 'p') {
      const n = (v, lim) => (Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0);
      p.x = n(m.x, 400); p.y = n(m.y, 120); p.z = n(m.z, 400); p.ry = n(m.ry, 20); p.anim = n(m.a, 10); p.g = cleanGear(m.g);
      // 不是坐著的姿勢（a≠5）就代表離開椅子了
      if (!(p.anim > 4.5 && p.anim < 5.5) && freeSeatsOf(p.id)) broadcastSeats();
    } else if (m.t === 'sit') {
      const i = int(m.seat);
      if (!(i >= 0 && i < SEAT_MAX)) return send(ws, { t: 'sitNo', seat: m.seat });
      const owner = seats.get(i);
      if (owner && owner !== p.id && players.has(owner)) return send(ws, { t: 'sitNo', seat: i });
      freeSeatsOf(p.id); seats.set(i, p.id);
      send(ws, { t: 'sitOk', seat: i }); broadcastSeats();
    } else if (m.t === 'gear') {
      // 借用（take: 格位）／歸還（ret）：都要站在裝備庫附近
      if (!nearArmory(p)) return send(ws, { t: 'gearNo', why: 'far' });
      if (m.ret) { const had = freeGearOf(p.id); send(ws, { t: 'gearOk', slot: -1 }); if (had) broadcastGears(); return; }
      const i = int(m.take);
      if (!(i >= 0 && i < GEAR_MAX)) return send(ws, { t: 'gearNo', why: 'bad' });
      for (const [k, pid] of gears) if (pid === p.id) return send(ws, { t: 'gearOk', slot: k }); // 已經借了一組
      const owner = gears.get(i);
      if (owner && owner !== p.id && players.has(owner)) return send(ws, { t: 'gearNo', why: 'taken', slot: i });
      gears.set(i, p.id); send(ws, { t: 'gearOk', slot: i }); broadcastGears();
    } else if (m.t === 'horse') {
      // 牽馬（take: 格位）要在馬廄附近；下馬（ret）在哪裡都可以
      if (m.ret) { if (freeHorseOf(p.id)) broadcastHorses(); send(ws, { t: 'horseOk', slot: -1 }); return; }
      if (!nearStable(p)) return send(ws, { t: 'horseNo', why: 'far' });
      const i = int(m.take);
      if (!(i >= 0 && i < HORSE_MAX)) return send(ws, { t: 'horseNo', why: 'bad' });
      for (const [k, pid] of horses) if (pid === p.id) return send(ws, { t: 'horseOk', slot: k });
      const owner = horses.get(i);
      if (owner && owner !== p.id && players.has(owner)) return send(ws, { t: 'horseNo', why: 'taken', slot: i });
      horses.set(i, p.id); send(ws, { t: 'horseOk', slot: i }); broadcastHorses();
    } else if (m.t === 'flare') {
      // 信號煙彈：城牆區才可以，每人 4 秒最多一發，轉發給所有其他人
      const now = Date.now();
      if (now - (ws._flare || 0) < 4000) return;
      const f = (v, lim) => (Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0);
      const x = f(m.x, 400), y = f(m.y, 120), z = f(m.z, 400), c = int(m.c);
      if (!(x < -69) || !(c >= 0 && c <= 4)) return;
      ws._flare = now;
      broadcast({ t: 'flare', id: p.id, x, y, z, dx: f(m.dx, 1), dz: f(m.dz, 1), c }, ws);
    } else if (m.t === 'stand') {
      if (freeSeatsOf(p.id)) broadcastSeats();
    } else if (m.t === 'fx') {
      // 回城／傳送特效：只轉發給其他人（開始、取消、完成）；限流 1 秒最多 4 次
      const now = Date.now();
      ws._fx = (ws._fx || []).filter(t => now - t < 1000);
      if (ws._fx.length >= 4) return;
      const k = m.k === 'tp' ? 'tp' : m.k === 'recall' ? 'recall' : null;
      const s = ['start', 'cancel', 'done'].includes(m.s) ? m.s : null;
      const d = int(m.d);
      if (!k || !s || !(d >= -1 && d <= 19)) return;
      ws._fx.push(now);
      broadcast({ t: 'fx', id: p.id, k, s, d }, ws);
    } else if (m.t === 'lab') {
      // 研究所電視的遙控器：要站在研究所裡、沒有被後台鎖定；限流 1.2 秒一次
      const now = Date.now();
      const a = ['pick', 'next', 'prev', 'toggle', 'play', 'pause', 'skip', 'restart'].includes(m.a) ? m.a : null;
      if (!a) return;
      if (state.lab.lock && !ws._admin) return send(ws, { t: 'labNo', why: 'lock' });
      if (!inLabRoom(p)) return send(ws, { t: 'labNo', why: 'far' });
      if (now - (ws._labAt || 0) < 1200) return send(ws, { t: 'labNo', why: 'busy' });
      const err = labAction(a, { index: m.i, seconds: Math.max(-60, Math.min(60, Number(m.s) || 0)) });
      if (err) return send(ws, { t: 'labNo', why: 'err', msg: err });
      ws._labAt = now;
      save(); broadcastMedia();
      broadcast({ t: 'labFx', id: p.id, n: p.name, a, i: state.lab.tv ? state.lab.tv.idx : -1 });
    } else if (m.t === 'wave') {
      broadcast({ t: 'wave', id: p.id }, ws);
    } else if (m.t === 'chat') {
      // 聊天：只轉發、絕不儲存（不寫檔、不留歷史，新進場的人看不到之前的訊息）
      const now = Date.now();
      ws._chat = ws._chat.filter(t => now - t < 5000);
      if (ws._chat.length >= 5 || (ws._chat.length && now - ws._chat[ws._chat.length - 1] < 800)) return; // 限流：0.8 秒 1 則、5 秒最多 5 則
      const text = cleanText(m.text, CHAT_MAX); if (!text) return;
      const filtered = filterChat(text); if (!filtered.ok) return;
      ws._chat.push(now);
      broadcast({ t: 'chat', id: p.id, name: p.name, color: p.color, text: filtered.text });
    } else if (m.t === 'info' && Array.isArray(m.ids)) {
      // 用戶端遇到不認得的玩家時補要名字與顏色
      const list = [];
      for (const id of m.ids.slice(0, 80)) { const o = players.get(String(id)); if (o && o.ws) list.push({ id: o.id, c: o.color, n: o.name }); }
      if (list.length) send(ws, { t: 'info', p: list });
    } else if (m.t === 'dur' || m.t === 'ended' || m.t === 'err') {
      onMediaReport(m);
    }
  });
  ws.on('error', () => { });
  ws.on('close', () => {
    const qi = queue.indexOf(ws);
    if (qi >= 0) { queue.splice(qi, 1); broadcastQueue(); }
    const p = playerOf(ws);
    if (p) {
      broadcast({ t: 'leave', id: p.id }); // 其他人立刻移除角色；保留中的玩家不會出現在快照裡
      if (p.keep && RESERVE_MS > 0) { p.ws = null; p.reservedUntil = Date.now() + RESERVE_MS; }
      else { dropPlayer(p); tryAdmitQueue(); }
    }
  });
});

// 播放回報：用戶端的 YouTube 播放器回報片長（dur）、播完（ended）、無法播放（err）
// 以 seq 判斷是不是「目前這一次播放」，過時或重複的回報一律忽略
function onMediaReport(m) {
  // 研究所電視：記錄片長；播完時若開著「自動播下一集」就接著播
  { const c = state.lab.tv;
    if (c && !c.live && Number(m.seq) === c.seq && (!m.id || m.id === c.id)) {
      if (m.t === 'dur') {
        const s = Number(m.seconds);
        if (!c.dur && Number.isFinite(s) && s >= 5 && s <= 12 * 3600) { c.dur = Math.round(s * 10) / 10; const it = state.lab.list[c.idx]; if (it && it.id === c.id) it.dur = c.dur; save(); }
        if (!c.title && m.title) { const t = cleanText(m.title, 120); if (t) { c.title = t; const it = state.lab.list[c.idx]; if (it && it.id === c.id && !it.title) it.title = t; save(); broadcastMedia(); } }
      } else if (m.t === 'ended' && c.playing) {
        const pos = clockPos(c);
        if (c.dur ? pos >= c.dur - 10 : pos >= 3) labEnded();
      }
      return;
    }
  }
  // 觀影館：記錄片長；播完就停在片尾（不自動換片）
  for (const k of ['a', 'b']) {
    const c = state.theater[k];
    if (!c || c.live || Number(m.seq) !== c.seq || (m.id && m.id !== c.id)) continue;
    if (m.t === 'dur') {
      const s = Number(m.seconds);
      if (!c.dur && Number.isFinite(s) && s >= 5 && s <= 12 * 3600) { c.dur = Math.round(s * 10) / 10; save(); }
      if (!c.title && m.title) { const t = cleanText(m.title, 120); if (t) { c.title = t; save(); } }
    } else if (m.t === 'ended' && c.playing) {
      const pos = clockPos(c);
      if (c.dur ? pos >= c.dur - 10 : pos >= 3) { c.playing = false; c.pausedAt = c.dur || pos; save(); broadcastMedia(); }
    }
    return;
  }
  const cur = currentMedia();
  if (!cur || cur.live || Number(m.seq) !== cur.seq || (m.id && m.id !== cur.id)) return;
  const it = cur.item, pos = clockPos(cur.clock);
  if (m.t === 'dur') {
    const s = Number(m.seconds);
    if (!it.dur && Number.isFinite(s) && s >= 5 && s <= 6 * 3600) { it.dur = Math.round(s * 10) / 10; save(); }
    if (!it.title && m.title) { const t = cleanText(m.title, 120); if (t) { it.title = t; save(); broadcastMedia(); } }
  } else if (m.t === 'ended') {
    if (!cur.clock.playing) return;
    // 片長已知：只接受接近片尾的回報；未知：至少播了 3 秒（避免剛換歌時舊播放器的回報）
    if (it.dur ? pos >= it.dur - 10 : pos >= 3) handleEnd('ended report');
  } else if (m.t === 'err') {
    if (!it.dur && !it.errAt) it.errAt = Date.now();
  }
}

// 研究所電視播完：自動播下一集，沒有下一集就停在片尾
function labEnded() {
  const L = state.lab, c = L.tv; if (!c) return;
  if (L.auto && c.idx >= 0 && c.idx + 1 < L.list.length) labPlay(L.list[c.idx + 1], c.idx + 1);
  else { c.playing = false; c.pausedAt = c.dur || clockPos(c); }
  save(); broadcastMedia();
}

// 位置廣播（只有在線的玩家；斷線保留中的人不會出現）
setInterval(() => {
  if (!players.size) return;
  const list = [];
  for (const p of players.values()) if (p.ws) { const e = [p.id, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +p.ry.toFixed(2), +p.anim.toFixed(2)]; if (p.g) e.push(p.g); list.push(e); }
  broadcast({ t: 's', p: list, n: list.length });
}, TICK_MS);
// 心跳：每 2 秒 ping 一次，超過 11 秒沒有任何回應（pong 或訊息）就視為斷線（分頁被直接關掉、網路中斷時不會留下幽靈角色）
const DEAD_MS = Number(process.env.DEAD_MS || 11000);
setInterval(() => {
  const now = Date.now();
  for (const ws of wss.clients) {
    if (now - ws._seen > DEAD_MS) { ws.terminate(); continue; }
    try { ws.ping(); } catch (_) { }
  }
}, 2000);
// 每秒：保留名額到期、開賽倒數、片長已知時由伺服器判斷播完
setInterval(() => {
  const now = Date.now();
  let freed = false;
  for (const p of [...players.values()]) if (!p.ws && p.reservedUntil && now > p.reservedUntil) { dropPlayer(p); freed = true; }
  if (freed) tryAdmitQueue();
  const cd = state.countdown;
  if (cd && now >= cd.at) {
    state.countdown = null;
    startMatch({ id: cd.id, start: cd.start || 0, live: cd.live, title: cd.title });
    console.log(`[media] countdown reached -> match ${cd.id}`);
    save(); broadcastMedia();
  }
  for (const k of ['a', 'b']) {
    const c = state.theater[k];
    if (c && !c.live && c.playing && c.dur && clockPos(c) >= c.dur + 1.5) { c.playing = false; c.pausedAt = c.dur; save(); broadcastMedia(); }
  }
  { const c = state.lab.tv; if (c && !c.live && c.playing && c.dur && clockPos(c) >= c.dur + 1.5) labEnded(); }
  const cur = currentMedia();
  if (cur && !cur.live && cur.clock.playing) {
    const pos = clockPos(cur.clock);
    if (cur.item.dur && pos >= cur.item.dur + 1.5) handleEnd('duration');
    else if (cur.kind === 'music' && cur.item.errAt && !cur.item.dur && now - cur.item.errAt > 4000) handleEnd('error');
  }
}, 1000);
// 定期校正影片進度
setInterval(broadcastMedia, 10000);

server.listen(PORT, () => console.log(`光之殿堂伺服器啟動： http://localhost:${PORT}  （管理頁 /admin） 版本 ${VERSION}`));
