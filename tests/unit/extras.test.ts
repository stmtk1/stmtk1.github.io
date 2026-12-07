// アイテム・商人・宝箱・イベント・仲間の細かい挙動のテスト（基本は items / shop-events / equipment）
import test from "node:test";
import assert from "node:assert/strict";
import { fixRnd, floorAt, putEnemy, start } from "./support.ts";

const pickUpAt = (g: ReturnType<typeof start>, item: string) => {
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.items = [Object.assign(${item}, { x: ${x}, y: ${y} })]; playerAct(1, 0)`);
};

test("回復薬：HPを12＋最大HPの30%回復し、毒・麻痺・混乱を治す。なければ使えない", () => {
  const g = start();
  g.run("S.p.hp = 1; S.p.poison = 3; S.p.conf = 3; S.p.potions = 1; usePotion()");
  assert.equal(g.run("S.p.hp"), Math.min(g.run("S.p.maxHp"), 1 + 12 + Math.floor(g.run("S.p.maxHp") * 0.3)));
  assert.equal(g.run("S.p.poison + S.p.conf"), 0);
  assert.equal(g.run("S.usedPotion"), true);
  const t = g.run("S.turns");
  g.run("usePotion()");
  assert.equal(g.run("S.turns"), t, "0個なら何も起きない");
});

test("地図の巻物はその階の地図がわかる（隠し部屋は除く）", () => {
  const g = start();
  pickUpAt(g, "{ kind: 'scroll' }");
  assert.equal(g.run("S.map.every((t, i) => t === WALL || S.seen[i] || (S.secret && !S.secret.opened))"), true);
});

test("剣のかけら・盾のかけらで攻撃・防御が1ずつ上がる", () => {
  const g = start();
  const [atk, def] = [g.run("S.p.atk"), g.run("S.p.def")];
  pickUpAt(g, "{ kind: 'sword' }");
  g.run("S.p.x--");
  pickUpAt(g, "{ kind: 'shield' }");
  assert.equal(g.run("S.p.atk"), atk + 1);
  assert.equal(g.run("S.p.def"), def + 1);
});

test("拾ったアイテムは図鑑に記録され、全種類で収集家の実績", () => {
  const g = start();
  g.run("META.items = Object.fromEntries(Object.keys(ITEMS).filter(k => k !== 'key').map(k => [k, 1]))");
  pickUpAt(g, "{ kind: 'key' }");
  assert.ok(g.run("!!META.ach.collector"));
});

test("持ち物袋の品は捨てられる（ターンは進まない）", () => {
  const g = start();
  g.run("S.p.bag = [{ kind: 'mpotion', t: 'heal' }]; showBagItem(0)");
  const t = g.run("S.turns");
  g.press("捨てる");
  assert.equal(g.run("S.p.bag.length"), 0);
  assert.equal(g.run("S.turns"), t);
});

test("転移の巻物で別の床へ飛ぶ・召喚の巻物で敵が3体出る", () => {
  const g = start();
  const before = g.run("[S.p.x, S.p.y]");
  g.run("S.p.bag = [{ kind: 'mscroll', t: 'teleport' }, { kind: 'mscroll', t: 'summon' }]; useBagItem(0)");
  const after = g.run("[S.p.x, S.p.y]");
  assert.notDeepEqual(after, before);
  assert.equal(g.run("S.map[idx(S.p.x, S.p.y)]"), g.run("FLOOR"));
  g.run("S.enemies = []; for (const [dx, dy] of [[2,0],[-2,0],[0,2],[0,-2]]) S.map[idx(S.p.x + dx, S.p.y + dy)] = FLOOR; useBagItem(0)");
  assert.ok(g.run("S.enemies.length") >= 3);
});

test("癒しの薬は最大HP+2で全回復、灯りの薬は灯油+80", () => {
  const g = start();
  const max = g.run("S.p.maxHp");
  g.run("S.p.hp = 1; S.p.oil = 0; S.p.bag = [{ kind: 'mpotion', t: 'heal' }, { kind: 'mpotion', t: 'light' }]; useBagItem(0); useBagItem(0)");
  assert.equal(g.run("S.p.maxHp"), max + 2);
  assert.ok(g.run("S.p.hp") >= max + 1);
  assert.equal(g.run("S.p.oil"), 80 - 1);
});

test("眠り薬・混乱薬を飲むとその状態異常になる。飲んだあとは正体がわかる", () => {
  const g = start();
  g.run("S.p.bag = [{ kind: 'mpotion', t: 'sleep' }]; useBagItem(0)");
  assert.ok(g.run("S.p.sleep") > 0);
  assert.equal(g.run("isKnown({ kind: 'mpotion', t: 'sleep' })"), true);
});

test("すべての薬と巻物を見分けると「目利き」の実績", () => {
  const g = start();
  g.run("for (const k in BAG_DEFS) for (const t in BAG_DEFS[k]) identify(k, t)");
  assert.ok(g.run("!!META.ach.idall"));
});

test("宝箱の中身は装備品か、金貨と回復薬", () => {
  for (const [r, check] of [[0.1, "S.items.some(i => i.kind === 'equip')"], [0.9, "S.p.gold > 0 && S.p.potions > 2"]] as const) {
    const g = start();
    const [x, y] = floorAt(g, 1, 0);
    g.run(`S.npcs = [{ kind: 'chest', x: ${x}, y: ${y} }]; S.p.keys = 1; S.p.gold = 0`);
    fixRnd(g, r);
    g.run("playerAct(1, 0)");
    assert.ok(g.run(check), `rnd=${r}`);
    assert.equal(g.run("S.p.keys"), 0);
  }
});

test("賭けの祠の結果は乱数で決まる（攻撃+1・毒・灯油を吸われる など）", () => {
  for (const [r, check] of [[0.1, "S.p.atk === 5"], [0.7, "S.p.poison > 0"], [0.95, "S.p.oil <= 100"]] as const) {
    const g = start();
    const [x, y] = floorAt(g, 1, 0);
    g.run(`S.npcs = [{ kind: 'shrine', x: ${x}, y: ${y} }]; S.p.gold = 20; S.p.oil = 130`);
    fixRnd(g, r);
    g.run("playerAct(1, 0)");
    assert.ok(g.run(check), `rnd=${r}`);
    assert.equal(g.run("S.p.gold"), 0);
    assert.equal(g.run("S.npcs.length"), 0, "祠は一度きり");
  }
});

test("呪いの祭壇で灯りを捧げると防御が上がる", () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: 'altar', x: ${x}, y: ${y} }]; playerAct(1, 0)`);
  const def = g.run("S.p.def");
  g.press("灯りを捧げる");
  assert.equal(g.run("S.p.def"), def + 2);
});

