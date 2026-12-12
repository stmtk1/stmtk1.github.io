// 装備と、その強化・呪いのテスト
import test from "node:test";
import assert from "node:assert/strict";
import { floorAt, start } from "./support.ts";

type Equip = { eq: string; plus: number; cursed: boolean; known: boolean };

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
  const btn = g.button('持ち替える', true);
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
  const btn = g.button('武器');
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
  assert.ok(r.some((e: Equip) => e.cursed && e.plus < 0));
  assert.ok(r.some((e: Equip) => e.plus >= 2));
  assert.ok(r.every((e: Equip) => e.known === false && e.plus >= -2 && e.plus <= 3));
  assert.ok(g.run(`Array.from({ length: 200 }, () => rollEquip(1)).every(e => !e.cursed)`), 'B1Fでは呪われない');
});

test('古いセーブ（袋・強化値なし）も続きから遊べる', () => {
  const g = start();
  g.run(`const o = JSON.parse(JSON.stringify(S)); delete o.p.bag; delete o.p.eqm; delete o.ids; resume(o)`);
  assert.deepEqual(g.run('S.p.bag'), []);
  assert.equal(g.run('pAtk()'), g.run('S.p.atk'));
  assert.ok(g.run(`typeof S.ids.looks['mscroll:enhance'] === 'string'`));
});

test("装備の説明は、マイナスの攻撃・防御を符号つきで出し、攻撃のない装備には攻撃を書かない", () => {
  const g = start();
  g.run("EQUIPS.__test = { slot: 'weapon', name: '試し', ch: '?', atk: -1, def: -2, min: 1 }");
  assert.match(g.run("equipDesc('__test')"), /攻撃-1.*防御-2/);
  assert.ok(!g.run("equipDesc('fang')").includes("攻撃"));
});
