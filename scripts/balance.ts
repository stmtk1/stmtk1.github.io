// バランス計測レポート（自動操作のボットで何度も遊び、条件ごとに集計する）
//   pnpm balance                      # 既定（各条件 100 回、シード 1、強化なし）
//   pnpm balance --runs 500 --seed 3  # 回数とシードを変える（同じ引数なら同じ結果）
//   pnpm balance --upg max            # 永続強化をすべて最大にして計測
//   pnpm balance --only class         # class / diff / chal のどれかの表だけ
//   pnpm balance --out balance.md     # 結果をファイルにも書く
//   pnpm balance --jobs 2             # 同時に動かすワーカー数（既定は CPU の数）
//   pnpm balance --bot simple         # 以前のボット（決まった順のルール）で計測する。既定は human（人間らしいボット）
import fs from "node:fs";
import os from "node:os";
import { Worker } from "node:worker_threads";
import { formatTable, formatUsage, summarize, useLabels, type Config, type Options, type RunResult } from "./balance-lib.ts";

const args = process.argv.slice(2);
const arg = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const opts: Options = {
  runs: Number(arg("runs", "100")),
  seed: Number(arg("seed", "1")),
  maxSteps: Number(arg("steps", "20000")),
  upg: arg("upg", "none") === "max" ? "max" : "none",
  bot: arg("bot", "human") === "simple" ? "simple" : "human",
};
const only = arg("only", "all");
const out = arg("out", "");
const jobs = Math.max(1, Number(arg("jobs", String(os.availableParallelism()))));

const CLASSES = [["warrior", "⚔️剣士"], ["thief", "🗝️盗賊"], ["mage", "🔮魔術師"], ["hunter", "🏹狩人"], ["priest", "📿僧侶"]];
const DIFFS = [["easy", "🌱やさしい"], ["normal", "🕯️ふつう"], ["hard", "🔥むずかしい"], ["abyss", "💀奈落"]];
const CHALS = [["", "縛りなし"], ["halfOil", "🛢️灯油半分"], ["noPotion", "🚫回復薬なし"], ["noUpg", "⛓️強化なし"], ["dark", "🌑常闇"]];
const key = (c: Config) => `${c.cls}|${c.diff}|${c.chal}`;

// 必要な組み合わせを集める（同じ組み合わせは 1 回だけ遊んで、複数の表で使い回す）
const need = new Map<string, Config>();
const want = (c: Config) => need.set(key(c), c);
if (only === "all" || only === "class") for (const [cls] of CLASSES) want({ cls, diff: "normal", chal: "" });
if (only === "all" || only === "diff") for (const [diff] of DIFFS) for (const [cls] of CLASSES) want({ cls, diff, chal: "" });
if (only === "all" || only === "chal") for (const [chal] of CHALS) for (const [cls] of CLASSES) want({ cls, diff: "normal", chal });

async function playAll(): Promise<Map<string, RunResult[]>> {
  const queue = [...need.values()], results = new Map<string, RunResult[]>();
  const total = queue.length;
  const worker = async () => {
    const w = new Worker(new URL("./balance-worker.ts", import.meta.url));
    for (let c = queue.shift(); c; c = queue.shift()) {
      const config = c;
      const rs = await new Promise<RunResult[]>((resolve, reject) => {
        w.once("message", resolve); w.once("error", reject);
        w.postMessage({ config, opts });
      });
      results.set(key(config), rs);
      process.stderr.write(`  ${results.size}/${total} ${key(config)}\n`);
    }
    await w.terminate();
  };
  await Promise.all(Array.from({ length: Math.min(jobs, total) }, worker));
  return results;
}

const started = Date.now();
const results = await playAll();
const get = (c: Config) => results.get(key(c))!;
const allClasses = (diff: string, chal: string) => CLASSES.flatMap(([cls]) => get({ cls, diff, chal }));

const sections: string[] = [
  "# 灯火の迷宮 バランス計測レポート",
  "",
  `- 回数: 各条件 ${opts.runs} 回（難易度・縛りの表は 5 職業ぶん合計 ${opts.runs * 5} 回）`,
  `- ボット: ${opts.bot === "simple" ? "simple（決まった順のルールで遊ぶ）" : "human（人間らしく遊ぶ）"}`,
  `- シード: ${opts.seed}、永続強化: ${opts.upg === "max" ? "すべて最大" : "なし"}、1 回の最大行動数: ${opts.maxSteps}`,
  "- 踏破 = B10F の深淵の目を倒す。ボットは踏破したらそこで終える（深層には進まない）",
  "",
];
if (only === "all" || only === "class") sections.push(formatTable("職業別（ふつう・縛りなし）", CLASSES.map(([cls, name]) => summarize(name, get({ cls, diff: "normal", chal: "" })))));
if (only === "all" || only === "class") sections.push(formatUsage(`機能ごとの踏破率（ボット・ふつう・縛りなし、5 職業ぶん ${opts.runs * 5} 回）`, allClasses("normal", ""), useLabels()));
if (only === "all" || only === "diff") sections.push(formatTable("難易度別（全職業・縛りなし）", DIFFS.map(([d, name]) => summarize(name, allClasses(d, "")))));
if (only === "all" || only === "chal") sections.push(formatTable("縛り別（全職業・ふつう）", CHALS.map(([c, name]) => summarize(name, allClasses("normal", c)))));
sections.push(`_計測時間 ${((Date.now() - started) / 1000).toFixed(1)} 秒（ワーカー ${jobs}）_`);

const report = sections.join("\n");
console.log(report);
if (out) fs.writeFileSync(out, report + "\n");
