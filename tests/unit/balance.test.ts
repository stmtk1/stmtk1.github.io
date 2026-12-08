// バランス計測（scripts/balance-lib.ts）と、置き物が通り道をふさがないことのテスト
import test from "node:test";
import assert from "node:assert/strict";
import { formatTable, formatUsage, playConfig, summarize, useLabels, type RunResult } from "../../scripts/balance-lib.ts";
import { loadGame } from "./support.ts";

const opts = { runs: 2, seed: 5, maxSteps: 3000, upg: "none" as const };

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
  assert.equal(rs[0].used["learn:sweep"], 1, "最初の技を覚えた冒険として数える");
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
