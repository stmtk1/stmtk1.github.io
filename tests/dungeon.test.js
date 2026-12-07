// 灯火の迷宮のテスト。実行: node tests/dungeon.test.js（Node.js 18以上、追加インストール不要）
'use strict';
const assert = require('assert/strict');
const { loadGame } = require('./harness');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

// 新しいゲームを始めた状態を作る（敵なし・プレイヤーの右を床にする など）
function start(opts = {}) {
  const g = loadGame({ seed: opts.seed || 1 });
  g.run(`hideOverlay(); newGame(${JSON.stringify(opts.cls || 'warrior')}, ${JSON.stringify(opts.mode || 'normal')});`);
  if (opts.clear !== false) g.run(`S.enemies = []; S.traps = []; S.items = [];`);
  return g;
}
// プレイヤーの (dx,dy) 先を床にして、そこに何かを置くためのヘルパー
const floorAt = (g, dx, dy) => g.run(`(() => { const x = S.p.x + ${dx}, y = S.p.y + ${dy}; S.map[idx(x, y)] = FLOOR; return [x, y]; })()`);

// ---------- 起動・新規ゲーム ----------
test('起動するとタイトル画面が出る', () => {
  const g = loadGame();
  assert.equal(g.overlayShown(), true);
  assert.equal(g.overlayTitle(), '灯火の迷宮');
});

test('職業ごとに初期ステータスと初期技が違う', () => {
  for (const [cls, skill] of [['warrior', 'sweep'], ['thief', 'dash'], ['mage', 'fireball']]) {
    const g = start({ cls });
    const c = g.run(`CLASSES[${JSON.stringify(cls)}]`);
    assert.equal(g.run('S.p.maxHp'), c.hp);
    assert.deepEqual(g.run('S.p.skills'), [skill]);
    assert.equal(g.run('S.depth'), 1);
  }
});

test('永続強化が新しい冒険の初期値に反映される', () => {
  const g = loadGame();
  g.run(`META.upg = { hp: 2, oil: 1, atk: 1 }; hideOverlay(); newGame('warrior');`);
  assert.equal(g.run('S.p.maxHp'), 26 + 6);
  assert.equal(g.run('S.p.oil'), 110 + 15);
  assert.equal(g.run('S.p.atk'), 4 + 1);
});

// ---------- 迷宮の生成 ----------
test('どの階も階段（または番人）まで歩いて行ける', () => {
  const g = start();
  for (let d = 1; d <= 30; d++) {
    g.run(`newFloor(${d})`);
    const ok = g.run(`(() => {
      const dist = bfs(S.map, S.p.x, S.p.y);
      const st = S.map.indexOf(STAIRS);
      const goal = st >= 0 ? st : idx(S.enemies.find(e => e.guard).x, S.enemies.find(e => e.guard).y);
      return dist[goal] > 0;
    })()`);
    assert.ok(ok, `B${d}F: goal unreachable`);
    const guard = g.run('S.enemies.some(e => e.guard)');
    assert.equal(guard, d % 5 === 0, `B${d}F guard`);
    assert.equal(g.run('S.map.includes(STAIRS)'), d % 5 !== 0, `B${d}F stairs`);
  }
});

test('今日の迷宮は職業が違っても同じ地形・配置になる', () => {
  const a = start({ mode: 'daily', cls: 'warrior', clear: false });
  const b = start({ mode: 'daily', cls: 'mage', clear: false, seed: 99 });
  const snap = g => g.run('JSON.stringify([S.map, S.items, S.traps, S.rule, S.enemies.map(e => [e.kind, e.x, e.y])])');
  assert.equal(snap(a), snap(b));
  a.run('newFloor(7)'); b.run('newFloor(7)');
  assert.equal(snap(a), snap(b));
});

// ---------- 保存と再開 ----------
test('1ターンごとに保存され、続きから再開できる', () => {
  const g = start();
  floorAt(g, 1, 0);
  g.run('playerAct(1, 0)');
  const saved = JSON.parse(g.store['tomoshibi-save-v1']);
  assert.equal(saved.turns, 1);
  g.run(`S = null; resume(loadSave());`);
  assert.equal(g.run('S.turns'), 1);
  assert.equal(g.run('S.p.x'), saved.p.x);
});

