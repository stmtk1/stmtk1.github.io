'use strict';
// 灯火の迷宮 — スマホ向けターン制ミニダンジョン

const W = 32, H = 32;
const WALL = 0, FLOOR = 1, STAIRS = 2;
const MAX_FLOOR = 10;
const VIEW_COLS = 11;
const SAVE_KEY = 'tomoshibi-save-v1';
const BEST_KEY = 'tomoshibi-best-v1';

// 乱数（デイリーダンジョンで同じ迷宮を再現できるようシード付き）
let rngState = (Math.random() * 4294967296) >>> 0;
function rnd() { // mulberry32
  rngState = (rngState + 0x6D2B79F5) >>> 0;
  let t = rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = a => a[Math.floor(rnd() * a.length)];
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

const MONSTERS = {
  rat:   { name: '苔ネズミ',   ch: '🐀', hp: 4,  atk: 2,  def: 0, xp: 2,  min: 1, max: 4 },
  bat:   { name: '影コウモリ', ch: '🦇', hp: 5,  atk: 3,  def: 0, xp: 3,  min: 1, max: 6, erratic: true },
  snake: { name: '毒ヘビ',     ch: '🐍', hp: 8,  atk: 3,  def: 1, xp: 5,  min: 3, max: 8, poison: true },
  skel:  { name: '骨の兵士',   ch: '💀', hp: 13, atk: 5,  def: 2, xp: 7,  min: 4, max: 10 },
  ghost: { name: 'さまよう灯', ch: '👻', hp: 9,  atk: 6,  def: 1, xp: 8,  min: 5, max: 10, phase: true },
  golem: { name: '石くれ',     ch: '🗿', hp: 24, atk: 8,  def: 4, xp: 12, min: 7, max: 10, slow: true },
  boss:  { name: '深淵の目',   ch: '👁️', hp: 70, atk: 9,  def: 4, xp: 0,  boss: true },
};

const ITEMS = {
  potion: { ch: '🧪', name: '回復薬' },
  oil:    { ch: '🪔', name: '灯油' },
  sword:  { ch: '🗡️', name: '剣のかけら' },
  shield: { ch: '🛡️', name: '盾のかけら' },
  scroll: { ch: '📜', name: '地図の巻物' },
  bomb:   { ch: '💣', name: '爆弾' },
};

const CLASSES = {
  warrior: { name: '剣士', ch: '⚔️', desc: '体力と攻撃が高く、正面から戦える。', hp: 26, atk: 4, def: 1, oil: 110, potions: 2, bombs: 0 },
  thief:   { name: '盗賊', ch: '🗝️', desc: '灯油が多く、敵の攻撃を25%でかわす。爆弾2個を持って出発。', hp: 18, atk: 3, def: 0, oil: 150, potions: 1, bombs: 2, dodge: 0.25 },
  mage:    { name: '魔術師', ch: '🔮', desc: '灯りが1マス広く、爆弾の威力が1.5倍。階を降りるたびに爆弾を1個作る。体は弱い。', hp: 18, atk: 3, def: 0, oil: 120, potions: 2, bombs: 2, light: 1, bombMul: 1.5, bombPerFloor: 1 },
};
const OLD_CLASS = { name: '冒険者', ch: '🧭' }; // 職業導入前のセーブ用

const UPGRADES = {
  hp:     { name: '体力',   desc: '最大HP+3',     max: 5, cost: l => 8 + l * 8 },
  oil:    { name: '灯油',   desc: '初期灯油+15',  max: 5, cost: l => 8 + l * 8 },
  atk:    { name: '攻撃',   desc: '攻撃+1',       max: 3, cost: l => 20 + l * 20 },
  def:    { name: '防御',   desc: '防御+1',       max: 3, cost: l => 20 + l * 20 },
  potion: { name: '回復薬', desc: '初期回復薬+1', max: 2, cost: l => 15 + l * 20 },
};

const ACHS = [
  { id: 'kill1',         name: 'はじめの一歩',   desc: '敵を1体倒す' },
  { id: 'b5',            name: '中層へ',         desc: 'B5Fに到達する' },
  { id: 'clear',         name: '灯火の踏破者',   desc: '深淵の目を倒す' },
  { id: 'clear_warrior', name: '剣の道',         desc: '剣士で踏破する' },
  { id: 'clear_thief',   name: '影の道',         desc: '盗賊で踏破する' },
  { id: 'clear_mage',    name: '魔の道',         desc: '魔術師で踏破する' },
  { id: 'nopotion',      name: '薬いらず',       desc: '回復薬を使わずに踏破する' },
  { id: 'lv8',           name: '熟練の冒険者',   desc: 'レベル8になる' },
  { id: 'dark',          name: '闇を歩く者',     desc: '灯りが消えたまま階段を降りる' },
  { id: 'bomb3',         name: '一網打尽',       desc: '1回の爆弾で3体以上倒す' },
  { id: 'kills100',      name: '百戦錬磨',       desc: '敵を累計100体倒す' },
  { id: 'daily',         name: '今日の挑戦',     desc: 'デイリーダンジョンを1回終える' },
  { id: 'bestiary',      name: '迷宮の博物学者', desc: '図鑑の敵をすべて記録する' },
  { id: 'collector',     name: '収集家',         desc: 'すべての種類のアイテムを拾う' },
  { id: 'skills5',       name: '技の探求者',     desc: '1回の冒険で技を5つ覚える' },
];
const ACH_REWARD = 10;

// ---------- 技 ----------
// active: ボタンで使う（cd=再使用までのターン）／passive: 覚えた時点から常に効く
const SKILLS = {
  sweep:    { name: '薙ぎ払い',   ch: '🌀', type: 'active', cd: 6,  desc: '周囲8マスの敵すべてに攻撃' },
  dash:     { name: '突進',       ch: '💨', type: 'active', cd: 7,  desc: '向いている方向へ最大4マス突き進み、ぶつかった敵に2倍ダメージ' },
  fireball: { name: '火の玉',     ch: '🔥', type: 'active', cd: 5,  desc: '見えている一番近い敵に攻撃力×2の炎' },
  flash:    { name: '閃光',       ch: '✨', type: 'active', cd: 12, desc: '見えている敵すべてを3ターン動けなくする' },
  heal:     { name: '癒しの灯',   ch: '💚', type: 'active', cd: 14, desc: '灯油15を使ってHPを40%回復、毒も消す' },
  quake:    { name: '地鳴り',     ch: '🪨', type: 'active', cd: 10, desc: '周囲2マスの敵にダメージ＋1ターン動けなくする' },
  vampire:  { name: '吸命',       ch: '🩸', type: 'passive', desc: '敵を倒すたびにHPが3回復' },
  thrift:   { name: '灯りの節約', ch: '🕯️', type: 'passive', desc: '灯油の減りが半分になる' },
  iron:     { name: '鉄壁',       ch: '🛡️', type: 'passive', desc: '防御+2' },
  might:    { name: '剛力',       ch: '💪', type: 'passive', desc: '攻撃+2' },
  crit:     { name: '会心',       ch: '🎯', type: 'passive', desc: '通常攻撃の20%が2倍ダメージ' },
  owl:      { name: '夜目',       ch: '🦉', type: 'passive', desc: '照らせる範囲+1マス' },
};
const START_SKILL = { warrior: 'sweep', thief: 'dash', mage: 'fireball' };
const hasSkill = id => !!(S && S.p.skills && S.p.skills.includes(id));

// ---------- meta (runs をまたいで残るデータ) ----------
const META_KEY = 'tomoshibi-meta-v1';
function defaultMeta() { return { shards: 0, totalShards: 0, upg: {}, kills: {}, items: {}, ach: {}, daily: {}, totalKills: 0, runs: 0 }; }
function loadMeta() {
  try { const m = JSON.parse(localStorage.getItem(META_KEY)); if (m) return Object.assign(defaultMeta(), m); } catch (e) {}
  return defaultMeta();
}
let META = loadMeta();
function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(META)); } catch (e) {} }
const upLv = k => META.upg[k] || 0;

