// バランス計測（scripts/balance-lib.ts）と、置き物が通り道をふさがないことのテスト
import test from "node:test";
import assert from "node:assert/strict";
import { formatTable, formatUsage, loadBots, playConfig, summarize, useLabels, type RunResult } from "../../scripts/balance-lib.ts";
import { floorAt, loadGame, putEnemy, start, type Game } from "./support.ts";

const opts = { runs: 2, seed: 5, maxSteps: 3000, upg: "none" as const, bot: "simple" as const };

test("ボットの計測は同じシード・同じ回数なら同じ結果になる", () => {
  const a = playConfig({ cls: "warrior", diff: "normal", chal: "" }, opts);
  const b = playConfig({ cls: "warrior", diff: "normal", chal: "" }, opts);
  assert.deepEqual(a, b);
  assert.equal(a.length, 2);
  for (const r of a) {
    assert.ok(r.depth >= 1);
    assert.ok(r.turns > 0);
    assert.ok(r.won ? r.cause === "踏破" && r.depth === 10 : r.cause.length > 0);
  }
});

test("ボットは難易度・縛り・永続強化の指定どおりの条件で遊ぶ", () => {
  const rs = playConfig({ cls: "hunter", diff: "hard", chal: "halfOil+noPotion" }, { ...opts, runs: 1, upg: "max" });
  assert.deepEqual([rs[0].cls, rs[0].diff, rs[0].chal], ["hunter", "hard", "halfOil+noPotion"]);
  assert.equal(rs[0].usedPotion, false, "回復薬なしの縛りでは回復薬を使えない");
});

test("集計は踏破率・到達階の分布・倒された原因を割合で出し、表にできる", () => {
  const base = { cls: "warrior", diff: "normal", chal: "", lv: 3, kills: 5, usedPotion: false, promoted: false, maxEnemies: 4, used: {} };
  const rs: RunResult[] = [
    { ...base, won: true, depth: 10, turns: 1000, cause: "踏破", oilOut: false, darkTurns: 0 },
    { ...base, won: false, depth: 3, turns: 300, cause: "闇", oilOut: true, darkTurns: 40 },
    { ...base, won: false, depth: 4, turns: 500, cause: "闇", oilOut: true, darkTurns: 20, maxEnemies: 9 },
    { ...base, won: false, depth: 1, turns: 99, cause: "時間切れ", oilOut: false, darkTurns: 0 },
  ];
  const s = summarize("テスト", rs);
  assert.equal(s.clearRate, 0.25);
  assert.equal(s.avgDepth, 4.5);
  assert.equal(s.medianDepth, 3.5);
  assert.equal(s.oilOutRate, 0.5);
  assert.equal(s.avgDarkTurns, 15);
  assert.equal(s.timeoutRate, 0.25);
  assert.equal(s.maxEnemies, 9);
  assert.deepEqual(s.depthHist, { "B1-2": 0.25, "B3-4": 0.5, "B5-6": 0, "B7-8": 0, "B9-10": 0.25, "B11+": 0 });
  assert.deepEqual(s.causes, [["闇", 0.5], ["時間切れ", 0.25]]);
  const md = formatTable("表", [s, summarize("空", [])]);
  assert.match(md, /\| テスト \| 4 \| 25% \| 4\.5 \| 3\.5 \|/);
  assert.match(md, /\| テスト \| 闇 50%、時間切れ 25% \|/);
  assert.match(md, /\| 空 \| 0 \| 0% \| 0\.0 \| 0 \|/);
});

test("ボットの結果には使った機能が入り、使った冒険と使わなかった冒険の踏破率を差の大きい順に表にできる", () => {
  const rs = playConfig({ cls: "warrior", diff: "normal", chal: "" }, { ...opts, runs: 1 });
  assert.ok(rs[0].used.attack > 0, "近接攻撃を数えている");
  assert.ok(rs[0].used.stone >= 1, "修行の石碑で技を覚えている");
  assert.ok(Object.keys(rs[0].used).some((k) => k.startsWith("learn:")), "石碑で覚えた技を覚えた冒険として数える");
  const base = { cls: "warrior", diff: "normal", chal: "", lv: 3, kills: 5, usedPotion: false, promoted: false, maxEnemies: 4, depth: 5, turns: 100, cause: "闇", oilOut: false, darkTurns: 0 };
  const sample: RunResult[] = [
    { ...base, won: true, used: { synth: 2, potion: 1 } },
    { ...base, won: true, used: { synth: 1 } },
    { ...base, won: false, used: { potion: 3 } },
    { ...base, won: false, used: {} },
  ];
  const labels: Array<[string, string]> = [["potion", "回復薬"], ["synth", "合成"], ["bomb", "爆弾"]];
  const md = formatUsage("表", sample, labels);
  const lines = md.split("\n").filter((l) => /^\| (回復薬|合成|爆弾) /.test(l));
  assert.deepEqual(lines, [
    "| 合成 | 50% | 1.5 | 100% | 0% | +100 |",
    "| 回復薬 | 50% | 2.0 | 50% | 50% | 0 |",
    "| 爆弾 | 0% | 0.0 | - | 50% | - |",
  ]);
  assert.match(formatUsage("空", [], labels), /\| 合成 \| 0% \| 0\.0 \| - \| - \| - \|/);
  const ls = useLabels();
  assert.ok(ls.some(([k, l]) => k === "synth" && l.includes("合成")));
});

