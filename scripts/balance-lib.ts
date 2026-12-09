// バランス計測: 自動操作のボットで何度も遊び、結果を集計する（pnpm balance から使う）
// ゲーム本体はユニットテストと同じ偽の DOM（tests/unit/support.ts）で動かす。
import { loadGame, type Game } from "../tests/unit/support.ts";

/** 1 回の冒険の結果 */
export type RunResult = {
  cls: string;
  diff: string;
  chal: string;
  won: boolean;
  depth: number;
  turns: number;
  lv: number;
  kills: number;
  /** 倒された原因（敵の名前・罠の名前・「闇」＝灯油切れ・「毒」）。踏破なら "踏破"、打ち切りなら "時間切れ" */
  cause: string;
  /** 灯油が 0 になったことがあるか */
  oilOut: boolean;
  /** 灯油 0 で過ごしたターン数 */
  darkTurns: number;
  usedPotion: boolean;
  promoted: boolean;
  /** 同じ階にいた敵の数の最大 */
  maxEnemies: number;
  /** この冒険で使った機能と回数（ゲームの runUsage()。キーは USES・skill:技・learn:技・bag:種類:正体・buy:品） */
  used: Record<string, number>;
};

export type Config = { cls: string; diff: string; chal: string };

export type Options = {
  /** 1 つの組み合わせで遊ぶ回数 */
  runs: number;
  /** 乱数のシード（同じシード・同じ回数なら同じ結果） */
  seed: number;
  /** 1 回の冒険でボットが行動する最大回数（超えたら「時間切れ」） */
  maxSteps: number;
  /** 永続強化: none = なし、max = すべて最大 */
  upg: "none" | "max";
};

// ボット本体（ゲームのグローバルを直接使うので、ゲームの中で評価する）。
// 方針: 敵が隣にいれば戦う／見えている敵には技・遠距離攻撃／HP が減ったら回復薬・休む／
// 近くのアイテムを拾う／見つけた階段へ向かう／階段が見えなければ未探索の場所へ。
// 人間よりは下手な「そこそこのプレイヤー」として、条件どうしの比較に使う。
const BOT_SRC = String.raw`
globalThis.__bot = function (maxSteps) {
  let darkTurns = 0, oilOut = false, promoted = false, maxEnemies = 0;
  const near = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
  // 置き物（商人・宝箱・泉など）を壁として扱う距離。置き物に何度もぶつかって止まらないように
  const dists = (sx, sy) => {
    const dist = new Array(W * H).fill(-1), q = [idx(sx, sy)]; dist[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % W, y = (i / W) | 0;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy, ni = idx(nx, ny);
        if (!inB(nx, ny) || dist[ni] >= 0 || S.map[ni] === WALL || npcAt(nx, ny)) continue;
        dist[ni] = dist[i] + 1; q.push(ni);
      }
    }
    return dist;
  };
  const stepToward = (gx, gy) => {
    const p = S.p, dd = dists(gx, gy);
    let best = null, bd = 1e9;
    for (const [dx, dy] of DIRS) {
      const v = dd[idx(p.x + dx, p.y + dy)];
      if (v >= 0 && v < bd && walkable(p.x + dx, p.y + dy) && !npcAt(p.x + dx, p.y + dy)) { bd = v; best = [dx, dy]; }
    }
    // 道をふさぐ敵がいれば、そのまま攻撃する（playerAct が攻撃になる）
    return best && playerAct(best[0], best[1]);
  };
  for (let step = 0; step < maxSteps && !S.over && !S.won; step++) {
    busy = false;
    const p = S.p;
    if (p.oil <= 0) { darkTurns++; oilOut = true; }
    maxEnemies = Math.max(maxEnemies, S.enemies.length);
    if (S.offerEquip) {
      const it = S.offerEquip; S.offerEquip = null;
      const cur = curEquip(EQUIPS[it.eq].slot);
      if (S.items.includes(it)) {
        if (!cur.cursed && EQUIPS[it.eq].min > EQUIPS[cur.eq].min) takeEquip(it); else synthEquip(it);
      }
    }
    while (S.picks > 0) { const c = skillChoices(); if (c.length) learnSkill(c[0]); S.picks--; S.pickOffer = null; }
    if (canPromote()) { promote(); promoted = true; }
    const seen = S.enemies.filter(e => visible(e.x, e.y));
    const adj = S.enemies.filter(e => near(e, p));
    if (p.hp < p.maxHp * 0.35 && p.potions > 0) { usePotion(); continue; }
    if (p.oil < 25 && p.oils > 0) { useOil(); continue; }
    if (adj.length >= 2 && p.bombs > 0) { useBomb(); continue; }
    if (seen.length) {
      const ready = p.skills.filter(k => SKILLS[k].type === 'active' && !(p.cd[k] > 0));
      if (ready.length) { const t = S.turns; useSkill(ready[0]); busy = false; if (S.turns !== t) continue; }
    }
    if (adj.length) { playerAct(adj[0].x - p.x, adj[0].y - p.y); continue; }
    if (seen.length && (canShoot() || p.stars > 0) && nearestTarget(fireRange())) { fire(); continue; }
    // 敵が見えず、HP が半分未満で灯油に余裕があれば休む
    if (!seen.length && p.hp < p.maxHp * 0.5 && p.oil > 60) { waitTurn(); continue; }
    // 隣の置き物: 商人では回復薬→灯油の順に買える分だけ買い（弓があれば矢も2回まで）、宝箱は鍵があれば開ける（1 つにつき 1 回だけ）
    const npc = DIRS.map(([dx, dy]) => npcAt(p.x + dx, p.y + dy)).find(n => n && !n.__botDone && (n.kind !== 'chest' || p.keys > 0));
    if (npc) {
      npc.__botDone = true;
      if (npc.kind === 'merchant') {
        for (const i of [0, 1, 0, 1]) { const it = npc.stock[i]; if (it && !it.sold && (p.gold || 0) >= it.price) buy(npc, i); }
        // 弓を持っていれば矢も買う
        const ai = npc.stock.findIndex(it => it.kind === 'arrow');
        if (eqStat('ranged') > 0) for (let n = 0; n < 2; n++) if ((p.gold || 0) >= npc.stock[ai].price) buy(npc, ai);
        save(); updateHud(); continue;
      }
      playerAct(npc.x - p.x, npc.y - p.y); continue;
    }
    // 近く（8 歩以内）の見えているアイテムを拾う
    const dist = dists(p.x, p.y);
    const item = S.items.filter(i => visible(i.x, i.y) && dist[idx(i.x, i.y)] > 0 && dist[idx(i.x, i.y)] <= 8)
      .sort((a, b) => dist[idx(a.x, a.y)] - dist[idx(b.x, b.y)])[0];
    if (item && stepToward(item.x, item.y)) continue;
    // 見つけた階段へ。なければ一番近い未探索の床へ
    const st = S.map.indexOf(STAIRS);
    let goal = st >= 0 && S.seen[st] ? st : -1;
    if (goal < 0) {
      let bd = 1e9;
      for (let i = 0; i < S.map.length; i++) if (!S.seen[i] && S.map[i] !== WALL && dist[i] > 0 && dist[i] < bd) { bd = dist[i]; goal = i; }
    }
    if (goal < 0 && st >= 0) goal = st;
    if (goal < 0) { const b = S.enemies[0]; if (b) goal = idx(b.x, b.y); }
    if (goal < 0 || !stepToward(goal % W, (goal / W) | 0)) waitTurn();
  }
  const cause = S.won ? '踏破' : S.over ? (S.killer || '不明') : '時間切れ';
  return { maxEnemies, won: !!S.won, depth: S.depth, turns: S.turns, lv: S.p.lv, kills: S.kills, cause, oilOut, darkTurns, usedPotion: !!S.usedPotion, promoted, used: runUsage() };
};
`;