function unlock(id) {
  if (META.ach[id]) return;
  const a = ACHS.find(a => a.id === id);
  META.ach[id] = todayStr();
  META.shards += ACH_REWARD; META.totalShards += ACH_REWARD;
  saveMeta();
  if (S) { log(`🏅 実績「${a.name}」を達成！（欠片+${ACH_REWARD}）`, 'good'); (S.newAch = S.newAch || []).push(id); }
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function strSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

let S = null; // game state
const cls = () => (S && CLASSES[S.cls]) || OLD_CLASS;

// ---------- map generation ----------
function idx(x, y) { return y * W + x; }
function inB(x, y) { return x >= 0 && y >= 0 && x < W && y < H; }
function tile(x, y) { return inB(x, y) ? S.map[idx(x, y)] : WALL; }
function walkable(x, y) { return tile(x, y) !== WALL; }

function genFloor(depth) {
  const map = new Array(W * H).fill(WALL);
  const rooms = [];
  for (let t = 0; t < 300 && rooms.length < 9; t++) {
    const w = ri(4, 8), h = ri(4, 6);
    const x = ri(1, W - w - 1), y = ri(1, H - h - 1);
    if (rooms.some(r => x - 1 < r.x + r.w && x + w + 1 > r.x && y - 1 < r.y + r.h && y + h + 1 > r.y)) continue;
    rooms.push({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) });
  }
  for (const r of rooms) for (let yy = r.y; yy < r.y + r.h; yy++) for (let xx = r.x; xx < r.x + r.w; xx++) map[yy * W + xx] = FLOOR;
  const carve = (a, b) => {
    let x = a.cx, y = a.cy;
    const hFirst = rnd() < .5;
    const stepX = () => { while (x !== b.cx) { x += Math.sign(b.cx - x); map[y * W + x] = FLOOR; } };
    const stepY = () => { while (y !== b.cy) { y += Math.sign(b.cy - y); map[y * W + x] = FLOOR; } };
    if (hFirst) { stepX(); stepY(); } else { stepY(); stepX(); }
  };
  // 近い順につなぐ（最小全域木っぽく）
  const connected = [rooms[0]], rest = rooms.slice(1);
  while (rest.length) {
    let best = null, bd = 1e9;
    for (const r of rest) for (const c of connected) {
      const d = Math.abs(r.cx - c.cx) + Math.abs(r.cy - c.cy);
      if (d < bd) { bd = d; best = [r, c]; }
    }
    carve(best[1], best[0]);
    connected.push(best[0]); rest.splice(rest.indexOf(best[0]), 1);
  }
  for (let i = 0; i < 2; i++) carve(pick(rooms), pick(rooms)); // ループを少し
  return { map, rooms };
}

function bfs(map, sx, sy, passAll) {
  const dist = new Array(W * H).fill(-1);
  const q = [idx(sx, sy)]; dist[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (!inB(nx, ny)) continue;
      const ni = idx(nx, ny);
      if (dist[ni] >= 0 || (!passAll && map[ni] === WALL)) continue;
      dist[ni] = dist[i] + 1; q.push(ni);
    }
  }
  return dist;
}

function makeMonster(kind, x, y, depth) {
  const m = MONSTERS[kind];
  const bonus = m.boss ? 0 : Math.max(0, depth - m.min);
  const hp = m.boss ? m.hp : Math.round((m.hp + bonus * 2) * 1.25);
  return { kind, x, y, hp, maxHp: hp, atk: m.atk + Math.round(bonus * 0.75), def: m.def + (bonus >> 2), awake: false, vx: x, vy: y };
}

function newFloor(depth) {
  if (S.mode === 'daily') rngState = strSeed(`${S.date}#${depth}`);
  const { map, rooms } = genFloor(depth);
  S.map = map; S.depth = depth;
  S.seen = new Array(W * H).fill(0);
  S.enemies = []; S.items = [];
  const start = rooms[0];
  S.p.x = start.cx; S.p.y = start.cy; S.p.vx = S.p.x; S.p.vy = S.p.y;
  const dist = bfs(map, start.cx, start.cy);
  const far = rooms.slice(1).sort((a, b) => dist[idx(b.cx, b.cy)] - dist[idx(a.cx, a.cy)])[0];
  const occupied = new Set([idx(start.cx, start.cy)]);
  const freeIn = (r) => {
    for (let t = 0; t < 50; t++) {
      const x = ri(r.x, r.x + r.w - 1), y = ri(r.y, r.y + r.h - 1);
      const i = idx(x, y);
      if (!occupied.has(i) && map[i] === FLOOR) { occupied.add(i); return [x, y]; }
    }
    return null;
  };
  if (depth < MAX_FLOOR) {
    map[idx(far.cx, far.cy)] = STAIRS; occupied.add(idx(far.cx, far.cy));
  } else {
    S.enemies.push(makeMonster('boss', far.cx, far.cy, depth)); occupied.add(idx(far.cx, far.cy));
  }
  const others = rooms.slice(1);
  const kinds = Object.keys(MONSTERS).filter(k => !MONSTERS[k].boss && depth >= MONSTERS[k].min && depth <= MONSTERS[k].max);
  const nEnemies = 6 + depth;
  for (let i = 0; i < nEnemies; i++) {
    const p = freeIn(pick(others)); if (!p) continue;
    S.enemies.push(makeMonster(pick(kinds), p[0], p[1], depth));
  }
  const loot = ['oil'];
  if (depth % 2 === 1) loot.push('potion');
  const pool = ['potion', 'potion', 'oil', 'sword', 'shield', 'scroll', 'bomb', 'bomb'];
  const extra = ri(2, 3);
  for (let i = 0; i < extra; i++) loot.push(pick(pool));
  for (const kind of loot) {
    const p = freeIn(pick(rooms)); if (!p) continue;
    S.items.push({ kind, x: p[0], y: p[1] });
  }
  computeFov();
  if (depth >= 5) unlock('b5');
  if (depth > 1 && cls().bombPerFloor) { S.p.bombs += cls().bombPerFloor; log('魔力で爆弾をひとつ作り出した。'); }
  if (depth === MAX_FLOOR) log('空気が重い……最深部だ。何かがこちらを見ている。', 'warn');
  else log(`地下${depth}階に降りた。`);
}

// ---------- state ----------
function newGame(clsKey = 'warrior', mode = 'normal') {
  const c = CLASSES[clsKey];
  const daily = mode === 'daily';
  rngState = (Math.random() * 4294967296) >>> 0;
  const hp = c.hp + upLv('hp') * 3, oil = c.oil + upLv('oil') * 15;
  S = {
    p: { x: 0, y: 0, vx: 0, vy: 0, hp, maxHp: hp, atk: c.atk + upLv('atk'), def: c.def + upLv('def'), lv: 1, xp: 0, next: 8,
         oil, maxOil: Math.max(160, oil + 40), poison: 0, potions: c.potions + upLv('potion'), bombs: c.bombs },
    cls: clsKey, mode, date: daily ? todayStr() : null, picks: 0,
    depth: 1, turns: 0, kills: 0, logs: [], over: false, won: false, usedPotion: false,
  };
  S.p.skills = [START_SKILL[clsKey]]; S.p.cd = {}; S.lastDir = [0, 1];
  newFloor(1);
  log(daily ? `今日の迷宮（${S.date}）に挑む。` : '灯りが尽きる前に、迷宮の底へ。');
  META.runs++; saveMeta();
  save();
}

