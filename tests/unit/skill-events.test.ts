// 技を迷宮の出来事で手に入れる仕組み（🗿 修行の石碑）のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { floorAt, loadGame, start, type Game } from "./support.ts";

// 石碑を右隣に置いてぶつかる
const stoneRight = (g: Game, extra = "{}") => {
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [Object.assign({ kind: 'stone', x: ${x}, y: ${y} }, ${extra})]; playerAct(1, 0)`);
};

test("冒険は技をひとつも覚えずに始まり、レベルアップしても技は増えない", () => {
  const g = start();
  assert.deepEqual(g.run("S.p.skills"), []);
  g.run("gainXp(500); afterTurn()");
  assert.ok(g.run("S.p.lv") >= 5);
  assert.deepEqual(g.run("S.p.skills"), []);
  assert.equal(g.run("S.picks"), 0);
});

test("修行の石碑にぶつかると3つの技が出て、選んだ技を覚え、石碑は消える", () => {
  const g = start();
  const t = g.run("S.turns");
  stoneRight(g);
  assert.match(g.overlayTitle(), /修行の石碑/);
  const offer: string[] = g.run("S.npcs[0].offer");
  assert.equal(offer.length, 3);
  assert.equal(g.run("S.turns"), t, "ぶつかってもターンは進まない");
  const labels = g.el("ovButtons").children.map((b) => b.textContent);
  assert.equal(labels.length, 4, "技3つと立ち去る");
  assert.ok(labels.includes("立ち去る"));
  g.el("ovButtons").children[1].click();
  assert.deepEqual(g.run("S.p.skills"), [offer[1]]);
  assert.equal(g.run("S.npcs.length"), 0);
  assert.equal(g.run("S.used.stone"), 1);
});

test("修行の石碑で立ち去ると技は覚えず、もう一度ぶつかると同じ候補が出る", () => {
  const g = start();
  stoneRight(g, "{ offer: ['crit', 'vampire', 'might'] }");
  g.press("立ち去る");
  assert.deepEqual(g.run("S.p.skills"), []);
  assert.equal(g.run("S.npcs.length"), 1);
  g.run("save(); S = null; resume(loadSave()); hideOverlay(); playerAct(1, 0)");
  assert.deepEqual(g.run("S.npcs[0].offer"), ["crit", "vampire", "might"], "保存しても候補は変わらない");
  g.press("剛力");
  assert.deepEqual(g.run("S.p.skills"), ["might"]);
  assert.equal(g.run("S.p.atk"), g.run("CLASSES.warrior.atk") + 2, "剛力の効果も入る");
});

test("修行の石碑：候補のうち別の方法で覚えた技は外し、覚えられる技がなければMPが全回復して消える", () => {
  const g = start();
  g.run("S.p.skills = ['crit']");
  stoneRight(g, "{ offer: ['crit', 'vampire'] }");
  assert.equal(g.el("ovButtons").children.length, 2, "会心は外れて吸命と立ち去る");
  g.run("hideOverlay(); S.p.skills = Object.keys(SKILLS); S.p.mp = 1; S.npcs[0].offer = null; playerAct(1, 0)");
  assert.equal(g.run("S.p.mp"), g.run("S.p.maxMp"));
  assert.equal(g.run("S.npcs.length"), 0);
  assert.equal(g.run("busy"), false, "画面は出ない");
});

test("修行の石碑は番人・ボスの階以外に確率で置かれ、置かれない階もある。番人・ボスの階には置かれない", () => {
  const g = loadGame();
  g.run("hideOverlay(); newGame('warrior')");
  const counts = new Set<number>();
  for (let i = 0; i < 40; i++) { g.run("newFloor(2)"); counts.add(g.run("S.npcs.filter(n => n.kind === 'stone').length")); }
  assert.deepEqual([...counts].sort(), [0, 1], "置かれる階も置かれない階もあり、置かれるときは1つ");
  for (let i = 0; i < 20; i++) {
    for (const d of [5, 10]) {
      g.run(`newFloor(${d})`);
      assert.equal(g.run("S.npcs.filter(n => n.kind === 'stone').length"), 0, `B${d}F は番人・ボスの階`);
    }
  }
});

test("たくさんの階を作ると、石碑はおよそ STONE_RATE の割合で置かれる", () => {
  const g = loadGame();
  g.run("hideOverlay(); newGame('warrior')");
  let n = 0, floors = 0;
  for (let i = 0; i < 200; i++) {
    const d = [1, 2, 3, 4, 6, 7, 8, 9][i % 8];
    g.run(`newFloor(${d})`);
    floors++;
    n += g.run("S.npcs.filter(n => n.kind === 'stone').length");
  }
  const rate = n / floors, want = g.run("STONE_RATE");
  assert.ok(Math.abs(rate - want) < 0.12, `${rate} ≒ ${want}`);
});

test("Lv6に上がると転職の案内が出る。案内は一度だけ", () => {
  const g = start({ cls: "mage" });
  g.run("S.p.lv = 5; S.p.xp = S.p.next - 1; gainXp(1); afterTurn()");
  g.flushTimers();
  assert.equal(g.overlayTitle(), "転職");
  g.press("あとで");
  g.run("afterTurn()");
  g.flushTimers();
  assert.equal(g.run("busy"), false, "二度目は出ない");
  assert.equal(g.run("S.promoAsked"), true);
});

test("ルール解説に修行の石碑と、技は最初は覚えていないことが書かれている", () => {
  const g = start();
  g.run("showRules(() => {})");
  const html = g.el("ovBody").innerHTML;
  assert.match(html, /🗿 <b>修行の石碑<\/b>：番人・ボスの階以外に80%で1つある/);
  assert.match(html, /技をひとつも覚えていない状態/);
  assert.match(html, /技はレベルアップでは覚えない/);
  assert.ok(!html.includes("初期技"));
});

test("古い版で技を選ぶ権利が残ったLv6のセーブは、選んだあとに転職の案内が出る", () => {
  const g = start({ cls: "thief" });
  g.run("S.p.lv = 6; S.picks = 1; S.pickOffer = ['crit']; save(); S = null; resume(loadSave())");
  g.flushTimers();
  assert.equal(g.overlayTitle(), "技を覚える");
  g.press("会心");
  g.flushTimers();
  assert.equal(g.overlayTitle(), "転職");
  assert.deepEqual(g.run("S.p.skills"), ["crit"]);
});

test("古い版で技を選ぶ権利が残っていれば、行動のあとに技の選択画面を出す", () => {
  const g = start();
  g.run("S.picks = 1; afterTurn()");
  g.flushTimers();
  assert.equal(g.overlayTitle(), "技を覚える");
});