// 人間らしいボット（human）の場面ごとの判断。start() で敵・罠・アイテムを消した B1F に場面を作り、1 行動だけ動かす
function humanAt(cls = "warrior"): Game {
  const g = start({ cls });
  loadBots(g);
  g.run("S.npcs = []; S.p.bag = []; S.pet = null");
  return g;
}
const humanStep = (g: Game, n = 1) => g.run(`__humanBot(${n}, 1)`);

test("人間らしいボットは既定のボットで、同じシード・同じ回数なら同じ結果になり、simple とは違う遊び方をする", () => {
  const cfg = { cls: "priest", diff: "normal", chal: "" };
  const { bot: _bot, ...noBot } = opts;
  const a = playConfig(cfg, { ...noBot, runs: 1 });
  assert.deepEqual(a, playConfig(cfg, { ...opts, runs: 1, bot: "human" }), "bot を省くと human");
  assert.deepEqual(a, playConfig(cfg, { ...noBot, runs: 1 }));
  const s = playConfig(cfg, { ...opts, runs: 1 });
  assert.notDeepEqual(a[0].used, s[0].used);
  assert.ok(a[0].depth >= 1 && a[0].turns > 0);
});

test("人間らしいボットは、敵の隣で倒れそうなら回復薬を飲み、敵がいなければ回復薬を使わずに休む", () => {
  const g = humanAt();
  putEnemy(g, "skel", 1, 0, { atk: 6 });
  g.run("S.p.hp = 5; S.p.potions = 1; S.p.def = 0");
  humanStep(g);
  assert.equal(g.run("S.p.potions"), 0, "回復薬を飲んだ");
  const h = humanAt();
  h.run("S.p.hp = 5; S.p.potions = 1; S.p.oil = 100");
  const used = humanStep(h).used;
  assert.equal(h.run("S.p.potions"), 1, "回復薬は残す");
  assert.equal(used.wait, 1, "休んだ");
});

test("人間らしいボットは、灯油が少ないと休まずに先へ進む", () => {
  const g = humanAt();
  g.run("S.p.hp = 5; S.p.oil = 30; S.p.oils = 0");
  assert.ok(!humanStep(g).used.wait, "灯油 30 では休まない");
});

test("人間らしいボットは、安全なときに謎の薬を試し、正体がわかった悪い薬は捨てる", () => {
  const g = humanAt();
  g.run("S.p.bag = [{ kind: 'mpotion', t: 'heal' }]");
  humanStep(g);
  assert.equal(g.run("S.p.bag.length"), 0, "飲んだ");
  assert.equal(g.run("isKnown({ kind: 'mpotion', t: 'heal' })"), true);
  g.run("identify('mpotion', 'poison'); S.p.bag = [{ kind: 'mpotion', t: 'poison' }]");
  humanStep(g);
  assert.equal(g.run("S.p.bag.length"), 0, "捨てた");
  assert.equal(g.run("S.p.poison || 0"), 0, "飲んではいない");
});

test("人間らしいボットは、強化の巻物を読むと選ぶ画面で武器を強化する", () => {
  const g = humanAt();
  g.run("identify('mscroll', 'enhance'); S.p.bag = [{ kind: 'mscroll', t: 'enhance' }]; setEquip('weapon', 'sword2')");
  const t = g.run("S.turns");
  humanStep(g);
  assert.equal(g.run("eqMod('weapon').plus"), 1);
  assert.equal(g.run("S.turns"), t + 1, "選んだあとにターンが進む");
  assert.equal(g.run("busy"), false);
});

