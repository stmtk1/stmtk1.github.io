// 敵の特徴・湧き・特殊な階・罠の種類のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { floorAt, putEnemy, seqRnd, start } from "./support.ts";

// enemyAttack の乱数: [回避判定, ダメージの揺れ, 追加効果の判定...]
const HIT_AND_EFFECT = [0.99, 0.5, 0.0, 0.0, 0.0];

for (const [kind, key, label] of [
  ["moth", "sleep", "眠り蛾は攻撃で眠らせる"],
  ["shroom", "conf", "惑わし茸は攻撃で混乱させる"],
  ["lizard", "para", "雷トカゲは攻撃で麻痺させる"],
  ["snake", "poison", "毒ヘビは攻撃で毒にする"],
] as const) {
  test(label, () => {
    const g = start();
    putEnemy(g, kind, 1, 0);
    seqRnd(g, HIT_AND_EFFECT);
    g.run("enemyAttack(S.enemies[0])");
    assert.ok(g.run(`S.p.${key}`) > 0);
  });
}

test("灯喰らい（番人）は攻撃で灯油を吸う", () => {
  const g = start();
  putEnemy(g, "spider", 1, 0);
  g.run("S.p.oil = 100");
  seqRnd(g, HIT_AND_EFFECT);
  g.run("enemyAttack(S.enemies[0])");
  assert.equal(g.run("S.p.oil"), 100 - 12);
});

test("回避に成功するとダメージを受けない", () => {
  const g = start({ cls: "thief" });
  putEnemy(g, "skel", 1, 0);
  const hp = g.run("S.p.hp");
  seqRnd(g, [0.1]);
  g.run("enemyAttack(S.enemies[0])");
  assert.equal(g.run("S.p.hp"), hp);
});

test("石くれ（slow）は2ターンに1回しか動かない", () => {
  const g = start();
  for (let dx = 1; dx <= 6; dx++) floorAt(g, dx, 0);
  putEnemy(g, "golem", 6, 0);
  const moves: number[] = [];
  for (let i = 0; i < 4; i++) {
    g.run("S.turns++; enemiesAct()");
    moves.push(g.run("S.enemies[0].x"));
  }
  const steps = moves.filter((x, i) => x !== (i ? moves[i - 1] : g.run("S.p.x") + 6)).length;
  assert.equal(steps, 2);
});

test("さまよう灯（phase）は壁をすり抜けて近づく", () => {
  const g = start();
  const [x, y] = floorAt(g, 3, 0);
  g.run(`S.map[idx(${x - 1}, ${y})] = WALL; S.map[idx(${x - 2}, ${y})] = WALL`);
  putEnemy(g, "ghost", 3, 0);
  g.run("enemiesAct()");
  assert.equal(g.run("S.enemies[0].x"), x - 1, "壁のマスへ進める");
});

test("深淵の目は5ターンごとに眷属を呼ぶ", () => {
  const g = start();
  putEnemy(g, "boss", 3, 0, { cool: 4 });
  floorAt(g, 2, 0);
  floorAt(g, 4, 0);
  g.run("enemiesAct()");
  assert.equal(g.run("S.enemies.length"), 2);
  assert.ok(g.run("['bat', 'ghost', 'skel'].includes(S.enemies[1].kind)"));
});

test("眠っている敵は動かず、気づくと追ってくる", () => {
  const g = start();
  putEnemy(g, "rat", 2, 0, { awake: false });
  g.run("S.rule = 'calm'; enemiesAct()");
  assert.equal(g.run("S.enemies[0].awake"), false, "静寂の階では隣に来るまで起きない");
  g.run("S.rule = null; S.enemies[0].x = S.p.x + 1; enemiesAct()");
  assert.equal(g.run("S.enemies[0].awake"), true);
});

test("時間がたつと見えない場所に敵が湧き、群れの階では倍の頻度", () => {
  const g = start();
  g.run("spawnWanderer()");
  assert.equal(g.run("S.enemies.length"), 1);
  const far = g.run("Math.abs(S.enemies[0].x - S.p.x) + Math.abs(S.enemies[0].y - S.p.y)");
  assert.ok(far >= 8);
  assert.equal(g.run("visible(S.enemies[0].x, S.enemies[0].y)"), false);
  g.run("S.enemies = []; S.rule = 'swarm'; S.turns = 9; waitTurn()");
  assert.equal(g.run("S.turns"), 10);
  assert.ok(g.run("S.enemies.length") >= 1, "群れの階は10ターンごと");
});

test("宝物庫の階は敵が多く、装備品が必ずある", () => {
  const g = start();
  const found = g.run(`(() => {
    for (let i = 0; i < 400; i++) { newFloor(2 + (i % 3)); if (S.rule === 'treasure') return { equip: S.items.some(it => it.kind === 'equip'), enemies: S.enemies.length, depth: S.depth }; }
    return null;
  })()`);
  assert.ok(found, "宝物庫の階が生成される");
  assert.ok(found.equip);
  assert.ok(found.enemies >= Math.min(24, 6 + found.depth));
});

test("特殊な階はB2F以降で、番人・ボスの階にはならない", () => {
  const g = start();
  const rules: (string | null)[] = g.run("Array.from({ length: 20 }, (_, i) => (newFloor(i + 1), S.rule))");
  assert.equal(rules[0], null);
  assert.equal(rules[4], null);
  assert.equal(rules[9], null);
  assert.ok(rules.some((r) => r));
});

