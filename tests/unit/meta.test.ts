// タイトル画面・永続強化・今日の迷宮・図鑑と実績・設定・冒険の終わりのテスト
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadGame, start } from "./support.ts";

const gameSource = fs.readFileSync(new URL("../../dungeon/game.js", import.meta.url), "utf8");

test("保存がないとき、タイトルの「冒険に出る」が主ボタンで「続きから」はない", () => {
  const g = loadGame();
  const labels = g.el("ovButtons").children.map((b) => b.textContent);
  assert.ok(!labels.some((l) => l.startsWith("続きから")));
  assert.equal(g.button("冒険に出る").className, "primary");
});

test("保存があるとタイトルに「続きから（B?F）」が出て、押すと再開する", () => {
  const g = start();
  g.run("S.depth = 3; save(); S = null; showTitle()");
  g.press("続きから（B3F）");
  assert.equal(g.run("S.depth"), 3);
  assert.equal(g.overlayShown(), false);
});

test("永続強化：欠片が足りないと買えず、最大まで上げるとそれ以上は上がらない", () => {
  const g = loadGame();
  g.run("META.shards = 5; showUpgrades()");
  assert.equal(g.button("体力").disabled, true);
  g.run("META.shards = 9999; META.upg.potion = 4; showUpgrades()");
  assert.ok(String(g.button("回復薬").textContent).includes("最大"));
  g.press("回復薬");
  assert.equal(g.run("META.upg.potion"), 4);
  assert.equal(g.run("META.shards"), 9999);
});

test("永続強化の回復薬・防御も初期値に反映される", () => {
  const g = loadGame();
  g.run("META.upg = { potion: 2, def: 3 }; hideOverlay(); newGame('warrior')");
  assert.equal(g.run("S.p.potions"), 2 + 2);
  assert.equal(g.run("S.p.def"), 1 + 3);
});

test("今日の迷宮の記録はその日の最高だけが残る", () => {
  const g = start({ mode: "daily" });
  g.run("S.depth = 4; S.over = true; finishRun()");
  const date = g.run("S.date");
  assert.equal(g.run(`META.daily['${date}'].depth`), 4);
  assert.ok(g.run("!!META.ach.daily"));
  g.run("hideOverlay(); newGame('thief', 'daily'); S.depth = 2; S.over = true; finishRun()");
  assert.equal(g.run(`META.daily['${date}'].depth`), 4, "低い記録では上書きしない");
  g.run("showTitle()");
  assert.ok(g.el("ovButtons").children.some((b) => String(b.textContent).includes("B4F")));
});

test("自己ベストは踏破 > 到達階の順で評価される", () => {
  const g = start();
  g.run("S.depth = 8; S.over = true; finishRun()");
  assert.equal(g.run("getBest().depth"), 8);
  g.run("hideOverlay(); newGame('warrior'); S.depth = 6; S.won = true; S.over = true; finishRun()");
  assert.equal(g.run("getBest().won"), true, "踏破は到達階が浅くても上");
  g.run("hideOverlay(); newGame('warrior'); S.depth = 9; S.over = true; finishRun()");
  assert.equal(g.run("getBest().won"), true);
});

test("帰還すると冒険が成功として終わり、踏破ボーナスの欠片が入る", () => {
  const g = start();
  g.run("S.won = true; S.depth = 10; S.kills = 0; returnHome()");
  assert.equal(g.run("S.over && S.returned"), true);
  assert.equal(g.run("S.earned"), 10 * 2 + 30);
  g.flushTimers();
  assert.equal(g.overlayTitle(), "冒険の終わり");
});

test("倒れるとゲームオーバー画面が出て、同じ職業でもう一度遊べる", () => {
  const g = start({ cls: "mage" });
  g.run("hurtPlayer(999, 'テスト'); afterTurn()");
  g.flushTimers();
  assert.equal(g.overlayTitle(), "ゲームオーバー");
  assert.match(g.el("ovBody").innerHTML, /テストに倒れた/);
  g.press("同じ職業でもう一度");
  assert.equal(g.run("S.cls"), "mage");
  assert.equal(g.run("S.over"), false);
  assert.equal(g.run("S.depth"), 1);
});

test("図鑑：倒した敵・拾ったアイテムだけ名前が見え、実績の数が出る", () => {
  const g = loadGame();
  g.run("META.kills = { rat: 3 }; META.items = { potion: 1 }; showCollection()");
  const html = g.el("ovBody").innerHTML;
  assert.match(html, /苔ネズミ ×3/);
  assert.match(html, /回復薬 ×1/);
  assert.ok(!html.includes("影コウモリ"));
  assert.match(html, new RegExp(`実績（0/${g.run("ACHS.length")}）`));
});

test("実績の id はすべて違い、unlock で呼ばれている実績がすべて定義されている", () => {
  const g = loadGame();
  const ids: string[] = g.run("ACHS.map(a => a.id)");
  assert.equal(new Set(ids).size, ids.length);
  for (const m of gameSource.matchAll(/unlock\('([a-z0-9_]+)'\)/g)) assert.ok(ids.includes(m[1]), m[1]);
  for (const c of g.run("BASE_CLASSES") as string[]) assert.ok(ids.includes(`clear_${c}`), `clear_${c}`);
});

test("設定で効果音と振動をオン・オフでき、保存される", () => {
  const g = loadGame();
  g.run("showSettings()");
  g.press("効果音をオフにする");
  assert.equal(g.run("META.settings.sound"), false);
  g.press("振動をオフにする");
  assert.equal(g.run("META.settings.vibe"), false);
  assert.equal(JSON.parse(g.store["tomoshibi-meta-v1"]).settings.sound, false);
  g.press("もどる");
  assert.equal(g.overlayTitle(), "灯火の迷宮");
});

test("ルール解説にすべての職業・上位ジョブ・ジョブ専用技・敵・罠・特殊な階が載っている", () => {
  const g = loadGame();
  g.run("showRules(showTitle)");
  const html: string = g.el("ovBody").innerHTML;
  const names: string[] = g.run(`[
    ...Object.values(CLASSES).map(c => c.name), ...Object.values(SKILLS).map(s => s.name),
    ...Object.values(MONSTERS).map(m => m.name), ...Object.values(TRAPS).map(t => t.name),
    ...Object.values(RULES).map(r => r.name), ...Object.values(EQUIPS).map(e => e.name),
    ...Object.values(MPOTIONS).map(d => d.name), ...Object.values(MSCROLLS).map(d => d.name),
  ]`);
  for (const n of names) assert.ok(html.includes(n), n);
  g.press("もどる");
  assert.equal(g.overlayTitle(), "灯火の迷宮");
});

test("キーボード操作：矢印で移動、スペースで待つ、i で持ち物袋、1 で回復薬", () => {
  const g = start();
  g.run("S.map[idx(S.p.x + 1, S.p.y)] = FLOOR");
  const x = g.run("S.p.x");
  g.key("ArrowRight");
  assert.equal(g.run("S.p.x"), x + 1);
  const t = g.run("S.turns");
  g.key(" ");
  assert.equal(g.run("S.turns"), t + 1);
  g.run("S.p.hp = 1"); g.key("1");
  assert.ok(g.run("S.p.hp") > 1);
  g.key("i");
  assert.equal(g.overlayTitle(), "🎒 持ち物袋");
});
