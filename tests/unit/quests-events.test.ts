// 階ごとのテーマ（氷・毒沼）・新しいイベント（囚われた冒険者・謎解きの扉・呪われた宝物庫）・
// 中ボス「精鋭」・深層の拡張・商人の依頼のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { fixRnd, floorAt, loadGame, putEnemy, seqRnd, start } from "./support.ts";

// ---------- 階ごとのテーマ ----------
test("氷の階では、歩くと確率で同じ向きにもう1マス滑る", () => {
  const g = start();
  floorAt(g, 1, 0); floorAt(g, 2, 0);
  g.run("S.rule = 'ice'; S.npcs = []; S.pet = null");
  const x0 = g.run("S.p.x");
  seqRnd(g, [0.1, 0.9]); // 滑る判定（30%未満）→ 以降は敵の判定など
  g.run("playerAct(1, 0)");
  assert.equal(g.run("S.p.x"), x0 + 2);
  assert.ok(g.run("S.logs.some(l => l.msg.includes('滑った'))"));
});

test("氷の階でも、滑らなかったときや先が壁・敵のときは1マスだけ進む", () => {
  const g = start();
  floorAt(g, 1, 0); floorAt(g, 2, 0);
  g.run("S.rule = 'ice'; S.npcs = []; S.pet = null");
  const x0 = g.run("S.p.x");
  fixRnd(g, 0.9); // 滑らない
  g.run("playerAct(1, 0)");
  assert.equal(g.run("S.p.x"), x0 + 1);
  // 先が壁なら滑らない
  g.run("S.map[idx(S.p.x + 2, S.p.y)] = WALL");
  floorAt(g, 1, 0);
  fixRnd(g, 0.1);
  g.run("playerAct(1, 0)");
  assert.equal(g.run("S.p.x"), x0 + 2);
  // 先に敵がいれば滑らない
  floorAt(g, 1, 0);
  putEnemy(g, "golem", 2, 0, { awake: false });
  g.run("playerAct(1, 0)");
  assert.equal(g.run("S.p.x"), x0 + 3);
});

test("氷の階で滑った先のアイテムを拾い、氷の階でなければ滑らない", () => {
  const g = start();
  const [x2, y2] = floorAt(g, 2, 0);
  floorAt(g, 1, 0);
  g.run(`S.rule = 'ice'; S.npcs = []; S.pet = null; S.items.push({ kind: 'bomb', x: ${x2}, y: ${y2} }); S.p.bombs = 0`);
  seqRnd(g, [0.1, 0.9]);
  g.run("playerAct(1, 0)");
  assert.equal(g.run("S.p.bombs"), 1);
  // 落とし穴に落ちたときは滑らない
  const g2 = start();
  const [px, py] = floorAt(g2, 1, 0); floorAt(g2, 2, 0);
  g2.run(`S.rule = 'ice'; S.npcs = []; S.pet = null; S.traps = [{ kind: 'pit', x: ${px}, y: ${py}, found: false }]`);
  g2.run("S.p.hp = 99; S.p.maxHp = 99");
  const d0 = g2.run("S.depth");
  g2.run("rnd = Math.random"); // 落とし穴なら滑る判定より先に止まる（迷宮生成には固定値を使わない）
  g2.run("playerAct(1, 0)");
  assert.equal(g2.run("S.depth"), d0 + 1, "落とし穴で下の階へ");
  // 階段に乗ったら滑らずに降りる
  const g4 = start();
  const [sx, sy] = floorAt(g4, 1, 0); floorAt(g4, 2, 0);
  g4.run(`S.rule = 'ice'; S.npcs = []; S.pet = null; S.map[idx(${sx}, ${sy})] = STAIRS`);
  const d4 = g4.run("S.depth");
  g4.run("(() => { let first = true; const r = rnd; rnd = () => first ? (first = false, 0.1) : r(); })()");
  g4.run("playerAct(1, 0)");
  assert.equal(g4.run("S.depth"), d4 + 1, "階段で滑り抜けない");
  // 氷でない階
  const g3 = start();
  floorAt(g3, 1, 0); floorAt(g3, 2, 0);
  g3.run("S.rule = null; S.npcs = []; S.pet = null");
  const x0 = g3.run("S.p.x");
  fixRnd(g3, 0.1);
  g3.run("playerAct(1, 0)");
  assert.equal(g3.run("S.p.x"), x0 + 1);
});

