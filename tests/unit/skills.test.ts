// 共通の技（使う技・常に効く技）のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { fixRnd, floorAt, putEnemy, start } from "./support.ts";

test("突進：最後に動いた方向へ進み、ぶつかった敵に2倍ダメージ", () => {
  const g = start({ cls: "thief", skills: ["dash"] });
  fixRnd(g, 0.5);
  for (const dx of [1, 2]) floorAt(g, dx, 0);
  putEnemy(g, "golem", 3, 0, { hp: 99, def: 0 });
  const x = g.run("S.p.x");
  const base = g.run("dmgCalc(pAtk(), 0)");
  g.run("S.lastDir = [1, 0]; useSkill('dash')");
  assert.equal(g.run("S.p.x"), x + 2, "敵の手前まで進む");
  assert.equal(g.run("99 - S.enemies[0].hp"), base * 2);
});

test("突進：壁に向かっては使えず、ターンも待ち時間も消費しない", () => {
  const g = start({ cls: "thief" });
  g.run("S.map[idx(S.p.x + 1, S.p.y)] = WALL; S.lastDir = [1, 0]");
  const t = g.run("S.turns");
  g.run("useSkill('dash')");
  assert.equal(g.run("S.turns"), t);
  assert.equal(g.run("S.p.cd.dash || 0"), 0);
});

test("火の玉：見えている一番近い敵に2倍ダメージ", () => {
  const g = start({ cls: "mage", skills: ["fireball"] });
  fixRnd(g, 0.5);
  putEnemy(g, "golem", 2, 0, { hp: 99, def: 0 });
  putEnemy(g, "golem", -3, 0, { hp: 99, def: 0 });
  const base = g.run("dmgCalc(pAtk(), 0)");
  g.run("computeFov(); useSkill('fireball')");
  assert.equal(g.run("99 - S.enemies[0].hp"), base * 2);
  assert.equal(g.run("S.enemies[1].hp"), 99, "遠いほうには当たらない");
});

test("閃光：見えている敵すべてが3ターン動けなくなる", () => {
  const g = start();
  g.run("learnSkill('flash')");
  putEnemy(g, "rat", 2, 0);
  putEnemy(g, "rat", 0, 2);
  g.run("computeFov(); useSkill('flash')");
  assert.ok(g.run("S.enemies.every(e => e.stun >= 2)"));
});

test("癒しの灯：灯油15を使ってHPを40%回復、毒も消す。灯油が足りないと使えない", () => {
  const g = start();
  g.run("learnSkill('heal'); S.p.hp = 1; S.p.poison = 5; S.p.oil = 50; useSkill('heal')");
  assert.equal(g.run("S.p.hp"), 1 + Math.ceil(g.run("S.p.maxHp") * 0.4));
  assert.equal(g.run("S.p.poison"), 0);
  assert.equal(g.run("S.p.oil"), 50 - 15 - 1, "使った分＋1ターン分");
  g.run("S.p.cd = {}; S.p.oil = 10; S.p.hp = 1");
  g.run("useSkill('heal')");
  assert.equal(g.run("S.p.hp"), 1);
});

test("灯火：同じ場所には置けず、4つ目を置くと一番古いものが消える", () => {
  const g = start();
  g.run("learnSkill('beacon')");
  for (let i = 0; i < 4; i++) g.run(`S.p.cd = {}; S.p.x += ${i ? 1 : 0}; S.map[idx(S.p.x, S.p.y)] = FLOOR; useSkill('beacon')`);
  assert.equal(g.run("S.beacons.length"), 3);
  const t = g.run("S.turns");
  g.run("S.p.cd = {}; useSkill('beacon')");
  assert.equal(g.run("S.turns"), t, "同じ場所には置けない");
});

test("地鳴り：周囲2マスの敵にダメージと足止め", () => {
  const g = start();
  g.run("learnSkill('quake')");
  putEnemy(g, "golem", 2, 0, { hp: 99 });
  putEnemy(g, "golem", 4, 0, { hp: 99 });
  g.run("useSkill('quake')");
  assert.ok(g.run("S.enemies[0].hp") < 99);
  assert.equal(g.run("S.enemies[1].hp"), 99, "3マス以上離れた敵には当たらない");
});

test("吸命：敵を倒すたびにHPが3回復", () => {
  const g = start();
  g.run("learnSkill('vampire'); S.p.hp = 5");
  putEnemy(g, "rat", 1, 0, { hp: 1 });
  g.run("playerAct(1, 0)");
  assert.equal(g.run("S.p.hp"), 8);
});

test("灯りの節約：灯油の減りが半分になる", () => {
  const g = start();
  g.run("learnSkill('thrift'); S.p.oil = 100; S.turns = 0");
  for (let i = 0; i < 10; i++) g.run("waitTurn()");
  assert.equal(g.run("S.p.oil"), 95);
});

test("会心：通常攻撃の20%が2倍ダメージ", () => {
  const g = start();
  fixRnd(g, 0.1);
  g.run("learnSkill('crit')");
  putEnemy(g, "golem", 1, 0, { hp: 99, def: 0 });
  const base = g.run("dmgCalc(pAtk(), 0)");
  g.run("playerAct(1, 0)");
  assert.equal(g.run("99 - S.enemies[0].hp"), base * 2);
});

test("夜目：照らせる範囲が1マス広がる", () => {
  const g = start();
  const r = g.run("lightRadius()");
  g.run("learnSkill('owl')");
  assert.equal(g.run("lightRadius()"), r + 1);
});

test("技ボタンは使う技だけ表示され、押すと使える", () => {
  const g = start({ skills: ["sweep", "warcry"] });
  g.run("learnSkill('vampire'); updateHud()");
  const box = g.el("skills");
  assert.equal(box.children.length, 2, "常に効く技はボタンにならない（薙ぎ払いと雄叫び）");
  putEnemy(g, "golem", 1, 0, { hp: 99 });
  box.children[0].click();
  assert.ok(g.run("S.p.cd.sweep") > 0);
});

test("技の候補は覚えていない技から3つ", () => {
  const g = start();
  const c: string[] = g.run("skillChoices()");
  assert.equal(c.length, 3);
  assert.equal(new Set(c).size, 3);
  assert.ok(!c.includes("sweep"));
});

test("狙撃・氷の槍は、見えている敵が何体いても一番近い敵を狙う", () => {
  for (const k of ["snipe", "frost"]) {
    const g = start({ cls: k === "snipe" ? "hunter" : "mage", skills: [k] });
    putEnemy(g, "golem", 3, 0, { hp: 99, def: 0 });
    putEnemy(g, "golem", -2, 0, { hp: 99, def: 0 });
    putEnemy(g, "golem", 0, 4, { hp: 99, def: 0 });
    g.run(`computeFov(); useSkill('${k}')`);
    assert.deepEqual(g.run("S.enemies.map(e => e.hp < 99)"), [false, true, false], k);
  }
});
