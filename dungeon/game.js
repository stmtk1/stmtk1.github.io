'use strict';
// 灯火の迷宮 — スマホ向けターン制ミニダンジョン

const W = 32, H = 32;
const WALL = 0, FLOOR = 1, STAIRS = 2;
const MAX_FLOOR = 10; // 深淵の目がいる階（踏破後も深層へ続けられる）
const isBossFloor = d => d % 10 === 0;
const isMidFloor = d => d % 5 === 0 && d % 10 !== 0;
const isGuardFloor = d => isBossFloor(d) || isMidFloor(d);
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
  skel:  { name: '骨の兵士',   ch: '💀', hp: 13, atk: 5,  def: 2, xp: 7,  min: 4, max: 999 },
  ghost: { name: 'さまよう灯', ch: '👻', hp: 9,  atk: 6,  def: 1, xp: 8,  min: 5, max: 999, phase: true },
  golem: { name: '石くれ',     ch: '🗿', hp: 24, atk: 8,  def: 4, xp: 12, min: 7, max: 999, slow: true },
  frog:  { name: '毒吐きガエル', ch: '🐸', hp: 8,  atk: 3,  def: 0, xp: 6,  min: 2, max: 999, ranged: 3, poison: true },
  moth:  { name: '眠り蛾',     ch: '🦋', hp: 7,  atk: 3,  def: 0, xp: 6,  min: 3, max: 999, erratic: true, sleepHit: true },
  imp:   { name: '火吹き小鬼', ch: '👺', hp: 10, atk: 5,  def: 1, xp: 9,  min: 4, max: 999, ranged: 4 },
  shroom:{ name: '惑わし茸',   ch: '🍄', hp: 12, atk: 4,  def: 1, xp: 7,  min: 4, max: 999, slow: true, confHit: true },
  lizard:{ name: '雷トカゲ',   ch: '🦎', hp: 11, atk: 5,  def: 1, xp: 9,  min: 6, max: 999, paraHit: true },
  shade: { name: '深層の影',   ch: '🌑', hp: 22, atk: 10, def: 3, xp: 16, min: 11, max: 999, phase: true },
  wyrm:  { name: '炎の竜',     ch: '🐉', hp: 45, atk: 13, def: 5, xp: 28, min: 13, max: 999, slow: true },
  ghoul: { name: '屍食い',     ch: '🧟', hp: 20, atk: 9,  def: 2, xp: 15, min: 11, max: 999, paraHit: true },
  vamp:  { name: '吸灯鬼',     ch: '🧛', hp: 26, atk: 11, def: 3, xp: 20, min: 12, max: 999, drain: 10 },
  spider:{ name: '灯喰らい',   ch: '🕷️', hp: 45, atk: 7,  def: 2, xp: 30, mid: true, drain: 12 },
  scorp: { name: '大サソリ',   ch: '🦂', hp: 55, atk: 8,  def: 3, xp: 35, mid: true, poison: true },
  boss:  { name: '深淵の目',   ch: '👁️', hp: 70, atk: 9,  def: 4, xp: 50, boss: true },
};

const ITEMS = {
  potion: { ch: '🧪', name: '回復薬' },
  oil:    { ch: '🪔', name: '灯油' },
  sword:  { ch: '🗡️', name: '剣のかけら' },
  shield: { ch: '🛡️', name: '盾のかけら' },
  scroll: { ch: '📜', name: '地図の巻物' },
  bomb:   { ch: '💣', name: '爆弾' },
  star:   { ch: '⭐', name: '投げ星' },
  arrow:  { ch: '🪶', name: '矢の束' },
  gold:   { ch: '💰', name: '金貨袋' },
  key:    { ch: '🔑', name: '宝箱の鍵' },
  mpotion:{ ch: '🧴', name: '謎の薬' },
  mscroll:{ ch: '📃', name: '謎の巻物' },
  book:   { ch: '📕', name: '秘伝書' },
};

// 未鑑定アイテム（見た目は冒険ごとにシャッフル。使うか鑑定すると正体がわかる）
const MPOTIONS = {
  heal:    { name: '癒しの薬', desc: 'HPが全回復し、最大HP+2。毒も治る', w: 3 },
  might:   { name: '力の薬',   desc: '攻撃+1', w: 1 },
  light:   { name: '灯りの薬', desc: '灯油+80', w: 3 },
  poison:  { name: '毒薬',     desc: '毒になる', w: 2, bad: true },
  sleep:   { name: '眠り薬',   desc: '4ターン眠ってしまう', w: 1, bad: true },
  confuse: { name: '混乱薬',   desc: '6ターン混乱する', w: 2, bad: true },
};
const MSCROLLS = {
  enhance:  { name: '強化の巻物', desc: '装備1つを選んで+1強化（最大+3）', w: 3 },
  uncurse:  { name: '解呪の巻物', desc: '装備の呪いをすべて解く（マイナスの強化値は0に戻る）', w: 2 },
  identify: { name: '鑑定の巻物', desc: '持ち物袋の未鑑定品を1種類鑑定する', w: 3 },
  teleport: { name: '転移の巻物', desc: 'この階のどこかへ飛ぶ', w: 2 },
  slumber:  { name: '眠りの巻物', desc: '見えている敵を6ターン眠らせる', w: 2 },
  summon:   { name: '召喚の巻物', desc: 'まわりに敵が3体現れる', w: 1, bad: true },
};
const BAG_DEFS = { mpotion: MPOTIONS, mscroll: MSCROLLS };
const LOOKS = {
  mpotion: ['赤い薬', '青い薬', '緑の薬', '黄色い薬', '紫の薬', '白い薬', '黒い薬', '銀色の薬'],
  mscroll: ['「ラヌ」の巻物', '「エルモ」の巻物', '「ソワカ」の巻物', '「ナギ」の巻物', '「ミトラ」の巻物', '「クロウ」の巻物', '「ヴェス」の巻物', '「オルド」の巻物'],
};
const BAG_MAX = 8;

// 装備品（武器・防具・装飾品 各1つ）。min: 出始める階
const EQUIPS = {
  dagger:  { slot: 'weapon', name: '錆びた短剣', ch: '🔪', atk: 1, min: 1 },
  sword2:  { slot: 'weapon', name: '鋼の剣',     ch: '⚔️', atk: 3, min: 3 },
  bow:     { slot: 'weapon', name: '狩人の弓',   ch: '🏹', atk: 1, ranged: 1, min: 2 },
  spear:   { slot: 'weapon', name: '灯火の槍',   ch: '🔱', atk: 3, light: 1, min: 5 },
  axe:     { slot: 'weapon', name: '大斧',       ch: '🪓', atk: 6, def: -1, min: 7 },
  leather: { slot: 'armor',  name: '革の鎧',     ch: '🦺', def: 1, min: 1 },
  cloak:   { slot: 'armor',  name: '影の外套',   ch: '🧥', def: 1, dodge: 0.15, min: 3 },
  chain:   { slot: 'armor',  name: '鎖かたびら', ch: '🥋', def: 3, min: 4 },
  plate:   { slot: 'armor',  name: '鋼の鎧',     ch: '🪖', def: 5, min: 8 },
  ring:    { slot: 'charm',  name: '命の指輪',   ch: '💍', hp: 12, min: 1 },
  owleye:  { slot: 'charm',  name: '梟の瞳',     ch: '🧿', light: 1, min: 2 },
  amber:   { slot: 'charm',  name: '琥珀の護符', ch: '🔶', oilSave: 1, min: 2 },
  fang:    { slot: 'charm',  name: '牙の首飾り', ch: '📿', vamp: 2, min: 3 },
  coin:    { slot: 'charm',  name: '幸運の金貨', ch: '🪙', crit: 0.15, min: 4 },
  // 深層（B11F〜）だけで見つかる装備
  wand:    { slot: 'weapon', name: '星の杖',     ch: '🪄', atk: 5, light: 1, crit: 0.1, min: 11 },
  scale:   { slot: 'armor',  name: '竜鱗の鎧',   ch: '🐲', def: 7, min: 12 },
  gem:     { slot: 'charm',  name: '灯石の首飾り', ch: '💎', light: 1, vamp: 2, min: 13 },
};
const SLOT_NAME = { weapon: '武器', armor: '防具', charm: '装飾品' };
function equipDesc(id) {
  const e = EQUIPS[id], t = [];
  if (e.atk) t.push(`攻撃${e.atk > 0 ? '+' : ''}${e.atk}`);
  if (e.def) t.push(`防御${e.def > 0 ? '+' : ''}${e.def}`);
  if (e.hp) t.push(`最大HP+${e.hp}`);
  if (e.light) t.push(`灯り+${e.light}マス`);
  if (e.dodge) t.push(`回避+${Math.round(e.dodge * 100)}%`);
  if (e.oilSave) t.push('灯油の減り半分');
  if (e.vamp) t.push(`倒すとHP+${e.vamp}`);
  if (e.crit) t.push(`会心+${Math.round(e.crit * 100)}%`);
  if (e.ranged) t.push('🎯で矢を射る（1回に矢1本）');
  return t.join('・');
}
// 強化値: 武器は攻撃、防具は防御、装飾品は最大HP×3
const PLUS_HP = 3;
const plusStr = n => n > 0 ? `+${n}` : n < 0 ? `${n}` : '';
function plusDesc(slot, n) {
  if (!n) return '';
  return slot === 'weapon' ? `攻撃${plusStr(n)}` : slot === 'armor' ? `防御${plusStr(n)}` : `最大HP${plusStr(n * PLUS_HP)}`;
}
// 合成: 見つけた装備の特殊な力（印）を、いまの装備に受け継がせる
// 強すぎたので 2026-12 に弱めた: 印は2つまで・効果は元の装備の半分・矢と灯油節約は印にならない・同名の+1は+3まで
const SEAL_KEYS = ['light', 'dodge', 'vamp', 'crit'];
const SEAL_MAX = 2, SYNTH_PLUS_MAX = 3, SEAL_POWER = 0.5;
const hasSeal = id => SEAL_KEYS.some(k => EQUIPS[id][k]);
function sealDesc(id) {
  const e = EQUIPS[id], t = [], h = SEAL_POWER;
  if (e.light) t.push(`灯り+${e.light * h}マス`);
  if (e.dodge) t.push(`回避+${Math.round(e.dodge * h * 100)}%`);
  if (e.vamp) t.push(`倒すとHP+${e.vamp * h}`);
  if (e.crit) t.push(`会心+${Math.round(e.crit * h * 100)}%`);
  return t.join('・');
}
// 古いセーブの印: 今は印にならない力（矢・灯油節約）を外し、上限までにする
const fixSeals = seals => (seals || []).filter(id => EQUIPS[id] && hasSeal(id)).slice(0, SEAL_MAX);
// it: { eq, plus, cursed, known, seals }
function eqLabel(it) {
  const e = EQUIPS[it.eq], seals = it.seals || [];
  return `${e.ch} ${e.name}${it.known === false ? '？' : plusStr(it.plus || 0)}${seals.length ? `［${seals.map(id => EQUIPS[id].ch).join('')}］` : ''}${it.known !== false && it.cursed ? '（呪）' : ''}`;
}
function eqFullDesc(it) {
  const e = EQUIPS[it.eq];
  const t = [equipDesc(it.eq)];
  if (it.known === false) t.push('強化値は装備するまでわからない');
  else {
    if (it.plus) t.push(`強化${plusStr(it.plus)}（${plusDesc(e.slot, it.plus)}）`);
    if (it.cursed) t.push('呪われていて外せない');
  }
  for (const id of it.seals || []) t.push(`印${EQUIPS[id].ch}（${sealDesc(id)}）`);
  return t.join('・');
}

// 特殊ルールの階
const RULES = {
  dark:     { name: '暗闇の階',   ch: '🌑', desc: '灯りの届く範囲が1.5マス狭い' },
  treasure: { name: '宝物庫の階', ch: '👑', desc: '敵が5体多いが、アイテムが3つ多く装備品も必ずある' },
  swarm:    { name: '群れの階',   ch: '🐾', desc: '敵が湧く間隔が半分（10ターンごと）' },
  calm:     { name: '静寂の階',   ch: '🌙', desc: '敵の眠りが深く、すぐ隣に来るまで起きない' },
  ice:      { name: '氷の階',     ch: '❄️', desc: '床が凍っていて、歩くと30%で同じ向きにもう1マス滑る（滑った先のアイテムや罠も踏む）' },
  swamp:    { name: '毒沼の階',   ch: '🟢', desc: '部屋のところどころが毒沼（緑のマス）。踏むと毒（3ターン）。僧侶・聖者は平気' },
};
const ICE_SLIP = 0.3, SWAMP_POISON = 3;

// 罠（灯りで照らした2.5マス以内の罠は、毎ターン確率で見つかる。見つけた罠は踏んでも作動しない）
const TRAPS = {
  spike: { name: 'トゲの罠',   ch: '📍', desc: '3＋階数÷2のダメージ' },
  gas:   { name: '毒ガスの罠', ch: '☁️', desc: '毒（5ターン、毎ターン1ダメージ）' },
  sleep: { name: '眠りガスの罠', ch: '💤', desc: '睡眠（4ターン動けない。攻撃されると目が覚める）' },
  alarm: { name: '警報の罠',   ch: '🔔', desc: 'この階の敵がすべて目を覚まし、さらに2体湧く' },
  pit:   { name: '落とし穴',   ch: '🕳️', desc: '3ダメージを受けて下の階に落ちる' },
};

// 階に置かれる「ぶつかると何かが起きるもの」（通り抜けられない）
const NPCS = {
  merchant: { name: '旅の商人',       ch: '🧙', desc: '金貨で道具や装備を売ってくれる（B3F・B7F・B11F…にいる）' },
  chest:    { name: '宝箱',           ch: '🧰', desc: '鍵（🔑）を1つ使って開ける。装備品や金貨が入っている' },
  altar:    { name: '呪いの祭壇',     ch: '⛩️', desc: '体力か灯りを捧げると、力か守りを得られる（1回だけ）' },
  spring:   { name: '灯りの泉',       ch: '⛲', desc: '飲むとHPが全回復し、灯油が80増える（1回だけ）' },
  shrine:   { name: '賭けの祠',       ch: '🎲', desc: '20G払って運試し。良いことも悪いことも起きる（1回だけ）' },
  cage:     { name: '檻に囚われた獣', ch: '🐕', desc: '檻を開けると仲間になり、一緒に戦ってくれる' },
  stone:    { name: '修行の石碑',     ch: '🗿', desc: '刻まれた3つの技から1つを選んで覚えられる（1回だけ）' },
  captive:  { name: '囚われた冒険者', ch: '🧝', desc: '縄をほどくと、お礼に回復薬・金貨・地図と灯油のどれかをくれる。ただし25%で魔物が化けていて、強い敵になって襲ってくる（1回だけ）' },
  riddle:   { name: '謎解きの扉',     ch: '🚪', desc: '扉の謎に3択で答える。正解なら装備品と金貨、間違えるとダメージを受けて扉は消える（HPは1残る。1回だけ）' },
  vault:    { name: '呪われた宝物庫', ch: '🏺', desc: '封印を解くと装備品2つと金貨が手に入るが、この階の敵がすべて目を覚まし、周りに3体湧く（1回だけ）' },
};
const CAPTIVE_FAKE = 0.25;
// 謎解きの扉の問題（a[0] が正解。選択肢の並びは最初に触れたときに決まる）
const RIDDLES = [
  { q: '朝は4本、昼は2本、夕方は3本の足で歩くものは？', a: ['人間', '犬', '椅子'] },
  { q: '使えば使うほど短くなり、闇を退けるものは？', a: ['ろうそく', '影', '鍵'] },
  { q: '増えれば増えるほど、何も見えなくなるものは？', a: ['暗闇', '灯り', '金貨'] },
  { q: '割らないと使えないものは？', a: ['卵', '鍵', '盾'] },
  { q: 'たくさんの歯があるのに、何も噛まないものは？', a: ['くし', '骨の兵士', '毒ヘビ'] },
  { q: '話しかけると、同じ言葉を返してくる迷宮の住人は？', a: ['こだま', '商人', '影'] },
];
// 中ボス「精鋭」: B3F 以降の番人・ボスのいない階に ELITE_RATE で1体。HP×2.5・攻撃+2・防御+1、経験値3倍、装備品を落とす
const ELITE_RATE = 0.3, ELITE_MIN = 3, ELITE_HP = 2.5, ELITE_XP = 3;
const monName = e => (e.elite ? '精鋭の' : '') + MONSTERS[e.kind].name;
// 商人の依頼（1人の商人から1つ。期限は QUEST_SPAN 階先＝次の商人の階に着くまで）
const QUEST_SPAN = 4, QUEST_HUNT = 3, QUEST_OIL = 50;
const QUESTS = {
  hunt:     { ch: '⚔️', text: q => `${MONSTERS[q.kind].name}を${q.need}体倒す` },
  elite:    { ch: '👑', text: () => '精鋭を1体倒す' },
  reach:    { ch: '🪔', text: q => `灯油${q.need}以上でB${q.until}Fに着く` },
  nopotion: { ch: '🧪', text: q => `B${q.until}Fに着くまで回復薬を使わない` },
};
const QUEST_ITEMS = { potion: '🧪 回復薬', bomb: '💣 爆弾', oil: '🪔 灯油', key: '🔑 鍵' };
// 技はレベルアップではなく、迷宮の出来事（🗿修行の石碑・📕秘伝書・転職）で覚える（2026-12）。
// 石碑は番人・ボスの階以外に STONE_RATE の確率で 1 つ置かれる
const STONE_RATE = 0.8;
const isMerchantFloor = d => d % 4 === 3;

// 弓は矢を1本ずつ使う（2026-12: 何度でも射てるのは強すぎたので本数を決めた）
const ARROW_START = 20, ARROW_PICK = 5, ARROW_BUY = 10;
const CLASSES = {
  warrior: { name: '剣士', ch: '⚔️', desc: '体力と攻撃が高く、正面から戦える。', hp: 26, atk: 4, def: 1, oil: 110, potions: 2, bombs: 0 },
  thief:   { name: '盗賊', ch: '🗝️', desc: '灯油が多く、敵の攻撃を25%でかわす。罠を見つけやすい。爆弾2個を持って出発。', hp: 18, atk: 3, def: 0, oil: 150, potions: 1, bombs: 2, dodge: 0.25 },
  mage:    { name: '魔術師', ch: '🔮', desc: '灯りが1マス広く、爆弾の威力が1.5倍。階を降りるたびに爆弾を1個作る。体は弱い。', hp: 18, atk: 3, def: 0, oil: 120, potions: 2, bombs: 2, mp: 4, light: 1, bombMul: 1.5, bombPerFloor: 1 },
  hunter:  { name: '狩人', ch: '🏹', desc: `狩人の弓と矢${ARROW_START}本を持って出発し、遠距離攻撃のダメージが1.3倍。投げ星6個も持つ。`, hp: 20, atk: 3, def: 0, oil: 130, potions: 1, bombs: 0, stars: 6, arrows: ARROW_START, startEq: 'bow', rangedMul: 1.3 },
  priest:  { name: '僧侶', ch: '📿', desc: '階を降りるたびにHPが30%回復し、毒を受けない。攻撃はやや弱い。', hp: 22, atk: 2, def: 1, oil: 130, potions: 1, bombs: 0, mp: 2, floorHeal: 0.3, noPoison: true },
  // 上位ジョブ（Lv6から転職できる。基本の職業の特徴を強めたもの）
  blademaster: { adv: true, base: 'warrior', name: '剣聖', ch: '🗡️', desc: '会心率+10%。転職時に最大HP+10・攻撃+2・防御+1、技「一閃」を覚える。', promo: { hp: 10, atk: 2, def: 1 }, skill: 'issen', crit: 0.1 },
  ninja:       { adv: true, base: 'thief', name: '忍', ch: '🥷', desc: '回避が35%に上がる。転職時に最大HP+6・攻撃+2、技「暗殺」を覚える。', promo: { hp: 6, atk: 2, def: 0 }, skill: 'assassin', dodge: 0.35 },
  sage:        { adv: true, base: 'mage', name: '賢者', ch: '🧙', desc: '灯りが2マス広く、爆弾の威力が2倍。転職時に最大HP+8・攻撃+1、技「雷嵐」を覚える。', promo: { hp: 8, atk: 1, def: 0 }, skill: 'tempest', light: 2, bombMul: 2, bombPerFloor: 1 },
  ranger:      { adv: true, base: 'hunter', name: '弓聖', ch: '🦅', desc: '遠距離攻撃のダメージが1.7倍、射程+2。転職時に最大HP+8・攻撃+1、技「連射」を覚える。', promo: { hp: 8, atk: 1, def: 0 }, skill: 'volley', rangedMul: 1.7, rangeBonus: 2 },
  saint:       { adv: true, base: 'priest', name: '聖者', ch: '😇', desc: '階を降りるたびにHPが50%回復し、毒を受けない。転職時に最大HP+10・防御+2、「復活の加護」を得る。', promo: { hp: 10, atk: 0, def: 2 }, skill: 'revive', floorHeal: 0.5, noPoison: true },
};
const PROMO_LV = 6;
const ADV_OF = Object.fromEntries(Object.entries(CLASSES).filter(([, c]) => c.adv).map(([k, c]) => [c.base, k]));
const BASE_CLASSES = Object.keys(CLASSES).filter(k => !CLASSES[k].adv);
const OLD_CLASS = { name: '冒険者', ch: '🧭' }; // 職業導入前のセーブ用

// 永続強化。費用の式は昔の上限までは変えない（これまでに買った分と釣り合いを保つ）
const UPGRADES = {
  hp:      { name: '体力',     ch: '❤️', desc: '最大HP+3',               max: 10, cost: l => 8 + l * 8 },
  oil:     { name: '灯油',     ch: '🛢️', desc: '初期灯油+15',            max: 10, cost: l => 8 + l * 8 },
  atk:     { name: '攻撃',     ch: '⚔️', desc: '攻撃+1',                 max: 6,  cost: l => 20 + l * 20 },
  def:     { name: '防御',     ch: '🛡️', desc: '防御+1',                 max: 6,  cost: l => 20 + l * 20 },
  potion:  { name: '回復薬',   ch: '🧪', desc: '初期回復薬+1',           max: 4,  cost: l => 15 + l * 20 },
  bomb:    { name: '爆弾',     ch: '💣', desc: '初期爆弾+1',             max: 3,  cost: l => 15 + l * 15 },
  star:    { name: '投げ星',   ch: '✴️', desc: '初期投げ星+3',           max: 3,  cost: l => 10 + l * 10 },
  gold:    { name: '路銀',     ch: '💰', desc: '初期金貨+15G',           max: 5,  cost: l => 10 + l * 10 },
  xp:      { name: '修練',     ch: '📖', desc: '得る経験値+10%',         max: 5,  cost: l => 25 + l * 25 },
  shard:   { name: '欠片集め', ch: '✨', desc: '冒険の終わりの欠片+10%', max: 5,  cost: l => 30 + l * 30 },
  lantern: { name: 'ランタン', ch: '🏮', desc: '灯りの範囲+0.5',         max: 2,  cost: l => 60 + l * 60 },
  ward:    { name: '守りの護符', ch: '🧿', desc: '冒険ごとに一度、倒れてもHP30%で復活', max: 1, cost: () => 150 },
};

// 難易度（敵のHPと攻撃の倍率・欠片の倍率）。今日の迷宮はいつも「ふつう」
const DIFFS = {
  easy:   { name: 'やさしい',   ch: '🌱', desc: '敵のHPと攻撃が25%低い。欠片×0.5',  mon: 0.75, shard: 0.5 },
  normal: { name: 'ふつう',     ch: '🕯️', desc: 'いつもの迷宮。欠片×1',              mon: 1,    shard: 1 },
  hard:   { name: 'むずかしい', ch: '🔥', desc: '敵のHPと攻撃が30%高い。欠片×1.5',  mon: 1.3,  shard: 1.5 },
  abyss:  { name: '奈落',       ch: '💀', desc: '敵のHPと攻撃が60%高い。欠片×2',    mon: 1.6,  shard: 2 },
};
// 縛り（チャレンジ）。1つにつき欠片+30%（足し算）。今日の迷宮では使えない
const CHALLENGES = {
  halfOil:  { name: '灯油半分',   ch: '🛢️', desc: '初期灯油と灯油の上限が半分', bonus: 0.3 },
  noPotion: { name: '回復薬なし', ch: '🚫', desc: '回復薬（🧪）を使えない。拾ったり宝箱で得た回復薬は灯油+20に変わり、商人も売ってくれない', bonus: 0.3 },
  noUpg:    { name: '強化なし',   ch: '⛓️', desc: '永続強化が効かない', bonus: 0.3 },
  dark:     { name: '常闇',       ch: '🌑', desc: '灯りの範囲がいつも1マス狭い', bonus: 0.3 },
};

