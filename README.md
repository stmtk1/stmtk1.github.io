# stmtk1.github.io

スマホ向けのターン制ローグライト「灯火の迷宮」を公開しています。

- 遊ぶ: https://stmtk1.github.io/ （`dungeon/` へ転送されます）
- ソース: `dungeon/`（HTML・CSS・JavaScript のみ。ビルド不要）

## 準備

Node.js 22 以上と pnpm を使います（ほかのリポジトリと同じ構成です）。

```sh
pnpm install
pnpm exec playwright install chromium   # E2E テスト用のブラウザ（初回だけ）
```

## テストの実行（手元で。CI はありません）

```sh
pnpm test            # ユニットテスト → E2E テストの順にすべて実行
pnpm test:unit       # ユニットテストだけ（ブラウザ不要・数秒で終わる）
pnpm test:coverage   # ユニットテストのカバレッジ（dungeon/game.js の行・分岐・関数）
pnpm test:e2e        # スマホ画面サイズの E2E テスト（Playwright）
pnpm test:e2e:ui     # Playwright の UI モードで E2E を確認しながら実行
pnpm typecheck       # テストコードの型チェック
```

一部だけ実行したいときは、テスト名で絞り込めます。

```sh
node --experimental-strip-types --test --test-name-pattern="装備" tests/unit/*.test.ts
pnpm test:e2e -g "商人"
```

### ユニットテスト（`tests/unit/`、node:test + TypeScript）

- `support.ts` … ブラウザなしで `dungeon/game.js` を読み込むための偽の DOM・Canvas・localStorage と、`start()`・`floorAt()` などのヘルパー
- `game.test.ts` … 起動・迷宮の生成・保存と再開
- `combat.test.ts` … 戦闘・成長・技・灯り・状態異常・遠距離攻撃
- `equipment.test.ts` … 装備と、その強化・呪い
- `floors.test.ts` … 罠・隠し部屋・番人・ボス・深層
- `shop-events.test.ts` … 金貨・商人・宝箱・イベント部屋・仲間
- `items.test.ts` … 未鑑定アイテムと持ち物袋
- `progress.test.ts` … 記録・実績と、自動操作での通しプレイ（全職業・転職あり）
- `jobs.test.ts` … 職業・上位ジョブ（転職）・ジョブ専用の技
- `skills.test.ts` … 共通の技の効果と待ち時間
- `arrows.test.ts` … 弓の矢の本数（消費・補充・古いセーブ）
- `mp.test.ts` … 技の MP（消費・回復・古いセーブ）
- `monsters.test.ts` … 敵ごとの特殊な行動
- `meta.test.ts` … 永続強化・設定・今日の迷宮・記録
- `extras.test.ts` … 祭壇・泉などのイベントと細かな仕様
- `ui.test.ts` … HUD・オーバーレイ・キー操作・タッチ操作
- `edge-cases.test.ts` … 使えない条件・境界値・古いセーブからの再開
- `synth.test.ts` … 装備の合成
- `difficulty.test.ts` … 難易度・縛り・統計・折りたたみ
- `balance.test.ts` … バランス計測のボット（人間らしいボット human の場面ごとの判断を含む）と集計、置き物が通り道をふさがないこと
- `usage.test.ts` … 機能の使用記録と、使った・使わなかった冒険の踏破率の比較
- `upgrades.test.ts` … 永続強化の上限・費用・新しい強化の効果
- `sell-books.test.ts` … 商人に売る・職業の固有技・📕秘伝書と秘伝の技
- `skill-events.test.ts` … 技の手に入れ方（技なしで始まり、🗿修行の石碑などの出来事で覚える）
- `quests-events.test.ts` … 階のテーマ（❄️氷・🟢毒沼）・新しいイベント（囚われた冒険者・謎解きの扉・呪われた宝物庫）・👑精鋭（中ボス）・深層の敵と装備・📜商人の依頼

### E2E テスト（`tests/e2e/`、Playwright）

`playwright.config.ts` の設定で、スマホの 3 サイズ（375×667・390×844・430×932、タッチ操作あり）それぞれで実行します。
テスト用のサーバー（`pnpm dev` と同じ `serve`、ポート 4173）は自動で起動します。

- タイトル表示・エラーが出ないこと、操作ボタンが画面に収まり指で押せる大きさであること
- スワイプ・タップでの移動、⏳待つ、メニュー（地図・ルール解説）
- 🎒持ち物袋、商人での買い物、呪われた装備、中断と「続きから」、PWA のマニフェスト
- 職業選択・狩人の弓と矢・転職の流れ・技ボタンと MP（`jobs.spec.ts`）
- タイトルの各画面・永続強化・設定の保存・今日の迷宮・ゲームオーバー・階段（`screens.spec.ts`）
- 合成・難易度と縛り・統計画面・機能ごとの踏破率・メニューの折りたたみ（`features.spec.ts`）
- 強化画面の全項目が押せること・新しい強化が次の冒険に効くこと（`upgrades.spec.ts`）
- 商人に売る・🗿修行の石碑で技を選ぶ・📕秘伝書と、技が増えても技ボタンがはみ出さないこと（`skills-shop.spec.ts`）
- 📜商人の依頼を受ける・謎解きの扉・囚われた冒険者・呪われた宝物庫・精鋭と氷/毒沼の階の表示（`events.spec.ts`）
- 主要画面のスクリーンショットを `test-results/screenshots/<画面サイズ>/` に保存

`playwright install` を使わず手元の Chromium で動かしたいときは、`PLAYWRIGHT_CHROMIUM_PATH=/path/to/chrome pnpm test:e2e` のように指定します。

## バランスを計測する

```sh
pnpm balance                          # 職業別・難易度別・縛り別に、各条件 100 回ずつ自動で遊ばせて表にする
pnpm balance --runs 30 --only class   # 職業別だけを 30 回ずつ（短時間）
pnpm balance --bot simple             # 以前のボットで計測する（既定は人間らしく遊ぶ human）
```

同じ引数なら同じ結果になるので、数値を変える前後で比べられます。ボットの遊び方・表の見方・目安は [`docs/balance.md`](docs/balance.md) を見てください。

## ブラウザで確認する

```sh
pnpm dev
```

を実行して http://127.0.0.1:4173/dungeon/ を開きます。

## 更新するとき

`dungeon/sw.js` の `VERSION` を上げると、ホーム画面に追加したアプリにも新しい版が届きやすくなります。