function save() {
  if (!S || S.over) { localStorage.removeItem(SAVE_KEY); return; }
  S.rng = rngState;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {}
}
function loadSave() {
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); return s && s.map ? s : null; } catch (e) { return null; }
}
function getBest() {
  try { return JSON.parse(localStorage.getItem(BEST_KEY)) || null; } catch (e) { return null; }
}
function finishRun() {
  if (S.finished) return;
  S.finished = true;
  if (S.won) {
    unlock('clear');
    if (CLASSES[S.cls]) unlock('clear_' + S.cls);
    if (!S.usedPotion) unlock('nopotion');
  }
  if (S.mode === 'daily') {
    unlock('daily');
    const prev = META.daily[S.date];
    const score = S.won ? 1000 - S.turns / 10 : S.depth * 10;
    if (!prev || score > prev.score) META.daily[S.date] = { score, depth: S.depth, won: S.won, turns: S.turns, cls: S.cls };
  }
  const earned = S.depth * 2 + S.kills + (S.won ? 30 : 0);
  META.shards += earned; META.totalShards += earned;
  S.earned = earned;
  saveMeta();
  recordBest();
}

function recordBest() {
  const b = getBest();
  const score = S.won ? 1000 - S.turns / 10 : S.depth * 10;
  if (!b || score > b.score) localStorage.setItem(BEST_KEY, JSON.stringify({ score, depth: S.depth, won: S.won, turns: S.turns, lv: S.p.lv }));
}

function log(msg, cls) {
  S.logs.push({ msg, cls });
  if (S.logs.length > 30) S.logs.shift();
}