test('古い形式のセーブ（職業・装備・罠なし）でも再開できる', () => {
  const g = start();
  g.run(`(() => { const o = JSON.parse(JSON.stringify(S));
    delete o.cls; delete o.mode; delete o.rng; delete o.p.eq; delete o.p.skills; delete o.p.cd; delete o.traps; delete o.secret; delete o.rule;
    localStorage.setItem(SAVE_KEY, JSON.stringify(o)); S = null; resume(loadSave()); })()`);
  assert.equal(g.run('cls().name'), '冒険者');
  assert.deepEqual(g.run('S.p.eq'), { weapon: null, armor: null, charm: null });
  floorAt(g, 1, 0);
  assert.equal(g.run('playerAct(1, 0)'), true);
});

test('中断してタイトルへ戻ってもセーブは残り、あきらめると消える', () => {
  const g = start();
  g.run(`document.getElementById('menuBtn').click()`);
  g.press('中断');
  assert.ok(g.store['tomoshibi-save-v1']);
  g.press('続きから');
  g.run(`document.getElementById('menuBtn').click()`);
  g.press('あきらめて');
  assert.equal(g.store['tomoshibi-save-v1'], undefined);
});

// ---------- 戦闘・成長 ----------
test('敵に向かって進むと攻撃し、倒すと経験値が入る', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.enemies.push(Object.assign(makeMonster('rat', ${x}, ${y}, 1), { hp: 1 }))`);
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.enemies.length'), 0);
  assert.equal(g.run('S.kills'), 1);
  assert.equal(g.run('S.p.xp'), 2);
});

test('レベルアップで技の選択画面が出て、選ぶと覚える', () => {
  const g = start();
  g.run('gainXp(8); afterTurn();');
  assert.equal(g.run('S.p.lv'), 2);
  assert.equal(g.run('S.picks'), 1);
  g.flushTimers();
  assert.match(g.overlayTitle(), /レベル2/);
  const first = g.el('ovButtons').children[0].textContent;
  g.el('ovButtons').children[0].click();
  assert.equal(g.run('S.p.skills.length'), 2);
  assert.ok(first.includes(g.run('SKILLS[S.p.skills[1]].name')));
});

test('レベルアップで灯油が40増え、満タンでも最大量ごと増える', () => {
  const g = start();
  g.run('S.p.oil = S.p.maxOil');
  const before = g.run('S.p.oil');
  g.run('gainXp(8)');
  assert.equal(g.run('S.p.oil'), before + 40);
  assert.ok(g.run('S.p.maxOil >= S.p.oil'));
});

test('剛力・鉄壁は覚えた時点で攻撃・防御が上がる', () => {
  const g = start();
  const a = g.run('S.p.atk'), d = g.run('S.p.def');
  g.run(`learnSkill('might'); learnSkill('iron');`);
  assert.equal(g.run('S.p.atk'), a + 2);
  assert.equal(g.run('S.p.def'), d + 2);
});

test('薙ぎ払いは周囲の敵すべてに当たり、再使用まで待ちが入る', () => {
  const g = start();
  for (const [dx, dy] of [[1, 0], [-1, 0], [1, 1]]) {
    const [x, y] = floorAt(g, dx, dy);
    g.run(`S.enemies.push(Object.assign(makeMonster('rat', ${x}, ${y}, 1), { hp: 1 }))`);
  }
  g.run(`useSkill('sweep')`);
  assert.equal(g.run('S.enemies.length'), 0);
  assert.ok(g.run('S.p.cd.sweep') > 0);
});

test('爆弾は周囲2マスの敵にダメージを与える', () => {
  const g = start();
  const [x, y] = floorAt(g, 2, 2);
  g.run(`S.p.bombs = 1; S.enemies.push(makeMonster('skel', ${x}, ${y}, 1))`);
  const hp = g.run('S.enemies[0].hp');
  g.run('useBomb()');
  assert.ok(g.run('S.enemies.length === 0 || S.enemies[0].hp < ' + hp));
  assert.equal(g.run('S.p.bombs'), 0);
});

// ---------- 灯り ----------
test('灯油が減ると視界が狭まり、暗闇の階ではさらに狭い', () => {
  const g = start();
  g.run('S.p.oil = 120'); const r1 = g.run('lightRadius()');
  g.run('S.p.oil = 30'); const r2 = g.run('lightRadius()');
  g.run('S.p.oil = 0'); const r3 = g.run('lightRadius()');
  assert.ok(r1 > r2 && r2 > r3);
  g.run(`S.p.oil = 120; S.rule = 'dark'`);
  assert.equal(g.run('lightRadius()'), r1 - 1.5);
});

test('灯油は拾うと持ち物に入り、好きなときに使える', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.p.oil = 40; S.items.push({ kind: 'oil', x: ${x}, y: ${y} })`);
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.p.oils'), 1);
  assert.equal(g.run('S.p.oil'), 39);
  g.run('useOil()');
  assert.equal(g.run('S.p.oils'), 0);
  assert.equal(g.run('S.p.oil'), 98);
  g.run('S.p.oils = 1; S.p.oil = S.p.maxOil; useOil()');
  assert.equal(g.run('S.p.oils'), 1, '満タンのときは使わない');
});

