// 機能の使用記録（track・runUsage・recordStats の use）と、統計画面の「機能ごとの踏破率」のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { floorAt, loadGame, putEnemy, start, type Game } from "./support.ts";

const used = (g: Game) => g.run("S.used");
// 置き物を右隣に置いて話しかける
const npcRight = (g: Game, src: string) => {
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [Object.assign({ x: ${x}, y: ${y} }, ${src})]; playerAct(1, 0)`);
};

test("行動・道具・装備・置き物・転職を使うと、その冒険の使用回数に数えられる", () => {
  const g = start({ skills: ["sweep"] });
  g.run("S.p.hp = S.p.maxHp = 999");
  putEnemy(g, "rat", 1, 0, { hp: 999 });
  g.run("playerAct(1, 0); useSkill('sweep'); S.enemies = []");
  putEnemy(g, "rat", 2, 0, { hp: 999 });
  g.run("S.p.stars = 1; computeFov(); fire(); S.enemies = []");
  g.run("waitTurn(); showMap(); hideOverlay()");
  g.run("S.p.potions = 1; usePotion(); S.p.oils = 1; S.p.oil = 10; useOil(); S.p.bombs = 1; useBomb()");
  g.run("S.p.bag = [{ kind: 'mpotion', t: 'might' }]; useBagItem(0)");
  g.run(`setEquip('weapon', 'dagger');
    S.items = [{ kind: 'equip', eq: 'sword2', plus: 0, cursed: false, known: true, x: S.p.x, y: S.p.y }]; takeEquip(S.items[0]);
    S.items = [{ kind: 'equip', eq: 'spear', plus: 0, cursed: false, known: true, x: S.p.x, y: S.p.y }]; synthEquip(S.items[0])`);
  assert.deepEqual(used(g), {
    attack: 1, skill: 1, "skill:sweep": 1, fire: 1, wait: 1, map: 1, potion: 1, oil: 1, bomb: 1,
    bag: 1, "bag:mpotion:might": 1, equip: 1, synth: 1,
  });

  g.run("S.used = {}; S.p.gold = 999; S.p.bag = [{ kind: 'mpotion', t: 'heal' }]; setEquip('weapon', 'dagger', { plus: 0, cursed: true })");
  npcRight(g, "{ kind: 'merchant', stock: makeStock(3) }");
  g.press("回復薬");
  g.press("🔍 鑑定");
  g.press("🕯️ 解呪");
  g.press("⚒️ 鍛冶");
  g.press("武器");
  g.press("店を出る");
  assert.deepEqual(used(g), { shop: 1, "buy:potion": 1, identify: 1, uncurse: 1, smith: 1 });

  g.run("S.used = {}; S.p.keys = 1; S.p.gold = 999");
  npcRight(g, "{ kind: 'chest' }");
  npcRight(g, "{ kind: 'altar' }");
  g.press("血を捧げる");
  npcRight(g, "{ kind: 'spring' }");
  npcRight(g, "{ kind: 'shrine' }");
  g.run("hideOverlay(); S.pet = null");
  npcRight(g, "{ kind: 'cage' }");
  npcRight(g, "{ kind: 'stone', offer: ['crit'] }");
  g.press("会心");
  g.run(`(() => { const x = S.p.x + 1, y = S.p.y; S.pet = null; S.map[idx(x, y)] = WALL; S.secret = { door: [x, y], room: { x: 0, y: 0, w: 1, h: 1 }, found: true, opened: false }; })(); playerAct(1, 0)`);
  g.run("S.p.lv = PROMO_LV; promote()");
  assert.deepEqual(used(g), { chest: 1, altar: 1, spring: 1, shrine: 1, cage: 1, stone: 1, secret: 1, promote: 1 });
});

test("使えなかった行動・空いた枠に付けた装備・祭壇で立ち去るは数えない", () => {
  const g = start({ skills: ["sweep"] });
  g.run("S.p.potions = 0; usePotion(); S.p.stars = 0; fire(); S.p.stars = 1; fire(); useSkill('sweep'); S.p.oils = 0; useOil(); S.p.bombs = 0; useBomb()");
  g.run("S.items = [{ kind: 'equip', eq: 'dagger', plus: 0, cursed: false, known: true, x: S.p.x, y: S.p.y }]; takeEquip(S.items[0])");
  g.run("S.p.gold = 0; S.p.keys = 0; buy({ kind: 'merchant', stock: makeStock(3) }, 0)");
  npcRight(g, "{ kind: 'chest' }");
  npcRight(g, "{ kind: 'altar' }");
  g.press("立ち去る");
  assert.deepEqual(used(g), {});
});

test("冒険を終えると、使った冒険の数・そのうち踏破した数・合計回数が記録され、覚えた技も数える", () => {
  const g = loadGame();
  g.run("hideOverlay(); newGame('warrior'); S.p.skills.push('sweep'); track('synth'); track('synth'); S.won = true; returnHome()");
  g.run("hideOverlay(); newGame('mage'); S.p.skills.push('fireball'); track('potion'); S.over = true; finishRun()");
  const st = g.run("META.stats");
  assert.deepEqual([st.useRuns, st.useWins], [2, 1]);
  assert.deepEqual(st.use.synth, { runs: 1, wins: 1, n: 2 });
  assert.deepEqual(st.use.potion, { runs: 1, wins: 0, n: 1 });
  assert.deepEqual(st.use["learn:sweep"], { runs: 1, wins: 1, n: 1 });
  assert.deepEqual(st.use["learn:fireball"], { runs: 1, wins: 0, n: 1 });
});

test("古いセーブ・古い統計でも記録が始められる", () => {
  const g = start();
  g.run("const old = JSON.parse(JSON.stringify(S)); delete old.used; resume(old); hideOverlay(); waitTurn()");
  assert.deepEqual(used(g), { wait: 1 });
  g.run("META.stats = { runs: 5, wins: 2, deepest: 6, turns: 0, kills: 0, maxLv: 4, byClass: {}, byDiff: {}, killers: {} }; S.over = true; finishRun()");
  const st = g.run("META.stats");
  assert.deepEqual([st.runs, st.useRuns, st.useWins, st.use.wait.runs], [6, 1, 0, 1], "機能の記録は入ってからの冒険だけを数える");
});

test("統計画面に、使うと勝てる機能・負ける機能・使ったことがない機能と表が出る", () => {
  const g = loadGame();
  g.run("delete META.stats; showStats()");
  let html = g.el("ovBody").innerHTML;
  assert.match(html, /機能ごとの踏破率/);
  assert.match(html, /まだ分からない/);
  assert.match(html, /まだ記録がない/);
  g.run(`META.stats = { useRuns: 10, useWins: 5, use: {
    synth: { runs: 5, wins: 5, n: 9 }, potion: { runs: 5, wins: 0, n: 7 }, bomb: { runs: 2, wins: 2, n: 2 },
    attack: { runs: 10, wins: 5, n: 300 }, chest: { runs: 4, wins: 2, n: 4 },
    'learn:sweep': { runs: 4, wins: 3, n: 4 }, 'skill:sweep': { runs: 4, wins: 3, n: 11 }, 'learn:vampire': { runs: 3, wins: 0, n: 3 },
    'bag:mpotion:heal': { runs: 3, wins: 3, n: 3 }, 'buy:equip': { runs: 1, wins: 1, n: 1 },
  } }; showStats()`);
  html = g.el("ovBody").innerHTML;
  const after = (title: string) => html.split(`<b>${title}</b></p>`)[1].split("<table")[0];
  const win = html.split("<b>使うと勝てる機能</b></p>")[1].split("<p>")[0];
  const lose = html.split("<b>使うと負ける機能</b></p>")[1].split("<p>")[0];
  assert.match(win, /🔗 合成：100%（使わないと0%）/);
  assert.ok(win.indexOf("合成") < win.indexOf("癒しの薬"), "差が大きい順");
  assert.ok(!win.includes("爆弾"), "使った冒険が3回未満なら出さない");
  assert.ok(!win.includes("宝箱") && !lose.includes("宝箱"), "差が0なら出さない");
  assert.ok(!win.includes("近接攻撃") && !lose.includes("近接攻撃"), "使わなかった冒険がなければ比べられない");
  assert.ok(lose.indexOf("回復薬") < lose.indexOf("吸命"), "差がマイナスに大きい順");
  assert.ok(win.split("<div>").length - 1 <= 3);
  assert.match(after("使ったことがない機能"), /🏹 遠隔攻撃/);
  assert.doesNotMatch(after("使ったことがない機能"), /合成/);
  assert.match(html, /<td>🔗 合成<\/td><td>5<\/td><td>9<\/td><td>100%\/0%<\/td><td>\+100<\/td>/);
  assert.match(html, /<td>🧪 回復薬<\/td><td>5<\/td><td>7<\/td><td>0%\/100%<\/td><td>-100<\/td>/);
  assert.match(html, /<td>⚔️ 近接攻撃<\/td><td>10<\/td><td>300<\/td><td>50%\/-<\/td><td>-<\/td>/);
  assert.match(html, /<td>🌀 薙ぎ払い<\/td><td>4<\/td><td>11<\/td>/, "技は覚えた冒険と使った回数");
  assert.match(html, /<td>🩸 吸命<\/td><td>3<\/td><td>-<\/td>/, "常に効く技は回数なし");
  assert.match(html, /<td>🧴 癒しの薬<\/td><td>3<\/td><td>3<\/td>/);
  assert.match(html, /<td>🗡️ 装備品<\/td><td>1<\/td>/);
  assert.match(html, /<td>📃 強化の巻物<\/td><td>0<\/td>/);
  assert.match(html, /<td>🪔 灯油<\/td><td>0<\/td><td>0<\/td><td>-\/50%<\/td><td>-<\/td>/);
  // 全部使っていれば「なし」
  g.run("for (const [k] of USES) META.stats.use[k] = META.stats.use[k] || { runs: 1, wins: 0, n: 1 }; showStats()");
  html = g.el("ovBody").innerHTML;
  assert.match(html, /使ったことがない機能<\/b><\/p><div>なし<\/div>/);
});

test("機能の記録は JSON で見られ、クリップボードが使えればコピーされる", async () => {
  const g = loadGame();
  g.run("META.stats = { useRuns: 2, useWins: 1, use: { synth: { runs: 1, wins: 1, n: 3 } } }; showStats()");
  g.press("📋 機能の記録をコピー");
  assert.equal(g.overlayTitle(), "機能の記録");
  const data = JSON.parse(String(g.el("useData").textContent || g.el("ovBody").innerHTML.match(/<textarea[^>]*>(.*)<\/textarea>/)![1]));
  assert.deepEqual(data, { game: "tomoshibi", runs: 2, wins: 1, use: { synth: { runs: 1, wins: 1, n: 3 } } });
  assert.match(g.el("useMsg").textContent || g.el("ovBody").innerHTML, /長押し/, "クリップボードがなければ手でコピーする案内");
  g.run("globalThis.copied = []; navigator.clipboard = { writeText: t => { copied.push(t); return Promise.resolve(); } }; showUsageData()");
  await new Promise((r) => setImmediate(r));
  assert.equal(g.run("copied.length"), 1);
  assert.equal(g.el("useMsg").textContent, "クリップボードにコピーした。");
  g.run("navigator.clipboard = { writeText: () => Promise.reject(new Error('拒否')) }; $('useMsg').textContent = ''; showUsageData()");
  await new Promise((r) => setImmediate(r));
  assert.notEqual(g.el("useMsg").textContent, "クリップボードにコピーした。");
  g.press("統計にもどる");
  assert.equal(g.overlayTitle(), "統計");
});

test("ルール解説に機能ごとの踏破率の説明がある", () => {
  const g = loadGame();
  g.run("showRules(() => {})");
  const html = g.el("ovBody").innerHTML;
  assert.match(html, /機能ごとの踏破率/);
  assert.match(html, /使うと勝てる機能/);
  assert.match(html, /3回以上/);
});