const ACHS = [
  { id: 'kill1',         name: 'はじめの一歩',   desc: '敵を1体倒す' },
  { id: 'b5',            name: '中層へ',         desc: 'B5Fに到達する' },
  { id: 'clear',         name: '灯火の踏破者',   desc: '深淵の目を倒す' },
  { id: 'clear_warrior', name: '剣の道',         desc: '剣士で踏破する' },
  { id: 'clear_thief',   name: '影の道',         desc: '盗賊で踏破する' },
  { id: 'clear_mage',    name: '魔の道',         desc: '魔術師で踏破する' },
  { id: 'clear_hunter',  name: '弓の道',         desc: '狩人で踏破する' },
  { id: 'clear_priest',  name: '祈りの道',       desc: '僧侶で踏破する' },
  { id: 'promote',       name: '転職',           desc: '上位ジョブに転職する' },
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
ACHS.push(
  { id: 'shopper', name: 'お得意さま',   desc: '商人から買い物をする' },
  { id: 'chest',   name: '宝探し',       desc: '宝箱を開ける' },
  { id: 'pet',     name: '旅の仲間',     desc: '仲間を連れて歩く' },
  { id: 'rich',    name: '小金持ち',     desc: '金貨を200G持つ' },
);
ACHS.push(
  { id: 'cursed',  name: '呪われし者',   desc: '呪われた装備を身につける' },
  { id: 'plus3',   name: '名工の業',     desc: '装備を+3まで強化する' },
  { id: 'idall',   name: '目利き',       desc: '1回の冒険ですべての薬と巻物の正体を知る' },
);
ACHS.push(
  { id: 'midboss', name: '番人を討つ',   desc: '5階ごとの中ボスを倒す' },
  { id: 'deep15',  name: '深淵の先へ',   desc: 'B15Fに到達する' },
  { id: 'deep20',  name: '底なしの迷宮', desc: 'B20Fに到達する' },
  { id: 'secret',  name: '隠し部屋',     desc: '隠し部屋を見つける' },
  { id: 'equip3',  name: '全身装備',     desc: '武器・防具・装飾品をそろえる' },
);
ACHS.push(
  { id: 'synth',      name: '合成の手ほどき', desc: '装備を合成する' },
  { id: 'seal3',      name: '二つの印',       desc: '印を2つ持つ装備を作る' },
  { id: 'hard_clear', name: '試練の踏破者',   desc: 'むずかしい以上で踏破する' },
  { id: 'chal_clear', name: '縛りの達人',     desc: '縛りをつけて踏破する' },
);
ACHS.push(
  { id: 'rescue', name: '救いの手',   desc: '囚われた冒険者を助ける' },
  { id: 'riddle', name: '謎解き名人', desc: '謎解きの扉に正しく答える' },
  { id: 'vault',  name: '封印破り',   desc: '呪われた宝物庫の封印を解く' },
  { id: 'elite',  name: '精鋭狩り',   desc: '精鋭（中ボス）を倒す' },
  { id: 'quest',  name: '頼れる冒険者', desc: '商人の依頼を達成する' },
);

// ---------- 技 ----------
// active: ボタンで使う（cd=再使用までのターン）／passive: 覚えた時点から常に効く
// 使う技は MP（mp）と待ち時間（cd）の両方を使う（2026-12: 技が強すぎたので MP を足した）
const MP_BASE = 10, MP_LV = 2, MP_REGEN = 5; // 最初の最大MP・レベルごとの最大MP増・MPが1回復する間隔（灯りがあるときだけ）
const mpMax = (c, lv) => MP_BASE + ((CLASSES[c] || {}).mp || 0) + (lv - 1) * MP_LV;
const skType = s => s.type === 'active' ? `使う技・MP${s.mp}・${s.cd}ターンごと` : '常に効く';
const SKILLS = {
  sweep:    { name: '薙ぎ払い',   ch: '🌀', type: 'active', cd: 6, mp: 3,  desc: '周囲8マスの敵すべてに攻撃' },
  dash:     { name: '突進',       ch: '💨', type: 'active', cd: 7, mp: 3,  desc: '向いている方向へ最大4マス突き進み、ぶつかった敵に2倍ダメージ' },
  fireball: { name: '火の玉',     ch: '🔥', type: 'active', cd: 5, mp: 3,  desc: '見えている一番近い敵に攻撃力×2の炎' },
  flash:    { name: '閃光',       ch: '✨', type: 'active', cd: 12, mp: 5, desc: '見えている敵すべてを3ターン動けなくする' },
  heal:     { name: '癒しの灯',   ch: '💚', type: 'active', cd: 14, mp: 4, desc: '灯油15を使ってHPを40%回復、毒も消す' },
  beacon:   { name: '灯火',       ch: '🏮', type: 'active', cd: 8, mp: 2,  desc: 'その場に灯火を置く。この階にいる間、周囲4マスを照らし続ける（同時に3つまで）' },
  quake:    { name: '地鳴り',     ch: '🪨', type: 'active', cd: 10, mp: 4, desc: '周囲2マスの敵にダメージ＋1ターン動けなくする' },
  vampire:  { name: '吸命',       ch: '🩸', type: 'passive', desc: '敵を倒すたびにHPが3回復' },
  thrift:   { name: '灯りの節約', ch: '🕯️', type: 'passive', desc: '灯油の減りが半分になる' },
  iron:     { name: '鉄壁',       ch: '🛡️', type: 'passive', desc: '防御+2' },
  might:    { name: '剛力',       ch: '💪', type: 'passive', desc: '攻撃+2' },
  crit:     { name: '会心',       ch: '🎯', type: 'passive', desc: '通常攻撃の20%が2倍ダメージ' },
  owl:      { name: '夜目',       ch: '🦉', type: 'passive', desc: '照らせる範囲+1マス' },
  // ジョブ専用の技（job の職業とその上位ジョブだけが修行の石碑で選べる）
  berserk:  { job: 'warrior', name: '狂戦士',   ch: '😤', type: 'passive', desc: 'HPが半分以下のとき攻撃+3' },
  guard:    { job: 'warrior', name: '構え',     ch: '🛡️', type: 'active', cd: 10, mp: 3, desc: '3ターンのあいだ、受けるダメージが半分になる' },
  pickpocket:{ job: 'thief',  name: '盗み',     ch: '🫳', type: 'passive', desc: '敵が金貨を落とす確率が70%に上がり、量も2倍' },
  backstab: { job: 'thief',   name: '不意打ち', ch: '🗡️', type: 'passive', desc: '眠っている敵・動けない敵への攻撃が3倍' },
  meteor:   { job: 'mage',    name: '流星',     ch: '☄️', type: 'active', cd: 14, mp: 6, desc: '見えている敵すべてに攻撃力×1.5の流星' },
  mana:     { job: 'mage',    name: '魔力の泉', ch: '🔷', type: 'passive', desc: '使う技の待ち時間が2ターン短くなる' },
  snipe:    { job: 'hunter',  name: '狙撃',     ch: '🎯', type: 'active', cd: 6, mp: 3, desc: '見えている敵1体（遠くても可）に攻撃力×2.5の一撃' },
  eagle:    { job: 'hunter',  name: '鷹の目',   ch: '🦅', type: 'passive', desc: '遠距離攻撃の射程+2、ダメージ+30%' },
  prayer:   { job: 'priest',  name: '祈り',     ch: '🙏', type: 'active', cd: 10, mp: 4, desc: 'HPを40%回復し、毒・麻痺・混乱を治す（灯油は使わない）' },
  smite:    { job: 'priest',  name: '破邪',     ch: '⚡', type: 'active', cd: 7, mp: 3, desc: '隣の敵1体に攻撃力×2。番人・ボスには×3' },
  // 職業ごとの固有技（sig の職業とその上位ジョブだけが修行の石碑で選べる）
  warcry:   { sig: 'warrior', name: '雄叫び',   ch: '📣', type: 'active', cd: 10, mp: 3, desc: '周囲2マスの敵を1ターン動けなくし、自分は4ターンのあいだ攻撃+2' },
  smoke:    { sig: 'thief',   name: '煙玉',     ch: '🌫️', type: 'active', cd: 12, mp: 4, desc: '周囲2マスの敵を煙にまき、3ターン動けなくする' },
  frost:    { sig: 'mage',    name: '氷の槍',   ch: '❄️', type: 'active', cd: 6, mp: 3, desc: '見えている一番近い敵に攻撃力×1.5、2ターン動けなくする' },
  pin:      { sig: 'hunter',  name: '影縫い',   ch: '📌', type: 'active', cd: 8, mp: 3, desc: '射程内の一番近い敵に攻撃力×遠距離倍率、3ターン動けなくする（矢は使わない）' },
  bless:    { sig: 'priest',  name: '清めの光', ch: '🌟', type: 'active', cd: 10, mp: 4, desc: '周囲2マスの敵に攻撃力×1（番人・ボスには×2）、HPを最大の15%回復' },
  // 秘伝書の技（book の職業とその上位ジョブが、床の📕秘伝書を拾うと覚える。石碑の候補には出ない）
  cleave:   { book: 'warrior', name: '兜割り',   ch: '🪓', type: 'active', cd: 8, mp: 4, desc: '隣の敵1体に攻撃力×3' },
  tough:    { book: 'warrior', name: '不屈',     ch: '🧱', type: 'passive', desc: '最大HP+10' },
  nimble:   { book: 'thief',   name: '身軽',     ch: '🍃', type: 'passive', desc: '敵の攻撃をかわす確率+10%' },
  appraise: { book: 'thief',   name: '目利き',   ch: '🧐', type: 'passive', desc: '謎の薬・巻物を拾うと、すぐに正体がわかる' },
  bolt:     { book: 'mage',    name: '雷撃',     ch: '💥', type: 'active', cd: 7, mp: 4, desc: '見えている敵のうちHPが一番多い敵に攻撃力×2.5' },
  flow:     { book: 'mage',    name: '魔力循環', ch: '♻️', type: 'passive', desc: 'MPの自然回復が2倍の速さになる（灯油があるとき）' },
  pierce:   { book: 'hunter',  name: '貫通矢',   ch: '🌠', type: 'active', cd: 8, mp: 4, desc: '向いている方向6マス以内の敵すべてに攻撃力×1.5×遠距離倍率（矢は使わない）' },
  fletch:   { book: 'hunter',  name: '矢づくり', ch: '🪵', type: 'passive', desc: '階を降りるたびに矢+5' },
  aegis:    { book: 'priest',  name: '守護の祈り', ch: '🛐', type: 'active', cd: 14, mp: 4, desc: '5ターンのあいだ、受けるダメージが半分になる' },
  halo:     { book: 'priest',  name: '光輪',     ch: '🔆', type: 'passive', desc: '階を降りるたびにMP+5' },
  // 上位ジョブになると覚える技
  issen:    { adv: 'blademaster', name: '一閃', ch: '💫', type: 'active', cd: 8, mp: 4, desc: '向いている方向3マス以内の敵すべてに攻撃力×2' },
  assassin: { adv: 'ninja',  name: '暗殺', ch: '🌑', type: 'active', cd: 10, mp: 4, desc: '隣の敵1体に攻撃力×4。番人・ボスには×2' },
  tempest:  { adv: 'sage',   name: '雷嵐', ch: '🌩️', type: 'active', cd: 12, mp: 5, desc: '周囲3マスの敵すべてに攻撃力×1.5＋1ターン動けなくする' },
  volley:   { adv: 'ranger', name: '連射', ch: '🏹', type: 'active', cd: 6, mp: 4, desc: '一番近い敵に3回続けて矢を射る（矢を最大3本使う）' },
  revive:   { adv: 'saint',  name: '復活の加護', ch: '🕊️', type: 'passive', desc: '一度だけ、倒れてもHP50%で立ち上がる' },
};
const SIG_SKILL = Object.fromEntries(Object.keys(SKILLS).filter(k => SKILLS[k].sig).map(k => [SKILLS[k].sig, k]));
// 最初から覚えている技。2026-12 から技はすべて迷宮の出来事（🗿修行の石碑など）で確率で手に入れるので、最初は何も覚えていない
const startSkills = () => [];
// 秘伝書で覚えられる、まだ覚えていない自分の職業の技
const bookLeft = () => Object.keys(SKILLS).filter(k => SKILLS[k].book && SKILLS[k].book === baseCls() && !S.p.skills.includes(k));
const hasSkill = id => !!(S && S.p.skills && S.p.skills.includes(id));

// ---------- meta (runs をまたいで残るデータ) ----------
const META_KEY = 'tomoshibi-meta-v1';
// ---------- 効果音と振動 ----------
let actx = null;
function audio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
// [波形, 開始Hz, 終了Hz, 長さ秒, 音量, 遅れ秒]
const SOUNDS = {
  hit:    [['square', 260, 120, 0.07, 0.08]],
  hurt:   [['sawtooth', 180, 60, 0.16, 0.1]],
  kill:   [['triangle', 440, 880, 0.12, 0.1]],
  pick:   [['sine', 660, 990, 0.08, 0.08]],
  level:  [['triangle', 523, 523, 0.1, 0.1], ['triangle', 659, 659, 0.1, 0.1, 0.1], ['triangle', 784, 784, 0.2, 0.1, 0.2]],
  stairs: [['sine', 420, 180, 0.35, 0.08]],
  boom:   [['noise', 0, 0, 0.45, 0.25]],
  skill:  [['sine', 300, 900, 0.15, 0.08]],
  trap:   [['square', 320, 70, 0.22, 0.1]],
  miss:   [['sine', 900, 650, 0.05, 0.04]],
  shoot:  [['triangle', 1000, 300, 0.1, 0.07]],
  status: [['sine', 500, 250, 0.25, 0.07], ['sine', 480, 240, 0.25, 0.05, 0.12]],
};
function sfx(name) {
  if (META.settings && META.settings.sound === false) return;
  const a = audio(); if (!a) return;
  const t0 = a.currentTime;
  for (const [type, f0, f1, dur, vol, delay = 0] of SOUNDS[name]) {
    const t = t0 + delay, g = a.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    g.connect(a.destination);
    if (type === 'noise') {
      const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = a.createBufferSource(); src.buffer = buf; src.connect(g); src.start(t);
    } else {
      const o = a.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
      o.connect(g); o.start(t); o.stop(t + dur);
    }
  }
}
function vibe(pattern) {
  if (META.settings && META.settings.vibe === false) return;
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
}
['touchstart', 'mousedown', 'keydown'].forEach(ev => document.addEventListener(ev, () => { if (!META.settings || META.settings.sound !== false) audio(); }, { once: true, passive: true }));

function defaultMeta() { return { settings: { sound: true, vibe: true }, shards: 0, totalShards: 0, upg: {}, kills: {}, items: {}, ach: {}, daily: {}, totalKills: 0, runs: 0, diff: 'normal', chal: {}, stats: defaultStats() }; }
// 統計（冒険を終えるたびに finishRun で記録。この版より前の冒険は入らない）
function defaultStats() { return { runs: 0, wins: 0, deepest: 0, turns: 0, kills: 0, maxLv: 0, byClass: {}, byDiff: {}, killers: {}, useRuns: 0, useWins: 0, use: {} }; }
// 機能の使用記録（端末の中だけに保存し、外には送らない）。冒険中は S.used に回数を数え、終えたら META.stats.use に
// 「使った冒険の数・そのうち踏破した数・合計回数」を足す。使った冒険と使わなかった冒険の踏破率を比べられる
const USES = [
  ['attack', '⚔️ 近接攻撃'], ['fire', '🏹 遠隔攻撃（弓・投げ星）'], ['skill', '✨ 技を使う'], ['wait', '⏳ その場で待つ'], ['map', '🗺️ 地図を見る'],
  ['potion', '🧪 回復薬'], ['oil', '🪔 予備の灯油'], ['bomb', '💣 爆弾'], ['bag', '🎒 謎の薬・巻物'],
  ['equip', '🛡️ 装備の持ち替え'], ['synth', '🔗 合成'],
  ['shop', '🧙 商人で買う'], ['sell', '💰 商人に売る'], ['identify', '🔍 商人の鑑定'], ['uncurse', '🕯️ 商人の解呪'], ['smith', '⚒️ 商人の鍛冶'],
  ['chest', '🧰 宝箱'], ['altar', '⛩️ 呪いの祭壇'], ['spring', '⛲ 灯りの泉'], ['shrine', '🎲 賭けの祠'], ['cage', '🐕 仲間（檻の獣）'], ['stone', '🗿 修行の石碑'], ['secret', '🧱 隠し部屋'],
  ['captive', '🧝 囚われた冒険者'], ['riddle', '🚪 謎解きの扉'], ['vault', '🏺 呪われた宝物庫'], ['quest', '📜 依頼の達成'], ['elite', '👑 精鋭（中ボス）を倒す'],
  ['promote', '⭐ 転職'], ['book', '📕 秘伝書'],
];
const BUY_KINDS = ['potion', 'oil', 'bomb', 'star', 'key', 'arrow', 'mscroll', 'equip'];
function track(k) { S.used[k] = (S.used[k] || 0) + 1; }
// この冒険で使った機能（覚えた技は learn:技 として1回と数える）
function runUsage() {
  const u = { ...S.used };
  for (const k of S.p.skills) u['learn:' + k] = 1;
  return u;
}
function loadMeta() {
  try { const m = JSON.parse(localStorage.getItem(META_KEY)); if (m) return Object.assign(defaultMeta(), m); } catch (e) {}
  return defaultMeta();
}
let META = loadMeta();
function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(META)); } catch (e) {} }
const upLv = k => META.upg[k] || 0;
// 冒険中に効く強化（newGame の時点の値。古いセーブは強化なし）
const runUp = k => (S.upg && S.upg[k]) || 0;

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
const curDiff = () => (S && DIFFS[S.diff]) || DIFFS.normal;
const chal = k => !!(S && S.chal && S.chal[k]);
const chalKeys = c => Object.keys(CHALLENGES).filter(k => c && c[k]);
// 冒険の終わりにもらう欠片の倍率（難易度×(1+縛りの合計)）
const shardMul = (d, c) => (DIFFS[d] || DIFFS.normal).shard * (1 + chalKeys(c).reduce((a, k) => a + CHALLENGES[k].bonus, 0));
const diffLabel = (d, c) => `${(DIFFS[d] || DIFFS.normal).ch}${(DIFFS[d] || DIFFS.normal).name}${chalKeys(c).map(k => `・${CHALLENGES[k].ch}${CHALLENGES[k].name}`).join('')}`;
// 上位ジョブなら元の職業（ジョブ専用の技・実績に使う）
const baseCls = () => (S && CLASSES[S.cls] && CLASSES[S.cls].base) || (S && S.cls);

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
  // 隠し部屋: 岩盤の中に3x3の部屋を掘り、通路とは「ひび割れた壁」1枚でつなぐ
  let secret = null;
  for (let t = 0; t < 300 && !secret; t++) {
    const rx = ri(2, W - 6), ry = ri(2, H - 6);
    let solid = true;
    for (let y = ry - 1; y <= ry + 3 && solid; y++) for (let x = rx - 1; x <= rx + 3; x++) if (map[y * W + x] !== WALL) { solid = false; break; }
    if (!solid) continue;
    const doors = [[rx + 1, ry - 1, 0, -1], [rx + 1, ry + 3, 0, 1], [rx - 1, ry + 1, -1, 0], [rx + 3, ry + 1, 1, 0]]
      .filter(([dx, dy, ox, oy]) => inB(dx + ox, dy + oy) && map[(dy + oy) * W + dx + ox] === FLOOR);
    if (!doors.length) continue;
    const [dx, dy] = pick(doors);
    for (let y = ry; y < ry + 3; y++) for (let x = rx; x < rx + 3; x++) map[y * W + x] = FLOOR;
    secret = { door: [dx, dy], room: { x: rx, y: ry, w: 3, h: 3 }, found: false, opened: false };
  }
  return { map, rooms, secret };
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
  let hp, atk, def;
  if (m.boss || m.mid) {
    const k = Math.max(0, depth - (m.boss ? 10 : 5)); // 深い階ほど強くなる
    hp = Math.round(m.hp * (1 + k * 0.12)); atk = m.atk + Math.round(k * 0.6); def = m.def + Math.floor(k / 4);
  } else {
    const bonus = Math.max(0, depth - m.min);
    hp = Math.round((m.hp + bonus * 2) * 1.25); atk = m.atk + Math.round(bonus * 0.75); def = m.def + (bonus >> 2);
  }
  const dm = curDiff().mon;
  if (dm !== 1) { hp = Math.max(1, Math.round(hp * dm)); atk = Math.max(1, Math.round(atk * dm)); }
  return { kind, x, y, hp, maxHp: hp, atk, def, awake: false, vx: x, vy: y };
}

function kindsFor(depth) {
  return Object.keys(MONSTERS).filter(k => { const m = MONSTERS[k]; return !m.boss && !m.mid && depth >= m.min && depth <= m.max; });
}
function randomEquip(depth) {
  const ok = Object.keys(EQUIPS).filter(k => EQUIPS[k].min <= depth);
  // 深い階ほど強い装備が出やすい
  const w = ok.map(k => 1 + EQUIPS[k].min), tot = w.reduce((a, b) => a + b, 0);
  let r = rnd() * tot;
  for (let i = 0; i < ok.length; i++) { r -= w[i]; if (r < 0) return ok[i]; }
  return ok[ok.length - 1];
}
// 床や宝箱の装備: 強化値と呪いは装備するまでわからない
function rollEquip(depth) {
  const eq = randomEquip(depth), r = rnd();
  let plus = 0, cursed = false;
  if (depth >= 2 && r < 0.14) { cursed = true; plus = -ri(1, 2); }
  else if (r < 0.40) plus = 1;
  else if (r < 0.40 + Math.min(0.12, 0.04 + depth * 0.008)) plus = 2;
  else if (depth >= 6 && r > 0.97) plus = 3;
  return { eq, plus, cursed, known: false };
}
function rollBag(kind) {
  const defs = BAG_DEFS[kind], ks = Object.keys(defs), tot = ks.reduce((a, k) => a + defs[k].w, 0);
  let r = rnd() * tot;
  for (const k of ks) { r -= defs[k].w; if (r < 0) return k; }
  return ks[0];
}
function initIds() {
  const ids = { looks: {}, known: {} };
  for (const kind in BAG_DEFS) {
    const looks = LOOKS[kind].slice();
    for (let i = looks.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [looks[i], looks[j]] = [looks[j], looks[i]]; }
    Object.keys(BAG_DEFS[kind]).forEach((t, i) => { ids.looks[kind + ':' + t] = looks[i]; });
  }
  return ids;
}
const isKnown = it => !!S.ids.known[it.kind + ':' + it.t];
function bagName(it) {
  const d = BAG_DEFS[it.kind][it.t];
  return isKnown(it) ? d.name : S.ids.looks[it.kind + ':' + it.t];
}
function identify(kind, t) {
  S.ids.known[kind + ':' + t] = 1;
  const all = Object.keys(BAG_DEFS).every(k => Object.keys(BAG_DEFS[k]).every(tt => S.ids.known[k + ':' + tt]));
  if (all) unlock('idall');
}

