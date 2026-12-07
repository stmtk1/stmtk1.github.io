// 金貨・商人・宝箱・イベント部屋・仲間のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { floorAt, start } from "./support.ts";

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
  const btn = g.button('回復薬');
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