test("人間らしいボットは、隣の商人で回復薬・灯油を買い、呪いを解き、店を閉じる", () => {
  const g = humanAt();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: 'merchant', x: ${x}, y: ${y}, stock: makeStock(3) }]; S.p.gold = 200; S.p.potions = 0; S.p.oils = 0; setEquip('weapon', 'dagger', { plus: -1, cursed: true })`);
  humanStep(g);
  assert.ok(g.run("S.p.potions") >= 3, "回復薬を 3 つまで買う");
  assert.equal(g.run("S.p.oils"), 2, "予備の灯油を 2 つまで買う");
  assert.equal(g.run("eqMod('weapon').cursed"), false, "商人の解呪");
  assert.equal(g.overlayShown(), false, "店を閉じている");
});

test("人間らしいボットは、良い装備に持ち替え、得のない別の装備は合成せずに置いていく", () => {
  const g = humanAt();
  g.run("setEquip('weapon', 'dagger'); S.items.push({ kind: 'equip', eq: 'sword2', plus: 0, cursed: false, known: false, x: S.p.x, y: S.p.y }); S.offerEquip = S.items[S.items.length - 1]");
  humanStep(g);
  assert.equal(g.run("S.p.eq.weapon"), "sword2");
  g.run("S.items = [{ kind: 'equip', eq: 'dagger', plus: 0, cursed: false, known: false, x: S.p.x, y: S.p.y }]; S.offerEquip = S.items[0]");
  humanStep(g);
  assert.equal(g.run("S.p.eq.weapon"), "sword2");
  assert.equal(g.run("S.items.length"), 1, "置いていく");
  assert.equal(g.run("eqMod('weapon').plus"), 0, "合成していない");
});

test("人間らしいボットは、見つけた隠し部屋の亀裂を押し崩す（閉じた隠し部屋に転移しても出られる）", () => {
  const g = humanAt();
  const [x, y] = g.run("[S.p.x + 1, S.p.y]");
  g.run(`S.map[idx(${x}, ${y})] = WALL; S.secret = { door: [${x}, ${y}], room: { x: 0, y: 0, w: 1, h: 1 }, found: true, opened: false }`);
  humanStep(g);
  assert.equal(g.run("S.secret.opened"), true);
});

test("宝箱などの置き物は通り道をふさがず、どの階でも置き物を通らずに階段へ行ける", () => {
  const g = loadGame({ seed: 3 });
  const bad = g.run(`(() => {
    const bad = [];
    for (let n = 0; n < 120; n++) {
      hideOverlay(); newGame('warrior');
      for (const d of [1, 2, 3, 4, 6, 7, 8, 9]) {
        newFloor(d);
        // 置き物を壁として、スタート地点から届く床の数を数える
        const block = new Set(S.npcs.map(n => idx(n.x, n.y)));
        const seen = new Set([idx(S.p.x, S.p.y)]), q = [idx(S.p.x, S.p.y)];
        for (let h = 0; h < q.length; h++) {
          const x = q[h] % W, y = (q[h] / W) | 0;
          for (const [dx, dy] of DIRS) { const ni = idx(x + dx, y + dy); if (inB(x + dx, y + dy) && S.map[ni] !== WALL && !block.has(ni) && !seen.has(ni)) { seen.add(ni); q.push(ni); } }
        }
        const all = bfs(S.map, S.p.x, S.p.y).filter(v => v >= 0).length;
        if (seen.size !== all - block.size) bad.push([n, d]);
      }
    }
    return bad;
  })()`);
  assert.deepEqual(bad, []);
});

test("置き物を置ける場所がどこも通り道をふさぐときは、置かない", () => {
  const g = loadGame();
  // 1 本道だけの部屋: どこに置いても通れなくなる
  g.run(`(() => {
    const orig = genFloor;
    genFloor = () => {
      const map = new Array(W * H).fill(WALL);
      for (let x = 1; x <= 20; x++) map[idx(x, 5)] = FLOOR;
      const rooms = [{ x: 1, y: 5, w: 3, h: 1, cx: 1, cy: 5 }, { x: 8, y: 5, w: 5, h: 1, cx: 10, cy: 5 }, { x: 18, y: 5, w: 3, h: 1, cx: 20, cy: 5 }];
      return { map, rooms, secret: null };
    };
    hideOverlay(); newGame('warrior');
    for (let i = 0; i < 20; i++) newFloor(2);
    genFloor = orig;
  })()`);
  assert.deepEqual(g.run("S.npcs"), []);
});
