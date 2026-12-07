// 永続強化（UPGRADES）の上限・費用・新しい強化の効果のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { loadGame, start } from "./support.ts";

test("強化の上限が広がっている（体力・灯油10、攻撃・防御6、回復薬4）", () => {
  const g = loadGame();
  assert.deepEqual(
    g.run("Object.fromEntries(['hp','oil','atk','def','potion'].map(k => [k, UPGRADES[k].max]))"),
    { hp: 10, oil: 10, atk: 6, def: 6, potion: 4 },
  );
});

test("これまでの上限までの費用は変わらず、その先は段階ごとに高くなる", () => {
  const g = loadGame();
  assert.deepEqual(g.run("[0,4,5,9].map(l => UPGRADES.hp.cost(l))"), [8, 40, 48, 80]);
  assert.deepEqual(g.run("[0,2,3,5].map(l => UPGRADES.atk.cost(l))"), [20, 60, 80, 120]);
  assert.deepEqual(g.run("[0,1,2,3].map(l => UPGRADES.potion.cost(l))"), [15, 35, 55, 75]);
  assert.equal(g.run("UPGRADES.ward.cost(0)"), 150);
});

test("古い上限まで上げていた強化も、続きから上げられる", () => {
  const g = loadGame();
  g.run("META.upg = { hp: 5, atk: 3 }; META.shards = 48; showUpgrades()");
  assert.equal(g.button("体力").disabled, false);
  assert.match(String(g.button("体力").textContent), /48欠片/);
  g.press("体力");
  assert.equal(g.run("META.upg.hp"), 6);
  assert.equal(g.run("META.shards"), 0);
  assert.equal(g.button("攻撃").disabled, true, "欠片が足りない");
});

test("強化画面に進み具合と、すべて最大までの残り欠片が出る", () => {
  const g = loadGame();
  g.run("showUpgrades()");
  const all = g.run("Object.values(UPGRADES).reduce((a, u) => a + u.max, 0)");
  const rest = g.run("upgradeRest()");
  assert.match(g.el("ovBody").innerHTML, new RegExp(`強化 0/${all}（すべて最大まであと ${rest} 欠片）`));
  g.run("for (const [k, u] of Object.entries(UPGRADES)) META.upg[k] = u.max; showUpgrades()");
  assert.equal(g.run("upgradeRest()"), 0);
  assert.match(g.el("ovBody").innerHTML, new RegExp(`強化 ${all}/${all}`));
  assert.ok(g.el("ovButtons").children.filter((b) => b.textContent !== "もどる").every((b) => b.disabled && String(b.textContent).includes("最大")));
});

test("爆弾・投げ星・路銀の強化は初期の持ち物を増やす", () => {
  const g = loadGame();
  g.run("META.upg = { bomb: 2, star: 3, gold: 5 }; hideOverlay(); newGame('thief')");
  assert.equal(g.run("S.p.bombs"), 2 + 2);
  assert.equal(g.run("S.p.stars"), 9);
  assert.equal(g.run("S.p.gold"), 75);
  g.run("META.upg = {}; newGame('warrior')");
  assert.equal(g.run("S.p.bombs"), 0);
  assert.equal(g.run("S.p.stars"), 0);
  assert.equal(g.run("S.p.gold"), 0);
});

test("修練の強化で得る経験値が増える（四捨五入）", () => {
  const g = start();
  g.run("S.p.xp = 0; S.p.next = 999; gainXp(10)");
  assert.equal(g.run("S.p.xp"), 10);
  g.run("META.upg = { xp: 5 }; hideOverlay(); newGame('warrior'); S.p.xp = 0; S.p.next = 999; gainXp(10)");
  assert.equal(g.run("S.p.xp"), 15);
  g.run("S.p.xp = 0; gainXp(3)");
  assert.equal(g.run("S.p.xp"), 5, "3×1.5=4.5 → 5");
});

test("欠片集めの強化で冒険の終わりの欠片が増える（端数切り捨て）", () => {
  const g = loadGame();
  g.run("META.upg = { shard: 3 }; hideOverlay(); newGame('warrior'); S.depth = 5; S.kills = 3; S.over = true; finishRun()");
  assert.equal(g.run("S.earned"), Math.floor(13 * 1.3));
});

test("ランタンの強化は灯油があるときだけ灯りの範囲を広げる", () => {
  const g = start();
  const base = g.run("lightRadius()");
  g.run("META.upg = { lantern: 2 }; hideOverlay(); newGame('warrior')");
  assert.equal(g.run("lightRadius()"), base + 1);
  g.run("S.p.oil = 0");
  assert.equal(g.run("lightRadius()"), 1.5);
});

test("冒険中にタイトルで強化を買っても、その冒険の修練・欠片集め・ランタンは変わらない", () => {
  const g = start();
  const base = g.run("lightRadius()");
  g.run("META.upg = { lantern: 2, xp: 5, shard: 5 }");
  assert.equal(g.run("lightRadius()"), base);
  assert.deepEqual(g.run("S.upg"), { xp: 0, shard: 0, lantern: 0 });
});

test("守りの護符は一度だけ、倒れてもHP30%で立ち上がる", () => {
  const g = loadGame();
  g.run("META.upg = { ward: 1 }; hideOverlay(); newGame('warrior')");
  assert.equal(g.run("S.p.ward"), 1);
  g.run("hurtPlayer(999, 'テスト')");
  assert.equal(g.run("S.over"), false);
  assert.equal(g.run("S.p.hp"), g.run("Math.ceil(S.p.maxHp * 0.3)"));
  assert.equal(g.run("S.p.ward"), 0);
  assert.ok(g.run("S.logs.some(l => l.msg.includes('守りの護符'))"));
  g.run("hurtPlayer(999, 'テスト')");
  assert.equal(g.run("S.over"), true, "二度目は倒れる");
});

test("聖者の復活の加護が先に使われ、護符はそのあとで使われる", () => {
  const g = loadGame();
  g.run("META.upg = { ward: 1 }; hideOverlay(); newGame('priest'); S.p.skills.push('revive')");
  g.run("hurtPlayer(999, 'テスト')");
  assert.equal(g.run("S.p.revived && S.p.ward === 1"), true);
  g.run("hurtPlayer(999, 'テスト')");
  assert.equal(g.run("S.p.ward"), 0);
  assert.equal(g.run("S.over"), false);
});

test("強化の前の古いセーブでも再開でき、冒険中の強化はなしとして扱う", () => {
  const g = start();
  g.run("delete S.upg; delete S.p.ward; delete S.p.gold; save(); S = null; resume(loadSave())");
  assert.equal(g.run("runUp('xp') + runUp('shard') + runUp('lantern')"), 0);
  g.run("S.p.xp = 0; S.p.next = 999; gainXp(10)");
  assert.equal(g.run("S.p.xp"), 10);
  g.run("hurtPlayer(999, 'テスト')");
  assert.equal(g.run("S.over"), true);
});

test("ルール解説に強化の一覧が上限と費用つきで載る", () => {
  const g = loadGame();
  g.run("showRules()");
  const html = g.el("ovBody").innerHTML;
  for (const name of ["体力", "爆弾", "投げ星", "路銀", "修練", "欠片集め", "ランタン", "守りの護符"]) assert.ok(html.includes(`<b>${name}</b>`), name);
  assert.match(html, /体力<\/b>：最大HP\+3（最大10段階、8〜80欠片）/);
  assert.match(html, /守りの護符<\/b>：.*（最大1段階、150欠片）/);
});