function newFloor(depth) {
  if (S.mode === 'daily') rngState = strSeed(`${S.date}#${depth}`);
  const { map, rooms, secret } = genFloor(depth);
  S.map = map; S.depth = depth;
  S.seen = new Array(W * H).fill(0);
  S.enemies = []; S.items = []; S.traps = []; S.secret = secret; S.fall = false; S.beacons = []; S.swamp = [];
  S.rule = depth >= 2 && !isGuardFloor(depth) && rnd() < 0.35 ? pick(Object.keys(RULES)) : null;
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
  if (!isGuardFloor(depth)) {
    map[idx(far.cx, far.cy)] = STAIRS; occupied.add(idx(far.cx, far.cy));
  } else {
    // ボス・中ボスの階: 倒すと階段が現れる
    const kind = isBossFloor(depth) ? 'boss' : ((depth - 5) / 10) % 2 === 0 ? 'spider' : 'scorp';
    const g = makeMonster(kind, far.cx, far.cy, depth); g.guard = true;
    S.enemies.push(g); occupied.add(idx(far.cx, far.cy));
  }
  const others = rooms.slice(1);
  // 毒沼の階: スタート以外の部屋に毒沼を 2〜4 マスずつ
  if (S.rule === 'swamp') for (const r of others) for (let k = ri(2, 4); k > 0; k--) { const q = freeIn(r); if (q) S.swamp.push(idx(q[0], q[1])); }
  const kinds = kindsFor(depth);
  const nEnemies = Math.min(24, 6 + depth) + (S.rule === 'treasure' ? 5 : 0);
  for (let i = 0; i < nEnemies; i++) {
    const p = freeIn(pick(others)); if (!p) continue;
    S.enemies.push(makeMonster(pick(kinds), p[0], p[1], depth));
  }
  // 中ボス（精鋭）: 普通の敵の1体が強くなる
  const plain = S.enemies.filter(e => !e.guard);
  if (depth >= ELITE_MIN && !isGuardFloor(depth) && plain.length && rnd() < ELITE_RATE) makeElite(pick(plain));
  const loot = ['oil'];
  if (depth % 2 === 1) loot.push('potion');
  const pool = ['potion', 'potion', 'oil', 'sword', 'shield', 'scroll', 'bomb', 'bomb', 'star', 'star', 'arrow', 'gold', 'gold', 'gold', 'mpotion', 'mpotion', 'mscroll', 'mscroll', 'mscroll', 'book', 'book'];
  const extra = ri(2, 3);
  for (let i = 0; i < extra + (S.rule === 'treasure' ? 3 : 0); i++) loot.push(pick(pool));
  // 深層（B11F〜）は装備品が出やすい
  if (S.rule === 'treasure' || rnd() < (depth > MAX_FLOOR ? 0.6 : 0.4)) loot.push('equip');
  for (const kind of loot) {
    const p = freeIn(pick(rooms)); if (!p) continue;
    S.items.push(kind === 'equip' ? { kind, ...rollEquip(depth), x: p[0], y: p[1] }
      : kind === 'gold' ? { kind, amt: ri(8, 16) + depth * 2, x: p[0], y: p[1] }
      : BAG_DEFS[kind] ? { kind, t: rollBag(kind), x: p[0], y: p[1] } : { kind, x: p[0], y: p[1] });
  }
  if (secret) {
    const r = secret.room;
    S.items.push({ kind: 'equip', ...rollEquip(depth + 2), x: r.x + 1, y: r.y + 1 });
    S.items.push({ kind: pick(['potion', 'oil', 'bomb']), x: r.x, y: r.y + 2 });
    S.items.push({ kind: pick(['sword', 'shield', 'potion']), x: r.x + 2, y: r.y });
  }
  // 商人・宝箱・イベント
  S.npcs = [];
  // 置き物は通り道をふさがない場所に置く（鍵のない宝箱が細い通路にあると、階段へ行けなくなるため）
  const reach = blocked => {
    const seen = new Set([idx(start.cx, start.cy)]), q = [idx(start.cx, start.cy)];
    for (let h = 0; h < q.length; h++) {
      const x = q[h] % W, y = (q[h] / W) | 0;
      for (const [dx, dy] of DIRS) {
        const ni = idx(x + dx, y + dy);
        if (inB(x + dx, y + dy) && map[ni] !== WALL && !blocked.has(ni) && !seen.has(ni)) { seen.add(ni); q.push(ni); }
      }
    }
    return seen.size;
  };
  const placeNpc = (kind, extra) => {
    for (let t = 0; t < 8; t++) {
      const q = freeIn(pick(others)); if (!q) return null;
      const b = new Set(S.npcs.map(n => idx(n.x, n.y))), before = reach(b);
      b.add(idx(q[0], q[1]));
      if (reach(b) !== before - 1) continue;
      S.npcs.push(Object.assign({ kind, x: q[0], y: q[1] }, extra)); return q;
    }
    return null;
  };
  if (!isGuardFloor(depth)) {
    if (isMerchantFloor(depth)) placeNpc('merchant', { stock: makeStock(depth) });
    if (rnd() < 0.5) {
      placeNpc('chest');
      if (rnd() < 0.7) { const q = freeIn(pick(rooms)); if (q) S.items.push({ kind: 'key', x: q[0], y: q[1] }); }
    }
    if (rnd() < STONE_RATE) placeNpc('stone');
    if (depth >= 2 && rnd() < 0.4) {
      const evs = ['altar', 'spring', 'shrine', 'captive', 'riddle', 'vault'];
      if (!S.pet) evs.push('cage', 'cage');
      const ev = pick(evs);
      placeNpc(ev, ev === 'riddle' ? { q: ri(0, RIDDLES.length - 1) } : undefined);
    }
  }
  // 罠
  const nTraps = Math.min(6, 1 + Math.floor(depth / 3));
  const tk = Object.keys(TRAPS).filter(k => k !== 'pit' || !isGuardFloor(depth));
  for (let i = 0; i < nTraps; i++) {
    const p = freeIn(pick(others)); if (!p || S.items.some(it => it.x === p[0] && it.y === p[1])) continue;
    S.traps.push({ kind: pick(tk), x: p[0], y: p[1], found: false });
  }
  // 仲間は一緒に降りてくる
  if (S.pet) {
    const spot = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]].map(([dx, dy]) => [S.p.x + dx, S.p.y + dy]).find(([x, y]) => tile(x, y) === FLOOR && !blockedAt(x, y));
    if (spot) { S.pet.x = spot[0]; S.pet.y = spot[1]; S.pet.vx = spot[0]; S.pet.vy = spot[1]; }
    else { S.pet.x = S.p.x; S.pet.y = S.p.y; }
    petScale();
    S.pet.hp = Math.min(S.pet.maxHp, S.pet.hp + 10);
  }
  computeFov();
  if (depth >= 5) unlock('b5');
  if (depth >= 15) unlock('deep15');
  if (depth >= 20) unlock('deep20');
  if (depth > 1 && cls().floorHeal && S.p.hp < S.p.maxHp) {
    const h = Math.min(S.p.maxHp - S.p.hp, Math.ceil(S.p.maxHp * cls().floorHeal));
    S.p.hp += h; log(`祈りの力でHPが${h}回復した。`, 'good');
  }
  if (depth > 1 && hasSkill('fletch')) { S.p.arrows = (S.p.arrows || 0) + 5; log('矢づくり：矢を5本こしらえた。'); }
  if (depth > 1 && hasSkill('halo') && S.p.mp < S.p.maxMp) { S.p.mp = Math.min(S.p.maxMp, S.p.mp + 5); log('光輪：MPが5回復した。', 'good'); }
  if (depth > 1 && cls().bombPerFloor) { S.p.bombs += cls().bombPerFloor; log('魔力で爆弾をひとつ作り出した。'); }
  if (depth === MAX_FLOOR) log('空気が重い……最深部だ。何かがこちらを見ている。', 'warn');
  else if (isBossFloor(depth)) log(`地下${depth}階。深淵の目が、より大きくなって待ち構えている……`, 'warn');
  else if (isMidFloor(depth)) log(`地下${depth}階。番人の気配がする。倒さなければ階段は現れない。`, 'warn');
  else log(`地下${depth}階に降りた。`);
  if (S.rule) log(`${RULES[S.rule].ch} ${RULES[S.rule].name}：${RULES[S.rule].desc}`, 'warn');
  if (S.enemies.some(e => e.elite)) log('👑 ただならぬ気配がする……この階には精鋭がいる。', 'warn');
  questArrive();
}
function makeElite(e) {
  e.elite = true; e.hp = e.maxHp = Math.round(e.hp * ELITE_HP); e.atk += 2; e.def += 1;
  return e;
}

// ---------- state ----------
function newGame(clsKey = 'warrior', mode = 'normal') {
  const c = CLASSES[clsKey];
  const daily = mode === 'daily';
  rngState = (Math.random() * 4294967296) >>> 0;
  // 今日の迷宮は全員同じ条件にするため、難易度と縛りを使わない
  const diff = !daily && DIFFS[META.diff] ? META.diff : 'normal';
  const ch = daily ? {} : Object.fromEntries(chalKeys(META.chal).map(k => [k, true]));
  const lv = k => ch.noUpg ? 0 : upLv(k);
  const hp = c.hp + lv('hp') * 3;
  let oil = c.oil + lv('oil') * 15, maxOil = Math.max(160, oil + 40);
  if (ch.halfOil) { oil = Math.floor(oil / 2); maxOil = Math.floor(maxOil / 2); }
  S = {
    p: { x: 0, y: 0, vx: 0, vy: 0, hp, maxHp: hp, atk: c.atk + lv('atk'), def: c.def + lv('def'), lv: 1, xp: 0, next: 8,
         oil, maxOil, poison: 0, potions: ch.noPotion ? 0 : c.potions + lv('potion'), bombs: c.bombs + lv('bomb'),
         stars: (c.stars || 0) + lv('star') * 3, arrows: c.arrows || 0, gold: lv('gold') * 15, ward: lv('ward') },
    // 冒険中に効く強化は始めた時点の値を持たせる（途中でタイトルに戻って買っても、この冒険には効かない）
    upg: { xp: lv('xp'), shard: lv('shard'), lantern: lv('lantern') },
    diff, chal: ch,
    cls: clsKey, mode, date: daily ? todayStr() : null, picks: 0,
    depth: 1, turns: 0, kills: 0, logs: [], over: false, won: false, usedPotion: false, used: {},
  };
  S.p.skills = startSkills(clsKey); S.p.cd = {}; S.lastDir = [0, 1];
  S.p.mp = S.p.maxMp = mpMax(clsKey, 1);
  S.p.eq = { weapon: null, armor: null, charm: null };
  S.p.eqm = emptyMods(); S.p.bag = [];
  S.ids = initIds();
  if (c.startEq) setEquip(EQUIPS[c.startEq].slot, c.startEq);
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
    if (CLASSES[S.cls]) unlock('clear_' + baseCls());
    if (!S.usedPotion) unlock('nopotion');
    if (S.diff === 'hard' || S.diff === 'abyss') unlock('hard_clear');
    if (chalKeys(S.chal).length) unlock('chal_clear');
  }
  recordStats();
  if (S.mode === 'daily') {
    unlock('daily');
    const prev = META.daily[S.date];
    const score = runScore();
    if (!prev || score > prev.score) META.daily[S.date] = { score, depth: S.depth, won: S.won, turns: S.turns, cls: S.cls };
  }
  const earned = Math.floor((S.depth * 2 + S.kills + (S.won ? 30 : 0)) * (1 + runUp('shard') * 0.1) * shardMul(S.diff, S.chal));
  META.shards += earned; META.totalShards += earned;
  S.earned = earned;
  saveMeta();
  recordBest();
}

function recordStats() {
  const st = META.stats = Object.assign(defaultStats(), META.stats);
  const won = S.won ? 1 : 0, c = CLASSES[S.cls] ? baseCls() : 'other', d = DIFFS[S.diff] ? S.diff : 'normal';
  st.runs++; st.wins += won; st.turns += S.turns; st.kills += S.kills;
  st.deepest = Math.max(st.deepest, S.depth); st.maxLv = Math.max(st.maxLv, S.p.lv);
  const bc = st.byClass[c] = st.byClass[c] || { runs: 0, wins: 0, deepest: 0 };
  bc.runs++; bc.wins += won; bc.deepest = Math.max(bc.deepest, S.depth);
  const bd = st.byDiff[d] = st.byDiff[d] || { runs: 0, wins: 0 };
  bd.runs++; bd.wins += won;
  if (!S.returned && S.killer) st.killers[S.killer] = (st.killers[S.killer] || 0) + 1;
  st.useRuns++; st.useWins += won;
  for (const [k, n] of Object.entries(runUsage())) {
    const u = st.use[k] = st.use[k] || { runs: 0, wins: 0, n: 0 };
    u.runs++; u.wins += won; u.n += n;
  }
}

// 踏破 > 到達階 > 早さ の順に評価
function runScore() { return S.won ? 1000 + S.depth * 20 - S.turns / 1000 : S.depth * 10; }
function recordBest() {
  const b = getBest();
  const score = runScore();
  if (!b || score > b.score) localStorage.setItem(BEST_KEY, JSON.stringify({ score, depth: S.depth, won: S.won, turns: S.turns, lv: S.p.lv }));
}

function log(msg, cls) {
  S.logs.push({ msg, cls });
  if (S.logs.length > 30) S.logs.shift();
}

// ---------- FOV ----------
function lightRadius() {
  const o = S.p.oil;
  let base = o > 100 ? 5.5 : o > 50 ? 4.5 : o > 20 ? 3.5 : o > 0 ? 2.5 : 1.5;
  if (S.rule === 'dark') base = Math.max(1.5, base - 1.5);
  // レベルが上がるほどランタンの扱いがうまくなり、少し遠くまで照らせる（灯りが消えると効果なし）
  const bonus = o > 0 ? Math.min(1.5, (S.p.lv - 1) * 0.25) + (cls().light || 0) + (hasSkill('owl') ? 1 : 0) + eqStat('light') + runUp('lantern') * 0.5 : 0;
  // 縛り「常闇」はいつも1マス狭い（最低1マス）
  return chal('dark') ? Math.max(1, base + bonus - 1) : base + bonus;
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
  // 置いた灯火のまわりも照らす
  for (const b of S.beacons || []) {
    for (let y = b.y - 4; y <= b.y + 4; y++) for (let x = b.x - 4; x <= b.x + 4; x++) {
      if (!inB(x, y)) continue;
      const d = Math.hypot(x - b.x, y - b.y);
      if (d > 4.2 || !los(b.x, b.y, x, y)) continue;
      const i = idx(x, y);
      vis[i] = Math.max(vis[i], Math.max(0.3, 0.85 - d * 0.12));
      if (!S.seen[i]) S.seen[i] = 1;
    }
  }
  // 近くを照らすと隠し部屋の亀裂が見つかる（罠は searchTraps で、確率で見つかる）
  const sc = S.secret;
  if (sc && !sc.found && vis[idx(sc.door[0], sc.door[1])] > 0 && Math.hypot(sc.door[0] - px, sc.door[1] - py) <= 2.5) {
    sc.found = true; log('壁にかすかな亀裂がある……押せば開きそうだ。', 'good');
  }
}
const visible = (x, y) => inB(x, y) && vis[idx(x, y)] > 0;

// ---------- turn logic ----------
const enemyAt = (x, y) => S.enemies.find(e => e.x === x && e.y === y);
const npcAt = (x, y) => (S.npcs || []).find(n => n.x === x && n.y === y);
const petAt = (x, y) => S.pet && S.pet.x === x && S.pet.y === y;
// 敵が入れないマス（敵・置き物・仲間がいる）
const blockedAt = (x, y) => !!(enemyAt(x, y) || npcAt(x, y) || petAt(x, y));

function eqStat(k) {
  let v = 0;
  const eq = S && S.p.eq;
  if (eq) for (const sl in eq) {
    if (!eq[sl]) continue;
    if (EQUIPS[eq[sl]][k]) v += EQUIPS[eq[sl]][k];
    // 合成で受け継いだ印（特殊な力だけ）
    if (SEAL_KEYS.includes(k)) for (const id of eqMod(sl).seals || []) v += (EQUIPS[id][k] || 0) * SEAL_POWER;
  }
  return v;
}
const emptyMods = () => ({ weapon: { plus: 0, cursed: false }, armor: { plus: 0, cursed: false }, charm: { plus: 0, cursed: false } });
const eqMod = sl => (S.p.eqm && S.p.eqm[sl]) || { plus: 0, cursed: false };
const eqPlus = sl => S.p.eq[sl] ? eqMod(sl).plus : 0;
const pAtk = () => S.p.atk + eqStat('atk') + eqPlus('weapon') + (hasSkill('berserk') && S.p.hp * 2 <= S.p.maxHp ? 3 : 0) + (S.p.rage > 0 ? 2 : 0);
const pDef = () => S.p.def + eqStat('def') + eqPlus('armor');

function dmgCalc(atk, def) { return Math.max(1, atk - def + ri(-1, 1)); }

// 麻痺・睡眠中は行動できず、ターンだけ進む
function incapacitated() {
  const p = S.p;
  if (p.para > 0) { log('体がしびれて動けない……'); endTurn(); return true; }
  if (p.sleep > 0) { log('ぐっすり眠っている……'); endTurn(); return true; }
  return false;
}

function playerAct(dx, dy) {
  if (!S || S.over || busy) return false;
  if (incapacitated()) return true;
  if (S.p.conf > 0 && rnd() < 0.5) { [dx, dy] = pick(DIRS); log('混乱してよろめいた。'); }
  const p = S.p, tx = p.x + dx, ty = p.y + dy;
  const e = enemyAt(tx, ty);
  S.lastDir = [dx, dy];
  const npc = !e && npcAt(tx, ty);
  if (npc) { interact(npc); save(); updateHud(); return true; }
  if (e) {
    track('attack'); playerHit(e, 1, true); bump(p, dx, dy);
  } else if (walkable(tx, ty)) {
    if (petAt(tx, ty)) { S.pet.x = p.x; S.pet.y = p.y; } // 仲間とは入れ替わる
    p.x = tx; p.y = ty;
    stepOn(tx, ty);
    // 氷の階: 同じ向きにもう1マス滑る（壁・敵・置き物・仲間があれば止まる。階段に乗ったら滑らない）
    const sx = tx + dx, sy = ty + dy;
    if (S.rule === 'ice' && !S.fall && tile(tx, ty) !== STAIRS && rnd() < ICE_SLIP && walkable(sx, sy) && !blockedAt(sx, sy)) {
      p.x = sx; p.y = sy; log('❄️ 氷で足が滑った！');
      stepOn(sx, sy);
    }
  } else if (S.secret && S.secret.found && !S.secret.opened && S.secret.door[0] === tx && S.secret.door[1] === ty) {
    S.secret.opened = true; S.map[idx(tx, ty)] = FLOOR; track('secret');
    log('ひび割れた壁を押し崩した。隠し部屋だ！', 'good');
    unlock('secret');
  } else {
    return false;
  }
  endTurn();
  return true;
}

// 足を踏み入れたマスの処理（アイテム・罠）
function stepOn(x, y) {
  const it = S.items.find(i => i.x === x && i.y === y);
  if (it) pickUp(it);
  if ((S.swamp || []).includes(idx(x, y))) {
    if (cls().noPoison) log('毒沼に入ったが、祈りの力で平気だ。');
    else { S.p.poison = Math.max(S.p.poison || 0, SWAMP_POISON); log('🟢 毒沼に足を取られ、毒に冒された。', 'bad'); }
  }
  const t = (S.traps || []).find(t => t.x === x && t.y === y);
  if (!t || t.found) return;
  S.traps.splice(S.traps.indexOf(t), 1);
  const p = S.p, tr = TRAPS[t.kind];
  log(`${tr.ch} ${tr.name}を踏んだ！`, 'bad'); sfx('trap'); vibe(60);
  switch (t.kind) {
    case 'spike': hurtPlayer(3 + Math.floor(S.depth / 2), tr.name); break;
    case 'gas': p.poison = Math.max(p.poison, 5); log('毒に冒された。', 'bad'); break;
    case 'sleep': p.sleep = 4; log('強い眠気に襲われた……', 'bad'); break;
    case 'alarm':
      for (const e of S.enemies) e.awake = true;
      spawnWanderer(); spawnWanderer();
      log('けたたましい音が迷宮に響く！', 'bad'); break;
    case 'pit': hurtPlayer(3, tr.name); S.fall = true; break;
  }
}

// ---------- 金貨・商人・宝箱・イベント・仲間 ----------
function addGold(n, x, y) {
  const p = S.p;
  p.gold = (p.gold || 0) + n;
  popup(x ?? p.x, y ?? p.y, `+${n}G`, '#ffd700');
  log(`金貨を${n}G手に入れた。（所持 ${p.gold}G）`);
  if (p.gold >= 200) unlock('rich');
}