test('灯火の技を置くと、その周りが見えるようになる', () => {
  const g = start();
  g.run(`learnSkill('beacon'); useSkill('beacon')`);
  assert.equal(g.run('S.beacons.length'), 1);
  g.run(`S.p.oil = 0; S.p.x += 0; computeFov()`);
  assert.ok(g.run('visible(S.beacons[0].x, S.beacons[0].y)'));
});

test('通った場所は明るく残る（seen=2）', () => {
  const g = start();
  assert.equal(g.run('S.seen[idx(S.p.x, S.p.y)]'), 2);
});

// ---------- 装備 ----------
test('空きスロットの装備は自動で装備され、埋まっていれば持ち替えを選べる', () => {
  const g = start();
  let [x, y] = floorAt(g, 1, 0);
  g.run(`S.items.push({ kind: 'equip', eq: 'dagger', x: ${x}, y: ${y} })`);
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.p.eq.weapon'), 'dagger');
  [x, y] = floorAt(g, 1, 0);
  g.run(`S.items.push({ kind: 'equip', eq: 'sword2', x: ${x}, y: ${y} })`);
  g.run('playerAct(1, 0)');
  g.flushTimers();
  assert.equal(g.overlayTitle(), '装備品');
  g.press('持ち替える');
  assert.equal(g.run('S.p.eq.weapon'), 'sword2');
  assert.equal(g.run(`S.items.find(i => i.kind === 'equip').eq`), 'dagger', '前の装備は床に置かれる');
  assert.equal(g.run('pAtk()'), g.run('S.p.atk') + 3);
});

test('命の指輪は最大HPを上げ、外すと戻る', () => {
  const g = start();
  const hp = g.run('S.p.maxHp');
  g.run(`setEquip('charm', 'ring')`);
  assert.equal(g.run('S.p.maxHp'), hp + 12);
  g.run(`setEquip('charm', 'coin')`);
  assert.equal(g.run('S.p.maxHp'), hp);
});

// ---------- 罠・隠し部屋 ----------
test('見つけていない罠は作動し、見つけた罠は作動しない', () => {
  const g = start();
  let [x, y] = floorAt(g, 1, 0);
  g.run(`S.traps.push({ kind: 'spike', x: ${x}, y: ${y}, found: true })`);
  let hp = g.run('S.p.hp');
  g.run('stepOn(' + x + ',' + y + ')');
  assert.equal(g.run('S.p.hp'), hp);
  g.run(`S.traps = [{ kind: 'spike', x: ${x}, y: ${y}, found: false }]`);
  g.run('stepOn(' + x + ',' + y + ')');
  assert.ok(g.run('S.p.hp') < hp);
});

test('近くを照らすと罠が見つかる', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.traps.push({ kind: 'gas', x: ${x}, y: ${y}, found: false }); computeFov()`);
  assert.equal(g.run('S.traps[0].found'), true);
});

test('落とし穴に落ちると下の階へ', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.traps.push({ kind: 'pit', x: ${x}, y: ${y}, found: false })`);
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.depth'), 2);
});

test('隠し部屋は亀裂を見つけてから押すと開く', () => {
  const g = start();
  // プレイヤーの右に隠し扉を作る
  const [x, y] = g.run(`(() => { const x = S.p.x + 1, y = S.p.y; S.map[idx(x, y)] = WALL; S.secret = { door: [x, y], room: { x: 0, y: 0, w: 1, h: 1 }, found: false, opened: false }; return [x, y]; })()`);
  assert.equal(g.run('playerAct(1, 0)'), false, '見つける前は壁');
  g.run('computeFov()');
  assert.equal(g.run('S.secret.found'), true);
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.secret.opened'), true);
  assert.equal(g.run(`S.map[idx(${x}, ${y})]`), g.run('FLOOR'));
});