// ---------- FOV ----------
function lightRadius() {
  const o = S.p.oil;
  const base = o > 100 ? 5.5 : o > 50 ? 4.5 : o > 20 ? 3.5 : o > 0 ? 2.5 : 1.5;
  // レベルが上がるほどランタンの扱いがうまくなり、少し遠くまで照らせる（灯りが消えると効果なし）
  const bonus = o > 0 ? Math.min(1.5, (S.p.lv - 1) * 0.25) + (cls().light || 0) + (hasSkill('owl') ? 1 : 0) : 0;
  return base + bonus;
}
let vis = new Float32Array(W * H);
function los(x0, y0, x1, y1) {
  let dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx - dy;
  let x = x0, y = y0;
  while (true) {
    if (x === x1 && y === y1) return true;
    if (!(x === x0 && y === y0) && tile(x, y) === WALL) return false;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
}
function computeFov() {
  vis = new Float32Array(W * H);
  const r = lightRadius(), R = Math.ceil(r);
  const { x: px, y: py } = S.p;
  for (let y = py - R; y <= py + R; y++) for (let x = px - R; x <= px + R; x++) {
    if (!inB(x, y)) continue;
    const d = Math.hypot(x - px, y - py);
    if (d > r) continue;
    if (los(px, py, x, y)) {
      vis[idx(x, y)] = Math.max(0.3, 1 - (d / (r + 0.8)) ** 2);
      if (!S.seen[idx(x, y)]) S.seen[idx(x, y)] = 1;
    }
  }
  // 一度通った場所（とその周囲）は明るいまま残す: seen = 2
  for (let y = py - 1; y <= py + 1; y++) for (let x = px - 1; x <= px + 1; x++) if (inB(x, y)) S.seen[idx(x, y)] = 2;
}
const visible = (x, y) => inB(x, y) && vis[idx(x, y)] > 0;

// ---------- turn logic ----------
const enemyAt = (x, y) => S.enemies.find(e => e.x === x && e.y === y);

function dmgCalc(atk, def) { return Math.max(1, atk - def + ri(-1, 1)); }

function playerAct(dx, dy) {
  if (!S || S.over || busy) return false;
  const p = S.p, tx = p.x + dx, ty = p.y + dy;
  const e = enemyAt(tx, ty);
  S.lastDir = [dx, dy];
  if (e) {
    playerHit(e, 1, true); bump(p, dx, dy);
  } else if (walkable(tx, ty)) {
    p.x = tx; p.y = ty;
    const it = S.items.find(i => i.x === tx && i.y === ty);
    if (it) pickUp(it);
  } else {
    return false;
  }
  endTurn();
  return true;
}

function playerHit(e, mult, canCrit) {
  let d = Math.round(dmgCalc(S.p.atk, e.def) * mult);
  let color = '#ffd36e';
  if (canCrit && hasSkill('crit') && rnd() < 0.2) { d *= 2; color = '#ff9f43'; }
  e.hp -= d; e.awake = true;
  popup(e.x, e.y, `-${d}`, color); flash(e);
  if (e.hp <= 0) killEnemy(e);
  return d;
}

function killEnemy(e) {
  const m = MONSTERS[e.kind];
  S.enemies.splice(S.enemies.indexOf(e), 1);
  S.kills++; S.bombKills = (S.bombKills || 0) + 1;
  META.kills[e.kind] = (META.kills[e.kind] || 0) + 1; META.totalKills++;
  saveMeta();
  unlock('kill1');
  if (META.totalKills >= 100) unlock('kills100');
  if (Object.keys(MONSTERS).every(k => META.kills[k])) unlock('bestiary');
  if (m.boss) {
    log(`${m.name}を倒した！ 迷宮に光が満ちていく……`, 'good');
    S.won = true; S.over = true;
    setTimeout(showEnd, 700);
    return;
  }
  if (hasSkill('vampire')) { const h = Math.min(3, S.p.maxHp - S.p.hp); if (h > 0) { S.p.hp += h; popup(S.p.x, S.p.y, `+${h}`, '#8fe388'); } }
  log(`${m.name}を倒した。(+${m.xp}経験)`);
  gainXp(m.xp);
}

function gainXp(n) {
  const p = S.p; p.xp += n;
  while (p.xp >= p.next) {
    p.xp -= p.next; p.lv++; p.next = Math.floor(p.next * 1.6) + 3;
    p.maxHp += 6; p.hp = Math.min(p.maxHp, p.hp + 12); p.atk += 1;
    if (p.lv % 3 === 0) p.def += 1;
    // 灯りの最大量を増やし、残りの灯油もその場で補充する（上限で切り捨てない）
    const addOil = 40;
    p.oil += addOil; p.maxOil = Math.max(p.maxOil + 10, p.oil);
    if (p.lv >= 8) unlock('lv8');
    S.picks = (S.picks || 0) + 1;
    log(`レベル${p.lv}に上がった！ 灯油+${addOil}、灯りも強くなった。`, 'good');
    popup(p.x, p.y, 'LEVEL UP', '#8fe388');
    popups.push({ x: p.x, y: p.y + 0.45, text: `🪔+${addOil}`, color: '#ffd36e', t: -0.15 });
  }
}

function pickUp(it) {
  const p = S.p;
  S.items.splice(S.items.indexOf(it), 1);
  META.items[it.kind] = (META.items[it.kind] || 0) + 1; saveMeta();
  if (Object.keys(ITEMS).every(k => META.items[k])) unlock('collector');
  switch (it.kind) {
    case 'potion': p.potions++; log('回復薬を拾った。'); break;
    case 'bomb': p.bombs++; log('爆弾を拾った。'); break;
    case 'oil': p.oil = Math.min(p.maxOil, p.oil + 60); log('灯油を注ぎ足した。灯りが強くなる。', 'good'); break;
    case 'sword': p.atk++; log('剣のかけらで武器を鍛えた。攻撃+1', 'good'); break;
    case 'shield': p.def++; log('盾のかけらで守りを固めた。防御+1', 'good'); break;
    case 'scroll':
      for (let i = 0; i < W * H; i++) if (S.map[i] !== WALL && !S.seen[i]) S.seen[i] = 1;
      log('地図の巻物を読んだ。この階の構造がわかった。', 'good'); break;
  }
}

function endTurn() {
  const p = S.p;
  S.turns++;
  if (p.cd) for (const k in p.cd) if (p.cd[k] > 0) p.cd[k]--;
  if (p.oil > 0) {
    if (!hasSkill('thrift') || S.turns % 2 === 0) p.oil--;
    if (p.oil === 20) log('灯りが弱くなってきた……', 'warn');
    if (p.oil === 0) log('灯りが消えた！ 闇が体を蝕む。', 'bad');
  } else if (S.turns % 4 === 0) {
    hurtPlayer(1, '闇');
  }
  if (p.poison > 0) { p.poison--; hurtPlayer(1, '毒'); }
  if (S.over) return afterTurn();

  if (tile(p.x, p.y) === STAIRS) {
    if (p.oil === 0) unlock('dark');
    newFloor(S.depth + 1);
    return afterTurn();
  }
  computeFov();
  if (S.depth < MAX_FLOOR && S.turns % 20 === 0) spawnWanderer();
  enemiesAct();
  computeFov();
  afterTurn();
}

function afterTurn() {
  if (!S.won && S.p.hp <= 0) { S.p.hp = 0; S.over = true; setTimeout(showEnd, 600); }
  if (S.over) finishRun();
  save();
  updateHud();
  if (!S.over && S.picks > 0 && !busy) setTimeout(showSkillPick, 250);
}

// 時間がたつと、見えない場所に敵が湧く
function spawnWanderer() {
  const kinds = Object.keys(MONSTERS).filter(k => !MONSTERS[k].boss && S.depth >= MONSTERS[k].min && S.depth <= MONSTERS[k].max);
  for (let t = 0; t < 40; t++) {
    const x = ri(1, W - 2), y = ri(1, H - 2);
    if (S.map[idx(x, y)] !== FLOOR || visible(x, y) || enemyAt(x, y)) continue;
    if (Math.abs(x - S.p.x) + Math.abs(y - S.p.y) < 8) continue;
    S.enemies.push(makeMonster(pick(kinds), x, y, S.depth));
    return;
  }
}

// ---------- 技の実行 ----------
function useSkill(id) {
  if (!S || S.over || busy || !hasSkill(id)) return;
  const p = S.p, sk = SKILLS[id];
  if (sk.type !== 'active' || (p.cd[id] || 0) > 0) return;
  const near = r => S.enemies.filter(e => Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) <= r);
  let ok = true;
  switch (id) {
    case 'sweep': {
      const t = near(1);
      if (!t.length) { log('周りに敵がいない。'); ok = false; break; }
      log(`薙ぎ払い！ ${t.length}体を斬った。`);
      for (const e of t) if (S.enemies.includes(e)) playerHit(e, 1, true);
      break;
    }
    case 'dash': {
      const [dx, dy] = S.lastDir || [0, 1];
      let moved = 0, hit = null;
      for (let i = 0; i < 4; i++) {
        const nx = p.x + dx, ny = p.y + dy;
        const e = enemyAt(nx, ny);
        if (e) { hit = e; break; }
        if (!walkable(nx, ny)) break;
        p.x = nx; p.y = ny; moved++;
        const it = S.items.find(it => it.x === nx && it.y === ny);
        if (it) pickUp(it);
        if (tile(nx, ny) === STAIRS) break;
      }
      if (!moved && !hit) { log('その方向には突進できない。'); ok = false; break; }
      if (hit) { log('突進！'); playerHit(hit, 2, false); bump(p, dx, dy); }
      break;
    }
    case 'fireball': {
      const t = S.enemies.filter(e => visible(e.x, e.y)).sort((a, b) => (Math.abs(a.x - p.x) + Math.abs(a.y - p.y)) - (Math.abs(b.x - p.x) + Math.abs(b.y - p.y)))[0];
      if (!t) { log('狙える敵が見えない。'); ok = false; break; }
      log(`火の玉が${MONSTERS[t.kind].name}を焼いた！`);
      explosion = { x: t.x, y: t.y, t: 0.2 };
      playerHit(t, 2, false);
      break;
    }
    case 'flash': {
      const t = S.enemies.filter(e => visible(e.x, e.y));
      if (!t.length) { log('見えている敵がいない。'); ok = false; break; }
      for (const e of t) { e.stun = 3; e.awake = true; popup(e.x, e.y, '💫', '#fff'); }
      log(`閃光！ ${t.length}体の動きを止めた。`);
      break;
    }
    case 'heal': {
      if (p.oil < 15) { log('灯油が足りない。'); ok = false; break; }
      p.oil -= 15;
      const h = Math.min(p.maxHp - p.hp, Math.ceil(p.maxHp * 0.4));
      p.hp += h; p.poison = 0;
      popup(p.x, p.y, `+${h}`, '#8fe388'); log(`癒しの灯でHPが${h}回復した。`, 'good');
      break;
    }
    case 'quake': {
      const t = near(2);
      if (!t.length) { log('近くに敵がいない。'); ok = false; break; }
      explosion = { x: p.x, y: p.y, t: 0 };
      log(`地鳴り！ ${t.length}体を揺さぶった。`);
      for (const e of t) if (S.enemies.includes(e)) { e.stun = Math.max(e.stun || 0, 1); playerHit(e, 0.8, false); }
      break;
    }
  }
  if (!ok) { updateHud(); return; }
  p.cd[id] = sk.cd + 1; // このターンの終わりに1減るので+1
  if (S.over) { afterTurn(); return; }
  endTurn();
}

function learnSkill(id) {
  const p = S.p, sk = SKILLS[id];
  p.skills.push(id);
  if (id === 'iron') p.def += 2;
  if (id === 'might') p.atk += 2;
  log(`技「${sk.name}」を覚えた！`, 'good');
  if (p.skills.length >= 5) unlock('skills5');
}

function skillChoices() {
  const left = Object.keys(SKILLS).filter(k => !S.p.skills.includes(k));
  const out = [];
  while (out.length < 3 && left.length) out.push(left.splice(Math.floor(Math.random() * left.length), 1)[0]);
  return out;
}

function showSkillPick() {
  if (!S || S.over || busy || !(S.picks > 0)) return;
  if (!S.pickOffer || !S.pickOffer.length) { S.pickOffer = skillChoices(); save(); }
  const offer = S.pickOffer;
  if (!offer.length) { S.picks = 0; return; }
  const body = '<p class="center">新しい技をひとつ選ぼう。</p>' + offer.map(k => {
    const sk = SKILLS[k];
    return `<p><b>${sk.ch} ${sk.name}</b>（${sk.type === 'active' ? `使う技・${sk.cd}ターンごと` : '常に効く'}）<br>${sk.desc}</p>`;
  }).join('');
  showOverlay(`レベル${S.p.lv}！`, body, offer.map(k => [`${SKILLS[k].ch} ${SKILLS[k].name}`, () => {
    learnSkill(k); S.picks--; S.pickOffer = null; save(); updateHud();
    if (S.picks > 0) setTimeout(showSkillPick, 150);
  }, false]));
}