test("毒沼を踏むと毒になり、僧侶は平気", () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.swamp = [idx(${x}, ${y})]; S.p.poison = 0; S.npcs = []`);
  g.run("stepOn(" + x + ", " + y + ")");
  assert.equal(g.run("S.p.poison"), 3);
  g.run("S.p.poison = 5");
  g.run("stepOn(" + x + ", " + y + ")");
  assert.equal(g.run("S.p.poison"), 5, "長い毒は短くならない");
  const p = start({ cls: "priest" });
  const [px, py] = floorAt(p, 1, 0);
  p.run(`S.swamp = [idx(${px}, ${py})]; S.p.poison = 0`);
  p.run(`stepOn(${px}, ${py})`);
  assert.equal(p.run("S.p.poison"), 0);
  assert.ok(p.run("S.logs.some(l => l.msg.includes('平気'))"));
  // S.swamp がない古いセーブでも stepOn が動く
  p.run(`delete S.swamp; stepOn(${px}, ${py})`);
});

test("毒沼の階では部屋に毒沼ができ、ほかの階にはできない。毒沼の上にアイテムは置かれない", () => {
  const g = start();
  let found = false;
  for (let d = 2; d < 40 && !found; d++) {
    g.run(`newFloor(${d})`);
    if (g.run("S.rule") === "swamp") {
      found = true;
      assert.ok(g.run("S.swamp.length") > 0);
      assert.ok(g.run("S.swamp.every(i => S.map[i] === FLOOR)"));
      assert.ok(g.run("!S.items.some(it => S.swamp.includes(idx(it.x, it.y)))"));
      assert.ok(!g.run("S.swamp.includes(idx(S.p.x, S.p.y))"), "スタート地点は毒沼でない");
    } else assert.equal(g.run("S.swamp.length"), 0);
  }
  assert.ok(found, "毒沼の階が出る");
});

test("氷・毒沼の階を描画しても例外が出ない", () => {
  const g = start();
  g.run("S.rule = 'ice'; computeFov(); frame(performance.now())");
  g.run("S.rule = 'swamp'; S.swamp = [idx(S.p.x + 1, S.p.y)]; frame(performance.now())");
  g.run("delete S.swamp; frame(performance.now())");
});

// ---------- イベント：囚われた冒険者 ----------
function withNpc(kind: string, extra = "") {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: '${kind}', x: ${x}, y: ${y}${extra} }]`);
  return { g, x, y };
}

test("囚われた冒険者：ぶつかると選択が出て、ターンは進まず、立ち去れば残る", () => {
  const { g } = withNpc("captive");
  const t = g.run("S.turns");
  g.run("playerAct(1, 0)");
  assert.match(g.overlayTitle(), /囚われた冒険者/);
  assert.equal(g.run("S.turns"), t);
  g.press("立ち去る");
  assert.equal(g.run("S.npcs.length"), 1);
});

test("囚われた冒険者のお礼：回復薬2つ・金貨・地図と灯油", () => {
  const a = withNpc("captive");
  a.g.run("S.p.potions = 0; playerAct(1, 0)");
  seqRnd(a.g, [0.9, 0.0]);
  a.g.press("縄をほどく");
  assert.equal(a.g.run("S.p.potions"), 2);
  assert.equal(a.g.run("S.npcs.length"), 0);
  assert.ok(a.g.run("!!META.ach.rescue && S.used.captive === 1"));

  const b = withNpc("captive");
  b.g.run("S.p.gold = 0; playerAct(1, 0)");
  seqRnd(b.g, [0.9, 0.5]);
  b.g.press("縄をほどく");
  assert.equal(b.g.run("S.p.gold"), 30 + 5);

  const c = withNpc("captive");
  c.g.run("S.p.oil = 10; S.seen.fill(0); playerAct(1, 0)");
  seqRnd(c.g, [0.9, 0.9]);
  c.g.press("縄をほどく");
  assert.equal(c.g.run("S.p.oil"), 50);
  assert.ok(c.g.run("S.seen.filter(v => v).length") > 50, "地図がわかる");
});

