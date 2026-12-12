// 難易度・縛り（DIFFS・CHALLENGES）と統計（recordStats・showStats）、折りたたみ（fold・foldH3）のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { floorAt, loadGame, start } from "./support.ts";

const begin = (g: ReturnType<typeof loadGame>, diff: string, chal: Record<string, boolean>, cls = "warrior", mode = "normal") =>
  g.run(`META.diff = ${JSON.stringify(diff)}; META.chal = ${JSON.stringify(chal)}; hideOverlay(); newGame('${cls}', '${mode}')`);

test("難易度で敵のHPと攻撃が変わる（防御はそのまま、最低1）", () => {
  const g = loadGame();
  begin(g, "normal", {});
  const base = g.run("makeMonster('skel', 0, 0, 5)");
  for (const [d, mul] of [["easy", 0.75], ["hard", 1.3], ["abyss", 1.6]] as const) {
    g.run(`S.diff = '${d}'`);
    const m = g.run("makeMonster('skel', 0, 0, 5)");
    assert.equal(m.hp, Math.round(base.hp * mul), d);
    assert.equal(m.atk, Math.round(base.atk * mul), d);
    assert.equal(m.def, base.def, d);
  }
  g.run("S.diff = 'easy'");
  assert.equal(g.run("makeMonster('rat', 0, 0, 1).atk"), Math.max(1, Math.round(g.run("MONSTERS.rat.atk") * 0.75)));
});

test("欠片の倍率は 難易度×(1＋縛りの合計) で、欠片集めの強化とも掛け算になる", () => {
  const g = loadGame();
  assert.equal(g.run("shardMul('normal', {})"), 1);
  assert.equal(g.run("shardMul('easy', {})"), 0.5);
  assert.equal(g.run("+shardMul('hard', { halfOil: true, dark: true }).toFixed(2)"), 2.4);
  assert.equal(g.run("+shardMul('abyss', { halfOil: true, noPotion: true, noUpg: true, dark: true }).toFixed(2)"), 4.4);
  assert.equal(g.run("shardMul('nope', undefined)"), 1, "知らない難易度はふつう");
  assert.equal(g.run("diffLabel('nope', undefined)"), "🕯️ふつう");
  g.run("META.upg = { shard: 5 }");
  begin(g, "hard", { halfOil: true });
  g.run("S.depth = 5; S.kills = 3; S.over = true; finishRun()");
  assert.equal(g.run("S.earned"), Math.floor(13 * 1.5 * 1.5 * 1.3));
});

test("縛り「灯油半分」は初期灯油と上限が半分になる", () => {
  const g = loadGame();
  begin(g, "normal", { halfOil: true });
  assert.deepEqual(g.run("[S.p.oil, S.p.maxOil]"), [55, 80]);
});

test("縛り「回復薬なし」は回復薬0で出発し、拾った回復薬は灯油+20に変わり、商人も売らない", () => {
  const g = loadGame();
  begin(g, "normal", { noPotion: true });
  g.run("S.enemies = []; S.traps = []; S.items = []");
  assert.equal(g.run("S.p.potions"), 0);
  g.run("S.p.oil = 50");
  const [x, y] = floorAt(g, 0, 0);
  g.run(`S.items.push({ kind: 'potion', x: ${x}, y: ${y} }); pickUp(S.items[0])`);
  assert.deepEqual(g.run("[S.p.potions, S.p.oil]"), [0, 70]);
  g.run("S.p.oil = S.p.maxOil - 5; addPotion()");
  assert.equal(g.run("S.p.oil"), g.run("S.p.maxOil"), "上限で止まる");
  g.run("S.p.gold = 999; const n = { kind: 'merchant', stock: makeStock(3) }; S.npcs = [n]; buy(n, 0); showShop(n)");
  assert.deepEqual(g.run("[S.p.potions, S.p.gold]"), [0, 999]);
  assert.equal(g.button("回復薬").disabled, true);
  assert.match(String(g.button("回復薬").textContent), /縛りで買えない/);
});

test("縛りがなければ、拾った・買った・宝箱の回復薬は増える", () => {
  const g = start();
  g.run("S.p.potions = 0; addPotion(); S.p.gold = 999; buy({ kind: 'merchant', stock: makeStock(3) }, 0)");
  assert.equal(g.run("S.p.potions"), 2);
});

test("縛り「強化なし」は永続強化が効かない", () => {
  const g = loadGame();
  g.run("META.upg = { hp: 5, atk: 3, potion: 2, lantern: 2, ward: 1, gold: 2 }");
  begin(g, "normal", { noUpg: true });
  assert.deepEqual(g.run("[S.p.maxHp, S.p.atk, S.p.potions, S.p.ward, S.p.gold, S.upg.lantern]"), [26, 4, 2, 0, 0, 0]);
  begin(g, "normal", {});
  assert.deepEqual(g.run("[S.p.maxHp, S.p.atk]"), [41, 7]);
});