// ---------- 番人・ボス・深層 ----------
test('番人を倒すと階段が現れ、装備品を落とす', () => {
  const g = start();
  g.run('newFloor(5)');
  g.run(`(() => { const gd = S.enemies.find(e => e.guard); S.enemies = [gd]; gd.hp = 1; S.p.x = gd.x - 1; S.p.y = gd.y; S.map[idx(S.p.x, S.p.y)] = FLOOR; })()`);
  g.run('playerAct(1, 0)');
  assert.ok(g.run('S.map.includes(STAIRS)'));
  assert.ok(g.run(`S.items.some(i => i.kind === 'equip')`));
  assert.ok(g.run(`!!META.ach.midboss`));
});

test('深淵の目を倒すと踏破になり、深層へ進むか帰還を選べる', () => {
  const g = start();
  g.run('newFloor(10)');
  g.run(`(() => { const b = S.enemies.find(e => e.kind === 'boss'); S.enemies = [b]; b.hp = 1; S.p.x = b.x - 1; S.p.y = b.y; S.map[idx(S.p.x, S.p.y)] = FLOOR; })()`);
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.won'), true);
  assert.equal(g.run('S.over'), false, '踏破してもすぐには終わらない');
  g.flushTimers();
  while (g.overlayTitle().startsWith('レベル')) { g.el('ovButtons').children[0].click(); g.flushTimers(); }
  assert.equal(g.overlayTitle(), '踏破！');
  g.press('帰還する');
  g.flushTimers();
  assert.equal(g.run('S.over && S.returned'), true);
  assert.match(g.el('ovBody').innerHTML, /帰還/);
  assert.ok(g.run('META.shards') > 0);
});

test('深層の敵ほど強い', () => {
  const g = start();
  const a = g.run(`makeMonster('skel', 0, 0, 5)`), b = g.run(`makeMonster('skel', 0, 0, 20)`);
  assert.ok(b.hp > a.hp && b.atk > a.atk);
});

// ---------- 状態異常・遠距離 ----------
test('麻痺中は動けずターンだけ進む', () => {
  const g = start();
  floorAt(g, 1, 0);
  g.run('S.p.para = 2');
  const x = g.run('S.p.x'), t = g.run('S.turns');
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.p.x'), x);
  assert.equal(g.run('S.turns'), t + 1);
});

test('睡眠は攻撃されると目が覚め、回復薬で状態異常が治る', () => {
  const g = start();
  g.run(`S.p.sleep = 4; hurtPlayer(1, 'test')`);
  assert.equal(g.run('S.p.sleep'), 0);
  g.run('S.p.para = 0; S.p.conf = 3; S.p.poison = 3; S.p.potions = 1; usePotion()');
  assert.equal(g.run('S.p.conf'), 0);
  assert.equal(g.run('S.p.poison'), 0);
});

test('投げ星は1つ減り、弓なら減らずに何度でも撃てる', () => {
  const g = start();
  const [x, y] = floorAt(g, 2, 0);
  floorAt(g, 1, 0);
  g.run(`S.enemies.push(makeMonster('golem', ${x}, ${y}, 7)); S.enemies[0].awake = false; S.p.stars = 2; computeFov()`);
  const hp = g.run('S.enemies[0].hp');
  g.run('fire()');
  assert.equal(g.run('S.p.stars'), 1);
  assert.ok(g.run('S.enemies[0].hp') < hp);
  g.run(`setEquip('weapon', 'bow'); S.enemies[0].x = ${x}; S.enemies[0].y = ${y}; computeFov(); fire()`);
  assert.equal(g.run('S.p.stars'), 1);
});

test('遠距離攻撃する敵は離れていても撃ってくる', () => {
  const g = start();
  const [x, y] = floorAt(g, 3, 0);
  floorAt(g, 1, 0); floorAt(g, 2, 0);
  g.run(`S.enemies.push(Object.assign(makeMonster('imp', ${x}, ${y}, 4), { awake: true })); computeFov()`);
  const hp = g.run('S.p.hp');
  let hit = false;
  for (let i = 0; i < 30 && !hit; i++) {
    g.run(`S.enemies[0].x = ${x}; S.enemies[0].y = ${y}; S.p.hp = ${hp}; enemiesAct()`);
    hit = g.run('S.p.hp') < hp;
  }
  assert.ok(hit);
});