test("囚われた冒険者は25%で魔物が化けていて、精鋭として襲ってくる", () => {
  const { g, x, y } = withNpc("captive");
  g.run("playerAct(1, 0)");
  fixRnd(g, 0.1);
  g.press("縄をほどく");
  assert.equal(g.run("S.npcs.length"), 0);
  const e = g.run(`S.enemies.find(e => e.x === ${x} && e.y === ${y})`);
  assert.ok(e && e.elite && e.awake);
  assert.ok(!g.run("META.ach.rescue"));
});

// ---------- イベント：謎解きの扉 ----------
test("謎解きの扉：正解すると装備品と金貨、選択肢の並びは保存される", () => {
  const { g, x, y } = withNpc("riddle", ", q: 1");
  g.run("S.p.gold = 0; playerAct(1, 0)");
  assert.match(g.overlayTitle(), /謎解きの扉/);
  assert.match(g.el("ovBody").innerHTML, /短くなり/);
  const order = g.run("S.npcs[0].order");
  assert.deepEqual([...order].sort(), [0, 1, 2]);
  g.press("立ち去る");
  g.run("playerAct(1, 0)");
  assert.deepEqual(g.run("S.npcs[0].order"), order, "立ち去っても並びは変わらない");
  g.press("ろうそく");
  assert.equal(g.run("S.npcs.length"), 0);
  assert.ok(g.run(`S.items.some(i => i.kind === 'equip' && i.x === ${x} && i.y === ${y})`));
  assert.equal(g.run("S.p.gold"), 20 + 3);
  assert.ok(g.run("!!META.ach.riddle && S.used.riddle === 1"));
});

test("謎解きの扉：間違えるとダメージを受けて扉が消え、HPは1残る", () => {
  const { g } = withNpc("riddle", ", q: 0");
  g.run("S.p.hp = 20; playerAct(1, 0)");
  g.press("椅子");
  assert.equal(g.run("S.p.hp"), 20 - 3);
  assert.equal(g.run("S.npcs.length"), 0);
  assert.ok(!g.run("S.items.some(i => i.kind === 'equip')"));
  const h = withNpc("riddle", ", q: 0");
  h.g.run("S.p.hp = 2; S.depth = 9; playerAct(1, 0)");
  h.g.press("犬");
  assert.equal(h.g.run("S.p.hp"), 1);
  assert.ok(!h.g.run("S.over"));
});

test("謎解きの扉：問題番号がない・壊れている古いデータは最初の問題になる", () => {
  const { g } = withNpc("riddle");
  g.run("playerAct(1, 0)");
  assert.match(g.el("ovBody").innerHTML, /朝は4本/);
  const b = withNpc("riddle", ", q: 99");
  b.g.run("playerAct(1, 0)");
  assert.match(b.g.el("ovBody").innerHTML, /朝は4本/);
  assert.equal(g.run("RIDDLES.every(r => r.a.length === 3)"), true);
});

// ---------- イベント：呪われた宝物庫 ----------
test("呪われた宝物庫：封印を解くと装備品2つと金貨、敵がすべて起きて3体湧く", () => {
  const { g } = withNpc("vault");
  putEnemy(g, "rat", 8, 8, { awake: false });
  g.run("S.p.gold = 0; playerAct(1, 0)");
  assert.match(g.overlayTitle(), /呪われた宝物庫/);
  for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) floorAt(g, dx, dy);
  g.press("封印を解く");
  assert.equal(g.run("S.npcs.length"), 0);
  assert.equal(g.run("S.items.filter(i => i.kind === 'equip').length"), 2);
  assert.equal(g.run("S.p.gold"), 40 + 5);
  assert.equal(g.run("S.enemies.length"), 4);
  assert.ok(g.run("S.enemies.every(e => e.awake)"));
  assert.ok(g.run("!!META.ach.vault && S.used.vault === 1"));
});