const SHOP_FEE = { identify: 20, uncurse: 40, smith: 80 };
function makeStock(depth) {
  const eq = randomEquip(depth + 2);
  return [
    { kind: 'potion', price: 30 }, { kind: 'oil', price: 25 }, { kind: 'bomb', price: 30 },
    { kind: 'star', price: 20 }, { kind: 'key', price: 35 },
    { kind: 'mscroll', t: 'enhance', price: 70, once: true },
    { kind: 'equip', eq, price: 60 + EQUIPS[eq].min * 8, once: true },
    { kind: 'arrow', price: 20 },
  ];
}
const stockLocked = it => it.kind === 'potion' && chal('noPotion');
function stockLabel(it) {
  if (it.kind === 'equip') return `${EQUIPS[it.eq].ch} ${EQUIPS[it.eq].name}（${equipDesc(it.eq)}）`;
  if (it.kind === 'mscroll') return `📃 ${MSCROLLS[it.t].name}`;
  if (it.kind === 'star') return '⭐ 投げ星×3';
  if (it.kind === 'arrow') return `🪶 矢×${ARROW_BUY}`;
  if (it.kind === 'oil') return '🪔 灯油';
  return `${ITEMS[it.kind].ch} ${ITEMS[it.kind].name}`;
}
// 回復薬を1つ得る。縛り「回復薬なし」では灯油+20に変わる（false を返す）
function addPotion() {
  const p = S.p;
  if (chal('noPotion')) { p.oil = Math.min(p.maxOil, p.oil + 20); log('回復薬は使えない縛り。灯油+20に変えた。'); return false; }
  p.potions++; return true;
}
function buy(npc, i) {
  const p = S.p, it = npc.stock[i];
  if (!it || it.sold || (p.gold || 0) < it.price || stockLocked(it)) return;
  p.gold -= it.price;
  if (it.once) it.sold = true;
  switch (it.kind) {
    case 'potion': addPotion(); break;
    case 'oil': p.oils = (p.oils || 0) + 1; break;
    case 'bomb': p.bombs++; break;
    case 'star': p.stars = (p.stars || 0) + 3; break;
    case 'arrow': p.arrows = (p.arrows || 0) + ARROW_BUY; break;
    case 'key': p.keys = (p.keys || 0) + 1; break;
    case 'mscroll':
      if (p.bag.length >= BAG_MAX) { p.gold += it.price; log('持ち物袋がいっぱいだ。'); return; }
      p.bag.push({ kind: 'mscroll', t: it.t }); identify('mscroll', it.t); break;
    case 'equip': S.items.push({ kind: 'equip', eq: it.eq, plus: 0, cursed: false, known: true, x: p.x, y: p.y }); offerEquip(S.items[S.items.length - 1]); break;
  }
  log(`${stockLabel(it)}を買った。（残り ${p.gold}G）`, 'good'); sfx('pick');
  track('shop'); track('buy:' + it.kind);
  unlock('shopper');
}
// 商人に売る（買値のおよそ半分。持ち物袋の薬・巻物は鑑定済みなら高く、悪いものは安い）
const SELL = { potion: 15, oil: 12, bomb: 15, star: 10, key: 17, arrow: 10 };
const SELL_BAG = { unknown: 10, known: 15, bad: 5 };
const bagSellPrice = b => !isKnown(b) ? SELL_BAG.unknown : BAG_DEFS[b.kind][b.t].bad ? SELL_BAG.bad : SELL_BAG.known;
// 売れるもの: [ラベル, 値段, 売れるか]。袋の中身は bag:番号
function sellList() {
  const p = S.p;
  const out = [
    ['potion', '🧪 回復薬', p.potions > 0], ['oil', '🪔 灯油', p.oils > 0], ['bomb', '💣 爆弾', p.bombs > 0],
    ['star', '⭐ 投げ星×3', p.stars >= 3], ['key', '🔑 宝箱の鍵', p.keys > 0], ['arrow', `🪶 矢×${ARROW_BUY}`, p.arrows >= ARROW_BUY],
  ].map(([k, label, ok]) => ({ key: k, label, price: SELL[k], ok }));
  p.bag.forEach((b, i) => out.push({ key: 'bag:' + i, label: `${ITEMS[b.kind].ch} ${bagName(b)}`, price: bagSellPrice(b), ok: true }));
  return out;
}
function sell(key) {
  const p = S.p, it = sellList().find(s => s.key === key);
  if (!it || !it.ok) return false;
  switch (key) {
    case 'potion': p.potions--; break;
    case 'oil': p.oils--; break;
    case 'bomb': p.bombs--; break;
    case 'star': p.stars -= 3; break;
    case 'key': p.keys--; break;
    case 'arrow': p.arrows -= ARROW_BUY; break;
    default: p.bag.splice(+key.slice(4), 1);
  }
  p.gold = (p.gold || 0) + it.price;
  log(`${it.label}を${it.price}Gで売った。（所持 ${p.gold}G）`, 'good'); sfx('pick');
  track('sell'); track('sell:' + key.split(':')[0]);
  return true;
}
function showSell(npc) {
  const list = sellList();
  const body = `<p>「何を売ってくれるんだい？ 買値の半分くらいで引き取るよ」</p><p class="center">所持金 <b>${S.p.gold || 0}G</b></p>
<p style="font-size:12px;color:#b9ad94">謎の薬・巻物は未鑑定${SELL_BAG.unknown}G・鑑定済み${SELL_BAG.known}G（悪いものは${SELL_BAG.bad}G）。装備は売れない。</p>`;
  const btns = list.map(it => [`${it.label}　+${it.price}G`, () => { sell(it.key); save(); updateHud(); showSell(npc); }, false, !it.ok]);
  btns.push(['もどる', () => showShop(npc), true]);
  showOverlay('商人に売る', body, btns);
}
function showShop(npc) {
  const p = S.p;
  const body = `<p>「いらっしゃい。灯りの足しになるものはどうだい？」</p><p class="center">所持金 <b>${p.gold || 0}G</b></p>`;
  const btns = npc.stock.map((it, i) => [`${stockLabel(it)}　${it.sold ? '売り切れ' : stockLocked(it) ? '縛りで買えない' : it.price + 'G'}`, () => {
    buy(npc, i); save(); updateHud();
    if (S.offerEquip) showEquipOffer(); else showShop(npc);
  }, false, it.sold || (p.gold || 0) < it.price || stockLocked(it)]);
  const g = p.gold || 0, back = () => { save(); updateHud(); showShop(npc); };
  const unknown = p.bag.find(b => !isKnown(b));
  btns.push([`🔍 鑑定（袋の未鑑定品1種類）　${SHOP_FEE.identify}G`, () => {
    p.gold -= SHOP_FEE.identify; track('identify'); const look = bagName(unknown); identify(unknown.kind, unknown.t);
    log(`商人の鑑定：${look}は${bagName(unknown)}だ。`, 'good'); back();
  }, false, !unknown || g < SHOP_FEE.identify]);
  const cursed = ['weapon', 'armor', 'charm'].some(sl => p.eq[sl] && eqMod(sl).cursed);
  btns.push([`🕯️ 解呪（装備の呪いを解く）　${SHOP_FEE.uncurse}G`, () => {
    p.gold -= SHOP_FEE.uncurse; track('uncurse'); uncurseAll(); log('商人が呪いを祓ってくれた。', 'good'); back();
  }, false, !cursed || g < SHOP_FEE.uncurse]);
  const canSmith = ['weapon', 'armor', 'charm'].filter(sl => p.eq[sl] && eqMod(sl).plus < 3);
  btns.push([`⚒️ 鍛冶（装備1つを+1）　${SHOP_FEE.smith}G`, () => {
    showOverlay('鍛冶', '<p>どの装備を鍛える？（最大+3）</p>', canSmith.map(sl => [`${SLOT_NAME[sl]}：${eqLabel(curEquip(sl))}`, () => {
      p.gold -= SHOP_FEE.smith; track('smith'); enhanceSlot(sl); back();
    }]).concat([['やめる', () => showShop(npc)]]));
  }, false, !canSmith.length || g < SHOP_FEE.smith]);
  btns.push(['💰 売る', () => showSell(npc), false, !sellList().some(it => it.ok)]);
  btns.push([S.quest ? '📜 依頼（いまの依頼を終えてから）' : npc.questTaken ? '📜 依頼（受け済み）' : '📜 依頼を受ける', () => showQuests(npc), false, !!S.quest || !!npc.questTaken]);
  btns.push(['店を出る', () => { save(); updateHud(); }, true]);
  showOverlay('旅の商人', body, btns);
}

function interact(n) {
  const p = S.p, d = NPCS[n.kind];
  const done = () => { track(n.kind); S.npcs.splice(S.npcs.indexOf(n), 1); save(); updateHud(); };
  switch (n.kind) {
    case 'merchant': showShop(n); break;
    case 'chest':
      if (!(p.keys > 0)) { log('宝箱には鍵がかかっている。🔑が必要だ。'); return; }
      p.keys--; S.npcs.splice(S.npcs.indexOf(n), 1); unlock('chest'); sfx('level'); track('chest');
      if (rnd() < 0.6) {
        S.items.push({ kind: 'equip', ...rollEquip(S.depth + 3), x: n.x, y: n.y });
        log('宝箱を開けた！ 装備品が入っていた。', 'good');
      } else {
        addGold(30 + S.depth * 5, n.x, n.y); addPotion();
        log('宝箱を開けた！ 金貨と回復薬が入っていた。', 'good');
      }
      break;
    case 'altar':
      showOverlay(d.name, '<p>黒い祭壇が囁く。「捧げよ、さすれば与えよう」</p>', [
        ['血を捧げる（最大HP-6 → 攻撃+2）', () => { p.maxHp = Math.max(5, p.maxHp - 6); p.hp = Math.min(p.hp, p.maxHp); p.atk += 2; log('体が冷えるが、腕に力がみなぎる。攻撃+2', 'good'); done(); }, false, p.maxHp <= 10],
        ['灯りを捧げる（灯油の最大量-20・灯油-40 → 防御+2）', () => { p.maxOil = Math.max(60, p.maxOil - 20); p.oil = Math.max(0, Math.min(p.maxOil, p.oil - 40)); p.def += 2; log('灯りが細くなるが、体が硬くなった。防御+2', 'good'); done(); }],
        ['立ち去る', () => {}, true],
      ]);
      break;
    case 'spring':
      p.hp = p.maxHp; p.oil = Math.min(p.maxOil, p.oil + 80); p.poison = 0; p.conf = 0; p.mp = p.maxMp;
      log('泉の水を飲んだ。体も灯りも魔力もよみがえる！', 'good'); sfx('level');
      done(); break;
    case 'shrine':
      if ((p.gold || 0) < 20) { log('賭けの祠：「20Gを置いていけ」……金貨が足りない。'); return; }
      p.gold -= 20;
      {
        const r = rnd();
        if (r < 0.2) { p.atk++; log('祠が光った！ 攻撃+1', 'good'); }
        else if (r < 0.35) { p.def++; log('祠が光った！ 防御+1', 'good'); }
        else if (r < 0.5) { S.items.push({ kind: 'equip', ...rollEquip(S.depth + 4), x: n.x, y: n.y }); log('祠から装備品が転がり出た！', 'good'); }
        else if (r < 0.6) { addGold(60, n.x, n.y); log('大当たり！', 'good'); }
        else if (r < 0.75) { p.poison = 6; log('祠から毒の煙が噴き出した！', 'bad'); }
        else if (r < 0.88) { spawnNear(2); log('祠の奥から何かが這い出してきた！', 'bad'); }
        else { p.oil = Math.max(0, p.oil - 30); log('祠に灯油を吸い取られた！', 'bad'); }
      }
      done(); break;
    case 'cage':
      if (S.pet) { log('もう仲間がいる。'); return; }
      S.pet = { kind: 'dog', name: '灯り犬', ch: '🐕', x: n.x, y: n.y, vx: n.x, vy: n.y, hp: 1, maxHp: 1, atk: 1 };
      petScale(); S.pet.hp = S.pet.maxHp;
      log('檻を開けた。灯り犬が仲間になった！', 'good'); sfx('level'); unlock('pet'); track('cage');
      S.npcs.splice(S.npcs.indexOf(n), 1);
      break;
    case 'stone': showStone(n, done); break;
    case 'captive': showCaptive(n, done); break;
    case 'riddle': showRiddle(n, done); break;
    case 'vault': showVault(n, done); break;
  }
}

// 置き物のまわりの空いた床（なければ置き物のマス）
function spotNear(n) {
  return DIRS.map(([dx, dy]) => [n.x + dx, n.y + dy]).find(([x, y]) => tile(x, y) === FLOOR && !blockedAt(x, y) && !(x === S.p.x && y === S.p.y) && !S.items.some(i => i.x === x && i.y === y)) || [n.x, n.y];
}
// 🧝 囚われた冒険者：縄をほどくとお礼。CAPTIVE_FAKE の確率で魔物が化けている
function showCaptive(n, done) {
  showOverlay(NPCS.captive.ch + ' ' + NPCS.captive.name, '<p>縄で縛られた冒険者がうめいている。「た、助けてくれ……」</p><p class="center"><small>まれに魔物が化けていることがある</small></p>', [
    ['縄をほどく', () => {
      const p = S.p;
      done();
      if (rnd() < CAPTIVE_FAKE) {
        const e = makeElite(makeMonster(pick(kindsFor(S.depth)), n.x, n.y, S.depth)); e.awake = true; S.enemies.push(e);
        log(`冒険者の姿が崩れた……${monName(e)}が化けていた！`, 'bad'); sfx('trap'); vibe(60);
      } else {
        const r = ri(0, 2);
        if (r === 0) { addPotion(); addPotion(); log('「ありがとう！ これを持っていってくれ」回復薬を2つもらった。', 'good'); }
        else if (r === 1) { log('「助かった！ 少ないがお礼だ」', 'good'); addGold(30 + S.depth * 5, n.x, n.y); }
        else { revealMap(); p.oil = Math.min(p.maxOil, p.oil + 40); log('「この階の地図だ。灯油も分けよう」地図がわかり、灯油+40。', 'good'); }
        sfx('level'); unlock('rescue');
      }
      save(); updateHud();
    }, true],
    ['立ち去る', () => {}],
  ]);
}
// 🚪 謎解きの扉：3択。正解で装備品と金貨、不正解でダメージ（HPは1残す）
function showRiddle(n, done) {
  const rd = RIDDLES[n.q || 0] || RIDDLES[0];
  if (!n.order) { n.order = [0, 1, 2]; for (let i = 2; i > 0; i--) { const j = ri(0, i); [n.order[i], n.order[j]] = [n.order[j], n.order[i]]; } }
  save();
  showOverlay(NPCS.riddle.ch + ' ' + NPCS.riddle.name, `<p>扉に文字が刻まれている。</p><p class="center"><b>「${rd.q}」</b></p><p class="center"><small>正しく答えれば扉が開く。間違えると罰を受ける</small></p>`, [
    ...n.order.map(i => [rd.a[i], () => {
      const p = S.p;
      done();
      if (i === 0) {
        S.items.push({ kind: 'equip', ...rollEquip(S.depth + 3), x: n.x, y: n.y });
        log('「正解」扉が音もなく開いた。中には装備品があった！', 'good'); sfx('level'); unlock('riddle');
        addGold(20 + S.depth * 3, n.x, n.y);
      } else {
        const d = 3 + Math.floor(S.depth / 2);
        p.hp = Math.max(1, p.hp - d); popup(p.x, p.y, `-${d}`, '#ff6b6b'); flash(p); sfx('hurt'); vibe(35);
        log(`「不正解」扉から雷が走った！ ${d}のダメージ。扉は消えてしまった。`, 'bad');
      }
      save(); updateHud();
    }]),
    ['立ち去る', () => {}, true],
  ]);
}
// 🏺 呪われた宝物庫：装備品2つと金貨。代わりに階の敵が全員起き、3体湧く
function showVault(n, done) {
  showOverlay(NPCS.vault.ch + ' ' + NPCS.vault.name, '<p>封印の札が貼られた古い壺。中から宝の気配と、ただならぬ冷気がする。</p><p class="center"><small>封印を解くと、この階の敵がすべて目を覚まし、周りに3体湧く</small></p>', [
    ['封印を解く', () => {
      done();
      S.items.push({ kind: 'equip', ...rollEquip(S.depth + 4), x: n.x, y: n.y });
      const q = spotNear(n);
      S.items.push({ kind: 'equip', ...rollEquip(S.depth + 4), x: q[0], y: q[1] });
      addGold(40 + S.depth * 5, n.x, n.y);
      for (const e of S.enemies) e.awake = true;
      spawnNear(3);
      log('封印が解けた！ 宝があふれ出し、迷宮中に呪いの叫びが響く！', 'bad'); sfx('trap'); vibe([40, 30, 40]); unlock('vault');
      save(); updateHud();
    }],
    ['立ち去る', () => {}, true],
  ]);
}

// ---------- 商人の依頼 ----------
function makeQuest(not) {
  const d = S.depth, t = pick(Object.keys(QUESTS).filter(k => k !== not));
  const q = { type: t, until: d + QUEST_SPAN, need: 1, have: 0, gold: 40 + d * 5, item: pick(Object.keys(QUEST_ITEMS)) };
  if (t === 'hunt') { q.kind = pick(kindsFor(d)); q.need = QUEST_HUNT; }
  if (t === 'reach') q.need = QUEST_OIL;
  return q;
}
const questText = q => `${QUESTS[q.type].ch} ${QUESTS[q.type].text(q)}`;
const questDue = q => q.type === 'reach' || q.type === 'nopotion' ? `B${q.until}Fに着いたとき` : `B${q.until}Fに着くまで`;
const questReward = q => `${q.gold}G＋${QUEST_ITEMS[q.item]}`;
const questProgress = q => q.type === 'hunt' || q.type === 'elite' ? `（${q.have}/${q.need}）` : '';
function showQuests(npc) {
  if (!npc.quests) { const q = makeQuest(); npc.quests = [q, makeQuest(q.type)]; } // 2つは違う種類
  save();
  const body = '<p>「頼みを聞いてくれたら、礼ははずむよ。ひとつだけ選んでくれ」</p>' + npc.quests.map(q => `<p><b>${questText(q)}</b><br>期限：${questDue(q)}　報酬：${questReward(q)}</p>`).join('');
  showOverlay('📜 商人の依頼', body, [
    ...npc.quests.map(q => [`受ける：${questText(q)}`, () => acceptQuest(npc, q)]),
    ['もどる', () => showShop(npc), true],
  ]);
}
function acceptQuest(npc, q) {
  if (S.quest || npc.questTaken) return;
  S.quest = { ...q }; npc.questTaken = true;
  log(`📜 依頼を受けた：${questText(q)}（期限：${questDue(q)}）`, 'good');
  save(); updateHud(); showShop(npc);
}
function completeQuest() {
  const q = S.quest, p = S.p;
  S.quest = null;
  log(`📜 依頼を達成した！ 報酬：${questReward(q)}`, 'good'); sfx('level'); vibe([30, 40, 30]);
  popup(p.x, p.y - 0.4, '📜 達成', '#ffd36e');
  addGold(q.gold);
  if (q.item === 'potion') addPotion(); else if (q.item === 'bomb') p.bombs++; else if (q.item === 'oil') p.oils = (p.oils || 0) + 1; else p.keys = (p.keys || 0) + 1;
  track('quest'); unlock('quest');
}
function failQuest(why) {
  const q = S.quest;
  S.quest = null;
  log(`📜 依頼「${QUESTS[q.type].text(q)}」は失敗した……（${why}）`, 'warn');
}
// 倒した敵を依頼に数える
function questKill(e) {
  const q = S.quest;
  if (!q || !((q.type === 'hunt' && e.kind === q.kind) || (q.type === 'elite' && e.elite))) return;
  q.have++;
  if (q.have >= q.need) completeQuest(); else log(`📜 依頼：${QUESTS[q.type].text(q)}（${q.have}/${q.need}）`);
}
// 階に着いたときの依頼の判定（期限の階）
function questArrive() {
  const q = S.quest;
  if (!q || S.depth < q.until) return;
  if (q.type === 'nopotion') completeQuest();
  else if (q.type === 'reach') { if (S.p.oil >= q.need) completeQuest(); else failQuest(`灯油が${S.p.oil}しかなかった`); }
  else failQuest('期限に間に合わなかった');
}

// 🗿 修行の石碑：3つの技から1つを選んで覚える。候補は最初に触れたときに決まり、立ち去っても変わらない。
// もう覚えられる技がなければ、MPが全回復して石碑は消える
function showStone(n, done) {
  const p = S.p;
  if (!n.offer) n.offer = skillChoices();
  n.offer = n.offer.filter(k => !p.skills.includes(k));
  if (!n.offer.length) { p.mp = p.maxMp; log('石碑の技はどれも知っている。心が澄んでMPが全回復した。', 'good'); done(); return; }
  save();
  const body = '<p class="center">古い石碑に技が刻まれている。ひとつを選んで身につけよう。</p>' + n.offer.map(k => {
    const sk = SKILLS[k];
    return `<p><b>${sk.ch} ${sk.name}</b>（${skType(sk)}）<br>${sk.desc}</p>`;
  }).join('');
  showOverlay(NPCS.stone.ch + ' ' + NPCS.stone.name, body, [
    ...n.offer.map(k => [`${SKILLS[k].ch} ${SKILLS[k].name}`, () => { sfx('level'); learnSkill(k); done(); }, false]),
    ['立ち去る', () => {}, true],
  ]);
}

function spawnNear(n) {
  const p = S.p, kinds = kindsFor(S.depth);
  for (let i = 0; i < n; i++) {
    const spot = [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([dx, dy]) => [p.x + dx, p.y + dy]).find(([x, y]) => tile(x, y) === FLOOR && !blockedAt(x, y));
    if (!spot) return;
    const e = makeMonster(pick(kinds), spot[0], spot[1], S.depth); e.awake = true; S.enemies.push(e);
  }
}

function petScale() {
  const pt = S.pet; if (!pt) return;
  const hpMax = 20 + S.depth * 3;
  pt.hp += Math.max(0, hpMax - pt.maxHp); pt.maxHp = hpMax;
  pt.atk = 3 + Math.floor(S.depth / 2);
}
// 仲間の行動: 隣の敵を攻撃。いなければプレイヤーの近くへついていく
function petAct() {
  const pt = S.pet, p = S.p;
  if (!pt) return;
  if (S.turns % 4 === 0 && pt.hp < pt.maxHp) pt.hp++;
  const foe = S.enemies.find(e => Math.abs(e.x - pt.x) + Math.abs(e.y - pt.y) === 1);
  if (foe) {
    const d = Math.max(1, pt.atk - foe.def + ri(-1, 1));
    foe.hp -= d; foe.awake = true; popup(foe.x, foe.y, `-${d}`, '#9be38f'); flash(foe);
    pt.bx = Math.sign(foe.x - pt.x) * 0.35; pt.by = Math.sign(foe.y - pt.y) * 0.35;
    if (foe.hp <= 0) { log(`${pt.name}が${MONSTERS[foe.kind].name}を倒した！`, 'good'); killEnemy(foe); }
    return;
  }
  if (Math.abs(pt.x - p.x) + Math.abs(pt.y - p.y) <= 2) return;
  const dist = bfs(S.map, p.x, p.y);
  let best = null, bd = dist[idx(pt.x, pt.y)];
  if (bd < 0) { pt.x = p.x; pt.y = p.y; return; }
  for (const [dx, dy] of DIRS) {
    const nx = pt.x + dx, ny = pt.y + dy;
    if (!walkable(nx, ny) || blockedAt(nx, ny) || (nx === p.x && ny === p.y)) continue;
    const v = dist[idx(nx, ny)];
    if (v >= 0 && v < bd) { bd = v; best = [nx, ny]; }
  }
  if (best) { pt.x = best[0]; pt.y = best[1]; }
}
function hurtPet(e) {
  const pt = S.pet, m = MONSTERS[e.kind];
  const d = Math.max(1, e.atk - 1 + ri(-1, 1));
  pt.hp -= d; popup(pt.x, pt.y, `-${d}`, '#ff6b6b'); flash(pt);
  if (pt.hp <= 0) { log(`${pt.name}は${m.name}に倒された……`, 'bad'); S.pet = null; }
}

function playerHit(e, mult, canCrit) {
  if (hasSkill('backstab') && (!e.awake || e.stun > 0)) { mult *= 3; popup(e.x, e.y + 0.4, '不意打ち', '#c9a0ff'); }
  let d = Math.round(dmgCalc(pAtk(), e.def) * mult);
  let color = '#ffd36e';
  if (canCrit && rnd() < (hasSkill('crit') ? 0.2 : 0) + eqStat('crit') + (cls().crit || 0)) { d *= 2; color = '#ff9f43'; }
  e.hp -= d; e.awake = true;
  popup(e.x, e.y, `-${d}`, color); flash(e); sfx('hit');
  if (e.hp <= 0) killEnemy(e);
  return d;
}

function killEnemy(e) {
  const m = MONSTERS[e.kind], xp = m.xp * (e.elite ? ELITE_XP : 1);
  S.enemies.splice(S.enemies.indexOf(e), 1);
  S.kills++; S.bombKills = (S.bombKills || 0) + 1;
  META.kills[e.kind] = (META.kills[e.kind] || 0) + 1; META.totalKills++;
  saveMeta();
  unlock('kill1');
  if (META.totalKills >= 100) unlock('kills100');
  if (Object.keys(MONSTERS).every(k => META.kills[k])) unlock('bestiary');
  if (m.boss || m.mid) {
    S.map[idx(e.x, e.y)] = STAIRS; S.seen[idx(e.x, e.y)] = 1;
    // 隣に装備品を落とす
    const spot = DIRS.map(([dx, dy]) => [e.x + dx, e.y + dy]).find(([x, y]) => tile(x, y) === FLOOR && !S.items.some(i => i.x === x && i.y === y));
    if (spot) S.items.push({ kind: 'equip', ...rollEquip(S.depth + 3), x: spot[0], y: spot[1] });
    if (m.mid) unlock('midboss');
    if (m.boss && !S.won) {
      S.won = true;
      unlock('clear');
      if (CLASSES[S.cls]) unlock('clear_' + baseCls());
      if (!S.usedPotion) unlock('nopotion');
      log(`${m.name}を倒した！ 迷宮に光が満ちていく……`, 'good');
      setTimeout(showClearChoice, 700);
    } else {
      log(`${m.name}を倒した！ 下への階段が現れた。`, 'good');
    }
  }
  const vamp = (hasSkill('vampire') ? 3 : 0) + eqStat('vamp');
  if (vamp) { const h = Math.min(vamp, S.p.maxHp - S.p.hp); if (h > 0) { S.p.hp += h; popup(S.p.x, S.p.y, `+${h}`, '#8fe388'); } }
  if (e.elite) {
    S.items.push({ kind: 'equip', ...rollEquip(S.depth + 2), x: e.x, y: e.y });
    log(`👑 ${monName(e)}を倒した！ 装備品を落とした。`, 'good'); unlock('elite'); track('elite');
  }
  questKill(e);
  log(`${monName(e)}を倒した。(+${xp}経験)`); sfx('kill');
  const thief = hasSkill('pickpocket');
  if (rnd() < (thief ? 0.7 : 0.35)) addGold((ri(2, 5) + Math.floor(S.depth / 2)) * (thief ? 2 : 1), e.x, e.y);
  gainXp(xp);
}

function gainXp(n) {
  const p = S.p; p.xp += Math.round(n * (1 + runUp('xp') * 0.1));
  while (p.xp >= p.next) {
    p.xp -= p.next; p.lv++; p.next = Math.floor(p.next * 1.6) + 3;
    p.maxHp += 6; p.hp = Math.min(p.maxHp, p.hp + 12); p.atk += 1; p.maxMp += MP_LV; p.mp += MP_LV;
    if (p.lv % 3 === 0) p.def += 1;
    // 灯りの最大量を増やし、残りの灯油もその場で補充する（上限で切り捨てない）
    const addOil = 40;
    p.oil += addOil; p.maxOil = Math.max(p.maxOil + 10, p.oil);
    if (p.lv >= 8) unlock('lv8');
    log(`レベル${p.lv}に上がった！ 灯油+${addOil}・MP+${MP_LV}、灯りも強くなった。`, 'good');
    popup(p.x, p.y, 'LEVEL UP', '#8fe388'); sfx('level'); vibe([30, 40, 30]);
    popups.push({ x: p.x, y: p.y + 0.45, text: `🪔+${addOil}`, color: '#ffd36e', t: -0.15 });
  }
}