function hurtPlayer(d, src) {
  const p = S.p;
  p.hp -= d;
  popup(p.x, p.y, `-${d}`, '#ff6b6b'); flash(p);
  if (p.hp <= 0 && !S.over) { p.hp = 0; S.over = true; S.killer = src; log(`${src}に倒れた……`, 'bad'); }
}

function enemiesAct() {
  const p = S.p;
  const dist = bfs(S.map, p.x, p.y);
  const r = lightRadius();
  for (const e of S.enemies.slice()) {
    if (S.over) return;
    const m = MONSTERS[e.kind];
    const md = Math.abs(e.x - p.x) + Math.abs(e.y - p.y);
    if (!e.awake && (visible(e.x, e.y) || md <= 2) && (rnd() < 0.75 || md <= r)) e.awake = true;
    if (!e.awake) { if (rnd() < 0.3) wander(e); continue; }
    if (e.stun > 0) { e.stun--; continue; }
    if (m.slow && S.turns % 2 === 0) continue;
    if (m.boss) {
      e.cool = (e.cool || 0) + 1;
      if (e.cool >= 5 && S.enemies.filter(x => x.awake).length < 10) {
        e.cool = 0;
        const spots = DIRS.map(([dx, dy]) => [e.x + dx, e.y + dy]).filter(([x, y]) => walkable(x, y) && !enemyAt(x, y) && !(x === p.x && y === p.y));
        if (spots.length) {
          const [sx, sy] = pick(spots);
          const minion = makeMonster(pick(['bat', 'ghost', 'skel']), sx, sy, S.depth);
          minion.awake = true; S.enemies.push(minion);
          log(`${m.name}が闇から眷属を呼び出した！`, 'warn');
          continue;
        }
      }
    }
    if (md === 1) { enemyAttack(e); continue; }
    if (m.erratic && rnd() < 0.4) { wander(e); continue; }
    let best = null, bd = 1e9;
    for (const [dx, dy] of DIRS) {
      const nx = e.x + dx, ny = e.y + dy;
      if (!inB(nx, ny) || enemyAt(nx, ny) || (nx === p.x && ny === p.y)) continue;
      let d;
      if (m.phase) d = Math.abs(nx - p.x) + Math.abs(ny - p.y);
      else { if (!walkable(nx, ny)) continue; d = dist[idx(nx, ny)]; if (d < 0) continue; }
      if (d < bd) { bd = d; best = [nx, ny]; }
    }
    if (best) { e.x = best[0]; e.y = best[1]; }
    if (md > 14) e.awake = false;
  }
}

function wander(e) {
  const [dx, dy] = pick(DIRS);
  const nx = e.x + dx, ny = e.y + dy;
  if (walkable(nx, ny) && !enemyAt(nx, ny) && !(nx === S.p.x && ny === S.p.y)) { e.x = nx; e.y = ny; }
}

function enemyAttack(e) {
  const m = MONSTERS[e.kind], p = S.p;
  if (rnd() < (cls().dodge || 0.1)) { log(`${m.name}の攻撃をかわした。`); popup(p.x, p.y, 'miss', '#aaa'); return; }
  const d = dmgCalc(e.atk, p.def);
  bump(e, Math.sign(p.x - e.x), Math.sign(p.y - e.y));
  log(`${m.name}の攻撃！ ${d}のダメージ。`, 'bad');
  hurtPlayer(d, m.name);
  if (m.poison && rnd() < 0.5) { p.poison = 4; log('毒を受けた！', 'bad'); }
}

function usePotion() {
  if (!S || S.over || busy || S.p.potions <= 0) return;
  const p = S.p;
  p.potions--; S.usedPotion = true;
  const h = Math.min(p.maxHp - p.hp, 12 + Math.floor(p.maxHp * 0.3));
  p.hp += h; p.poison = 0;
  popup(p.x, p.y, `+${h}`, '#8fe388');
  log(`回復薬を飲んだ。HPが${h}回復した。`, 'good');
  endTurn();
}

function useBomb() {
  if (!S || S.over || busy || S.p.bombs <= 0) return;
  const p = S.p;
  p.bombs--;
  explosion = { x: p.x, y: p.y, t: 0 };
  let hit = 0; S.bombKills = 0;
  for (const e of S.enemies.slice()) {
    if (Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) <= 2) {
      const d = Math.round((10 + S.depth * 2) * (cls().bombMul || 1));
      e.hp -= d; e.awake = true; hit++;
      popup(e.x, e.y, `-${d}`, '#ffb347');
      if (e.hp <= 0) killEnemy(e);
    }
  }
  if (S.bombKills >= 3) unlock('bomb3');
  log(hit ? `爆弾が炸裂！ ${hit}体を巻き込んだ。` : '爆弾が炸裂した……が、誰もいなかった。');
  if (S.over) { afterTurn(); return; }
  endTurn();
}

function waitTurn() {
  if (!S || S.over || busy) return;
  if (S.p.hp < S.p.maxHp && S.turns % 2 === 0) S.p.hp++;
  endTurn();
}

// ---------- rendering ----------
const cv = document.getElementById('view');
const ctx = cv.getContext('2d');
let ts = 32, dpr = 1;
let popups = [], explosion = null, busy = false;
const flashes = new Map();

function resize() {
  const r = cv.getBoundingClientRect();
  dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  ts = Math.floor(r.width / VIEW_COLS);
}
window.addEventListener('resize', resize);

function popup(x, y, text, color) { popups.push({ x, y, text, color, t: 0 }); }
function flash(ent) { flashes.set(ent, performance.now()); }
function bump(ent, dx, dy) { ent.bx = dx * 0.35; ent.by = dy * 0.35; }

function drawEmoji(ch, sx, sy, size) {
  ctx.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(ch, sx, sy + size * 0.05);
}