test("呪われた宝物庫：立ち去れば何も起きない。まわりに空きがなければ2つ目も同じマスに置く", () => {
  const { g, x, y } = withNpc("vault");
  g.run("playerAct(1, 0)");
  g.press("立ち去る");
  assert.equal(g.run("S.npcs.length"), 1);
  assert.equal(g.run("S.enemies.length"), 0);
  // まわりを壁で囲む（プレイヤーのいる左は空けたまま）
  g.run(`for (const [dx, dy] of [[1,0],[0,1],[0,-1]]) S.map[idx(${x} + dx, ${y} + dy)] = WALL`);
  assert.deepEqual(g.run("spotNear(S.npcs[0])"), [x, y]);
});

test("新しいイベントは番人・ボスのいない B2F 以降の階に置かれ、謎解きの扉には問題が決まっている", () => {
  const g = start();
  const seen = new Set<string>();
  for (let i = 0; i < 400 && seen.size < 3; i++) {
    const d = 2 + (i % 20);
    g.run(`newFloor(${d})`);
    for (const n of g.run("S.npcs") as { kind: string; q?: number }[]) {
      if (["captive", "riddle", "vault"].includes(n.kind)) {
        seen.add(n.kind);
        assert.ok(d % 5 !== 0, "番人・ボスの階にはない");
        if (n.kind === "riddle") assert.ok(typeof n.q === "number" && n.q >= 0 && n.q < 6);
      }
    }
  }
  assert.equal(seen.size, 3);
});

// ---------- 中ボス：精鋭 ----------
test("精鋭は B3F 以降の普通の階に出て、HP×2.5・攻撃+2・防御+1、階に着くと知らせが出る", () => {
  const g = start();
  let found = false;
  for (let i = 0; i < 80 && !found; i++) {
    const d = 3 + (i % 6);
    if (d === 5) continue;
    g.run(`newFloor(${d})`);
    const e = g.run("S.enemies.find(e => e.elite)");
    if (e) {
      found = true;
      assert.equal(g.run("S.enemies.filter(e => e.elite).length"), 1);
      assert.ok(g.run("S.logs.some(l => l.msg.includes('精鋭がいる'))"));
    }
  }
  assert.ok(found);
  for (const d of [1, 2, 5, 10]) {
    for (let i = 0; i < 10; i++) { g.run(`newFloor(${d})`); assert.ok(!g.run("S.enemies.some(e => e.elite)"), `B${d}F`); }
  }
  const base = g.run("makeMonster('skel', 1, 1, 4)");
  const el = g.run("makeElite(makeMonster('skel', 1, 1, 4))");
  assert.equal(el.maxHp, Math.round(base.hp * 2.5));
  assert.equal(el.atk, base.atk + 2);
  assert.equal(el.def, base.def + 1);
});

test("精鋭を倒すと経験値3倍と装備品が手に入り、名前は「精鋭の…」になる", () => {
  const g = start();
  putEnemy(g, "rat", 1, 0, { hp: 1, elite: true, def: 0 });
  g.run("S.p.xp = 0; S.p.next = 999");
  fixRnd(g, 0.99);
  g.run("playerAct(1, 0)");
  assert.equal(g.run("S.p.xp"), 2 * 3);
  assert.ok(g.run("S.items.some(i => i.kind === 'equip')"));
  assert.ok(g.run("S.logs.some(l => l.msg.includes('精鋭の苔ネズミを倒した'))"));
  assert.ok(g.run("!!META.ach.elite && S.used.elite === 1"));
});

test("精鋭の攻撃のログと、倒されたときの相手の名前に「精鋭の」がつく", () => {
  const g = start();
  putEnemy(g, "skel", 1, 0, { elite: true, atk: 99 });
  g.run("S.p.hp = 5");
  seqRnd(g, [0.99, 0.5]);
  g.run("enemyAttack(S.enemies[0])");
  assert.equal(g.run("S.killer"), "精鋭の骨の兵士");
  seqRnd(g, [0.0]);
  g.run("enemyAttack(S.enemies[0])");
  assert.ok(g.run("S.logs.some(l => l.msg.includes('精鋭の骨の兵士の攻撃をかわした'))"));
  g.run("computeFov(); frame(performance.now())"); // 王冠つきで描ける
});