// その階の地図を明らかにする（隠し部屋は除く）
function revealMap() {
  for (let i = 0; i < W * H; i++) {
    const x = i % W, y = (i / W) | 0, sr = S.secret && !S.secret.opened && S.secret.room;
    if (sr && x >= sr.x && x < sr.x + sr.w && y >= sr.y && y < sr.y + sr.h) continue;
    if (S.map[i] !== WALL && !S.seen[i]) S.seen[i] = 1;
  }
}
function pickUp(it) {
  const p = S.p;
  sfx('pick');
  if (it.kind === 'equip') { offerEquip(it); return; }
  if (BAG_DEFS[it.kind] && p.bag.length >= BAG_MAX) { log(`持ち物袋がいっぱいで${bagName(it)}を拾えない。（最大${BAG_MAX}個）`, 'warn'); return; }
  S.items.splice(S.items.indexOf(it), 1);
  META.items[it.kind] = (META.items[it.kind] || 0) + 1; saveMeta();
  if (Object.keys(ITEMS).every(k => META.items[k])) unlock('collector');
  switch (it.kind) {
    case 'potion': if (addPotion()) log('回復薬を拾った。'); break;
    case 'bomb': p.bombs++; log('爆弾を拾った。'); break;
    case 'gold': addGold(it.amt || 10); break;
    case 'key': p.keys = (p.keys || 0) + 1; log('宝箱の鍵を拾った。'); break;
    case 'mpotion': case 'mscroll':
      p.bag.push({ kind: it.kind, t: it.t });
      if (hasSkill('appraise') && !isKnown(it)) { const look = bagName(it); identify(it.kind, it.t); log(`目利き：${look}は${bagName(it)}だ。`, 'good'); }
      log(`${bagName(it)}を拾った。🎒持ち物袋に入れた。`); break;
    case 'book': readBook(); break;
    case 'star': p.stars = (p.stars || 0) + 3; log('投げ星を3つ拾った。🎯ボタンで近くの敵に投げられる。'); break;
    case 'arrow': p.arrows = (p.arrows || 0) + ARROW_PICK; log(`矢を${ARROW_PICK}本拾った。弓を装備していれば🏹ボタンで射られる。`); break;
    case 'oil': p.oils = (p.oils || 0) + 1; log('灯油を拾った。🪔ボタンで好きなときに注ぎ足せる。', 'good'); break;
    case 'sword': p.atk++; log('剣のかけらで武器を鍛えた。攻撃+1', 'good'); break;
    case 'shield': p.def++; log('盾のかけらで守りを固めた。防御+1', 'good'); break;
    case 'scroll': revealMap(); log('地図の巻物を読んだ。この階の構造がわかった。', 'good'); break;
  }
}

// ---------- 装備 ----------
function setEquip(slot, id, mod = { plus: 0, cursed: false }) {
  const p = S.p, old = p.eq[slot], oldMod = eqMod(slot);
  const hpOf = (i, m) => (i ? (EQUIPS[i].hp || 0) + (slot === 'charm' ? m.plus * PLUS_HP : 0) : 0);
  const oh = hpOf(old, oldMod);
  if (oh) { p.maxHp -= oh; p.hp = Math.max(1, Math.min(p.hp, p.maxHp)); }
  if (!p.eqm) p.eqm = emptyMods();
  p.eq[slot] = id;
  p.eqm[slot] = { plus: mod.plus || 0, cursed: !!mod.cursed, seals: (mod.seals || []).slice() };
  const nh = hpOf(id, p.eqm[slot]);
  if (nh) { p.maxHp = Math.max(1, p.maxHp + nh); p.hp = Math.max(1, Math.min(p.maxHp, p.hp + nh)); }
  if (p.eq.weapon && p.eq.armor && p.eq.charm) unlock('equip3');
  return old ? { eq: old, plus: oldMod.plus, cursed: oldMod.cursed, seals: (oldMod.seals || []).slice(), known: true } : null;
}
function takeEquip(it) {
  const e = EQUIPS[it.eq];
  S.items.splice(S.items.indexOf(it), 1);
  META.equips = META.equips || {};
  META.equips[it.eq] = (META.equips[it.eq] || 0) + 1; saveMeta();
  const old = setEquip(e.slot, it.eq, it);
  if (old) { S.items.push({ kind: 'equip', ...old, x: it.x, y: it.y }); track('equip'); }
  const now = { eq: it.eq, plus: it.plus || 0, cursed: !!it.cursed, seals: it.seals || [], known: true };
  log(`${eqLabel(now)}を装備した。（${eqFullDesc(now)}）`, 'good');
  if (now.cursed) {
    log('ぞっとする冷たさ……呪われていた！ 外せない。', 'bad');
    sfx('hurt'); vibe(60); unlock('cursed');
  }
  if (now.plus >= 3) unlock('plus3');
}
function offerEquip(it) {
  const e = EQUIPS[it.eq];
  if (!S.p.eq[e.slot]) { takeEquip(it); return; }
  S.offerEquip = it;
}
// 見つけた装備 it を、同じ種類のいまの装備に合成する（見つけた装備はなくなる）
function synthResult(cur, it) {
  const seals = (cur.seals || []).slice();
  // 受け継ぐのは見つけた装備そのものの力だけ（見つけた装備についていた印は消える）
  if (it.eq !== cur.eq && hasSeal(it.eq) && !seals.includes(it.eq) && seals.length < SEAL_MAX) seals.push(it.eq);
  // 同じ名前どうしなら+1。呪われた装備を混ぜると呪いとマイナスの強化値を受け継ぐ
  let plus = cur.plus + (it.eq === cur.eq ? 1 : 0) + Math.min(0, it.plus || 0);
  plus = Math.max(-3, Math.min(Math.max(SYNTH_PLUS_MAX, cur.plus), plus));
  return { eq: cur.eq, plus, cursed: !!(cur.cursed || it.cursed), seals, known: true };
}
function synthEquip(it) {
  const e = EQUIPS[it.eq], cur = curEquip(e.slot);
  if (!cur || !S.items.includes(it)) return false;
  const res = synthResult(cur, it);
  S.items.splice(S.items.indexOf(it), 1);
  META.equips = META.equips || {};
  META.equips[it.eq] = (META.equips[it.eq] || 0) + 1; saveMeta();
  setEquip(e.slot, cur.eq, res);
  const gained = res.seals.filter(id => !(cur.seals || []).includes(id));
  log(`${eqLabel({ ...it, known: true })}を合成した。→ ${eqLabel(res)}${gained.length ? `（印${gained.map(id => EQUIPS[id].ch).join('')}を受け継いだ）` : ''}`, 'good');
  sfx('level'); unlock('synth'); track('synth');
  if (it.cursed) { log('混ぜた装備は呪われていた！ 呪いまで受け継いでしまった。', 'bad'); vibe(60); unlock('cursed'); }
  if (res.seals.length >= SEAL_MAX) unlock('seal3');
  if (res.plus >= 3) unlock('plus3');
  return true;
}
function curEquip(slot) {
  const id = S.p.eq[slot];
  return id ? { eq: id, ...eqMod(slot), known: true } : null;
}
function showEquipOffer() {
  const it = S && S.offerEquip;
  if (!it || S.over || busy) return;
  if (!S.items.includes(it)) { S.offerEquip = null; return; }
  const e = EQUIPS[it.eq], cur = curEquip(e.slot);
  const stuck = cur.cursed;
  const body = `<p>${SLOT_NAME[e.slot]}を見つけた。</p>
<p><b>新しい：${eqLabel(it)}</b><br>${eqFullDesc(it)}</p>
<p>いまの：${eqLabel(cur)}<br>${eqFullDesc(cur)}</p>
<p><small>${stuck ? '<span style="color:#ff8a7a">いまの装備は呪われていて外せない。解呪の巻物か商人の解呪で外せるようになる。</span>' : '持ち替えると、いまの装備はこの場所に置いていく。'}</small></p>
<p><small>🔗 合成すると、新しい装備はなくなり、いまの装備が${hasSeal(it.eq) && it.eq !== cur.eq ? `印${e.ch}（${sealDesc(it.eq)}）を受け継ぐ` : '印は増えない'}${it.eq === cur.eq ? '。同じ名前なので強化値+1' : ''}。新しい装備が呪われていたら呪いも受け継ぐ。</small></p>`;
  showOverlay('装備品', body, [
    ['持ち替える', () => { S.offerEquip = null; takeEquip(it); save(); updateHud(); }, true, stuck],
    ['🔗 合成する', () => { S.offerEquip = null; synthEquip(it); save(); updateHud(); }],
    ['置いていく', () => { S.offerEquip = null; save(); }, stuck],
  ]);
}

function showClearChoice() {
  if (!S || S.over) return;
  if (busy) { setTimeout(showClearChoice, 400); return; }
  showOverlay('踏破！', `<p>深淵の目を倒し、迷宮を踏破した！</p>
<p>ここで<b>帰還</b>すれば冒険は成功として終わる。</p>
<p>現れた階段から<b>深層へ進む</b>こともできる。敵は深く潜るほど強くなり続け、5階ごとに番人、10階ごとに深淵の目が待つ。倒れても「踏破」の記録と、到達した階に応じた灯りの欠片は残る。</p>
<p><small>あとからメニューの「帰還する」でも終えられる。</small></p>`, [
    ['深層へ進む', () => {}, true],
    ['帰還する', returnHome],
  ]);
}
function returnHome() {
  if (!S || S.over) return;
  S.over = true; S.returned = true;
  log('迷宮から帰還した。', 'good');
  afterTurn();
  setTimeout(showEnd, 300);
}

// 罠探し: 照らしている2.5マス以内の罠は、1ターンごとに確率で見つかる。待つ（調べる）と見つけやすい
const TRAP_FIND = 0.15, TRAP_FIND_WAIT = 0.6, TRAP_FIND_THIEF = 0.15;
function searchTraps(waited) {
  const p = S.p;
  const chance = (waited ? TRAP_FIND_WAIT : TRAP_FIND) + (CLASSES[S.cls] && baseCls() === 'thief' ? TRAP_FIND_THIEF : 0);
  for (const t of S.traps || []) {
    if (t.found || !(vis[idx(t.x, t.y)] > 0) || Math.hypot(t.x - p.x, t.y - p.y) > 2.5) continue;
    if (rnd() < chance) { t.found = true; log(`${TRAPS[t.kind].ch} ${TRAPS[t.kind].name}を見つけた。（見つけた罠は踏んでも作動しない）`, 'warn'); }
  }
}
function endTurn(waited = false) {
  const p = S.p;
  S.turns++;
  if (p.cd) for (const k in p.cd) if (p.cd[k] > 0) p.cd[k]--;
  // 闇の中では MP も回復しない。魔力循環は2倍の速さ
  if (p.oil > 0 && p.mp < p.maxMp && (S.turns % MP_REGEN === 0 || (hasSkill('flow') && S.turns % MP_REGEN === Math.ceil(MP_REGEN / 2)))) p.mp++;
  if (p.oil > 0) {
    if (!(hasSkill('thrift') || eqStat('oilSave')) || S.turns % 2 === 0) p.oil--;
    if (p.oil === 20) log('灯りが弱くなってきた……', 'warn');
    if (p.oil === 0) log('灯りが消えた！ 闇が体を蝕む。', 'bad');
    p.darkT = 0;
  } else {
    // 闇は長くいるほど深まる（DARK_RAMP ターンごとに1ダメージずつ増える）
    p.darkT = (p.darkT || 0) + 1;
    if (S.turns % DARK_EVERY === 0) hurtPlayer(darkDmg(p.darkT), '闇');
  }
  if (p.poison > 0 && cls().noPoison) { p.poison = 0; log('祈りの力で毒が消えた。', 'good'); }
  if (p.poison > 0) { p.poison--; hurtPlayer(1, '毒'); }
  if (p.guard > 0 && !--p.guard) log('構えを解いた。');
  if (p.rage > 0 && !--p.rage) log('雄叫びの勢いが収まった。');
  for (const k of ['para', 'conf', 'sleep']) if (p[k] > 0) { p[k]--; if (!p[k]) log({ para: 'しびれが取れた。', conf: '頭がはっきりした。', sleep: '目が覚めた。' }[k]); }
  if (S.over) return afterTurn();

  if (tile(p.x, p.y) === STAIRS || S.fall) {
    if (S.fall) log('落とし穴から下の階へ落ちた！', 'bad');
    else if (p.oil === 0) unlock('dark');
    newFloor(S.depth + 1);
    return afterTurn();
  }
  computeFov();
  searchTraps(waited);
  if (!isBossFloor(S.depth) && S.turns % (S.rule === 'swarm' ? 10 : 20) === 0) spawnWanderer();
  enemiesAct();
  if (!S.over) petAct();
  computeFov();
  afterTurn();
}

function afterTurn() {
  if (S.p.hp <= 0 && !S.endShown) { S.p.hp = 0; S.over = true; S.endShown = true; setTimeout(showEnd, 600); }
  if (S.over) finishRun();
  save();
  updateHud();
  if (!S.over && S.offerEquip && !busy) { busy = true; setTimeout(() => { busy = false; showEquipOffer(); }, 200); }
  else if (!S.over && S.picks > 0 && !busy) setTimeout(showSkillPick, 250);
  else if (!S.over && canPromote() && !S.promoAsked && !busy) { S.promoAsked = true; save(); setTimeout(showPromote, 250); }
}

// 灯油0の闇のダメージの間隔（灯油0では待っても回復しないので、急いで灯油か階段を探すことになる）
const DARK_EVERY = 2, DARK_RAMP = 60;
const darkDmg = t => 1 + Math.floor((t || 0) / DARK_RAMP);
// 時間がたつと、見えない場所に敵が湧く
function spawnWanderer() {
  const kinds = kindsFor(S.depth);
  const sr = S.secret && !S.secret.opened ? S.secret.room : null;
  for (let t = 0; t < 40; t++) {
    const x = ri(1, W - 2), y = ri(1, H - 2);
    if (S.map[idx(x, y)] !== FLOOR || visible(x, y) || blockedAt(x, y)) continue;
    if (sr && x >= sr.x && x < sr.x + sr.w && y >= sr.y && y < sr.y + sr.h) continue;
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
  if (p.mp < sk.mp) { log(`MPが足りない。（${sk.name}はMP${sk.mp}、いまMP${p.mp}）`); updateHud(); return; }
  if (incapacitated()) return;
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
        stepOn(nx, ny);
        if (tile(nx, ny) === STAIRS || S.fall || S.offerEquip) break;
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
      p.hp += h; p.poison = 0; p.conf = 0;
      popup(p.x, p.y, `+${h}`, '#8fe388'); log(`癒しの灯でHPが${h}回復した。`, 'good');
      break;
    }
    case 'beacon': {
      S.beacons = S.beacons || [];
      if (S.beacons.some(b => b.x === p.x && b.y === p.y)) { log('ここにはもう灯火がある。'); ok = false; break; }
      S.beacons.push({ x: p.x, y: p.y });
      if (S.beacons.length > 3) S.beacons.shift();
      log('灯火をともした。あたりが明るくなる。', 'good');
      break;
    }
    case 'guard':
      p.guard = 3; popup(p.x, p.y, '🛡️', '#9ad'); log('構えた！ 3ターンのあいだ受けるダメージが半分になる。', 'good');
      break;
    case 'meteor': case 'snipe': {
      const vis = S.enemies.filter(e => visible(e.x, e.y));
      if (!vis.length) { log('狙える敵が見えない。'); ok = false; break; }
      if (id === 'meteor') {
        log(`流星！ ${vis.length}体に降りそそいだ。`);
        for (const e of vis) if (S.enemies.includes(e)) { explosion = { x: e.x, y: e.y, t: 0.2 }; playerHit(e, 1.5, false); }
      } else {
        const t = vis.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
        shotFx(p.x, p.y, t.x, t.y, '➶'); log(`狙撃！ ${MONSTERS[t.kind].name}を射抜いた。`);
        playerHit(t, 2.5 * rangedMul(), true);
      }
      break;
    }
    case 'prayer':
      { const h = Math.min(p.maxHp - p.hp, Math.ceil(p.maxHp * 0.4));
        p.hp += h; p.poison = 0; p.para = 0; p.conf = 0;
        popup(p.x, p.y, `+${h}`, '#8fe388'); log(`祈りを捧げた。HPが${h}回復した。`, 'good'); }
      break;
    case 'smite': case 'assassin': {
      const t = near(1).filter(e => Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1)[0] || near(1)[0];
      if (!t) { log('隣に敵がいない。'); ok = false; break; }
      const big = MONSTERS[t.kind].boss || MONSTERS[t.kind].mid;
      const m = id === 'smite' ? (big ? 3 : 2) : (big ? 2 : 4);
      log(id === 'smite' ? '破邪の一撃！' : '暗殺！');
      playerHit(t, m, false);
      break;
    }
    case 'issen': {
      const [dx, dy] = S.lastDir || [0, 1];
      const t = [];
      for (let i = 1; i <= 3; i++) { if (!walkable(p.x + dx * i, p.y + dy * i) && !enemyAt(p.x + dx * i, p.y + dy * i)) break; const e = enemyAt(p.x + dx * i, p.y + dy * i); if (e) t.push(e); }
      if (!t.length) { log('その方向に敵がいない。'); ok = false; break; }
      log(`一閃！ ${t.length}体を斬り抜けた。`);
      for (const e of t) if (S.enemies.includes(e)) playerHit(e, 2, true);
      break;
    }
    case 'tempest': {
      const t = near(3);
      if (!t.length) { log('近くに敵がいない。'); ok = false; break; }
      explosion = { x: p.x, y: p.y, t: 0 };
      log(`雷嵐！ ${t.length}体を打ちすえた。`);
      for (const e of t) if (S.enemies.includes(e)) { e.stun = Math.max(e.stun || 0, 1); playerHit(e, 1.5, false); }
      break;
    }
    case 'volley': {
      let t = nearestTarget(fireRange());
      if (!(p.arrows > 0)) { log('矢がない。'); ok = false; break; }
      if (!t) { log('狙える敵が見えない。'); ok = false; break; }
      log('連射！');
      for (let i = 0; i < 3 && t && p.arrows > 0; i++) {
        p.arrows--; shotFx(p.x, p.y, t.x, t.y, '➶'); playerHit(t, rangedMul(), true);
        if (!S.enemies.includes(t)) t = nearestTarget(fireRange());
      }
      break;
    }
    case 'warcry': {
      const t = near(2);
      for (const e of t) { e.stun = Math.max(e.stun || 0, 1); e.awake = true; popup(e.x, e.y, '💫', '#fff'); }
      p.rage = 4; popup(p.x, p.y, '📣', '#ffb35c');
      log(`雄叫び！${t.length ? ` ${t.length}体がすくんだ。` : ''} 4ターンのあいだ攻撃+2。`, 'good');
      break;
    }
    case 'smoke': {
      const t = near(2);
      if (!t.length) { log('近くに敵がいない。'); ok = false; break; }
      for (const e of t) { e.stun = Math.max(e.stun || 0, 3); popup(e.x, e.y, '🌫️', '#bbb'); }
      log(`煙玉！ ${t.length}体が煙にまかれて動けない。`);
      break;
    }
    case 'frost': case 'pin': {
      const t = id === 'pin' ? nearestTarget(fireRange()) : S.enemies.filter(e => visible(e.x, e.y)).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
      if (!t) { log('狙える敵が見えない。'); ok = false; break; }
      if (id === 'frost') { log(`氷の槍が${MONSTERS[t.kind].name}を貫いた！`); shotFx(p.x, p.y, t.x, t.y, '❄'); }
      else { log(`影縫い！ ${MONSTERS[t.kind].name}の影を縫いとめた。`); shotFx(p.x, p.y, t.x, t.y, '➶'); }
      t.stun = Math.max(t.stun || 0, id === 'frost' ? 2 : 3);
      playerHit(t, id === 'frost' ? 1.5 : rangedMul(), false);
      break;
    }
    case 'bless': {
      const t = near(2);
      const h = Math.min(p.maxHp - p.hp, Math.ceil(p.maxHp * 0.15));
      if (!t.length && !h) { log('近くに敵がいなくて、HPも減っていない。'); ok = false; break; }
      log(`清めの光！${t.length ? ` ${t.length}体を照らした。` : ''}`);
      for (const e of t) if (S.enemies.includes(e)) playerHit(e, MONSTERS[e.kind].boss || MONSTERS[e.kind].mid ? 2 : 1, false);
      p.hp += h; if (h) popup(p.x, p.y, `+${h}`, '#8fe388');
      break;
    }
    case 'cleave': {
      const t = near(1).filter(e => Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1)[0] || near(1)[0];
      if (!t) { log('隣に敵がいない。'); ok = false; break; }
      log('兜割り！'); playerHit(t, 3, true);
      break;
    }
    case 'bolt': {
      const t = S.enemies.filter(e => visible(e.x, e.y)).sort((a, b) => b.hp - a.hp)[0];
      if (!t) { log('狙える敵が見えない。'); ok = false; break; }
      explosion = { x: t.x, y: t.y, t: 0.2 };
      log(`雷撃が${MONSTERS[t.kind].name}を打った！`); playerHit(t, 2.5, false);
      break;
    }
    case 'pierce': {
      const [dx, dy] = S.lastDir || [0, 1];
      const t = [];
      for (let i = 1; i <= 6; i++) { const e = enemyAt(p.x + dx * i, p.y + dy * i); if (e) t.push(e); else if (!walkable(p.x + dx * i, p.y + dy * i)) break; }
      if (!t.length) { log('その方向に敵がいない。'); ok = false; break; }
      shotFx(p.x, p.y, t[t.length - 1].x, t[t.length - 1].y, '➶');
      log(`貫通矢！ ${t.length}体を射抜いた。`);
      for (const e of t) if (S.enemies.includes(e)) playerHit(e, 1.5 * rangedMul(), true);
      break;
    }
    case 'aegis':
      p.guard = Math.max(p.guard || 0, 5); popup(p.x, p.y, '🛐', '#9ad'); log('守護の祈り！ 5ターンのあいだ受けるダメージが半分になる。', 'good');
      break;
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
  track('skill'); track('skill:' + id);
  p.mp -= sk.mp;
  p.cd[id] = Math.max(1, sk.cd - (hasSkill('mana') ? 2 : 0)) + 1; // このターンの終わりに1減るので+1
  sfx('skill');
  if (S.over) { afterTurn(); return; }
  endTurn();
}

function learnSkill(id) {
  const p = S.p, sk = SKILLS[id];
  p.skills.push(id);
  if (id === 'iron') p.def += 2;
  if (id === 'might') p.atk += 2;
  if (id === 'tough') { p.maxHp += 10; p.hp += 10; }
  log(`技「${sk.name}」を覚えた！`, 'good');
  if (p.skills.length >= 5) unlock('skills5');
}

// 📕 秘伝書：自分の職業（上位ジョブなら元の職業）の秘伝の技を1つ覚える。全部覚えていたらMPが全回復する
function readBook() {
  const p = S.p, left = bookLeft();
  track('book');
  if (!left.length) { p.mp = p.maxMp; log('秘伝書を読んだが、もう知っている技ばかりだ。気持ちが澄んでMPが全回復した。', 'good'); return; }
  const id = pick(left);
  log('📕 秘伝書を拾った！');
  learnSkill(id);
}

function skillChoices() {
  const left = Object.keys(SKILLS).filter(k => !S.p.skills.includes(k) && !SKILLS[k].adv && !SKILLS[k].book && (SKILLS[k].job || SKILLS[k].sig || baseCls()) === baseCls());
  const out = [];
  while (out.length < 3 && left.length) out.push(left.splice(Math.floor(Math.random() * left.length), 1)[0]);
  return out;
}