test("縛り「常闇」は灯りがいつも1マス狭い（最低1マス）", () => {
  const g = loadGame();
  begin(g, "normal", {});
  const base = g.run("lightRadius()");
  begin(g, "normal", { dark: true });
  assert.equal(g.run("lightRadius()"), base - 1);
  g.run("S.p.oil = 0; S.rule = 'dark'");
  assert.equal(g.run("lightRadius()"), 1);
});

test("今日の迷宮は難易度と縛りを使わない", () => {
  const g = loadGame();
  begin(g, "abyss", { halfOil: true, noPotion: true }, "warrior", "daily");
  assert.deepEqual(g.run("[S.diff, S.chal]"), ["normal", {}]);
  assert.equal(g.run("S.p.oil"), 110);
});

test("難易度・縛りの画面で選ぶと保存され、職業選びに表示される", () => {
  const g = loadGame();
  g.press("冒険に出る");
  assert.match(g.el("ovBody").innerHTML, /難易度：<b>🕯️ふつう<\/b>（欠片×1）/);
  g.press("難易度・縛りを変える");
  assert.equal(g.overlayTitle(), "難易度・縛り");
  g.press("奈落");
  g.press("縛り：常闇");
  g.press("縛り：回復薬なし");
  g.press("縛り：回復薬なし");
  assert.equal(String(g.button("奈落").textContent).startsWith("◉"), true);
  assert.equal(String(g.button("縛り：常闇").textContent).startsWith("☑"), true);
  assert.equal(String(g.button("縛り：回復薬なし").textContent).startsWith("☐"), true);
  const meta = JSON.parse(g.store["tomoshibi-meta-v1"]);
  assert.deepEqual([meta.diff, meta.chal], ["abyss", { dark: true, noPotion: false }]);
  g.press("決定してもどる");
  assert.match(g.el("ovBody").innerHTML, /💀奈落・🌑常闇<\/b>（欠片×2.6）/);
  g.press("剣士で始める");
  assert.deepEqual(g.run("[S.diff, S.chal]"), ["abyss", { dark: true }]);
});

test("壊れた難易度の設定はふつうに戻る", () => {
  const g = loadGame();
  g.run("META.diff = 'zzz'; delete META.chal; showDifficulty()");
  assert.equal(g.run("META.diff"), "normal");
  assert.deepEqual(g.run("META.chal"), {});
  g.run("META.diff = 'zzz'; hideOverlay(); newGame('warrior')");
  assert.equal(g.run("S.diff"), "normal");
});

test("今日の迷宮の職業選びには難易度のボタンが出ない", () => {
  const g = loadGame();
  g.press("今日の迷宮");
  assert.ok(!g.el("ovButtons").children.some((b) => String(b.textContent).includes("難易度")));
});

test("むずかしい以上・縛りありで踏破すると実績になり、終わりの画面とメニューに条件が出る", () => {
  const g = loadGame();
  begin(g, "hard", { dark: true });
  g.el("menuBtn").click();
  assert.match(g.el("ovBody").innerHTML, /🔥むずかしい・🌑常闇/);
  g.run("hideOverlay(); S.won = true; S.depth = 10; returnHome()");
  g.flushTimers();
  assert.ok(g.run("!!META.ach.hard_clear && !!META.ach.chal_clear"));
  assert.match(g.el("ovBody").innerHTML, /🔥むずかしい・🌑常闇（欠片×1.95）/);
  begin(g, "easy", {});
  g.run("S.won = true; S.over = true; finishRun()");
  g.run("META.ach = {}; S.finished = false; finishRun()");
  assert.ok(g.run("!META.ach.hard_clear && !META.ach.chal_clear"), "やさしい・縛りなしでは実績にならない");
});

test("ふつう・縛りなしでは終わりの画面とメニューに難易度が出ない", () => {
  const g = start();
  g.run("S.p.gold = undefined; buy({ kind: 'merchant', stock: makeStock(3) }, 0)");
  assert.equal(g.run("S.p.gold"), undefined, "金貨を持っていなければ買えない");
  g.run("S.p.skills = []");
  g.el("menuBtn").click();
  assert.match(g.el("ovBody").innerHTML, /覚えた技（0）.*まだ技を覚えていない。🗿修行の石碑/s, "技がなければ覚え方を案内する");
  g.run("hideOverlay(); S.p.skills = ['sweep']");
  g.el("menuBtn").click();
  assert.doesNotMatch(g.el("ovBody").innerHTML, /ふつう/);
  g.run("hideOverlay(); hurtPlayer(999, 'テスト'); afterTurn()");
  g.flushTimers();
  assert.doesNotMatch(g.el("ovBody").innerHTML, /欠片×/);
});

