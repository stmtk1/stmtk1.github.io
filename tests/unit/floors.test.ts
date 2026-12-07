// 罠・隠し部屋・番人・ボス・深層のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { fixRnd, floorAt, start } from "./support.ts";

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

test('照らしただけでは罠は見つからず、毎ターン15%で見つかる', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.traps.push({ kind: 'gas', x: ${x}, y: ${y}, found: false }); computeFov()`);
  assert.equal(g.run('S.traps[0].found'), false, '照らしただけでは見つからない');
  fixRnd(g, 0.16);
  g.run('searchTraps(false)');
  assert.equal(g.run('S.traps[0].found'), false, '15%を外れた');
  fixRnd(g, 0.14);
  g.run('searchTraps(false)');
  assert.equal(g.run('S.traps[0].found'), true);
  assert.ok(g.run("S.logs.some(l => l.msg.includes('毒ガスの罠を見つけた'))"));
});

test('待つと罠を調べて60%で見つかり、盗賊は+15%', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.traps.push({ kind: 'gas', x: ${x}, y: ${y}, found: false }); computeFov()`);
  fixRnd(g, 0.59);
  g.run('searchTraps(true)');
  assert.equal(g.run('S.traps[0].found'), true);
  const t = start({ cls: 'thief' });
  t.run(`S.traps.push({ kind: 'gas', x: ${x}, y: ${y}, found: false }); computeFov()`);
  fixRnd(t, 0.29);
  t.run('searchTraps(false)');
  assert.equal(t.run('S.traps[0].found'), true, '盗賊は歩いていても30%');
  t.run(`S.traps[0].found = false; S.cls = 'ninja'; S.traps[0].found = false`);
  t.run('searchTraps(false)');
  assert.equal(t.run('S.traps[0].found'), true, '忍も盗賊と同じ');
});

test('待つボタン（waitTurn）は罠を調べる扱いになる', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.traps.push({ kind: 'gas', x: ${x}, y: ${y}, found: false }); S.enemies = []`);
  fixRnd(g, 0.5);
  g.run('waitTurn()');
  assert.equal(g.run('S.traps[0].found'), true, '50% < 60%');
});

test('遠い罠・照らしていない罠・職業のない古いセーブでも、罠探しは動く', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.traps.push({ kind: 'gas', x: ${x}, y: ${y}, found: false }, { kind: 'spike', x: S.p.x + 5, y: S.p.y, found: false }); computeFov(); vis[idx(${x}, ${y})] = 0`);
  fixRnd(g, 0);
  g.run("S.cls = 'old'; searchTraps(true)");
  assert.deepEqual(g.run('S.traps.map(t => t.found)'), [false, false]);
});

test('見つけていない罠を歩いて踏むと作動する（照らしていても必ず見つかるわけではない）', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.traps.push({ kind: 'spike', x: ${x}, y: ${y}, found: false }); S.p.hp = S.p.maxHp; computeFov()`);
  fixRnd(g, 0.9);
  g.run('playerAct(1, 0)');
  assert.ok(g.run('S.p.hp < S.p.maxHp'));
  assert.equal(g.run('S.traps.length'), 0);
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