test("仲間はHPが0になるといなくなる", () => {
  const g = start();
  putEnemy(g, "skel", 2, 0, { atk: 50 });
  g.run("S.pet = { kind: 'dog', name: '灯り犬', ch: '🐕', x: S.p.x + 1, y: S.p.y, hp: 1, maxHp: 20, atk: 3 }; hurtPet(S.enemies[0])");
  assert.equal(g.run("S.pet"), null);
});

test("商人の装備品は1つ限りで、買うと強化値0・呪いなしで手に入る", () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: 'merchant', x: ${x}, y: ${y}, stock: makeStock(3) }]; S.p.gold = 999; S.p.eq.weapon = null; S.p.eq.armor = null; S.p.eq.charm = null`);
  g.run("buy(S.npcs[0], 6)");
  const slot = g.run("EQUIPS[S.npcs[0].stock[6].eq].slot");
  assert.equal(g.run(`S.p.eq.${slot}`), g.run("S.npcs[0].stock[6].eq"));
  assert.deepEqual(g.run(`S.p.eqm.${slot}`), { plus: 0, cursed: false, seals: [] });
  assert.equal(g.run("S.npcs[0].stock[6].sold"), true);
});

test("持ち物袋がいっぱいだと強化の巻物は買えず、お金も減らない", () => {
  const g = start();
  g.run("S.p.gold = 100; S.p.bag = Array.from({ length: BAG_MAX }, () => ({ kind: 'mpotion', t: 'heal' })); const n = { kind: 'merchant', stock: makeStock(3) }; buy(n, 5)");
  assert.equal(g.run("S.p.gold"), 100);
  assert.equal(g.run("S.p.bag.length"), 8);
});

test("敵を倒すと35%で金貨を落とす", () => {
  const g = start();
  fixRnd(g, 0.2);
  g.run("S.p.gold = 0");
  putEnemy(g, "rat", 1, 0, { hp: 1 });
  g.run("playerAct(1, 0)");
  assert.ok(g.run("S.p.gold") > 0);
});
