// 戦闘・成長・灯り・状態異常・遠距離攻撃のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { floorAt, start } from "./support.ts";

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
  assert.equal(g.run('S.p.skills.length'), 3, '初期技・固有技＋選んだ技');
  assert.ok(first.includes(g.run('SKILLS[S.p.skills[2]].name')));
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

test('投げ星は1つ減り、弓なら矢を1本使い、矢がなくなると投げ星を投げる', () => {
  const g = start();
  const [x, y] = floorAt(g, 2, 0);
  floorAt(g, 1, 0);
  g.run(`S.enemies.push(makeMonster('golem', ${x}, ${y}, 7)); S.enemies[0].awake = false; S.p.stars = 2; computeFov()`);
  const hp = g.run('S.enemies[0].hp');
  g.run('fire()');
  assert.equal(g.run('S.p.stars'), 1);
  assert.ok(g.run('S.enemies[0].hp') < hp);
  g.run(`setEquip('weapon', 'bow'); S.p.arrows = 1; S.enemies[0].x = ${x}; S.enemies[0].y = ${y}; computeFov(); fire()`);
  assert.deepEqual(g.run('[S.p.stars, S.p.arrows]'), [1, 0], '矢を1本使い、投げ星は減らない');
  g.run(`S.enemies[0].x = ${x}; S.enemies[0].y = ${y}; computeFov(); fire()`);
  assert.deepEqual(g.run('[S.p.stars, S.p.arrows]'), [0, 0], '矢がなければ投げ星を投げる');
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