test("難易度のない古いセーブでも再開でき、ふつう・縛りなしとして扱う", () => {
  const g = start();
  g.run("delete S.diff; delete S.chal; save(); S = null; resume(loadSave())");
  assert.deepEqual(g.run("[S.diff, S.chal, curDiff().mon, chal('dark')]"), ["normal", {}, 1, false]);
  g.run("S = null");
  assert.equal(g.run("curDiff().name"), "ふつう");
  assert.equal(g.run("chal('dark')"), false);
});

test("統計：冒険を終えるたびに回数・踏破・最深・職業ごと・難易度ごと・倒された相手が記録される", () => {
  const g = loadGame();
  begin(g, "normal", {}, "thief");
  g.run("S.depth = 4; S.turns = 100; S.kills = 7; S.p.lv = 3; hurtPlayer(999, 'スライム'); S.over = true; finishRun()");
  begin(g, "hard", {}, "thief");
  g.run("S.won = true; S.depth = 10; S.turns = 900; S.p.lv = 9; returnHome()");
  begin(g, "normal", {}, "mage");
  g.run("S.depth = 2; hurtPlayer(999, 'スライム'); S.over = true; finishRun()");
  const st = g.run("META.stats");
  assert.deepEqual([st.runs, st.wins, st.deepest, st.turns, st.maxLv], [3, 1, 10, 1000, 9]);
  assert.deepEqual(st.byClass.thief, { runs: 2, wins: 1, deepest: 10 });
  assert.deepEqual(st.byDiff, { normal: { runs: 2, wins: 0 }, hard: { runs: 1, wins: 1 } });
  assert.deepEqual(st.killers, { スライム: 2 });
  g.run("S.finished = false; S.cls = 'ninja'; finishRun()");
  assert.equal(g.run("META.stats.byClass.thief.runs"), 3, "上位ジョブは元の職業で数える");
  g.run("S.finished = false; S.cls = 'old'; S.diff = 'zzz'; finishRun()");
  assert.equal(g.run("META.stats.byClass.other.runs"), 1);
  assert.equal(g.run("META.stats.byDiff.normal.runs"), 4, "知らない難易度はふつうで数える");
});

test("統計画面に表が出る（記録がなくても表示できる）", () => {
  const g = loadGame();
  g.run("delete META.stats; showStats()");
  assert.equal(g.overlayTitle(), "統計");
  let html = g.el("ovBody").innerHTML;
  assert.match(html, /冒険を終えた回数<\/td><td>0回/);
  assert.match(html, /最深到達<\/td><td>-/);
  assert.match(html, /まだない/);
  g.run("META.stats = { runs: 4, wins: 1, deepest: 12, maxLv: 9, byClass: { hunter: { runs: 4, wins: 1, deepest: 12 } }, killers: { 'オーク': 2, 'スライム': 1 } }; showStats()");
  html = g.el("ovBody").innerHTML;
  assert.match(html, /踏破<\/td><td>1回（25%）/);
  assert.match(html, /🏹狩人<\/td><td>4<\/td><td>1<\/td><td>25%<\/td><td>B12F/);
  assert.match(html, /⚔️剣士<\/td><td>0<\/td><td>0<\/td><td>-<\/td><td>-/);
  assert.ok(html.indexOf("オーク") < html.indexOf("スライム"), "多い順");
  g.press("もどる");
  assert.equal(g.overlayTitle(), "灯火の迷宮");
});

test("図鑑から統計へ移れる", () => {
  const g = loadGame();
  g.run("showCollection()");
  assert.match(g.el("ovBody").innerHTML, /<details><summary>敵の図鑑/);
  g.press("📊 統計を見る");
  assert.equal(g.overlayTitle(), "統計");
});

test("タイトルの図鑑・統計・設定・ルールは折りたたまれていて、開閉できる", () => {
  const g = loadGame();
  const labels = () => g.el("ovButtons").children.map((b) => String(b.textContent));
  assert.ok(!labels().some((l) => l.includes("⚙️ 設定")));
  g.press("▼ 図鑑・統計・設定・ルール");
  assert.ok(["📖 図鑑・実績", "📊 統計", "⚙️ 設定", "📘 遊び方・ルール解説"].every((l) => labels().includes(l)));
  g.press("⚙️ 設定");
  g.press("もどる");
  assert.ok(labels().includes("📊 統計"), "戻っても開いたまま");
  g.press("▲ 図鑑・統計・設定・ルールをたたむ");
  assert.ok(!labels().includes("📊 統計"));
});

test("foldH3 は見出しごとに折りたたみ、見出しより前の文はそのまま残す", () => {
  const g = loadGame();
  assert.equal(g.run("foldH3('<p>前</p><h3>A</h3><p>a</p><h3>B</h3>b')"), "<p>前</p><details><summary>A</summary><p>a</p></details><details><summary>B</summary>b</details>");
  assert.equal(g.run("fold('T', 'x', true)"), "<details open><summary>T</summary>x</details>");
});