// ---------- 深層 ----------
test("深層（B11F〜）には新しい敵と、深層だけの装備がある", () => {
  const g = start();
  assert.ok(!g.run("kindsFor(10)").includes("ghoul"));
  assert.ok(g.run("kindsFor(11)").includes("ghoul"));
  assert.ok(g.run("kindsFor(12)").includes("vamp"));
  assert.ok(g.run("Object.keys(EQUIPS).filter(k => EQUIPS[k].min > MAX_FLOOR).length") === 3);
  for (let i = 0; i < 50; i++) assert.ok(g.run("EQUIPS[randomEquip(10)].min <= 10"));
  // 吸灯鬼は灯油を吸う
  putEnemy(g, "vamp", 1, 0, { atk: 1 });
  g.run("S.p.oil = 50");
  seqRnd(g, [0.99, 0.5]);
  g.run("enemyAttack(S.enemies[0])");
  assert.equal(g.run("S.p.oil"), 40);
  assert.equal(g.run("equipDesc('wand')"), "攻撃+5・灯り+1マス・会心+10%");
});

test("深層の階は装備品が出やすい（60%）", () => {
  const g = start();
  const count = (d: number) => { let n = 0; for (let i = 0; i < 120; i++) { g.run(`newFloor(${d})`); if (g.run("S.rule !== 'treasure' && S.items.some(i => i.kind === 'equip' && !(S.secret && i.x >= S.secret.room.x && i.x < S.secret.room.x + S.secret.room.w && i.y >= S.secret.room.y && i.y < S.secret.room.y + S.secret.room.h))")) n++; } return n; };
  assert.ok(count(12) > count(4), "深層のほうが装備品のある階が多い");
});