// ---------- 金貨・商人・宝箱・イベント・仲間 ----------
test('金貨袋を拾うと所持金が増える', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.items.push({ kind: 'gold', amt: 25, x: ${x}, y: ${y} })`);
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.p.gold'), 25);
});

test('商人にぶつかると店が開き、ターンは進まず、金貨で買える', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: 'merchant', x: ${x}, y: ${y}, stock: makeStock(3) }]; S.p.gold = 100; S.p.potions = 0`);
  const t = g.run('S.turns');
  g.run('playerAct(1, 0)');
  assert.equal(g.overlayTitle(), '旅の商人');
  assert.equal(g.run('S.turns'), t);
  g.press('回復薬');
  assert.equal(g.run('S.p.potions'), 1);
  assert.equal(g.run('S.p.gold'), 70);
  assert.ok(g.run('!!META.ach.shopper'));
  g.run('S.p.gold = 0; showShop(S.npcs[0])');
  const btn = g.el('ovButtons').children.find(b => b.textContent.includes('回復薬'));
  assert.equal(btn.disabled, true, 'お金が足りないと買えない');
});

test('商人は4階ごと（B3F・B7F…）にいて、通り抜けられない', () => {
  const g = start();
  for (const d of [3, 7, 11]) { g.run(`newFloor(${d})`); assert.ok(g.run(`S.npcs.some(n => n.kind === 'merchant')`), `B${d}F`); }
  g.run('newFloor(4)');
  assert.ok(!g.run(`S.npcs.some(n => n.kind === 'merchant')`));
  // 通り抜けられない（ぶつかっても位置が変わらない）
  g.run('newFloor(3)');
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: 'merchant', x: ${x}, y: ${y}, stock: makeStock(3) }]; S.enemies = []`);
  const px = g.run('S.p.x');
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.p.x'), px);
});

test('宝箱は鍵がないと開かず、鍵を使うと開く', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: 'chest', x: ${x}, y: ${y} }]; S.p.keys = 0`);
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.npcs.length'), 1);
  g.run('S.p.keys = 1; playerAct(1, 0)');
  assert.equal(g.run('S.npcs.length'), 0);
  assert.equal(g.run('S.p.keys'), 0);
  assert.ok(g.run(`S.items.some(i => i.kind === 'equip') || S.p.gold > 0`));
});

test('呪いの祭壇で血を捧げると最大HPが減って攻撃が上がる', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: 'altar', x: ${x}, y: ${y} }]`);
  const hp = g.run('S.p.maxHp'), atk = g.run('S.p.atk');
  g.run('playerAct(1, 0)');
  g.press('血を捧げる');
  assert.equal(g.run('S.p.maxHp'), hp - 6);
  assert.equal(g.run('S.p.atk'), atk + 2);
  assert.equal(g.run('S.npcs.length'), 0, '1回だけ');
});

test('灯りの泉はHPと灯油を回復する', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: 'spring', x: ${x}, y: ${y} }]; S.p.hp = 1; S.p.oil = 10`);
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.p.hp'), g.run('S.p.maxHp'));
  assert.ok(g.run('S.p.oil') >= 88, '灯油+80（1ターン分減る）');
});

test('賭けの祠は20Gかかり、足りないと何も起きない', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: 'shrine', x: ${x}, y: ${y} }]; S.p.gold = 10`);
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.npcs.length'), 1);
  g.run('S.p.gold = 30; playerAct(1, 0)');
  assert.equal(g.run('S.npcs.length'), 0);
  assert.ok(g.run('S.p.gold') <= 10 || g.run('S.p.gold') >= 70);
});

test('檻を開けると仲間になり、隣の敵を攻撃してついてくる', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: 'cage', x: ${x}, y: ${y} }]`);
  g.run('playerAct(1, 0)');
  assert.ok(g.run('!!S.pet'));
  // 仲間の隣に敵を置くと攻撃する
  const [ex, ey] = g.run(`(() => { const x = S.pet.x + 1, y = S.pet.y; S.map[idx(x, y)] = FLOOR; S.enemies.push(makeMonster('skel', x, y, 3)); return [x, y]; })()`);
  const hp = g.run('S.enemies[0].hp');
  g.run('S.enemies[0].awake = false; S.enemies[0].stun = 5; petAct()');
  assert.ok(g.run('S.enemies.length === 0 || S.enemies[0].hp < ' + hp));
  // 階を降りるとついてくる
  g.run('newFloor(2)');
  assert.ok(g.run('Math.abs(S.pet.x - S.p.x) + Math.abs(S.pet.y - S.p.y) <= 2'));
});