// 古い版のセーブで、レベルアップで得た「技を選ぶ権利」（S.picks）が残っているときだけ使う
function showSkillPick() {
  if (!S || S.over || busy || !(S.picks > 0)) return;
  if (!S.pickOffer || !S.pickOffer.length) { S.pickOffer = skillChoices(); save(); }
  const offer = S.pickOffer;
  if (!offer.length) { S.picks = 0; return; }
  const body = '<p class="center">新しい技をひとつ選ぼう。</p>' + offer.map(k => {
    const sk = SKILLS[k];
    return `<p><b>${sk.ch} ${sk.name}</b>（${skType(sk)}）<br>${sk.desc}</p>`;
  }).join('');
  showOverlay('技を覚える', body, offer.map(k => [`${SKILLS[k].ch} ${SKILLS[k].name}`, () => {
    learnSkill(k); S.picks--; S.pickOffer = null; save(); updateHud();
    if (S.picks > 0) setTimeout(showSkillPick, 150);
    else if (S.offerEquip) setTimeout(showEquipOffer, 150);
    else if (canPromote() && !S.promoAsked) { S.promoAsked = true; save(); setTimeout(showPromote, 150); }
  }, false]));
}

// ---------- 上位ジョブ（転職） ----------
function canPromote() {
  return !!(S && CLASSES[S.cls] && !CLASSES[S.cls].adv && ADV_OF[S.cls] && S.p.lv >= PROMO_LV);
}
function showPromote() {
  if (!canPromote() || S.over || busy) return;
  const c = CLASSES[ADV_OF[S.cls]], sk = SKILLS[c.skill];
  showOverlay('転職', `<p class="center">Lv${PROMO_LV}に達し、上位ジョブに転職できるようになった。</p>
<p><b>${cls().ch} ${cls().name} → ${c.ch} ${c.name}</b><br>${c.desc}</p>
<p><b>${sk.ch} ${sk.name}</b>（${skType(sk)}）<br>${sk.desc}</p>
<p><small>覚えた技や${cls().name}専用の技はそのまま使える。あとでメニューから転職することもできる。</small></p>`, [
    [`${c.ch} ${c.name}に転職する`, () => { promote(); save(); updateHud(); }, true],
    ['あとで', () => {}],
  ]);
}
function promote() {
  if (!canPromote()) return false;
  const p = S.p, key = ADV_OF[S.cls], c = CLASSES[key];
  S.cls = key;
  p.maxHp += c.promo.hp; p.hp += c.promo.hp; p.atk += c.promo.atk; p.def += c.promo.def;
  if (!p.skills.includes(c.skill)) learnSkill(c.skill);
  log(`${c.ch} ${c.name}に転職した！`, 'good'); popup(p.x, p.y, c.name, '#ffd76e'); sfx('level'); vibe([30, 40, 30]);
  unlock('promote'); track('promote');
  return true;
}

function hurtPlayer(d, src) {
  const p = S.p;
  if (p.guard > 0) d = Math.max(1, Math.ceil(d / 2));
  p.hp -= d;
  if (p.hp <= 0 && hasSkill('revive') && !p.revived) {
    p.revived = true; p.hp = Math.ceil(p.maxHp / 2);
    log('復活の加護！ 光に包まれて立ち上がった。', 'good'); popup(p.x, p.y, '🕊️', '#fff'); sfx('level');
  } else if (p.hp <= 0 && p.ward > 0) {
    p.ward--; p.hp = Math.max(1, Math.ceil(p.maxHp * 0.3));
    log('守りの護符が砕け、踏みとどまった！', 'good'); popup(p.x, p.y, '🧿', '#9cf'); sfx('level');
  }
  popup(p.x, p.y, `-${d}`, '#ff6b6b'); flash(p); sfx('hurt'); vibe(35);
  if (p.sleep > 0 && p.hp > 0) { p.sleep = 0; log('痛みで目が覚めた！'); }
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
    if (!e.awake && (S.rule === 'calm' ? md <= 1 : (visible(e.x, e.y) || md <= 2) && (rnd() < 0.75 || md <= r))) e.awake = true;
    if (!e.awake) { if (rnd() < 0.3) wander(e); continue; }
    if (e.stun > 0) { e.stun--; continue; }
    if (m.slow && S.turns % 2 === 0) continue;
    if (m.boss) {
      e.cool = (e.cool || 0) + 1;
      if (e.cool >= 5 && S.enemies.filter(x => x.awake).length < 10) {
        e.cool = 0;
        const spots = DIRS.map(([dx, dy]) => [e.x + dx, e.y + dy]).filter(([x, y]) => walkable(x, y) && !blockedAt(x, y) && !(x === p.x && y === p.y));
        if (spots.length) {
          const [sx, sy] = pick(spots);
          const minion = makeMonster(pick(S.depth > 10 ? ['ghost', 'skel', 'shade'] : ['bat', 'ghost', 'skel']), sx, sy, S.depth);
          minion.awake = true; S.enemies.push(minion);
          log(`${m.name}が闇から眷属を呼び出した！`, 'warn');
          continue;
        }
      }
    }
    if (md === 1) { enemyAttack(e); continue; }
    if (S.pet && Math.abs(e.x - S.pet.x) + Math.abs(e.y - S.pet.y) === 1 && rnd() < 0.6) { hurtPet(e); continue; }
    if (m.ranged && md <= m.ranged && visible(e.x, e.y) && los(e.x, e.y, p.x, p.y) && rnd() < 0.6) { enemyAttack(e, true); continue; }
    if (m.erratic && rnd() < 0.4) { wander(e); continue; }
    let best = null, bd = 1e9;
    for (const [dx, dy] of DIRS) {
      const nx = e.x + dx, ny = e.y + dy;
      if (!inB(nx, ny) || blockedAt(nx, ny) || (nx === p.x && ny === p.y)) continue;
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
  if (walkable(nx, ny) && !blockedAt(nx, ny) && !(nx === S.p.x && ny === S.p.y)) { e.x = nx; e.y = ny; }
}

let shots = []; // 飛んでいく矢・投げ星・火の玉の演出
function shotFx(x0, y0, x1, y1, ch) { shots.push({ x0, y0, x1, y1, ch, t: 0 }); }

// 遠距離攻撃: 弓（矢を1本消費）か投げ星（1つ消費）。見えている一番近い敵を狙う
function nearestTarget(range) {
  const p = S.p;
  return S.enemies
    .filter(e => visible(e.x, e.y) && Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) <= range && los(p.x, p.y, e.x, e.y))
    .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
}
const fireRange = () => 6 + (hasSkill('eagle') ? 2 : 0) + (cls().rangeBonus || 0);
// 弓を装備していて矢が残っていれば矢を射る（矢がなければ投げ星を投げる）
const canShoot = () => eqStat('ranged') > 0 && S.p.arrows > 0;
const rangedMul = () => (cls().rangedMul || 1) * (hasSkill('eagle') ? 1.3 : 1);
function fire() {
  if (!S || S.over || busy) return;
  const p = S.p, bow = canShoot();
  if (!bow && !(p.stars > 0)) return;
  const t = nearestTarget(fireRange());
  if (!t) { log('狙える敵が見えない。'); return; }
  if (incapacitated()) return;
  track('fire'); shotFx(p.x, p.y, t.x, t.y, bow ? '➶' : '⭐'); sfx('shoot');
  if (bow) { p.arrows--; log(`${MONSTERS[t.kind].name}に矢を放った。（残り${p.arrows}本）`); playerHit(t, rangedMul(), true); }
  else { p.stars--; log(`${MONSTERS[t.kind].name}に投げ星を投げた。`); playerHit(t, 1.6 * rangedMul(), true); }
  if (S.over) { afterTurn(); return; }
  endTurn();
}

function enemyAttack(e, ranged) {
  const m = MONSTERS[e.kind], p = S.p, name = monName(e);
  if (ranged) { shotFx(e.x, e.y, p.x, p.y, m.poison ? '🟢' : '🔥'); sfx('shoot'); }
  if (rnd() < (cls().dodge || 0.1) + eqStat('dodge') + (hasSkill('nimble') ? 0.1 : 0)) { log(`${name}の攻撃をかわした。`); popup(p.x, p.y, 'miss', '#aaa'); sfx('miss'); return; }
  const d = dmgCalc(e.atk - (ranged ? 1 : 0), pDef());
  if (!ranged) bump(e, Math.sign(p.x - e.x), Math.sign(p.y - e.y));
  log(ranged ? `${name}が${m.poison ? '毒液' : '火の玉'}を吐いた！ ${d}のダメージ。` : `${name}の攻撃！ ${d}のダメージ。`, 'bad');
  hurtPlayer(d, name);
  if (m.poison && rnd() < 0.5) { p.poison = 4; log('毒を受けた！', 'bad'); }
  if (m.sleepHit && !p.sleep && rnd() < 0.3) { p.sleep = 3; log('鱗粉を浴びて眠ってしまった……', 'bad'); sfx('status'); }
  if (m.confHit && rnd() < 0.4) { p.conf = 4; log('胞子を吸って混乱した！', 'bad'); sfx('status'); }
  if (m.paraHit && rnd() < 0.3) { p.para = 2; log('電撃で体がしびれた！', 'bad'); sfx('status'); vibe([20, 20, 20]); }
  if (m.drain && p.oil > 0) { const o = Math.min(p.oil, m.drain); p.oil -= o; log(`${m.name}に灯油を${o}吸われた！`, 'bad'); }
}

function useOil() {
  if (!S || S.over || busy || !(S.p.oils > 0)) return;
  if (incapacitated()) return;
  const p = S.p;
  if (p.oil >= p.maxOil) { log('ランタンはもう満タンだ。'); return; }
  p.oils--; track('oil');
  const add = Math.min(60, p.maxOil - p.oil);
  p.oil += add;
  popup(p.x, p.y, `🪔+${add}`, '#ffd36e');
  log(`灯油を注ぎ足した。灯りが強くなる。（+${add}）`, 'good');
  endTurn();
}

function usePotion() {
  if (!S || S.over || busy || S.p.potions <= 0) return;
  if (incapacitated()) return;
  const p = S.p;
  p.potions--; S.usedPotion = true; track('potion');
  if (S.quest && S.quest.type === 'nopotion') failQuest('回復薬を使った');
  const h = Math.min(p.maxHp - p.hp, 12 + Math.floor(p.maxHp * 0.3));
  p.hp += h; p.poison = 0; p.para = 0; p.conf = 0;
  popup(p.x, p.y, `+${h}`, '#8fe388');
  log(`回復薬を飲んだ。HPが${h}回復した。`, 'good');
  endTurn();
}

// ---------- 持ち物袋（未鑑定の薬・巻物） ----------
function showBag() {
  if (!S || S.over || busy) return;
  const bag = S.p.bag;
  const body = bag.length
    ? `<p>使いたいものを選ぶ。名前に色や文字が書いてあるものは<b>未鑑定</b>で、使うか鑑定するまで正体がわからない。</p><p class="center">${bag.length}/${BAG_MAX}</p>`
    : '<p class="center">持ち物袋は空っぽだ。</p>';
  const btns = bag.map((it, i) => [`${ITEMS[it.kind].ch} ${bagName(it)}${isKnown(it) ? '' : '（未鑑定）'}`, () => showBagItem(i)]);
  btns.push(['とじる', () => {}, true]);
  showOverlay('🎒 持ち物袋', body, btns);
}
function showBagItem(i) {
  if (!S || S.over) return;
  const it = S.p.bag[i]; if (!it) return;
  const d = BAG_DEFS[it.kind][it.t], verb = it.kind === 'mpotion' ? '飲む' : '読む';
  const body = isKnown(it)
    ? `<p><b>${d.name}</b><br>${d.desc}</p>`
    : `<p><b>${bagName(it)}</b><br>${verb}まで効果はわからない。悪い効果のものもある。</p><p><small>同じ見た目のものは同じ正体。一度使えば、この冒険のあいだは名前がわかる。</small></p>`;
  showOverlay(`${ITEMS[it.kind].ch} ${bagName(it)}`, body, [
    [`${verb}（1ターン）`, () => useBagItem(i), true],
    ['捨てる', () => { S.p.bag.splice(i, 1); log(`${bagName(it)}を捨てた。`); save(); updateHud(); }],
    ['もどる', showBag],
  ]);
}
function useBagItem(i) {
  if (!S || S.over || busy) return;
  const p = S.p, it = p.bag[i]; if (!it) return;
  if (incapacitated()) return;
  p.bag.splice(i, 1); track('bag'); track(`bag:${it.kind}:${it.t}`);
  const was = isKnown(it), look = bagName(it);
  identify(it.kind, it.t);
  const d = BAG_DEFS[it.kind][it.t];
  log(was ? `${d.name}を${it.kind === 'mpotion' ? '飲んだ' : '読んだ'}。` : `${look}は${d.name}だった！`, d.bad ? 'bad' : 'good');
  if (applyBag(it)) return; // 選択画面を出すものは、選んだあとにターンが進む
  endTurn();
}
// true を返すと endTurn はあとで呼ぶ
function applyBag(it) {
  const p = S.p;
  switch (it.kind + ':' + it.t) {
    case 'mpotion:heal':
      p.maxHp += 2; p.hp = p.maxHp; p.poison = 0;
      popup(p.x, p.y, 'HP全快', '#8fe388'); sfx('level'); break;
    case 'mpotion:might': p.atk++; popup(p.x, p.y, '攻+1', '#ffb347'); log('力がみなぎる。攻撃+1', 'good'); break;
    case 'mpotion:light': {
      const add = Math.min(80, p.maxOil - p.oil); p.oil += add;
      popup(p.x, p.y, `🪔+${add}`, '#ffd36e'); break;
    }
    case 'mpotion:poison': p.poison = Math.max(p.poison || 0, 8); popup(p.x, p.y, '☠', '#b98aff'); sfx('hurt'); break;
    case 'mpotion:sleep': p.sleep = Math.max(p.sleep || 0, 4); popup(p.x, p.y, '💤', '#9ad'); break;
    case 'mpotion:confuse': p.conf = Math.max(p.conf || 0, 6); popup(p.x, p.y, '💫', '#fff'); break;
    case 'mscroll:enhance': {
      const slots = ['weapon', 'armor', 'charm'].filter(sl => p.eq[sl]);
      if (!slots.length) { log('強化できる装備がない。巻物は灰になった。'); break; }
      showOverlay('強化の巻物', '<p>強化する装備を選ぶ（最大+3）。</p>', slots.map(sl => {
        const c = curEquip(sl);
        return [`${SLOT_NAME[sl]}：${eqLabel(c)}`, () => { enhanceSlot(sl); afterChoice(); }, false, c.plus >= 3];
      }).concat([['やめる（巻物は失われる）', afterChoice]]));
      return true;
    }
    case 'mscroll:uncurse': {
      const n = uncurseAll();
      log(n ? '装備の呪いが解けた！' : '呪われた装備はなかった。', n ? 'good' : ''); break;
    }
    case 'mscroll:identify': {
      const u = p.bag.find(b => !isKnown(b));
      if (!u) { log('鑑定するものがなかった。'); break; }
      const look = bagName(u); identify(u.kind, u.t);
      log(`${look}は${bagName(u)}だとわかった。`, 'good'); break;
    }
    case 'mscroll:teleport': {
      const spots = [];
      for (let i = 0; i < W * H; i++) { const x = i % W, y = (i / W) | 0; if (S.map[i] === FLOOR && !blockedAt(x, y) && !npcAt(x, y)) spots.push([x, y]); }
      const s = pick(spots);
      if (s) { p.x = s[0]; p.y = s[1]; p.vx = s[0]; p.vy = s[1]; computeFov(); log('体がふっと消え、別の場所に現れた。'); }
      break;
    }
    case 'mscroll:slumber': {
      const t = S.enemies.filter(e => visible(e.x, e.y) && !MONSTERS[e.kind].boss);
      for (const e of t) { e.stun = Math.max(e.stun || 0, 6); popup(e.x, e.y, '💤', '#9ad'); }
      log(t.length ? `見えている敵${t.length}体が眠った。` : '眠らせる敵がいなかった。'); break;
    }
    case 'mscroll:summon': spawnNear(3); sfx('hurt'); break;
  }
  return false;
}
function afterChoice() { save(); endTurn(); }
function enhanceSlot(sl) {
  const p = S.p, m = p.eqm[sl];
  if (!p.eq[sl] || m.plus >= 3) return false;
  m.plus++;
  if (sl === 'charm') { p.maxHp += PLUS_HP; p.hp += PLUS_HP; }
  log(`${eqLabel(curEquip(sl))}に強化した！（${plusDesc(sl, 1)}）`, 'good'); sfx('level');
  if (m.plus >= 3) unlock('plus3');
  return true;
}
function uncurseAll() {
  const p = S.p; let n = 0;
  for (const sl of ['weapon', 'armor', 'charm']) {
    const m = p.eqm[sl];
    if (!p.eq[sl] || !m.cursed) continue;
    n++; m.cursed = false;
    if (m.plus < 0) {
      if (sl === 'charm') { p.maxHp -= m.plus * PLUS_HP; }
      m.plus = 0;
    }
  }
  return n;
}