/** 1 つの組み合わせを runs 回遊ぶ */
export function playConfig(config: Config, opts: Options): RunResult[] {
  const g: Game = loadGame({ seed: opts.seed });
  g.run(BOT_SRC);
  const chal = Object.fromEntries(config.chal ? config.chal.split("+").map((k) => [k, true]) : []);
  const upg = opts.upg === "max" ? "Object.fromEntries(Object.entries(UPGRADES).map(([k, u]) => [k, u.max]))" : "{}";
  const out: RunResult[] = [];
  for (let i = 0; i < opts.runs; i++) {
    g.run(`hideOverlay(); META.upg = ${upg}; META.diff = ${JSON.stringify(config.diff)}; META.chal = ${JSON.stringify(chal)}; newGame(${JSON.stringify(config.cls)}, 'normal')`);
    const r = g.run(`__bot(${opts.maxSteps})`);
    g.clearTimers();
    out.push({ ...config, ...r });
  }
  return out;
}

export type Summary = {
  label: string;
  runs: number;
  clearRate: number;
  avgDepth: number;
  medianDepth: number;
  avgTurns: number;
  avgLv: number;
  oilOutRate: number;
  potionRate: number;
  promoteRate: number;
  timeoutRate: number;
  avgDarkTurns: number;
  maxEnemies: number;
  depthHist: Record<string, number>;
  causes: Array<[string, number]>;
};