test('仲間のいるマスへ進むと入れ替わる', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.pet = { kind: 'dog', name: '灯り犬', ch: '🐕', x: ${x}, y: ${y}, hp: 20, maxHp: 20, atk: 3 }`);
  const px = g.run('S.p.x');
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.p.x'), px + 1);
  assert.equal(g.run('S.pet.x'), px);
});

// ---------- 記録 ----------
test('冒険が終わると灯りの欠片がもらえ、強化に使える', () => {
  const g = start();
  g.run(`S.depth = 4; S.kills = 5; S.over = true; finishRun()`);
  assert.equal(g.run('META.shards'), 4 * 2 + 5);
  g.run(`META.shards = 100; showUpgrades()`);
  g.press('体力');
  assert.equal(g.run('META.upg.hp'), 1);
  assert.equal(g.run('META.shards'), 100 - 8);
});

test('実績は一度だけ達成され、欠片が10もらえる', () => {
  const g = start();
  const s = g.run('META.shards');
  g.run(`unlock('b5'); unlock('b5')`);
  assert.equal(g.run('META.shards'), s + 10);
});

// ---------- 通しプレイ ----------
test('自動操作で何度遊んでもエラーが出ない（各職業・今日の迷宮）', () => {
  const g = loadGame({ seed: 7 });
  const out = g.run(`(() => {
    const res = [];
    for (const [k, mode] of [['warrior','normal'],['thief','normal'],['mage','normal'],['warrior','daily'],['thief','normal'],['mage','normal']]) {
      hideOverlay(); newGame(k, mode);
      for (let step = 0; step < 3000 && !S.over; step++) {
        busy = false;
        const p = S.p;
        if (S.offerEquip) { const it = S.offerEquip; S.offerEquip = null; if (S.items.includes(it)) takeEquip(it); }
        while (S.picks > 0) { learnSkill(skillChoices()[0]); S.picks--; S.pickOffer = null; }
        if (p.hp < p.maxHp * 0.35 && p.potions > 0) { usePotion(); continue; }
        if (p.oil < 30 && p.oils > 0) { useOil(); continue; }
        const adj = S.enemies.filter(e => Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1);
        if (adj.length >= 2 && p.bombs > 0) { useBomb(); continue; }
        if (adj.length) { playerAct(adj[0].x - p.x, adj[0].y - p.y); continue; }
        const st = S.map.indexOf(STAIRS); const bo = S.enemies.find(e => e.guard) || S.enemies[0] || p;
        const goal = st >= 0 ? [st % W, (st / W) | 0] : [bo.x, bo.y];
        const dd = bfs(S.map, goal[0], goal[1]); let best = null, bd = 1e9;
        for (const [dx, dy] of DIRS) { const v = dd[idx(p.x + dx, p.y + dy)]; if (v >= 0 && v < bd && walkable(p.x + dx, p.y + dy)) { bd = v; best = [dx, dy]; } }
        if (!best || !playerAct(best[0], best[1])) waitTurn();
      }
      res.push(S.depth);
    }
    return res;
  })()`);
  assert.equal(out.length, 6);
  assert.ok(out.every(d => d >= 1));
});

// ---------- 未鑑定アイテム・持ち物袋 ----------
test('謎の薬・巻物は拾うと持ち物袋に入り、見た目の名前で表示される', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.items = [{ kind: 'mpotion', t: 'heal', x: ${x}, y: ${y} }]`);
  g.run('playerAct(1, 0)');
  assert.deepEqual(g.run('S.p.bag'), [{ kind: 'mpotion', t: 'heal' }]);
  const look = g.run(`S.ids.looks['mpotion:heal']`);
  assert.ok(look.endsWith('の薬'));
  assert.equal(g.run('bagName(S.p.bag[0])'), look);
  assert.equal(g.el('bagN').textContent, 1);
});

