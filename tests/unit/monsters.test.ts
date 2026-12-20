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

test("深淵の目はプレイヤーのいるマスには眷属を呼ばない", () => {
  const g = start();
  putEnemy(g, "boss", 0, 1, { cool: 4 });
  // 深淵の目のまわりを壁にし、空きはプレイヤーのマスとその反対側の 1 マスだけにする
  g.run("for (const [dx, dy] of DIRS) S.map[idx(S.p.x + dx, S.p.y + 1 + dy)] = WALL");
  const [px, py] = g.run("[S.p.x, S.p.y]");
  floorAt(g, 0, 0);
  floorAt(g, 0, 2);
  g.run("enemiesAct()");
  assert.equal(g.run("S.enemies.length"), 2);
  assert.deepEqual(g.run("[S.enemies[1].x, S.enemies[1].y]"), [px, py + 2]);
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

test("闇は長くいるほど深まり、DARK_RAMP ターンごとに闇のダメージが1増える", () => {
  const g = start();
  assert.equal(g.run("DARK_RAMP"), 60);
  assert.deepEqual(g.run("[darkDmg(0), darkDmg(59), darkDmg(60), darkDmg(119), darkDmg(120), darkDmg(undefined)]"), [1, 1, 2, 2, 3, 1]);
  g.run("S.enemies = []; S.p.oil = 0; S.turns = 0; S.p.hp = 500; S.p.maxHp = 500; S.p.darkT = 59");
  g.run("endTurn()");
  assert.equal(g.run("S.p.darkT"), 60);
  assert.equal(g.run("S.p.hp"), 500, "奇数ターンは闇のダメージがない");
  g.run("endTurn()");
  assert.equal(g.run("S.p.hp"), 498, "闇に 61 ターン目で 2 ダメージ");
});

test("灯油が戻ると闇の深さは0に戻り、闇の深さのない古いセーブも再開でき0として扱う", () => {
  const g = start();
  g.run("S.enemies = []; S.p.oil = 5; S.p.darkT = 100; S.turns = 0; S.p.hp = 50; S.p.maxHp = 50");
  g.run("endTurn()");
  assert.equal(g.run("S.p.darkT"), 0);
  g.run("const old = JSON.parse(JSON.stringify(S)); delete old.p.darkT; old.p.oil = 0; old.turns = 1; resume(old)");
  assert.equal(g.run("S.p.darkT"), 0, "古いセーブは resume() で 0 が補われる");
  g.run("endTurn()");
  assert.equal(g.run("S.p.darkT"), 1);
  assert.equal(g.run("S.p.hp"), 49, "深さ0の闇は1ダメージ");
});

test("灯油が0のまま待ち続けると、HPは減る一方になる", () => {
  const g = start();
  g.run("S.enemies = []; S.p.oil = 0; S.turns = 0; S.p.hp = 20");
  for (let i = 0; i < 10; i++) g.run("waitTurn()");
  assert.equal(g.run("S.p.hp"), 15);
});