const DEPTH_BUCKETS: Array<[string, number, number]> = [["B1-2", 1, 2], ["B3-4", 3, 4], ["B5-6", 5, 6], ["B7-8", 7, 8], ["B9-10", 9, 10], ["B11+", 11, Infinity]];
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function summarize(label: string, rs: RunResult[]): Summary {
  const n = rs.length || 1;
  const depthHist: Record<string, number> = {};
  for (const [name, lo, hi] of DEPTH_BUCKETS) depthHist[name] = rs.filter((r) => r.depth >= lo && r.depth <= hi).length / n;
  const causes = new Map<string, number>();
  for (const r of rs) if (!r.won) causes.set(r.cause, (causes.get(r.cause) || 0) + 1);
  return {
    label,
    runs: rs.length,
    clearRate: rs.filter((r) => r.won).length / n,
    avgDepth: mean(rs.map((r) => r.depth)),
    medianDepth: median(rs.map((r) => r.depth)),
    avgTurns: mean(rs.map((r) => r.turns)),
    avgLv: mean(rs.map((r) => r.lv)),
    oilOutRate: rs.filter((r) => r.oilOut).length / n,
    potionRate: rs.filter((r) => r.usedPotion).length / n,
    promoteRate: rs.filter((r) => r.promoted).length / n,
    timeoutRate: rs.filter((r) => r.cause === "時間切れ").length / n,
    avgDarkTurns: mean(rs.map((r) => r.darkTurns)),
    maxEnemies: Math.max(0, ...rs.map((r) => r.maxEnemies)),
    depthHist,
    causes: [...causes.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v / n] as [string, number]),
  };
}

const pct = (x: number) => `${(x * 100).toFixed(0)}%`;

/** 集計を Markdown の表にする */
export function formatTable(title: string, sums: Summary[]): string {
  const lines = [
    `### ${title}`,
    "",
    "| 条件 | 回数 | 踏破率 | 平均到達階 | 中央値 | 平均ターン | 平均Lv | 灯油切れ | 闇の平均ターン | 回復薬使用 | 転職 | 時間切れ | 敵の最大数 |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...sums.map((s) => `| ${s.label} | ${s.runs} | ${pct(s.clearRate)} | ${s.avgDepth.toFixed(1)} | ${s.medianDepth} | ${s.avgTurns.toFixed(0)} | ${s.avgLv.toFixed(1)} | ${pct(s.oilOutRate)} | ${s.avgDarkTurns.toFixed(0)} | ${pct(s.potionRate)} | ${pct(s.promoteRate)} | ${pct(s.timeoutRate)} | ${s.maxEnemies} |`),
    "",
    `到達階の分布`,
    "",
    `| 条件 | ${DEPTH_BUCKETS.map((b) => b[0]).join(" | ")} |`,
    `| --- | ${DEPTH_BUCKETS.map(() => "---:").join(" | ")} |`,
    ...sums.map((s) => `| ${s.label} | ${DEPTH_BUCKETS.map((b) => pct(s.depthHist[b[0]])).join(" | ")} |`),
    "",
    `倒された原因（上位 5、全体に対する割合。「闇」は灯油切れのダメージ）`,
    "",
    "| 条件 | 原因 |",
    "| --- | --- |",
    ...sums.map((s) => `| ${s.label} | ${s.causes.slice(0, 5).map(([k, v]) => `${k} ${pct(v)}`).join("、") || "-"} |`),
    "",
  ];
  return lines.join("\n");
}

/** 機能の表示名（ゲームの USES） */
export function useLabels(): Array<[string, string]> {
  return loadGame().run("USES");
}

/** 機能ごとに、使った冒険と使わなかった冒険の踏破率を比べる表（差が大きい順） */
export function formatUsage(title: string, rs: RunResult[], labels: Array<[string, string]>): string {
  const rate = (xs: RunResult[]) => (xs.length ? xs.filter((r) => r.won).length / xs.length : null);
  const show = (x: number | null) => (x === null ? "-" : pct(x));
  const rows = labels.map(([k, label]) => {
    const used = rs.filter((r) => r.used[k]), not = rs.filter((r) => !r.used[k]);
    const a = rate(used), b = rate(not);
    const diff = a === null || b === null ? null : Math.round((a - b) * 100);
    return { label, used: used.length, avg: mean(used.map((r) => r.used[k])), a, b, diff };
  }).sort((x, y) => (y.diff ?? -1e9) - (x.diff ?? -1e9));
  return [
    `### ${title}`,
    "",
    "ボットは決まったルールで機能を使うので、人の遊び方とは違う。差は「使ったから勝てた」とは限らない（長く生きた冒険ほど多くの機能を使う）。",
    "",
    "| 機能 | 使った冒険 | 1回の冒険での平均回数 | 踏破率（使った） | 踏破率（使わなかった） | 差 |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
    ...rows.map((r) => `| ${r.label} | ${pct(r.used / (rs.length || 1))} | ${r.avg.toFixed(1)} | ${show(r.a)} | ${show(r.b)} | ${r.diff === null ? "-" : r.diff > 0 ? `+${r.diff}` : r.diff} |`),
    "",
  ].join("\n");
}