test("5階ごとの番人は灯喰らいか大サソリ、10階ごとは深淵の目", () => {
  const g = start();
  for (const d of [5, 15]) {
    g.run(`newFloor(${d})`);
    assert.ok(g.run("['spider', 'scorp'].includes(S.enemies.find(e => e.guard).kind)"), `B${d}F`);
  }
  for (const d of [10, 20]) {
    g.run(`newFloor(${d})`);
    assert.ok(g.run("S.enemies.some(e => e.kind === 'boss')"), `B${d}F`);
  }
});

test("深層（B11F〜）では深層の敵が出る", () => {
  const g = start();
  assert.ok(g.run("kindsFor(13).includes('shade') && kindsFor(13).includes('wyrm')"));
  assert.ok(!g.run("kindsFor(3).includes('shade')"));
});

for (const [kind, check, label] of [
  ["gas", "S.p.poison > 0", "毒ガスの罠で毒になる"],
  ["sleep", "S.p.sleep > 0", "眠りガスの罠で眠る"],
  ["spike", "S.p.hp < S.p.maxHp", "トゲの罠でダメージ"],
] as const) {
  test(label, () => {
    const g = start();
    const [x, y] = floorAt(g, 1, 0);
    g.run(`S.traps = [{ kind: '${kind}', x: ${x}, y: ${y} }]; S.p.hp = S.p.maxHp; stepOn(${x}, ${y})`);
    assert.ok(g.run(check));
    assert.equal(g.run("S.traps.length"), 0, "一度作動した罠は消える");
  });
}

test("警報の罠で敵がすべて目を覚まし、2体湧く", () => {
  const g = start();
  putEnemy(g, "rat", 5, 0, { awake: false });
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.traps = [{ kind: 'alarm', x: ${x}, y: ${y} }]; stepOn(${x}, ${y})`);
  assert.equal(g.run("S.enemies[0].awake"), true);
  assert.equal(g.run("S.enemies.length"), 3);
});

test("灯りが消えると2ターンごとに闇でダメージ", () => {
  const g = start();
  g.run("S.p.oil = 0; S.turns = 0; S.p.hp = 20");
  for (let i = 0; i < 4; i++) g.run("endTurn()");
  assert.equal(g.run("S.p.hp"), 18);
});

test("自然に湧く敵は1つの階で12体まで（群れの階は24体）", () => {
  const g = start();
  g.run("S.rule = null; S.floorTurn = 0; S.turns = 20; S.spawned = 0; S.enemies = []");
  for (let i = 1; i <= 14; i++) g.run(`S.turns = ${20 * i}; naturalSpawn()`);
  assert.equal(g.run("S.spawned"), 12);
  assert.ok(g.run("S.enemies.length") <= 12);
  g.run("S.turns = 21; S.spawned = 0; naturalSpawn()");
  assert.equal(g.run("S.spawned"), 0, "20ターンごとでなければ湧かない");
  g.run("S.rule = 'swarm'; S.spawned = 12; S.turns = 10; naturalSpawn()");
  assert.equal(g.run("S.spawned"), 13, "群れの階は10ターンごとで上限24");
  g.run("S.spawned = 24; S.turns = 30; naturalSpawn()");
  assert.equal(g.run("S.spawned"), 24);
});

test("同じ階に300ターン以上いると、湧く間隔が半分になり上限もなくなる（警告は1階に1回）", () => {
  const g = start();
  g.run("S.rule = null; S.floorTurn = 0; S.spawned = 12; S.turns = 290; naturalSpawn()");
  assert.equal(g.run("S.spawned"), 12, "300ターン前は上限のまま");
  g.run("S.turns = 300; naturalSpawn(); S.turns = 310; naturalSpawn()");
  assert.equal(g.run("S.spawned"), 14, "10ターンごとに湧く");
  assert.equal(g.run("S.logs.filter(l => l.msg.includes('闇の気配')).length"), 1);
  g.run("S.rule = 'swarm'; S.turns = 315; naturalSpawn()");
  assert.equal(g.run("S.spawned"), 15, "群れの階で長居すると5ターンごと");
  g.run("newFloor(2)");
  assert.deepEqual(g.run("[S.floorTurn, S.spawned]"), [315, 0], "階を降りると数え直す");
});

test("湧きの記録がない古いセーブでも再開でき、再開した時点から長居を数える", () => {
  const g = start();
  g.run("S.turns = 900; delete S.floorTurn; delete S.spawned; save(); S = null; resume(loadSave())");
  assert.equal(g.run("S.floorTurn"), 900);
  assert.equal(g.run("lingering()"), false);
  g.run("delete S.floorTurn; S.rule = null; S.turns = 20; naturalSpawn()");
  assert.equal(g.run("S.spawned"), 1, "floorTurn がなくても動く");
});

test("通常の敵は出始める階より深いほど強く、伸びは MON_GROWTH 倍（防御は2階ごとに+1）", () => {
  const g = start();
  assert.equal(g.run("MON_GROWTH"), 2);
  const base = g.run("makeMonster('rat', 0, 0, 1)");
  const deep = g.run("makeMonster('rat', 0, 0, 3)");
  const rat = g.run("MONSTERS.rat");
  assert.equal(base.hp, Math.round(rat.hp * 1.25));
  assert.equal(deep.hp, Math.round((rat.hp + 2 * 2 * 2) * 1.25));
  assert.equal(deep.atk, rat.atk + Math.round(2 * 2 * 0.75));
  assert.equal(deep.def, rat.def + 1);
  assert.equal(g.run("makeMonster('rat', 0, 0, 0).hp"), base.hp, "出始める階より浅くても弱くはならない");
  g.run("showRules(() => {})");
  assert.match(g.el("ovBody").innerHTML, /1階深くなるごとに、HPがおよそ\+5\.0、攻撃が\+1\.5、防御は2階ごとに\+1/);
});