// ---------- 商人の依頼 ----------
function merchant(depth = 3) {
  const g = start();
  g.run(`S.depth = ${depth}`);
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: 'merchant', x: ${x}, y: ${y}, stock: makeStock(${depth}) }]`);
  return g;
}

test("商人の「依頼を受ける」で2つの依頼から1つを選ぶと受けられ、ひとりにつき1つだけ", () => {
  const g = merchant();
  g.run("playerAct(1, 0)");
  g.press("依頼を受ける");
  assert.equal(g.overlayTitle(), "📜 商人の依頼");
  assert.equal(g.run("S.npcs[0].quests.length"), 2);
  assert.notEqual(g.run("S.npcs[0].quests[0].type"), g.run("S.npcs[0].quests[1].type"), "2つは違う種類");
  const quests = g.run("S.npcs[0].quests");
  g.press("もどる");
  g.press("依頼を受ける");
  assert.deepEqual(g.run("S.npcs[0].quests"), quests, "依頼の中身は変わらない");
  g.run("acceptQuest(S.npcs[0], S.npcs[0].quests[0])");
  assert.equal(g.overlayTitle(), "旅の商人");
  assert.equal(g.run("S.quest.type"), quests[0].type);
  assert.equal(g.run("S.quest.until"), 3 + 4);
  assert.equal(g.button("依頼").disabled, true);
  assert.match(g.button("依頼").textContent, /終えてから/);
  // 同じ商人からはもう受けられない
  g.run("S.quest = null; showShop(S.npcs[0])");
  assert.match(g.button("依頼").textContent, /受け済み/);
  assert.equal(g.button("依頼").disabled, true);
  g.run("acceptQuest(S.npcs[0], S.npcs[0].quests[1])");
  assert.equal(g.run("S.quest"), null);
});

test("依頼を押すボタンから受けると店に戻り、HUD に📜が出てメニューに依頼が載る", () => {
  const g = merchant();
  g.run("S.npcs[0].quests = [{ type: 'hunt', kind: 'rat', need: 3, have: 1, until: 7, gold: 55, item: 'bomb' }, { type: 'reach', need: 50, have: 0, until: 7, gold: 55, item: 'oil' }]");
  g.run("showQuests(S.npcs[0])");
  assert.match(g.el("ovBody").innerHTML, /苔ネズミを3体倒す/);
  assert.match(g.el("ovBody").innerHTML, /灯油50以上でB7Fに着く/);
  assert.match(g.el("ovBody").innerHTML, /55G＋💣 爆弾/);
  g.press("受ける：⚔️");
  assert.equal(g.overlayTitle(), "旅の商人");
  g.run("updateHud()");
  assert.match(g.el("floor").textContent, /📜/);
  g.run("hideOverlay(); showMenu()");
  assert.match(g.el("ovBody").innerHTML, /苔ネズミを3体倒す（1\/3）/);
  assert.match(g.el("ovBody").innerHTML, /B7Fに着くまで/);
});

test("討伐の依頼：決まった敵を倒すと数え、必要な数で達成して報酬をもらう", () => {
  const g = start();
  g.run("S.quest = { type: 'hunt', kind: 'rat', need: 2, have: 0, until: 5, gold: 50, item: 'bomb' }; S.p.gold = 0; S.p.bombs = 0");
  putEnemy(g, "bat", 1, 0, { hp: 1, def: 0 });
  fixRnd(g, 0.99);
  g.run("playerAct(1, 0)");
  assert.equal(g.run("S.quest.have"), 0, "違う敵は数えない");
  putEnemy(g, "rat", 1, 0, { hp: 1, def: 0 });
  g.run("playerAct(1, 0)");
  assert.equal(g.run("S.quest.have"), 1);
  putEnemy(g, "rat", 1, 0, { hp: 1, def: 0 });
  g.run("playerAct(1, 0)");
  assert.equal(g.run("S.quest"), null);
  assert.equal(g.run("S.p.gold"), 50);
  assert.equal(g.run("S.p.bombs"), 1);
  assert.ok(g.run("!!META.ach.quest && S.used.quest === 1"));
});

test("精鋭の依頼：精鋭を倒すと達成。報酬の品は回復薬・灯油・鍵もある", () => {
  for (const [item, key] of [["potion", "potions"], ["oil", "oils"], ["key", "keys"]]) {
    const g = start();
    g.run(`S.quest = { type: 'elite', need: 1, have: 0, until: 5, gold: 10, item: '${item}' }; S.p.${key} = 0`);
    putEnemy(g, "rat", 1, 0, { hp: 1, def: 0 });
    fixRnd(g, 0.99);
    g.run("playerAct(1, 0)");
    assert.ok(g.run("S.quest"), "精鋭でなければ数えない");
    putEnemy(g, "rat", 1, 0, { hp: 1, def: 0, elite: true });
    g.run("playerAct(1, 0)");
    assert.equal(g.run("S.quest"), null);
    assert.equal(g.run(`S.p.${key}`), 1, item);
  }
});

test("依頼の期限：討伐は期限の階に着くと失敗、灯油の依頼は灯油しだい、回復薬を使わない依頼は着けば達成", () => {
  const g = start();
  g.run("S.quest = { type: 'hunt', kind: 'rat', need: 3, have: 0, until: 4, gold: 10, item: 'bomb' }");
  g.run("newFloor(3)");
  assert.ok(g.run("S.quest"), "期限前はそのまま");
  g.run("newFloor(4)");
  assert.equal(g.run("S.quest"), null);
  assert.ok(g.run("S.logs.some(l => l.msg.includes('失敗'))"));

  g.run("S.quest = { type: 'reach', need: 50, have: 0, until: 5, gold: 10, item: 'bomb' }; S.p.oil = 49");
  g.run("newFloor(5)");
  assert.equal(g.run("S.quest"), null);
  assert.ok(g.run("S.logs.some(l => l.msg.includes('灯油が49しかなかった'))"));

  g.run("S.quest = { type: 'reach', need: 50, have: 0, until: 6, gold: 10, item: 'bomb' }; S.p.oil = 50; S.p.gold = 0");
  g.run("newFloor(6)");
  assert.equal(g.run("S.quest"), null);
  assert.equal(g.run("S.p.gold"), 10);

  g.run("S.quest = { type: 'nopotion', need: 1, have: 0, until: 7, gold: 10, item: 'bomb' }; S.p.gold = 0");
  g.run("newFloor(7)");
  assert.equal(g.run("S.quest"), null);
  assert.equal(g.run("S.p.gold"), 10);
});

test("回復薬を使わない依頼は、回復薬を使うと失敗する", () => {
  const g = start();
  g.run("S.quest = { type: 'nopotion', need: 1, have: 0, until: 7, gold: 10, item: 'bomb' }; S.p.potions = 1; S.p.hp = 1");
  g.run("usePotion()");
  assert.equal(g.run("S.quest"), null);
  assert.ok(g.run("S.logs.some(l => l.msg.includes('回復薬を使った'))"));
});

test("依頼の種類はすべて作られ、討伐はその階の敵、灯油は50以上", () => {
  const g = start();
  g.run("S.depth = 3");
  const types = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const q = g.run("makeQuest()");
    types.add(q.type);
    assert.equal(q.until, 7);
    assert.equal(q.gold, 40 + 15);
    assert.ok(["potion", "bomb", "oil", "key"].includes(q.item));
    if (q.type === "hunt") { assert.ok(g.run("kindsFor(3)").includes(q.kind)); assert.equal(q.need, 3); }
    if (q.type === "reach") assert.equal(q.need, 50);
  }
  assert.deepEqual([...types].sort(), ["elite", "hunt", "nopotion", "reach"]);
  assert.equal(g.run("questDue({ type: 'reach', until: 7 })"), "B7Fに着いたとき");
  assert.equal(g.run("questText({ type: 'elite', need: 1 })"), "👑 精鋭を1体倒す");
  assert.equal(g.run("questText({ type: 'nopotion', until: 7 })"), "🧪 B7Fに着くまで回復薬を使わない");
  assert.equal(g.run("questProgress({ type: 'reach' })"), "");
});

test("依頼は保存して再開しても残り、依頼・毒沼のない古いセーブは空で補われる", () => {
  const g = start();
  g.run("S.quest = { type: 'hunt', kind: 'rat', need: 3, have: 2, until: 7, gold: 10, item: 'bomb' }; S.swamp = [5]; save()");
  const saved = g.store["tomoshibi-save-v1"];
  const g2 = loadGame({ storage: { "tomoshibi-save-v1": saved } });
  g2.run("resume(loadSave())");
  assert.equal(g2.run("S.quest.have"), 2);
  assert.deepEqual(g2.run("S.swamp"), [5]);
  const old = JSON.parse(saved);
  delete old.quest; delete old.swamp;
  const g3 = loadGame({ storage: { "tomoshibi-save-v1": JSON.stringify(old) } });
  g3.run("resume(loadSave())");
  assert.equal(g3.run("S.quest"), null);
  assert.deepEqual(g3.run("S.swamp"), []);
  g3.run("hideOverlay(); showMenu()");
  assert.doesNotMatch(g3.el("ovBody").innerHTML, /依頼/);
});

// ---------- ルール解説・記録 ----------
test("ルール解説に新しい階・イベント・精鋭・深層・依頼が載っている", () => {
  const g = start();
  g.run("showRules()");
  const html = g.el("ovBody").innerHTML;
  for (const s of ["氷の階", "毒沼の階", "囚われた冒険者", "謎解きの扉", "呪われた宝物庫", "精鋭（中ボス）", "商人の依頼", "屍食い", "吸灯鬼", "星の杖", "竜鱗の鎧", "灯石の首飾り", "灯油が50以上", "HP×2.5"]) {
    assert.ok(html.includes(s), s);
  }
});

test("新しい機能は機能の記録と実績に載っている", () => {
  const g = start();
  const uses = g.run("USES.map(u => u[0])");
  for (const k of ["captive", "riddle", "vault", "quest", "elite"]) assert.ok(uses.includes(k), k);
  const ach = g.run("ACHS.map(a => a.id)");
  for (const k of ["rescue", "riddle", "vault", "elite", "quest"]) assert.ok(ach.includes(k), k);
});
