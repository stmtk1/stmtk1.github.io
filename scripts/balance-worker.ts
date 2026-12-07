// バランス計測のワーカー: 受け取った組み合わせを遊んで結果を返す（scripts/balance.ts から起動）
import { parentPort } from "node:worker_threads";
import { playConfig, type Config, type Options } from "./balance-lib.ts";

parentPort!.on("message", (msg: { config: Config; opts: Options }) => {
  parentPort!.postMessage(playConfig(msg.config, msg.opts));
});