test('見た目と正体の組み合わせは冒険ごとに変わり、種類ごとに重複しない', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 6; seed++) {
    const g = start({ seed });
    const looks = g.run(`Object.keys(MPOTIONS).map(t => S.ids.looks['mpotion:' + t])`);
    assert.equal(new Set(looks).size, looks.length);
    seen.add(looks.join());
  }
  assert.ok(seen.size > 1);
});

test('使うと正体がわかり、同じ見た目のものも本当の名前になる', () => {
  const g = start();
  g.run(`S.p.bag = [{ kind: 'mpotion', t: 'might' }, { kind: 'mpotion', t: 'might' }]; S.p.atk = 4`);
  const t = g.run('S.turns');
  g.run('useBagItem(0)');
  assert.equal(g.run('S.p.atk'), 5);
  assert.equal(g.run('S.turns'), t + 1, '使うと1ターン進む');
  assert.equal(g.run('bagName(S.p.bag[0])'), '力の薬');
});

test('悪い薬は状態異常になる', () => {
  const g = start();
  g.run(`S.p.bag = [{ kind: 'mpotion', t: 'poison' }, { kind: 'mpotion', t: 'confuse' }]`);
  g.run('useBagItem(0)');
  assert.ok(g.run('S.p.poison') > 0);
  g.run('useBagItem(0)');
  assert.ok(g.run('S.p.conf') > 0);
});

test('持ち物袋は8個までで、いっぱいだと拾えない', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.p.bag = Array.from({ length: BAG_MAX }, () => ({ kind: 'mscroll', t: 'teleport' })); S.items = [{ kind: 'mpotion', t: 'heal', x: ${x}, y: ${y} }]`);
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.p.bag.length'), 8);
  assert.equal(g.run('S.items.length'), 1, '床に残る');
});

test('鑑定の巻物は袋の未鑑定品を1種類鑑定する', () => {
  const g = start();
  g.run(`S.p.bag = [{ kind: 'mscroll', t: 'identify' }, { kind: 'mpotion', t: 'sleep' }]`);
  g.run('useBagItem(0)');
  assert.equal(g.run('bagName(S.p.bag[0])'), '眠り薬');
  assert.equal(g.run('S.p.sleep || 0'), 0, '鑑定しただけでは飲まない');
});

test('眠りの巻物は見えている敵を眠らせる', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.enemies = [makeMonster('rat', ${x}, ${y}, 1)]; S.enemies[0].awake = true; computeFov(); S.p.bag = [{ kind: 'mscroll', t: 'slumber' }]`);
  g.run('useBagItem(0)');
  assert.ok(g.run('S.enemies[0].stun') >= 5);
});

test('🎒ボタンで袋が開き、選んで使える', () => {
  const g = start();
  g.run(`S.p.bag = [{ kind: 'mpotion', t: 'light' }]; S.p.oil = 10; updateHud()`);
  g.el('bagBtn').click();
  assert.equal(g.overlayTitle(), '🎒 持ち物袋');
  g.press('🧴');
  g.press('飲む');
  assert.ok(g.run('S.p.oil') >= 88, '灯油+80（1ターン分減る）');
  assert.equal(g.run('S.p.bag.length'), 0);
});

// ---------- 装備の強化と呪い ----------
test('床の装備の強化値は装備するまでわからず、装備すると攻撃に加わる', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.items = [{ kind: 'equip', eq: 'sword2', plus: 2, cursed: false, known: false, x: ${x}, y: ${y} }]`);
  assert.equal(g.run('eqLabel(S.items[0])'), '⚔️ 鋼の剣？');
  const atk = g.run('pAtk()');
  g.run('playerAct(1, 0)');
  assert.equal(g.run('pAtk()'), atk + 3 + 2);
  assert.equal(g.run(`eqLabel(curEquip('weapon'))`), '⚔️ 鋼の剣+2');
});

test('呪われた装備は外せず、解呪の巻物で外せるようになる', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.items = [{ kind: 'equip', eq: 'leather', plus: -2, cursed: true, known: false, x: ${x}, y: ${y} }]`);
  const def = g.run('pDef()');
  g.run('playerAct(1, 0)');
  assert.equal(g.run('pDef()'), def + 1 - 2);
  assert.ok(g.run('!!META.ach.cursed'));
  g.run(`S.items = [{ kind: 'equip', eq: 'chain', plus: 0, cursed: false, known: true, x: S.p.x, y: S.p.y }]; offerEquip(S.items[0]); showEquipOffer()`);
  const btn = g.el('ovButtons').children.find(b => b.textContent === '持ち替える');
  assert.equal(btn.disabled, true, '呪われていると持ち替えられない');
  g.press('置いていく');
  g.run(`S.p.bag = [{ kind: 'mscroll', t: 'uncurse' }]; useBagItem(0)`);
  assert.equal(g.run(`S.p.eqm.armor.cursed`), false);
  assert.equal(g.run('pDef()'), def + 1, 'マイナスの強化値は0に戻る');
  g.run('offerEquip(S.items[0]); showEquipOffer()');
  g.press('持ち替える');
  assert.equal(g.run('S.p.eq.armor'), 'chain');
});