function useBomb() {
  if (!S || S.over || busy || S.p.bombs <= 0) return;
  if (incapacitated()) return;
  const p = S.p;
  p.bombs--; track('bomb');
  explosion = { x: p.x, y: p.y, t: 0 }; sfx('boom'); vibe(90);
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
  track('wait');
  if (S.p.hp < S.p.maxHp && S.p.oil > 0 && S.turns % 2 === 0) S.p.hp++;
  endTurn(true);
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
  const ents = [S.p, ...S.enemies, ...(S.pet ? [S.pet] : [])];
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
      if (S.rule === 'ice') { ctx.fillStyle = 'rgba(170,220,255,0.35)'; ctx.fillRect(sx, sy, ts + 1, ts + 1); }
      if (S.swamp && S.swamp.includes(i)) { ctx.fillStyle = '#2f6b2a'; ctx.fillRect(sx + 1, sy + 1, ts - 1, ts - 1); ctx.fillStyle = '#5aa64a'; ctx.fillRect(sx + ts * 0.25, sy + ts * 0.35, ts * 0.2, ts * 0.12); }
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

  for (const b of S.beacons || []) {
    const bx = (b.x + 0.5 - camX) * ts, by = (b.y + 0.5 - camY) * ts;
    const g = ctx.createRadialGradient(bx, by, 2, bx, by, ts * 1.4);
    g.addColorStop(0, `rgba(255,180,90,${0.3 * flick})`); g.addColorStop(1, 'rgba(255,180,90,0)');
    ctx.fillStyle = g; ctx.fillRect(bx - ts * 1.4, by - ts * 1.4, ts * 2.8, ts * 2.8);
    drawEmoji('🏮', bx, by, ts * 0.55);
  }
  for (const t of S.traps || []) {
    if (!t.found || !S.seen[idx(t.x, t.y)]) continue;
    ctx.globalAlpha = visible(t.x, t.y) ? 0.9 : 0.45;
    drawEmoji(TRAPS[t.kind].ch, (t.x + 0.5 - camX) * ts, (t.y + 0.5 - camY) * ts, ts * 0.5);
    ctx.globalAlpha = 1;
  }
  if (S.secret && S.secret.found && !S.secret.opened) {
    const [dx, dy] = S.secret.door, sx = (dx - camX) * ts, sy = (dy - camY) * ts;
    ctx.strokeStyle = '#ffd36e'; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(sx + ts * 0.5, sy + ts * 0.1); ctx.lineTo(sx + ts * 0.4, sy + ts * 0.4); ctx.lineTo(sx + ts * 0.6, sy + ts * 0.6); ctx.lineTo(sx + ts * 0.45, sy + ts * 0.9);
    ctx.stroke();
  }
  for (const it of S.items) {
    if (!visible(it.x, it.y)) continue;
    const ch = it.kind === 'equip' ? EQUIPS[it.eq].ch : ITEMS[it.kind].ch;
    if (it.kind === 'equip') { ctx.fillStyle = 'rgba(140,200,255,0.25)'; ctx.beginPath(); ctx.arc((it.x + 0.5 - camX) * ts, (it.y + 0.5 - camY) * ts, ts * 0.42, 0, Math.PI * 2); ctx.fill(); }
    drawEmoji(ch, (it.x + 0.5 - camX) * ts, (it.y + 0.5 - camY) * ts, ts * 0.62);
  }
  for (const e of S.enemies) {
    if (!visible(e.x, e.y)) continue;
    const m = MONSTERS[e.kind];
    const sx = (e.vx + e.bx + 0.5 - camX) * ts, sy = (e.vy + e.by + 0.5 - camY) * ts;
    const f = flashes.get(e);
    ctx.globalAlpha = f && now - f < 150 ? 0.4 : 1;
    drawEmoji(m.ch, sx, sy, ts * (m.boss || m.mid || e.elite ? 0.95 : 0.74));
    ctx.globalAlpha = 1;
    if (e.elite) drawEmoji('👑', sx + ts * 0.3, sy - ts * 0.3, ts * 0.32);
    if (e.hp < e.maxHp) {
      ctx.fillStyle = '#000a'; ctx.fillRect(sx - ts * 0.4, sy - ts * 0.52, ts * 0.8, 4);
      ctx.fillStyle = '#e05050'; ctx.fillRect(sx - ts * 0.4, sy - ts * 0.52, ts * 0.8 * Math.max(0, e.hp / e.maxHp), 4);
    }
  }
  for (const n of S.npcs || []) {
    if (!visible(n.x, n.y)) continue;
    drawEmoji(NPCS[n.kind].ch, (n.x + 0.5 - camX) * ts, (n.y + 0.5 - camY) * ts, ts * 0.72);
  }
  if (S.pet && visible(S.pet.x, S.pet.y)) {
    const pt = S.pet, sx = (pt.vx + (pt.bx || 0) + 0.5 - camX) * ts, sy = (pt.vy + (pt.by || 0) + 0.5 - camY) * ts;
    const f = flashes.get(pt);
    ctx.globalAlpha = f && now - f < 150 ? 0.4 : 1;
    drawEmoji(pt.ch, sx, sy, ts * 0.7);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000a'; ctx.fillRect(sx - ts * 0.4, sy - ts * 0.52, ts * 0.8, 4);
    ctx.fillStyle = '#5fd35f'; ctx.fillRect(sx - ts * 0.4, sy - ts * 0.52, ts * 0.8 * Math.max(0, pt.hp / pt.maxHp), 4);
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
  shots = shots.filter(sh => (sh.t += dt) < 0.22);
  for (const sh of shots) {
    const k = sh.t / 0.22;
    const x = sh.x0 + (sh.x1 - sh.x0) * k, y = sh.y0 + (sh.y1 - sh.y0) * k;
    drawEmoji(sh.ch, (x + 0.5 - camX) * ts, (y + 0.5 - camY) * ts, ts * 0.45);
  }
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
  $('floor').textContent = `B${S.depth}F${S.rule ? ' ' + RULES[S.rule].ch : ''}${S.quest ? ' 📜' : ''}${S.mode === 'daily' ? ' 📅' : ''}${S.won ? ' 🏆' : ''}`;
  $('lv').textContent = `${cls().ch}Lv${p.lv}`;
  $('gold').textContent = `💰${p.gold || 0}${p.keys ? ` 🔑${p.keys}` : ''}${S.pet ? ` ${S.pet.ch}${S.pet.hp}` : ''}`;
  $('stats').textContent = `攻${pAtk()} 防${pDef()}${p.poison ? ' ☠毒' : ''}${p.para ? ' ⚡麻痺' : ''}${p.conf ? ' 💫混乱' : ''}${p.sleep ? ' 💤睡眠' : ''}`;
  $('hpFill').style.width = `${(p.hp / p.maxHp) * 100}%`;
  $('hpText').textContent = `${p.hp}/${p.maxHp}`;
  $('oilFill').style.width = `${(p.oil / p.maxOil) * 100}%`;
  $('oilText').textContent = `${p.oil}`;
  $('mpFill').style.width = `${(p.mp / p.maxMp) * 100}%`;
  $('mpText').textContent = `${p.mp}/${p.maxMp}`;
  renderSkills();
  const bow = canShoot();
  $('fireBtn').innerHTML = bow ? `🏹 <b>${p.arrows}</b>` : `🎯 <b>${p.stars || 0}</b>`;
  $('fireBtn').disabled = !bow && !(p.stars > 0);
  $('potionN').textContent = p.potions; $('bombN').textContent = p.bombs; $('oilN').textContent = p.oils || 0;
  $('bagN').textContent = (p.bag || []).length; $('bagBtn').disabled = !(p.bag && p.bag.length);
  $('potionBtn').disabled = p.potions <= 0; $('bombBtn').disabled = p.bombs <= 0; $('oilBtn').disabled = !(p.oils > 0);
  const colors = { good: '#9be38f', bad: '#ff8a7a', warn: '#ffd36e' };
  $('log').innerHTML = S.logs.slice(-3).map(l => `<div style="color:${colors[l.cls] || ''}">${l.msg}</div>`).join('');
}

function renderSkills() {
  const box = $('skills');
  const act = (S.p.skills || []).filter(k => SKILLS[k].type === 'active');
  const key = act.map(k => k + ':' + (S.p.cd[k] || 0) + ':' + (S.p.mp >= SKILLS[k].mp)).join(',');
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.innerHTML = '';
  box.style.display = act.length ? '' : 'none';
  for (const k of act) {
    const sk = SKILLS[k], cd = S.p.cd[k] || 0;
    const b = document.createElement('button');
    b.innerHTML = `${sk.ch}<span>${cd > 0 ? cd : sk.name}</span><i class="mp">MP${sk.mp}</i>`;
    b.disabled = cd > 0 || S.p.mp < sk.mp;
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


function showSettings() {
  META.settings = Object.assign({ sound: true, vibe: true }, META.settings);
  const st = META.settings;
  showOverlay('設定', `<p>効果音：${st.sound ? 'オン' : 'オフ'}<br>振動：${st.vibe ? 'オン' : 'オフ'}</p><p><small>振動はAndroidなど対応している端末だけで動きます（iPhoneのブラウザは非対応）。</small></p>`, [
    [`効果音を${st.sound ? 'オフ' : 'オン'}にする`, () => { st.sound = !st.sound; saveMeta(); if (st.sound) { audio(); sfx('pick'); } showSettings(); }],
    [`振動を${st.vibe ? 'オフ' : 'オン'}にする`, () => { st.vibe = !st.vibe; saveMeta(); vibe(50); showSettings(); }],
    ['もどる', showTitle, true],
  ]);
}

function monTraits(m) {
  const t = [];
  if (m.erratic) t.push('ふらふら動く'); if (m.phase) t.push('壁をすり抜ける'); if (m.slow) t.push('2ターンに1回動く');
  if (m.poison) t.push('毒'); if (m.ranged) t.push(`${m.ranged}マス先から遠距離攻撃`);
  if (m.sleepHit) t.push('攻撃で眠らせる'); if (m.confHit) t.push('攻撃で混乱させる'); if (m.paraHit) t.push('攻撃で麻痺させる');
  if (m.drain) t.push('灯油を吸う'); if (m.boss) t.push('眷属を呼ぶ・10階ごと'); if (m.mid) t.push('5階ごとの番人');
  return t.join('・');
}

function showRules(back) {
  const skLi = s => `<li>${s.sig ? '【固有技】' : ''}${s.ch} <b>${s.name}</b>（${skType(s)}）：${s.desc}</li>`;
  const sk = t => Object.values(SKILLS).filter(s => s.type === t && !s.job && !s.adv && !s.sig && !s.book).map(s => `<li>${s.ch} <b>${s.name}</b>${s.cd ? `（MP${s.mp}・${s.cd}ターンごと）` : ''}：${s.desc}</li>`).join('');
  const eqs = slot => Object.values(EQUIPS).filter(e => e.slot === slot).map(e => `<li>${e.ch} ${e.name}：${equipDesc(Object.keys(EQUIPS).find(k => EQUIPS[k] === e))}（B${e.min}F〜）</li>`).join('');
  const body = `
<h3>目的</h3>
<p>ランタンの灯りを頼りに地下へ潜り、B${MAX_FLOOR}Fの「深淵の目」を倒すと<b>踏破</b>。踏破後は帰還して終えるか、さらに深層へ進むかを選べる。</p>
<h3>操作</h3>
<ul><li><b>スワイプ</b>：その方向へ移動。指を離さなければ歩き続ける（敵が見えたら止まる）</li>
<li><b>タップ</b>：自分から見てタップした方向へ1歩</li>
<li>敵のいる方向へ進むと<b>攻撃</b>。何をしても1ターン進み、そのあと敵が動く</li>
<li>⏳待つ：その場で1ターン休む（2ターンに1回HP+1。<b>灯油が0のときは回復しない</b>）。周りの罠も調べる（見つけやすくなる）</li>
<li>🎒持ち物袋：拾った薬や巻物を選んで使う</li>
<li>☰メニュー：地図・装備・覚えた技の確認、帰還、あきらめる</li></ul>
<h3>灯油と視界</h3>
<ul><li>灯油は1ターンごとに1減る。残りが多いほど遠くまで見える（100超:5.5マス／51〜100:4.5／21〜50:3.5／1〜20:2.5）</li>
<li>灯油が0になると視界は1.5マスになり、<b>${DARK_EVERY}ターンごとにHPが減る</b>。減る量は最初は1で、闇の中に${DARK_RAMP}ターンいるごとに1ずつ増える（闇が深まる）。灯油が1でも戻ると元に戻る。待っても回復しないので、急いで灯油か階段を探す</li>
<li>レベルが上がるごとに照らせる範囲が+0.25マス（最大+1.5）。夜目・梟の瞳・灯火の槍・魔術師でさらに広がる</li>
<li>一度通った場所とその周りは、灯りの外でも明るく残る</li></ul>
<h3>戦闘</h3>
<ul><li>ダメージ＝攻撃−相手の防御±1（最低1）</li>
<li>敵の攻撃は10%でかわせる（盗賊25%、影の外套+15%、盗賊の秘伝の技「身軽」+10%）</li>
<li>毒：毎ターン1ダメージ（回復薬・癒しの灯で治る）</li>
<li>敵は灯りの中に入るか近づくと目を覚まし、追いかけてくる。20ターンごとに見えない場所で1体湧く</li></ul>
<h3>レベルアップと技</h3>
<p>経験値がたまるとレベルアップ：最大HP+6、HP+12回復、攻撃+1（3レベルごとに防御+1）、灯油+40（最大量も増える）。技はレベルアップでは覚えない。</p>
<p><b>技の覚え方</b>（迷宮の出来事で覚える）</p>
<ul><li>🗿 <b>修行の石碑</b>：番人・ボスの階以外に${Math.round(STONE_RATE * 100)}%で1つある。ぶつかると、刻まれた3つの技（共通の技と自分の職業の固有技・専用技）から1つを選んで覚える。「立ち去る」を選べば後で選び直せる（候補は変わらない）。覚えられる技がもうなければMPが全回復する</li>
<li>📕 <b>秘伝書</b>：拾うと自分の職業の秘伝の技を1つ覚える</li>
<li>⭐ <b>転職</b>：Lv${PROMO_LV}で上位ジョブの技を覚える</li></ul>
<p>冒険は<b>技をひとつも覚えていない状態</b>で始まる。石碑が出るか、何が刻まれているかは運しだい。</p>
<p><b>使う技</b>（画面下のボタン）は<b>MP</b>を使い、使うとしばらく使えない（待ち時間）。ボタンの数字は待ち時間の残り、右下（MP3など）はいるMP。MPが足りないと使えない。</p>
<ul><li>最大MPは最初${MP_BASE}（魔術師+${CLASSES.mage.mp}・僧侶+${CLASSES.priest.mp}）、レベルアップごとに最大MP+${MP_LV}・MP+${MP_LV}</li>
<li>MPは${MP_REGEN}ターンごとに1回復する。<b>灯油が0のときは回復しない</b></li>
<li>灯りの泉を飲むとMPも全回復する</li></ul>
<p>使う技の一覧</p><ul>${sk('active')}</ul>
<p><b>常に効く技</b></p><ul>${sk('passive')}</ul>
<p>突進・一閃は最後に動いた方向へ進む。</p>
<h3>状態異常</h3>
<ul><li>☠ 毒：毎ターン1ダメージ</li>
<li>⚡ 麻痺：数ターン何もできない（ボタンを押してもターンが進むだけ）</li>
<li>💫 混乱：移動の半分が勝手な方向になる</li>
<li>💤 睡眠：数ターン何もできない。攻撃されると目が覚める</li>
<li>回復薬はすべて治す。癒しの灯は毒と混乱を治す。時間がたっても治る</li></ul>
<h3>遠距離攻撃</h3>
<ul><li>🎯ボタン：見えている一番近い敵（6マス以内・壁ごしは不可）を狙う</li>
<li>⭐ 投げ星：1回で1つ使う。攻撃力×1.6のダメージ（拾うと3つ）</li>
<li>🏹 狩人の弓を装備していて<b>矢</b>が残っていると、🎯が🏹になり矢を射る（攻撃力×1、1回に矢1本。ボタンの数字は残りの矢）。矢がなくなると投げ星を投げる</li>
<li>🪶 矢：狩人は${ARROW_START}本持って出発する。床の矢の束を拾うと${ARROW_PICK}本、商人で${ARROW_BUY}本ずつ買える。弓聖の技「連射」も矢を最大3本使う</li>
<li>🐸👺 のように離れた場所から撃ってくる敵もいる。灯りの外からは撃ってこない</li></ul>
<h3>敵</h3>
<ul>${Object.values(MONSTERS).map(m => `<li>${m.ch} ${m.name}：${monTraits(m) || '特徴なし'}${m.min ? `（B${m.min}F〜）` : ''}</li>`).join('')}</ul>
<h3>アイテム</h3>
<ul><li>🧪 回復薬：HPを12＋最大HPの30%回復、毒も治る</li>
<li>💣 爆弾：自分の周囲2マス（5×5）の敵全員に10＋階数×2のダメージ。自分は無傷</li>
<li>🪔 灯油：拾うと持ち物に入る。画面下の🪔ボタンで好きなときに使い、灯油+60（最大量まで。満タンのときは使えない）</li>
<li>📜 地図の巻物：その階の地図がわかる</li>
<li>🗡️ 剣のかけら：攻撃+1　🛡️ 盾のかけら：防御+1</li>
<li>⭐ 投げ星：🎯ボタンで投げる（上の「遠距離攻撃」参照）</li>
<li>🧴 謎の薬・📃 謎の巻物：🎒持ち物袋に入る（下の「持ち物袋と未鑑定アイテム」参照）</li>
<li>📕 秘伝書：拾うとすぐに、<b>自分の職業の秘伝の技</b>を1つ覚える（下の「ジョブ専用の技」参照）。全部覚えていたらMPが全回復する</li></ul>
<h3>持ち物袋と未鑑定アイテム</h3>
<ul><li>🧴薬と📃巻物は拾うと<b>🎒持ち物袋</b>に入る（最大${BAG_MAX}個）。画面下の🎒ボタンで開き、選んで使う（1ターン）か捨てる</li>
<li>最初は「赤い薬」「「ラヌ」の巻物」のように<b>見た目の名前</b>しかわからない。見た目と正体の組み合わせは<b>冒険ごとに変わる</b></li>
<li>一度使うと正体がわかり、その冒険のあいだは同じ見た目のものが本当の名前で表示される</li>
<li>📃鑑定の巻物や、商人の🔍鑑定（${SHOP_FEE.identify}G）でも正体がわかる</li>
<li>悪い効果のものもあるので、敵のいない安全な場所で試すのがおすすめ</li></ul>
<p><b>薬</b></p><ul>${Object.values(MPOTIONS).map(d => `<li>${d.bad ? '⚠️ ' : ''}${d.name}：${d.desc}</li>`).join('')}</ul>
<p><b>巻物</b></p><ul>${Object.values(MSCROLLS).map(d => `<li>${d.bad ? '⚠️ ' : ''}${d.name}：${d.desc}</li>`).join('')}</ul>
<h3>装備品</h3>
<p>武器・防具・装飾品を1つずつ装備できる（青く光るアイテム）。空きがあれば自動で装備し、すでに装備していれば持ち替えるか選べる。置いていった装備は床に残る。</p>
<p><b>武器</b></p><ul>${eqs('weapon')}</ul><p><b>防具</b></p><ul>${eqs('armor')}</ul><p><b>装飾品</b></p><ul>${eqs('charm')}</ul>
<h3>装備の強化と呪い</h3>
<ul><li>装備には<b>強化値</b>（+1〜+3）がつくことがある。武器は攻撃、防具は防御が強化値ぶん上がり、装飾品は強化値1につき最大HP+${PLUS_HP}</li>
<li>床・宝箱・祠で見つけた装備は「鋼の剣？」のように表示され、<b>強化値は装備するまでわからない</b>。深い階ほど+2・+3が出やすい</li>
<li>B2F以降の装備はまれに<b>呪われて</b>いる。呪われた装備は強化値がマイナス（-1か-2）で、<b>外せない</b>（同じ種類の装備に持ち替えられない）</li>
<li>呪いは📃解呪の巻物か、商人の🕯️解呪（${SHOP_FEE.uncurse}G）で解ける。解くとマイナスの強化値は0に戻り、外せるようになる</li>
<li>📃強化の巻物や商人の⚒️鍛冶（${SHOP_FEE.smith}G）で、装備中の1つを+1できる（最大+3）。呪われた装備も強化できるが、呪いは残る</li>
<li>商人が売る装備は強化値0で、呪われていない</li></ul>
<h3>装備の合成</h3>
<ul><li>装備中のものと同じ種類（武器・防具・装飾品）の装備を見つけたら、「持ち替える」「置いていく」のほかに<b>🔗 合成する</b>を選べる。見つけた装備はなくなり、いまの装備に力を受け継がせる</li>
<li>見つけた装備が特殊な力（${SEAL_KEYS.map(k => ({ light: '灯り', dodge: '回避', vamp: '吸収', crit: '会心' })[k]).join('・')}）を持っていれば、それが<b>印</b>としていまの装備につく。<b>印の効果は元の装備の半分</b>（例：鋼の剣［🧿］は灯り+0.5マス）。矢を射る力・灯油の節約は印にならない</li>
<li>印は1つの装備に<b>最大${SEAL_MAX}つ</b>、同じ印は重ならない。見つけた装備に印がついていても、その印は受け継がない（見つけた装備そのものの力だけ）</li>
<li>攻撃・防御・最大HPなどの基本の数値は受け継がない。<b>同じ名前</b>の装備どうしを合成すると強化値+1（最大+${SYNTH_PLUS_MAX}。強化の巻物・鍛冶と同じ上限）</li>
<li>見つけた装備の強化値は合成するまでわからない。<b>呪われていたら</b>、呪いとマイナスの強化値もいまの装備に移る（強化値は最低-3）</li>
<li>合成した装備を外して置いても、印と強化値はそのまま残る</li></ul>
<h3>金貨と商人</h3>
<ul><li>💰 金貨は床の金貨袋や、敵を倒したとき（35%）に手に入る。冒険が終わると消える</li>
<li>🧙 旅の商人はB3F・B7F・B11F…（4階ごと）にいる。ぶつかると店が開く（ターンは進まない）</li>
<li>品物：回復薬30G・灯油25G・爆弾30G・投げ星×3 20G・鍵35G・強化の巻物70G（1つ）・その階限りの装備品1つ</li>
<li>サービス：🔍鑑定${SHOP_FEE.identify}G・🕯️解呪${SHOP_FEE.uncurse}G・⚒️鍛冶${SHOP_FEE.smith}G（どれも何度でも）</li>
<li>💰 売る：持ち物を買値の半分くらいで売れる（回復薬${SELL.potion}G・灯油${SELL.oil}G・爆弾${SELL.bomb}G・投げ星×3 ${SELL.star}G・鍵${SELL.key}G・矢×${ARROW_BUY} ${SELL.arrow}G）。🎒の薬・巻物は未鑑定${SELL_BAG.unknown}G・鑑定済み${SELL_BAG.known}G・悪いもの${SELL_BAG.bad}G。装備は売れない</li>
<li>📜 依頼：商人ひとりにつき1つ、依頼を受けられる（下の「商人の依頼」参照）</li></ul>
<h3>商人の依頼</h3>
<ul><li>店の「📜 依頼を受ける」で、2つの依頼から1つを選んで受ける。受けられるのは<b>商人ひとりにつき1つ</b>、同時に持てるのも1つだけ</li>
<li>期限は<b>${QUEST_SPAN}階先（次の商人の階）</b>。達成するとその場で報酬（40＋階×5 Gと、回復薬・爆弾・灯油・鍵のどれか1つ）がもらえる</li>
${Object.keys(QUESTS).map(k => `<li>${QUESTS[k].ch} ${{ hunt: `決まった敵を${QUEST_HUNT}体倒す（期限の階に着くまで）`, elite: '精鋭（中ボス）を1体倒す（期限の階に着くまで）', reach: `期限の階に着いたとき、灯油が${QUEST_OIL}以上残っている`, nopotion: '期限の階に着くまで回復薬を使わない（使った時点で失敗）' }[k]}</li>`).join('')}
<li>受けている依頼と進み具合はメニューで見られる（階数の横に📜が出る）。間に合わなければ失敗するが、罰はない</li></ul>
<h3>宝箱・イベント・仲間</h3>
<ul>${Object.values(NPCS).filter(n => n.ch !== '🧙').map(n => `<li>${n.ch} ${n.name}：${n.desc}</li>`).join('')}
<li>🔑 鍵は宝箱のある階に落ちていることが多い。商人からも買える</li>
<li>🐕 仲間は自分についてきて、隣の敵を自動で攻撃する。敵に狙われることもあり、HPが0になるといなくなる。階を降りるとHPが10回復し、深い階ほど強くなる。仲間のいるマスへ進むと入れ替わる</li>
<li>賭けの祠の結果：攻撃+1・防御+1・装備品・60G（当たり）／毒・敵が2体出る・灯油-30（はずれ）</li>
<li>イベント（祭壇・泉・祠・檻・囚われた冒険者・謎解きの扉・呪われた宝物庫）はB2F以降、番人・ボスのいない階に40%で1つ置かれる</li>
<li>🧝 囚われた冒険者のお礼：回復薬2つ／30＋階×5 G／その階の地図と灯油+40 のどれか。化けた魔物は精鋭（下の「中ボス・ボスと深層」参照）になって襲ってくる</li>
<li>🚪 謎解きの扉：正解なら装備品（いまの階+3相当）と20＋階×3 G。不正解は3＋階÷2のダメージ（HPは1残る）</li>
<li>🏺 呪われた宝物庫：装備品2つ（いまの階+4相当）と40＋階×5 G</li></ul>
<h3>罠と隠し部屋</h3>
<ul><li>罠は見えない。灯りで照らしている<b>2.5マス以内</b>の罠は、1ターンごとに<b>${Math.round(TRAP_FIND * 100)}%</b>で見つかる。⏳待つと周りを調べるので<b>${Math.round(TRAP_FIND_WAIT * 100)}%</b>に上がる。盗賊（と忍）はどちらも+${Math.round(TRAP_FIND_THIEF * 100)}%</li>
<li><b>見つけた罠は踏んでも作動しない</b>（画面に表示される）。見つけていない罠を踏むと作動して消える。怪しい通路では待って調べてから進むとよい</li>
${Object.values(TRAPS).map(t => `<li>${t.ch} ${t.name}：${t.desc}</li>`).join('')}
<li>壁の向こうに<b>隠し部屋</b>がある階もある。近くを照らすと壁に黄色い亀裂が見え、その壁に向かって進むと開く。中には装備品などがある</li></ul>
<h3>特殊な階</h3>
<p>B2F以降、ボスのいない階は35%で特殊な階になる（画面上の階数の横にマークが出る）。</p>
<ul>${Object.values(RULES).map(r => `<li>${r.ch} ${r.name}：${r.desc}</li>`).join('')}</ul>
<h3>中ボス・ボスと深層</h3>
<ul><li>👑 <b>精鋭（中ボス）</b>：B${ELITE_MIN}F以降の番人・ボスのいない階には、${Math.round(ELITE_RATE * 100)}%で普通の敵より強い精鋭が1体いる（王冠のマーク。階に着くと知らせが出る）。HP×${ELITE_HP}・攻撃+2・防御+1で、倒すと経験値${ELITE_XP}倍と装備品（いまの階+2相当）が手に入る</li>
<li>5階ごと（B5F・B15F…）に<b>番人</b>（🕷️灯喰らい：灯油を吸う／🦂大サソリ：毒）、10階ごとに<b>👁️深淵の目</b>（眷属を呼ぶ）がいる</li>
<li>番人・ボスの階には階段がなく、倒すとその場所に階段が現れ、装備品を落とす</li>
<li>B${MAX_FLOOR}Fの深淵の目を倒すと踏破。深層（B11F〜）では新しい敵（🌑🧟🧛🐉）が現れ、深いほど敵が強くなり続ける</li>
<li>深層は装備品が出やすく（各階60%、ふつうは40%）、深層でしか見つからない装備（${Object.values(EQUIPS).filter(e => e.min > MAX_FLOOR).map(e => `${e.ch}${e.name}`).join('・')}）がある</li></ul>
<h3>職業</h3>
<ul>${BASE_CLASSES.map(k => { const c = CLASSES[k]; return `<li>${c.ch} <b>${c.name}</b>（HP${c.hp} 攻${c.atk} 防${c.def} 灯${c.oil}）：${c.desc} 固有技は${SKILLS[SIG_SKILL[k]].ch}${SKILLS[SIG_SKILL[k]].name}</li>`; }).join('')}</ul>
<h3>上位ジョブ（転職）</h3>
<ul><li><b>Lv${PROMO_LV}</b>になると、その職業の上位ジョブに<b>転職</b>できる（Lv${PROMO_LV}に上がると案内が出る。「あとで」を選んでも、メニューの「⭐ 転職する」からいつでもできる）</li>
<li>転職すると最大HP・攻撃・防御が上がり、上位ジョブだけの技を覚える。それまでに覚えた技・ジョブ専用の技はそのまま使える</li>
${BASE_CLASSES.map(k => { const c = CLASSES[ADV_OF[k]], s = SKILLS[c.skill]; return `<li>${CLASSES[k].ch}${CLASSES[k].name} → ${c.ch} <b>${c.name}</b>：${c.desc}<br>${s.ch} <b>${s.name}</b>（${skType(s)}）：${s.desc}</li>`; }).join('')}</ul>
<h3>ジョブ専用の技</h3>
<p>職業ごとに3種類の専用の技がある。上位ジョブになっても、元の職業の専用の技はそのまま使える・覚えられる。</p>
<ul><li><b>固有技・専用技</b>：🗿修行の石碑の技の候補に、自分の職業（上位ジョブなら元の職業）の固有技と専用技も混ざる</li>
<li><b>秘伝の技</b>：床に落ちている📕秘伝書を拾うと、自分の職業の秘伝の技からまだ覚えていないものを1つ覚える（石碑の候補には出ない）</li></ul>
${BASE_CLASSES.map(k => { const of = f => Object.values(SKILLS).filter(f).map(skLi).join(''); return `<p><b>${CLASSES[k].ch} ${CLASSES[k].name}</b></p><ul>${of(s => s.sig === k)}${of(s => s.job === k)}</ul><p>📕 秘伝の技</p><ul>${of(s => s.book === k)}</ul>`; }).join('')}
<h3>灯りの欠片と強化</h3>
<ul><li>冒険が終わると「到達階×2＋撃破数（＋踏破で30）」の欠片がもらえる。実績1つにつき+10</li>
<li>タイトルの「✨ 強化」で欠片を使って強化する。強化はすべての冒険（今日の迷宮も）に効く。次の冒険から効き、遊んでいる途中の冒険には効かない</li></ul>
<p>効果は1段階ぶん。段階が上がるほど費用も上がる。</p>
<ul>${Object.values(UPGRADES).map(u => `<li>${u.ch} <b>${u.name}</b>：${u.desc}（最大${u.max}段階、${u.max > 1 ? `${u.cost(0)}〜${u.cost(u.max - 1)}` : u.cost(0)}欠片）</li>`).join('')}</ul>
<p>修練は経験値を、欠片集めは冒険の終わりにもらう欠片を（端数切り捨て）増やす。ランタンは灯油が残っているときだけ効く。守りの護符は聖者の「復活の加護」が先に使われ、そのあとで倒れたときに効く。</p>
<h3>難易度と縛り</h3>
<p>「冒険に出る」の職業選びで「🎚️ 難易度・縛りを変える」から選ぶ（選んだものは次からも使われる）。今日の迷宮はいつも「ふつう」・縛りなし。</p>
<ul>${Object.values(DIFFS).map(d => `<li>${d.ch} <b>${d.name}</b>：${d.desc}</li>`).join('')}</ul>
<p>縛りはいくつでも重ねられ、1つにつき欠片+${Math.round(CHALLENGES.halfOil.bonus * 100)}%（足し算）。欠片の倍率は「難易度×(1＋縛りの合計)」で、欠片集めの強化とも掛け算になる（例：むずかしい＋縛り2つ＝×${+shardMul('hard', { halfOil: true, dark: true }).toFixed(2)}）。</p>
<ul>${Object.values(CHALLENGES).map(c => `<li>${c.ch} <b>${c.name}</b>：${c.desc}</li>`).join('')}</ul>
<h3>今日の迷宮</h3>
<p>日付ごとに決まった迷宮。地形・敵・アイテム・罠・特殊な階の配置は、その日なら誰がどの職業で遊んでも同じ。何度でも挑戦でき、その日の最高記録が残る。</p>
<h3>記録</h3>
<p>評価は「踏破したか」→「到達した階」の順。図鑑には倒した敵・拾ったアイテム・装備品が記録される。</p>
<p>タイトルの「📊 統計」で、終えた冒険の回数・踏破回数と勝率・最深到達・最高レベル・通算撃破・通算ターン、職業ごと・難易度ごとの勝率、よく倒された相手が見られる。</p>
<p>「機能ごとの踏破率」では、近接攻撃・技・回復薬・合成・商人・宝箱・転職などの機能（ほかに技ごと・謎の薬と巻物ごと・商人の品ごと）について、<b>使った冒険</b>と<b>使わなかった冒険</b>の踏破率を比べ、差が大きい順に「使うと勝てる機能」「使うと負ける機能」を出す（使った・使わなかった冒険がそれぞれ${USE_MIN}回以上あるものだけ）。まだ一度も使っていない機能もわかる。冒険を終えたとき（倒れた・帰還した）に記録し、途中であきらめた冒険は数えない。記録はこの端末の中だけにあり、「📋 機能の記録をコピー」で文字（JSON）として取り出せる。</p>
<h3>保存</h3>
<p>1ターンごとに自動で保存される。アプリを閉じたりスマホを切っても、タイトルの「続きから」でその階のその場所から再開できる。メニューの「💾 中断してタイトルへ」でもいつでも中断できる。「あきらめて」を選ぶとその冒険は消える。</p>
<h3>効果音と振動</h3>
<p>タイトルの「⚙️ 設定」でオン・オフできる。振動は対応端末のみ。</p>`;
  showOverlay('遊び方・ルール解説', '<p class="center"><small>見出しを押すと開く・たたむ</small></p>' + foldH3(body), [['もどる', back, true]]);
}

function bestHtml() {
  const b = getBest();
  if (!b) return '';
  return `<p class="center">自己ベスト: ${recStr(b)} / Lv${b.lv}</p>`;
}
const recStr = r => r ? (r.won ? `🏆 踏破・B${r.depth}F到達` : `B${r.depth}F`) : '未挑戦';

// 折りたたみ: <details> で囲む。h3 区切りの長い本文は foldH3 でまとめて折りたたむ
const fold = (title, html, open) => `<details${open ? ' open' : ''}><summary>${title}</summary>${html}</details>`;
function foldH3(html) {
  const [head, ...parts] = html.split('<h3>');
  return head + parts.map(part => { const i = part.indexOf('</h3>'); return fold(part.slice(0, i), part.slice(i + 5)); }).join('');
}
let titleMore = false; // タイトルの「図鑑・統計・設定・ルール」を開いているか
function showTitle(more = titleMore) {
  titleMore = more;
  const saved = loadSave();
  const btns = [];
  if (saved) btns.push([`続きから（B${saved.depth}F${saved.mode === 'daily' ? '・今日の迷宮' : ''}）`, () => resume(saved), true]);
  btns.push(['冒険に出る', () => chooseClass('normal'), !saved]);
  btns.push([`📅 今日の迷宮（${recStr(META.daily[todayStr()])}）`, () => chooseClass('daily')]);
  btns.push([`✨ 強化（欠片 ${META.shards}）`, showUpgrades]);
  btns.push([more ? '▲ 図鑑・統計・設定・ルールをたたむ' : '▼ 図鑑・統計・設定・ルール', () => showTitle(!more)]);
  if (more) {
    btns.push(['📖 図鑑・実績', showCollection]);
    btns.push(['📊 統計', showStats]);
    btns.push(['⚙️ 設定', showSettings]);
    btns.push(['📘 遊び方・ルール解説', () => showRules(showTitle)]);
  }
  showOverlay('灯火の迷宮', `<p class="center">灯りが尽きる前に、迷宮の底へ。</p>${bestHtml()}`, btns);
}

function resume(saved) {
  S = saved;
  rngState = typeof S.rng === 'number' ? S.rng : (Math.random() * 4294967296) >>> 0;
  if (!S.mode) S.mode = 'normal';
  if (!S.p.skills) S.p.skills = []; // 技は出来事で覚えるもの。古いセーブで覚えていた技はそのまま残す
  if (!S.p.cd) S.p.cd = {};
  if (S.p.darkT === undefined) S.p.darkT = 0; // 闇の深さがなかった頃のセーブは、闇に入ったばかりとして扱う
  if (S.p.maxMp === undefined) S.p.mp = S.p.maxMp = mpMax(baseCls(), S.p.lv); // MP がない古いセーブは満タンで始める
  if (!S.lastDir) S.lastDir = [0, 1];
  if (!S.p.eq) S.p.eq = { weapon: null, armor: null, charm: null };
  if (!S.traps) S.traps = [];
  if (!S.p.eqm) S.p.eqm = emptyMods();
  if (!S.p.bag) S.p.bag = [];
  if (S.p.arrows === undefined) S.p.arrows = S.p.eq.weapon && EQUIPS[S.p.eq.weapon].ranged ? ARROW_START : 0; // 矢がなかった頃のセーブ
  if (!S.ids) S.ids = initIds();
  if (!S.diff) S.diff = 'normal';
  for (const sl in S.p.eqm) if (S.p.eqm[sl] && S.p.eqm[sl].seals) S.p.eqm[sl].seals = fixSeals(S.p.eqm[sl].seals);
  for (const it of S.items) if (it.seals) it.seals = fixSeals(it.seals);
  if (!S.chal) S.chal = {};
  if (!S.used) S.used = {};
  if (!S.swamp) S.swamp = []; // 毒沼の階がなかった頃のセーブ
  if (S.quest === undefined) S.quest = null; // 依頼がなかった頃のセーブ
  if (S.won && !S.returned && S.depth === MAX_FLOOR && !S.enemies.some(e => e.kind === 'boss') && !S.map.includes(STAIRS)) {
    // 旧バージョンで踏破済みのセーブ: 階段を出しておく
    const i = S.map.indexOf(FLOOR); if (i >= 0) S.map[i] = STAIRS;
  }
  computeFov(); updateHud();
  if (S.picks > 0) setTimeout(showSkillPick, 300);
}

function chooseClass(mode) {
  const daily = mode === 'daily';
  const warn = loadSave() ? '<p class="center" style="color:#ffd36e">※ 進行中の冒険は消えます</p>' : '';
  const intro = daily
    ? `<p>今日（${todayStr()}）だけの迷宮。地形・敵・アイテムの配置は全員共通で、何度でも挑戦できる。</p><p class="center">今日の記録: ${recStr(META.daily[todayStr()])}</p>`
    : '';
  const diff = daily ? '' : `<p class="center">難易度：<b>${diffLabel(META.diff, META.chal)}</b>（欠片×${+shardMul(META.diff, META.chal).toFixed(2)}）</p>`;
  const body = intro + diff + fold('職業の説明', BASE_CLASSES.map(k => CLASSES[k]).map(c => `<p><b>${c.ch} ${c.name}</b>　HP${c.hp} 攻${c.atk} 防${c.def} 灯${c.oil}<br>${c.desc}</p>`).join('')) + warn;
  const btns = BASE_CLASSES.map(k => [k, CLASSES[k]]).map(([k, c]) => [`${c.ch} ${c.name}で始める`, () => { newGame(k, mode); updateHud(); }, false]);
  if (!daily) btns.push(['🎚️ 難易度・縛りを変える', showDifficulty]);
  btns.push(['もどる', showTitle]);
  showOverlay(daily ? '今日の迷宮' : '職業を選ぶ', body, btns);
}

function showDifficulty() {
  if (!DIFFS[META.diff]) META.diff = 'normal';
  META.chal = META.chal || {};
  const body = `<p>難易度は敵の強さと、冒険の終わりにもらう欠片の倍率を変える。縛りは1つにつき欠片+30%（足し算）。今日の迷宮には効かない。</p>
<p class="center">いま：<b>${diffLabel(META.diff, META.chal)}</b><br>欠片×${+shardMul(META.diff, META.chal).toFixed(2)}</p>`;
  const set = fn => () => { fn(); saveMeta(); showDifficulty(); };
  const btns = Object.entries(DIFFS).map(([k, d]) => [`${META.diff === k ? '◉' : '○'} ${d.ch} ${d.name}\n${d.desc}`, set(() => { META.diff = k; })]);
  for (const [k, c] of Object.entries(CHALLENGES)) btns.push([`${META.chal[k] ? '☑' : '☐'} ${c.ch} 縛り：${c.name}（欠片+${Math.round(c.bonus * 100)}%）\n${c.desc}`, set(() => { META.chal[k] = !META.chal[k]; })]);
  btns.push(['決定してもどる', () => chooseClass('normal'), true]);
  showOverlay('難易度・縛り', body, btns);
}

function upgradeRest() {
  return Object.entries(UPGRADES).reduce((a, [k, u]) => { for (let l = upLv(k); l < u.max; l++) a += u.cost(l); return a; }, 0);
}
function showUpgrades() {
  const done = Object.entries(UPGRADES).reduce((a, [k, u]) => a + Math.min(upLv(k), u.max), 0);
  const all = Object.values(UPGRADES).reduce((a, u) => a + u.max, 0);
  const body = `<p class="center">✨ 灯りの欠片: <b>${META.shards}</b></p><p class="center">強化 ${done}/${all}（すべて最大まであと ${upgradeRest()} 欠片）</p><p>欠片は冒険の終わり（到達階・撃破数・踏破）と実績で手に入る。強化はすべての冒険（今日の迷宮も）に効く。</p>`;
  const btns = Object.entries(UPGRADES).map(([k, u]) => {
    const l = upLv(k), maxed = l >= u.max, cost = u.cost(l);
    const dots = '●'.repeat(Math.min(l, u.max)) + '○'.repeat(Math.max(0, u.max - l));
    return [`${u.ch} ${u.name} ${dots}　${maxed ? '最大' : cost + '欠片'}\n${u.desc}`, () => {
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
<h3>装備品（${Object.keys(EQUIPS).filter(k => (META.equips || {})[k]).length}/${Object.keys(EQUIPS).length}）</h3><div class="legend">${Object.entries(EQUIPS).map(([k, e]) => (META.equips || {})[k] ? `<span>${e.ch} ${e.name}</span>` : '<span>❓ ？？？</span>').join('')}</div>
<h3>実績（${got}/${ACHS.length}）</h3><div class="achs">${achs}</div>`;
  showOverlay('図鑑・実績', foldH3(body) + `<p class="center"><small>累計撃破 ${META.totalKills} / 冒険 ${META.runs}回 / 欠片累計 ${META.totalShards}</small></p>`, [['📊 統計を見る', showStats], ['もどる', showTitle, true]]);
}

const rate = (w, n) => n ? `${Math.round(w / n * 100)}%` : '-';
function showStats() {
  const st = Object.assign(defaultStats(), META.stats);
  const row = (...c) => `<tr>${c.map(x => `<td>${x}</td>`).join('')}</tr>`;
  const head = (...c) => `<tr>${c.map(x => `<th>${x}</th>`).join('')}</tr>`;
  const classes = BASE_CLASSES.map(k => [CLASSES[k], st.byClass[k] || { runs: 0, wins: 0, deepest: 0 }])
    .map(([c, b]) => row(`${c.ch}${c.name}`, b.runs, b.wins, rate(b.wins, b.runs), b.deepest ? `B${b.deepest}F` : '-')).join('');
  const diffs = Object.entries(DIFFS).map(([k, d]) => [d, st.byDiff[k] || { runs: 0, wins: 0 }])
    .map(([d, b]) => row(`${d.ch}${d.name}`, b.runs, b.wins, rate(b.wins, b.runs))).join('');
  const killers = Object.entries(st.killers).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const body = `<table class="stats">
${row('冒険を終えた回数', `${st.runs}回`)}${row('踏破', `${st.wins}回（${rate(st.wins, st.runs)}）`)}
${row('最深到達', st.deepest ? `B${st.deepest}F` : '-')}${row('最高レベル', st.maxLv ? `Lv${st.maxLv}` : '-')}
${row('通算撃破', `${META.totalKills}体`)}${row('通算ターン', st.turns)}
${row('欠片（累計）', META.totalShards)}${row('実績', `${ACHS.filter(a => META.ach[a.id]).length}/${ACHS.length}`)}
</table>
<h3>職業ごと</h3><table class="stats">${head('職業', '回数', '踏破', '勝率', '最深')}${classes}</table>
<h3>難易度ごと</h3><table class="stats">${head('難易度', '回数', '踏破', '勝率')}${diffs}</table>
<h3>よく倒された相手</h3>${killers.length ? `<table class="stats">${killers.map(([n, c]) => row(n, `${c}回`)).join('')}</table>` : '<p>まだない</p>'}
<p class="center"><small>統計はこの機能が入ってから終えた冒険を数える（通算撃破と欠片はそれ以前も含む）。</small></p>`;
  showOverlay('統計', body + usageHtml(st), [['📋 機能の記録をコピー', showUsageData], ['もどる', showTitle, true]]);
}

// ---------- 機能ごとの踏破率 ----------
const USE_MIN = 3; // 「勝てる・負ける」に出すには、使った冒険・使わなかった冒険がそれぞれこの回数以上いる
// 機能 k を使った冒険・使わなかった冒険の数と踏破率。diff は踏破率の差（%ポイント、比べられないときは null）
function useCompare(st, k) {
  const u = st.use[k] || { runs: 0, wins: 0, n: 0 }, nr = st.useRuns - u.runs, nw = st.useWins - u.wins;
  const diff = u.runs && nr ? Math.round((u.wins / u.runs - nw / nr) * 100) : null;
  return { runs: u.runs, wins: u.wins, n: u.n, nr, nw, diff };
}
// 表に並べる機能: [記録のキー, 表示名, 回数のキー]
function useEntries() {
  const bag = Object.entries(BAG_DEFS).flatMap(([kind, defs]) => Object.entries(defs).map(([t, d]) => [`bag:${kind}:${t}`, `${ITEMS[kind].ch} ${d.name}`]));
  return {
    main: USES.map(([k, l]) => [k, l, k]),
    skills: Object.entries(SKILLS).map(([k, sk]) => [`learn:${k}`, `${sk.ch} ${sk.name}`, sk.type === 'active' ? `skill:${k}` : null]),
    bag: bag.map(([k, l]) => [k, l, k]),
    buy: BUY_KINDS.map(k => [`buy:${k}`, k === 'equip' ? '🗡️ 装備品' : k === 'mscroll' ? `📃 ${MSCROLLS.enhance.name}` : `${ITEMS[k].ch} ${ITEMS[k].name}`, `buy:${k}`]),
  };
}
const signed = d => d === null ? '-' : d > 0 ? `+${d}` : `${d}`;
function useTable(st, rows, used) {
  const head = `<tr><th>機能</th><th>${used}</th><th>回数</th><th>踏破率<br><small>使った/使わない</small></th><th>差</th></tr>`;
  return `<table class="stats use">${head}${rows.map(([k, l, nk]) => {
    const c = useCompare(st, k), n = nk ? (st.use[nk] || { n: 0 }).n : '-';
    return `<tr><td>${l}</td><td>${c.runs}</td><td>${n}</td><td>${rate(c.wins, c.runs)}/${rate(c.nw, c.nr)}</td><td>${signed(c.diff)}</td></tr>`;
  }).join('')}</table>`;
}
function usageHtml(st) {
  const g = useEntries(), all = [...g.main, ...g.skills, ...g.bag, ...g.buy];
  const ok = all.map(([k, l]) => [l, useCompare(st, k)]).filter(([, c]) => c.runs >= USE_MIN && c.nr >= USE_MIN && c.diff !== 0);
  const top = (list, f) => list.length ? list.slice(0, 3).map(([l, c]) => `<div>${l}：${rate(c.wins, c.runs)}（使わないと${rate(c.nw, c.nr)}）</div>`).join('') : '<div>まだ分からない</div>';
  const win = ok.filter(([, c]) => c.diff > 0).sort((a, b) => b[1].diff - a[1].diff);
  const lose = ok.filter(([, c]) => c.diff < 0).sort((a, b) => a[1].diff - b[1].diff);
  const never = g.main.filter(([k]) => !st.use[k]).map(([, l]) => l);
  const intro = `<p><small>この機能が入ってから終えた冒険 ${st.useRuns}回（踏破 ${st.useWins}回）を、その機能を<b>使った冒険</b>と<b>使わなかった冒険</b>に分けて踏破率を比べる。差が＋なら使うと勝ちやすく、−なら使うと負けやすい。偶然の差もあるので回数が少ないうちは目安。「勝てる・負ける」には、使った・使わなかった冒険がそれぞれ${USE_MIN}回以上ある機能だけを出す。記録はこの端末の中だけにあり、どこにも送らない。</small></p>`;
  const body = `${intro}<p><b>使うと勝てる機能</b></p>${top(win)}<p><b>使うと負ける機能</b></p>${top(lose)}`
    + `<p><b>使ったことがない機能</b></p><div>${st.useRuns ? never.join('、') || 'なし' : 'まだ記録がない'}</div>`
    + useTable(st, g.main, '使った冒険')
    + fold('技ごと（覚えた冒険で比べる）', useTable(st, g.skills, '覚えた冒険'))
    + fold('謎の薬・巻物ごと', useTable(st, g.bag, '使った冒険'))
    + fold('商人で買った品ごと', useTable(st, g.buy, '買った冒険'));
  return `<h3>機能ごとの踏破率</h3>${fold('使うと勝てる機能・負ける機能を見る', body)}`;
}
// 記録をそのまま JSON で見せる（コピーして持ち出せる）
function usageJson() {
  const st = Object.assign(defaultStats(), META.stats);
  return JSON.stringify({ game: 'tomoshibi', runs: st.useRuns, wins: st.useWins, use: st.use });
}
function showUsageData() {
  const txt = usageJson();
  showOverlay('機能の記録', `<p id="useMsg">コピーできないときは、下の文字を長押しして全部選んでコピーする。</p><textarea id="useData" class="dump" readonly rows="8">${txt}</textarea>`, [['統計にもどる', showStats, true]]);
  const done = () => { $('useMsg').textContent = 'クリップボードにコピーした。'; };
  try { navigator.clipboard.writeText(txt).then(done, () => {}); } catch (e) {}
}

function showEnd() {
  const p = S.p;
  const mode = S.mode === 'daily' ? '📅 今日の迷宮 ' : '';
  const head = S.returned
    ? `<p class="center">🏆 ${mode}迷宮を踏破し、B${S.depth}Fから帰還した！</p>`
    : S.won
      ? `<p class="center">🏆 ${mode}踏破したのち、B${S.depth}Fで${S.killer || '力尽き'}に倒れた。</p>`
      : `<p class="center">${mode}B${S.depth}Fで${S.killer || '力尽き'}に倒れた……</p>`;
  const ach = (S.newAch || []).map(id => ACHS.find(a => a.id === id)).map(a => `<div>🏅 ${a.name}</div>`).join('');
  const html = head
    + `<p class="center">${cls().ch}${cls().name} / ${S.turns}ターン / Lv${p.lv} / 撃破${S.kills}</p>`
    + (S.diff && S.diff !== 'normal' || chalKeys(S.chal).length ? `<p class="center">${diffLabel(S.diff, S.chal)}（欠片×${+shardMul(S.diff, S.chal).toFixed(2)}）</p>` : '')
    + `<p class="center">✨ 灯りの欠片 +${S.earned || 0}（所持 ${META.shards}）</p>`
    + (ach ? `<div class="center">${ach}</div>` : '')
    + (S.mode === 'daily' ? `<p class="center">今日の記録: ${recStr(META.daily[S.date])}</p>` : bestHtml());
  const again = CLASSES[S.cls] ? baseCls() : 'warrior', mode2 = S.mode === 'daily' && S.date === todayStr() ? 'daily' : 'normal';
  showOverlay(S.won ? '冒険の終わり' : 'ゲームオーバー', html, [
    ['同じ職業でもう一度', () => { newGame(again, mode2); updateHud(); }, true],
    [`✨ 強化（欠片 ${META.shards}）`, showUpgrades],
    ['タイトルへ', showTitle],
  ]);
}

$('menuBtn').addEventListener('click', () => showMenu(false));
function showMenu(more) {
  if (!S || S.over) return;
  const sks = S.p.skills || [], learned = sks.map(k => `<p><b>${SKILLS[k].ch} ${SKILLS[k].name}</b>（${skType(SKILLS[k])}）<br>${SKILLS[k].desc}</p>`).join('');
  const eqHtml = ['weapon', 'armor', 'charm'].map(sl => { const c = curEquip(sl); return `<p><b>${SLOT_NAME[sl]}</b>：${c ? `${eqLabel(c)}（${eqFullDesc(c)}）` : 'なし'}</p>`; }).join('');
  const petHtml = S.pet ? `<p>${S.pet.ch} <b>${S.pet.name}</b>（HP${S.pet.hp}/${S.pet.maxHp} 攻${S.pet.atk}）</p>` : '';
  const rule = (S.rule ? `<p>${RULES[S.rule].ch} <b>${RULES[S.rule].name}</b>：${RULES[S.rule].desc}</p>` : '')
    + (S.quest ? `<p>📜 <b>依頼</b>：${questText(S.quest)}${questProgress(S.quest)}<br>期限：${questDue(S.quest)}　報酬：${questReward(S.quest)}</p>` : '');
  const btns = [['続ける', () => {}, true], ['🗺️ 地図を見る', showMap], ['📘 ルール解説', () => showRules(() => {})]];
  if (canPromote()) btns.push([`⭐ ${CLASSES[ADV_OF[S.cls]].name}に転職する`, showPromote]);
  if (S.won) btns.push(['🏆 帰還して冒険を終える', returnHome]);
  btns.push([more ? '▲ 中断・あきらめるをたたむ' : '▼ 中断・あきらめる', () => showMenu(!more)]);
  if (more) btns.push(['💾 中断してタイトルへ', () => { save(); S = null; showTitle(); }], ['あきらめてタイトルへ', () => { S.over = true; save(); S = null; showTitle(); }]);
  const diff = S.diff && S.diff !== 'normal' || chalKeys(S.chal).length ? `<p class="center">${diffLabel(S.diff, S.chal)}</p>` : '';
  showOverlay('メニュー', `<p class="center">B${S.depth}F / ${cls().ch}${cls().name} Lv${S.p.lv}</p>${diff}${rule}`
    + fold('装備・持ち物', `${eqHtml}<p>💰 ${S.p.gold || 0}G　🔑 ${S.p.keys || 0}</p>${petHtml}`, true)
    + fold(`覚えた技（${sks.length}）`, learned || '<p>まだ技を覚えていない。🗿修行の石碑や📕秘伝書で覚えられる。</p>'), btns);
}
// 探索済みの地図（メニューから）
function showMap() {
  if (!S) return;
  track('map');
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
$('oilBtn').addEventListener('click', useOil);
$('fireBtn').addEventListener('click', fire);
$('bombBtn').addEventListener('click', useBomb);
$('waitBtn').addEventListener('click', waitTurn);
$('bagBtn').addEventListener('click', showBag);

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
  else if (e.key === '0' || e.key === 'o') useOil();
  else if (e.key === 'f') fire();
  else if (e.key === '2') useBomb();
  else if (e.key === 'i' || e.key === 'b') showBag();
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