function hash(x, y) { let h = x * 374761393 + y * 668265263; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  requestAnimationFrame(frame);
  if (!S) { ctx.fillStyle = '#0b0a10'; ctx.fillRect(0, 0, cv.width, cv.height); return; }
  const k = 1 - Math.pow(0.0001, dt * 1.2);
  const ents = [S.p, ...S.enemies];
  for (const e of ents) {
    if (e.vx === undefined) { e.vx = e.x; e.vy = e.y; }
    e.vx += (e.x - e.vx) * Math.min(1, k * 12); e.vy += (e.y - e.vy) * Math.min(1, k * 12);
    if (Math.abs(e.x - e.vx) > 3 || Math.abs(e.y - e.vy) > 3) { e.vx = e.x; e.vy = e.y; }
    e.bx = (e.bx || 0) * Math.pow(0.001, dt * 6); e.by = (e.by || 0) * Math.pow(0.001, dt * 6);
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cw = cv.width / dpr, ch = cv.height / dpr;
  ctx.fillStyle = '#050407'; ctx.fillRect(0, 0, cw, ch);
  const camX = S.p.vx + 0.5 - cw / ts / 2, camY = S.p.vy + 0.5 - ch / ts / 2;
  const x0 = Math.floor(camX), y0 = Math.floor(camY), x1 = Math.ceil(camX + cw / ts), y1 = Math.ceil(camY + ch / ts);
  const flick = 0.94 + Math.sin(now / 140) * 0.03 + Math.sin(now / 53) * 0.02;

  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!inB(x, y)) continue;
    const i = idx(x, y);
    if (!S.seen[i]) continue;
    const sx = (x - camX) * ts, sy = (y - camY) * ts;
    const v = vis[i] ? vis[i] * flick : 0;
    const t = S.map[i];
    if (t === WALL) {
      ctx.fillStyle = '#4a4058'; ctx.fillRect(sx, sy, ts + 1, ts + 1);
      if (tile(x, y + 1) !== WALL) { ctx.fillStyle = '#6a5c7a'; ctx.fillRect(sx, sy + ts * 0.7, ts + 1, ts * 0.3 + 1); }
    } else {
      const n = hash(x, y);
      ctx.fillStyle = n < 0.5 ? '#6e5a44' : '#64523e'; ctx.fillRect(sx, sy, ts + 1, ts + 1);
      if (n > 0.85) { ctx.fillStyle = '#54442f'; ctx.fillRect(sx + ts * 0.3, sy + ts * 0.4, ts * 0.15, ts * 0.12); }
      if (t === STAIRS) {
        ctx.fillStyle = '#120f16'; ctx.fillRect(sx + ts * 0.15, sy + ts * 0.15, ts * 0.7, ts * 0.7);
        ctx.fillStyle = '#6a5a45';
        for (let s = 0; s < 3; s++) ctx.fillRect(sx + ts * (0.2 + s * 0.1), sy + ts * (0.25 + s * 0.2), ts * (0.6 - s * 0.2), ts * 0.08);
      }
    }
    // light / memory shading
    if (v > 0) {
      ctx.fillStyle = `rgba(255,170,70,${0.18 * v})`; ctx.fillRect(sx, sy, ts + 1, ts + 1);
      ctx.fillStyle = `rgba(5,4,7,${(1 - v) * 0.8})`; ctx.fillRect(sx, sy, ts + 1, ts + 1);
    } else if (S.seen[i] === 2) {
      ctx.fillStyle = 'rgba(255,170,70,0.06)'; ctx.fillRect(sx, sy, ts + 1, ts + 1);
      ctx.fillStyle = 'rgba(5,4,14,0.3)'; ctx.fillRect(sx, sy, ts + 1, ts + 1);
    } else {
      ctx.fillStyle = 'rgba(5,4,14,0.72)'; ctx.fillRect(sx, sy, ts + 1, ts + 1);
    }
  }

  for (const it of S.items) {
    if (!visible(it.x, it.y)) continue;
    drawEmoji(ITEMS[it.kind].ch, (it.x + 0.5 - camX) * ts, (it.y + 0.5 - camY) * ts, ts * 0.62);
  }
  for (const e of S.enemies) {
    if (!visible(e.x, e.y)) continue;
    const m = MONSTERS[e.kind];
    const sx = (e.vx + e.bx + 0.5 - camX) * ts, sy = (e.vy + e.by + 0.5 - camY) * ts;
    const f = flashes.get(e);
    ctx.globalAlpha = f && now - f < 150 ? 0.4 : 1;
    drawEmoji(m.ch, sx, sy, ts * (m.boss ? 0.95 : 0.74));
    ctx.globalAlpha = 1;
    if (e.hp < e.maxHp) {
      ctx.fillStyle = '#000a'; ctx.fillRect(sx - ts * 0.4, sy - ts * 0.52, ts * 0.8, 4);
      ctx.fillStyle = '#e05050'; ctx.fillRect(sx - ts * 0.4, sy - ts * 0.52, ts * 0.8 * Math.max(0, e.hp / e.maxHp), 4);
    }
  }
  // player
  {
    const p = S.p;
    const sx = (p.vx + p.bx + 0.5 - camX) * ts, sy = (p.vy + p.by + 0.5 - camY) * ts;
    const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, ts * 1.2);
    g.addColorStop(0, `rgba(255,200,110,${0.35 * flick})`); g.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = g; ctx.fillRect(sx - ts * 1.2, sy - ts * 1.2, ts * 2.4, ts * 2.4);
    const f = flashes.get(p);
    const hurt = f && now - f < 180;
    ctx.fillStyle = hurt ? '#ff7070' : '#e9dcc0';
    ctx.beginPath(); ctx.arc(sx, sy + ts * 0.05, ts * 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a3b5c';
    ctx.beginPath(); ctx.moveTo(sx - ts * 0.34, sy - ts * 0.02); ctx.lineTo(sx, sy - ts * 0.45); ctx.lineTo(sx + ts * 0.34, sy - ts * 0.02); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1b1622';
    ctx.fillRect(sx - ts * 0.1, sy + ts * 0.05, ts * 0.05, ts * 0.07); ctx.fillRect(sx + ts * 0.06, sy + ts * 0.05, ts * 0.05, ts * 0.07);
    // lantern
    const lx = sx + ts * 0.3, ly = sy + ts * 0.18;
    ctx.fillStyle = p.oil > 0 ? `rgba(255,210,100,${flick})` : '#555';
    ctx.beginPath(); ctx.arc(lx, ly, ts * 0.1, 0, Math.PI * 2); ctx.fill();
  }
  // explosion
  if (explosion) {
    explosion.t += dt;
    const a = 1 - explosion.t / 0.4;
    if (a <= 0) explosion = null;
    else {
      const ex = (explosion.x + 0.5 - camX) * ts, ey = (explosion.y + 0.5 - camY) * ts;
      ctx.fillStyle = `rgba(255,150,50,${a * 0.6})`;
      ctx.beginPath(); ctx.arc(ex, ey, ts * 2.5 * (1 - a * 0.5), 0, Math.PI * 2); ctx.fill();
    }
  }
  // popups
  ctx.font = `bold ${Math.round(ts * 0.42)}px sans-serif`; ctx.textAlign = 'center';
  popups = popups.filter(pu => (pu.t += dt) < 0.8);
  for (const pu of popups) {
    const sx = (pu.x + 0.5 - camX) * ts, sy = (pu.y + 0.2 - camY) * ts - pu.t * ts * 0.8;
    ctx.globalAlpha = Math.min(1, (0.8 - pu.t) * 3);
    ctx.fillStyle = '#000'; ctx.fillText(pu.text, sx + 1, sy + 1);
    ctx.fillStyle = pu.color; ctx.fillText(pu.text, sx, sy);
    ctx.globalAlpha = 1;
  }
  // darkness vignette when out of oil
  if (S.p.oil === 0) {
    const g = ctx.createRadialGradient(cw / 2, ch / 2, ts, cw / 2, ch / 2, Math.max(cw, ch) * 0.6);
    g.addColorStop(0, 'rgba(60,0,30,0)'); g.addColorStop(1, `rgba(60,0,30,${0.35 + Math.sin(now / 300) * 0.1})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
  }
}

// ---------- HUD ----------
const $ = id => document.getElementById(id);
function updateHud() {
  if (!S) return;
  const p = S.p;
  $('floor').textContent = `B${S.depth}F${S.mode === 'daily' ? ' 📅' : ''}`;
  $('lv').textContent = `${cls().ch}Lv${p.lv}`;
  $('stats').textContent = `攻${p.atk} 防${p.def}${p.poison ? ' ☠毒' : ''}`;
  $('hpFill').style.width = `${(p.hp / p.maxHp) * 100}%`;
  $('hpText').textContent = `${p.hp}/${p.maxHp}`;
  $('oilFill').style.width = `${(p.oil / p.maxOil) * 100}%`;
  $('oilText').textContent = `${p.oil}`;
  renderSkills();
  $('potionN').textContent = p.potions; $('bombN').textContent = p.bombs;
  $('potionBtn').disabled = p.potions <= 0; $('bombBtn').disabled = p.bombs <= 0;
  const colors = { good: '#9be38f', bad: '#ff8a7a', warn: '#ffd36e' };
  $('log').innerHTML = S.logs.slice(-3).map(l => `<div style="color:${colors[l.cls] || ''}">${l.msg}</div>`).join('');
}

function renderSkills() {
  const box = $('skills');
  const act = (S.p.skills || []).filter(k => SKILLS[k].type === 'active');
  const key = act.map(k => k + ':' + (S.p.cd[k] || 0)).join(',');
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.innerHTML = '';
  box.style.display = act.length ? '' : 'none';
  for (const k of act) {
    const sk = SKILLS[k], cd = S.p.cd[k] || 0;
    const b = document.createElement('button');
    b.innerHTML = `${sk.ch}<span>${cd > 0 ? cd : sk.name}</span>`;
    b.disabled = cd > 0;
    b.addEventListener('click', () => useSkill(k));
    box.appendChild(b);
  }
}

// ---------- overlay ----------
function showOverlay(title, html, buttons) {
  $('ovTitle').textContent = title;
  $('ovBody').innerHTML = html;
  const box = $('ovButtons'); box.innerHTML = '';
  for (const [label, fn, primary, disabled] of buttons) {
    const b = document.createElement('button');
    b.textContent = label; if (primary) b.className = 'primary';
    if (disabled) b.disabled = true;
    b.addEventListener('click', () => { hideOverlay(); fn(); });
    box.appendChild(b);
  }
  $('overlay').classList.add('show'); busy = true;
  $('overlay').querySelector('.panel').scrollTop = 0;
}
function hideOverlay() { $('overlay').classList.remove('show'); busy = false; }

const HELP = `
<p>ランタンの灯りを頼りに、地下${MAX_FLOOR}階の最深部に潜む「深淵の目」を倒そう。</p>
<p>👆 <b>スワイプ</b>で移動（押したままで歩き続ける）<br>
👆 <b>タップ</b>でその方向に1歩<br>
敵に向かって進むと攻撃。階段に乗ると次の階へ。</p>
<p>⭐ レベルが上がると3つの中から技をひとつ覚える。使う技は下のボタンで発動（使うと数ターン休み）。突進は最後に動いた方向へ。</p>
<p>🪔 灯油は1歩ごとに減り、少なくなると見える範囲が狭まる。尽きると体力を削られる。レベルが上がると灯油が40補充され、照らせる範囲も広がる。</p>
<div class="legend">
<span>🧪 回復薬</span><span>💣 爆弾（周囲2マスの敵に大ダメージ）</span>
<span>🪔 灯油 +60</span><span>📜 地図の巻物</span>
<span>🗡️ 攻撃 +1</span><span>🛡️ 防御 +1</span>
</div>`;

function bestHtml() {
  const b = getBest();
  if (!b) return '';
  return `<p class="center">自己ベスト: ${b.won ? `🏆 踏破（${b.turns}ターン）` : `B${b.depth}F`} / Lv${b.lv}</p>`;
}
const recStr = r => r ? (r.won ? `🏆 踏破（${r.turns}ターン）` : `B${r.depth}F`) : '未挑戦';

function showTitle() {
  const saved = loadSave();
  const btns = [];
  if (saved) btns.push([`続きから（B${saved.depth}F${saved.mode === 'daily' ? '・今日の迷宮' : ''}）`, () => resume(saved), true]);
  btns.push(['冒険に出る', () => chooseClass('normal'), !saved]);
  btns.push([`📅 今日の迷宮（${recStr(META.daily[todayStr()])}）`, () => chooseClass('daily')]);
  btns.push([`✨ 強化（欠片 ${META.shards}）`, showUpgrades]);
  btns.push(['📖 図鑑・実績', showCollection]);
  btns.push(['遊び方', () => showOverlay('遊び方', HELP, [['もどる', showTitle, true]])]);
  showOverlay('灯火の迷宮', `<p class="center">灯りが尽きる前に、迷宮の底へ。</p>${bestHtml()}`, btns);
}

function resume(saved) {
  S = saved;
  rngState = typeof S.rng === 'number' ? S.rng : (Math.random() * 4294967296) >>> 0;
  if (!S.mode) S.mode = 'normal';
  if (!S.p.skills) S.p.skills = CLASSES[S.cls] ? [START_SKILL[S.cls]] : [];
  if (!S.p.cd) S.p.cd = {};
  if (!S.lastDir) S.lastDir = [0, 1];
  computeFov(); updateHud();
  if (S.picks > 0) setTimeout(showSkillPick, 300);
}

function chooseClass(mode) {
  const daily = mode === 'daily';
  const warn = loadSave() ? '<p class="center" style="color:#ffd36e">※ 進行中の冒険は消えます</p>' : '';
  const intro = daily
    ? `<p>今日（${todayStr()}）だけの迷宮。地形・敵・アイテムの配置は全員共通で、何度でも挑戦できる。</p><p class="center">今日の記録: ${recStr(META.daily[todayStr()])}</p>`
    : '';
  const body = intro + Object.values(CLASSES).map(c => `<p><b>${c.ch} ${c.name}</b>　HP${c.hp} 攻${c.atk} 防${c.def} 灯${c.oil}<br>${c.desc}</p>`).join('') + warn;
  const btns = Object.entries(CLASSES).map(([k, c]) => [`${c.ch} ${c.name}で始める`, () => { newGame(k, mode); updateHud(); }, false]);
  btns.push(['もどる', showTitle]);
  showOverlay(daily ? '今日の迷宮' : '職業を選ぶ', body, btns);
}

function showUpgrades() {
  const body = `<p class="center">✨ 灯りの欠片: <b>${META.shards}</b></p><p>欠片は冒険の終わり（到達階・撃破数・踏破）と実績で手に入る。強化はすべての冒険（今日の迷宮も）に効く。</p>`;
  const btns = Object.entries(UPGRADES).map(([k, u]) => {
    const l = upLv(k), maxed = l >= u.max, cost = u.cost(l);
    const dots = '●'.repeat(l) + '○'.repeat(u.max - l);
    return [`${u.name} ${dots}　${u.desc}　${maxed ? '最大' : cost + '欠片'}`, () => {
      if (!maxed && META.shards >= cost) { META.shards -= cost; META.upg[k] = l + 1; saveMeta(); }
      showUpgrades();
    }, false, maxed || META.shards < cost];
  });
  btns.push(['もどる', showTitle, true]);
  showOverlay('強化', body, btns);
}

function showCollection() {
  const mons = Object.entries(MONSTERS).map(([k, m]) => {
    const n = META.kills[k] || 0;
    return n ? `<span>${m.ch} ${m.name} ×${n}</span>` : '<span>❓ ？？？</span>';
  }).join('');
  const items = Object.entries(ITEMS).map(([k, it]) => {
    const n = META.items[k] || 0;
    return n ? `<span>${it.ch} ${it.name} ×${n}</span>` : '<span>❓ ？？？</span>';
  }).join('');
  const got = ACHS.filter(a => META.ach[a.id]).length;
  const achs = ACHS.map(a => `<div>${META.ach[a.id] ? '🏅' : '⬜'} <b>${a.name}</b><br><small>${a.desc}</small></div>`).join('');
  const body = `<h3>敵の図鑑（${Object.keys(MONSTERS).filter(k => META.kills[k]).length}/${Object.keys(MONSTERS).length}）</h3><div class="legend">${mons}</div>
<h3>アイテム（${Object.keys(ITEMS).filter(k => META.items[k]).length}/${Object.keys(ITEMS).length}）</h3><div class="legend">${items}</div>
<h3>実績（${got}/${ACHS.length}）</h3><div class="achs">${achs}</div>
<p class="center"><small>累計撃破 ${META.totalKills} / 冒険 ${META.runs}回 / 欠片累計 ${META.totalShards}</small></p>`;
  showOverlay('図鑑・実績', body, [['もどる', showTitle, true]]);
}

function showEnd() {
  const p = S.p;
  const mode = S.mode === 'daily' ? '📅 今日の迷宮 ' : '';
  const head = S.won
    ? `<p class="center">🏆 ${mode}迷宮を踏破した！</p>`
    : `<p class="center">${mode}B${S.depth}Fで${S.killer || '力尽き'}に倒れた……</p>`;
  const ach = (S.newAch || []).map(id => ACHS.find(a => a.id === id)).map(a => `<div>🏅 ${a.name}</div>`).join('');
  const html = head
    + `<p class="center">${cls().ch}${cls().name} / ${S.turns}ターン / Lv${p.lv} / 撃破${S.kills}</p>`
    + `<p class="center">✨ 灯りの欠片 +${S.earned || 0}（所持 ${META.shards}）</p>`
    + (ach ? `<div class="center">${ach}</div>` : '')
    + (S.mode === 'daily' ? `<p class="center">今日の記録: ${recStr(META.daily[S.date])}</p>` : bestHtml());
  const again = CLASSES[S.cls] ? S.cls : 'warrior', mode2 = S.mode === 'daily' && S.date === todayStr() ? 'daily' : 'normal';
  showOverlay(S.won ? '踏破！' : 'ゲームオーバー', html, [
    ['同じ職業でもう一度', () => { newGame(again, mode2); updateHud(); }, true],
    [`✨ 強化（欠片 ${META.shards}）`, showUpgrades],
    ['タイトルへ', showTitle],
  ]);
}

$('menuBtn').addEventListener('click', () => {
  if (!S || S.over) return;
  const learned = (S.p.skills || []).map(k => `<p><b>${SKILLS[k].ch} ${SKILLS[k].name}</b>（${SKILLS[k].type === 'active' ? '使う技' : '常に効く'}）<br>${SKILLS[k].desc}</p>`).join('');
  showOverlay('メニュー', (learned ? `<h3>覚えた技</h3>${learned}` : '') + HELP, [['続ける', () => {}, true], ['🗺️ 地図を見る', showMap], ['あきらめてタイトルへ', () => { S.over = true; save(); S = null; showTitle(); }]]);
});
// 探索済みの地図（メニューから）
function showMap() {
  if (!S) return;
  showOverlay(`B${S.depth}F の地図`, '<canvas id="mapCv" style="width:100%;display:block;border-radius:8px;background:#050407"></canvas><p class="center"><small>🔴 自分　🟨 階段　明るい道 = 通った場所</small></p>', [['もどる', () => {}, true]]);
  const c = $('mapCv');
  const w = c.getBoundingClientRect().width || 300;
  const cell = Math.floor((w * (window.devicePixelRatio || 1)) / W);
  c.width = cell * W; c.height = cell * H; c.style.height = (w * H / W) + 'px';
  const g = c.getContext('2d');
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = idx(x, y), sn = S.seen[i];
    if (!sn) continue;
    const t = S.map[i];
    g.fillStyle = t === WALL ? '#4a4058' : t === STAIRS ? '#ffcf3e' : sn === 2 ? '#b08a5c' : '#5e4c38';
    g.fillRect(x * cell, y * cell, cell, cell);
  }
  g.fillStyle = '#ff4d4d';
  g.beginPath(); g.arc((S.p.x + 0.5) * cell, (S.p.y + 0.5) * cell, cell * 0.7, 0, Math.PI * 2); g.fill();
}
$('potionBtn').addEventListener('click', usePotion);
$('bombBtn').addEventListener('click', useBomb);
$('waitBtn').addEventListener('click', waitTurn);

// ---------- input ----------
let touch = null, repeatTimer = null;
const SWIPE = 22;

function anyEnemyVisible() { return S.enemies.some(e => visible(e.x, e.y)); }
function stopRepeat() { clearInterval(repeatTimer); repeatTimer = null; }
function startDir(dir) {
  stopRepeat();
  touch.dir = dir;
  const seenBefore = anyEnemyVisible();
  if (!playerAct(dir[0], dir[1])) return;
  if (seenBefore) return; // 敵が見えているときは連続移動しない
  repeatTimer = setInterval(() => {
    if (!touch || touch.dir !== dir || anyEnemyVisible() || S.over || busy || tile(S.p.x, S.p.y) === STAIRS) { stopRepeat(); return; }
    const before = S.depth;
    if (!playerAct(dir[0], dir[1]) || S.depth !== before) stopRepeat();
  }, 140);
}
function dirOf(dx, dy) {
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? DIRS[1] : DIRS[3]) : (dy > 0 ? DIRS[2] : DIRS[0]);
}

cv.addEventListener('touchstart', e => {
  e.preventDefault();
  const t = e.changedTouches[0];
  touch = { ax: t.clientX, ay: t.clientY, sx: t.clientX, sy: t.clientY, dir: null, moved: false };
}, { passive: false });
cv.addEventListener('touchmove', e => {
  e.preventDefault();
  if (!touch) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touch.ax, dy = t.clientY - touch.ay;
  if (Math.hypot(dx, dy) < SWIPE) return;
  const d = dirOf(dx, dy);
  touch.moved = true;
  touch.ax = t.clientX; touch.ay = t.clientY;
  if (d !== touch.dir) startDir(d);
}, { passive: false });
cv.addEventListener('touchend', e => {
  e.preventDefault();
  if (!touch) return;
  const t = e.changedTouches[0];
  if (!touch.moved) {
    const dx = t.clientX - touch.sx, dy = t.clientY - touch.sy;
    if (Math.hypot(dx, dy) >= SWIPE) playerAct(...dirOf(dx, dy));
    else tapAt(t.clientX, t.clientY);
  }
  stopRepeat(); touch = null;
}, { passive: false });
cv.addEventListener('touchcancel', () => { stopRepeat(); touch = null; });

function tapAt(cx, cy) {
  if (!S) return;
  const r = cv.getBoundingClientRect();
  const px = r.width / 2, py = r.height / 2;
  const dx = cx - r.left - px, dy = cy - r.top - py;
  if (Math.abs(dx) < ts * 0.5 && Math.abs(dy) < ts * 0.5) return; // 自分をタップ: 何もしない
  playerAct(...dirOf(dx, dy));
}
cv.addEventListener('mousedown', e => tapAt(e.clientX, e.clientY));

window.addEventListener('keydown', e => {
  const map = { ArrowUp: 0, w: 0, k: 0, ArrowRight: 1, d: 1, l: 1, ArrowDown: 2, s: 2, j: 2, ArrowLeft: 3, a: 3, h: 3 };
  if (e.key in map) { e.preventDefault(); playerAct(...DIRS[map[e.key]]); }
  else if (e.key === ' ' || e.key === '.') { e.preventDefault(); waitTurn(); }
  else if (e.key === '1') usePotion();
  else if (e.key === '2') useBomb();
  else if (/^[3-8]$/.test(e.key) && S) { const act = (S.p.skills || []).filter(k => SKILLS[k].type === 'active'); const k = act[+e.key - 3]; if (k) useSkill(k); }
});
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());

// ---------- boot ----------
resize();
requestAnimationFrame(frame);
showTitle();
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