test('強化の巻物で装備を+1でき、+3が上限', () => {
  const g = start();
  g.run(`setEquip('weapon', 'dagger', { plus: 2, cursed: false }); S.p.bag = [{ kind: 'mscroll', t: 'enhance' }, { kind: 'mscroll', t: 'enhance' }]`);
  g.run('useBagItem(0)');
  assert.equal(g.overlayTitle(), '強化の巻物');
  g.press('武器');
  assert.equal(g.run('S.p.eqm.weapon.plus'), 3);
  assert.ok(g.run('!!META.ach.plus3'));
  g.run('useBagItem(0)');
  const btn = g.el('ovButtons').children.find(b => b.textContent.includes('武器'));
  assert.equal(btn.disabled, true, '+3以上には強化できない');
});

test('装飾品の強化値は最大HPに効き、外すと元に戻る', () => {
  const g = start();
  const hp = g.run('S.p.maxHp');
  g.run(`setEquip('charm', 'owleye', { plus: 2, cursed: false })`);
  assert.equal(g.run('S.p.maxHp'), hp + 6);
  g.run(`setEquip('charm', null)`);
  assert.equal(g.run('S.p.maxHp'), hp);
});

test('商人で鑑定・解呪・鍛冶ができる', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: 'merchant', x: ${x}, y: ${y}, stock: makeStock(3) }]; S.p.gold = 500;
    S.p.bag = [{ kind: 'mpotion', t: 'heal' }]; setEquip('weapon', 'dagger', { plus: -1, cursed: true })`);
  g.run('playerAct(1, 0)');
  g.press('🔍 鑑定');
  assert.equal(g.run('bagName(S.p.bag[0])'), '癒しの薬');
  g.press('🕯️ 解呪');
  assert.equal(g.run('S.p.eqm.weapon.cursed'), false);
  g.press('⚒️ 鍛冶');
  g.press('武器');
  assert.equal(g.run('S.p.eqm.weapon.plus'), 1);
  assert.equal(g.run('S.p.gold'), 500 - 20 - 40 - 80);
  assert.equal(g.overlayTitle(), '旅の商人');
});

test('生成される装備には強化値や呪いがつくことがある', () => {
  const g = start();
  const r = g.run(`Array.from({ length: 400 }, () => rollEquip(8))`);
  assert.ok(r.some(e => e.cursed && e.plus < 0));
  assert.ok(r.some(e => e.plus >= 2));
  assert.ok(r.every(e => e.known === false && e.plus >= -2 && e.plus <= 3));
  assert.ok(g.run(`Array.from({ length: 200 }, () => rollEquip(1)).every(e => !e.cursed)`), 'B1Fでは呪われない');
});

test('古いセーブ（袋・強化値なし）も続きから遊べる', () => {
  const g = start();
  g.run(`const o = JSON.parse(JSON.stringify(S)); delete o.p.bag; delete o.p.eqm; delete o.ids; resume(o)`);
  assert.deepEqual(g.run('S.p.bag'), []);
  assert.equal(g.run('pAtk()'), g.run('S.p.atk'));
  assert.ok(g.run(`typeof S.ids.looks['mscroll:enhance'] === 'string'`));
});

// ---------- 実行 ----------
(async () => {
  let pass = 0, fail = 0;
  const only = process.argv[2];
  for (const t of tests) {
    if (only && !t.name.includes(only)) continue;
    try { await t.fn(); pass++; console.log(`  ✓ ${t.name}`); }
    catch (e) { fail++; console.log(`  ✗ ${t.name}\n    ${String(e.stack || e).split('\n').slice(0, 4).join('\n    ')}`); }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
