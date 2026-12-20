# テスト（AI エージェント向け）

テストの構成・ヘルパー・書き方の型です。作業ルールは [`AGENTS.md`](../../AGENTS.md) を参照してください。CI はありません。**エージェントが手元で実行し、結果を報告します。**

## 方針

- **機能を足す・変えるときは、同じ変更でテストを足す・直す。** ルールの中身（数値・条件）はユニットテスト、画面の操作はE2Eテストで確かめる。
- 1 つの振る舞いに対して、少なくとも次を考える: できる場合／できない場合（お金・鍵・待ち時間・敵がいない・袋がいっぱい など）／上限・下限（+3 まで、8 個まで など）／ターンが進むか進まないか／保存して再開しても保たれるか。
- 実装の細部ではなく、プレイヤーから見える結果（HP・位置・持ち物・表示・ログ）を確かめる。
- 確率で決まる処理は、乱数を固定して両方の結果を確かめる（下の `fixRnd` / `seqRnd`）。
- テストを消す・`skip` する・期待値を弱めて通すことはしない。失敗したら原因を直す。

## ユニットテスト（`tests/unit/`）

- 実行: `pnpm test:unit`（= `node --experimental-strip-types --test tests/unit/*.test.ts`）。ブラウザ不要で数秒。
- `node:test` の `test(name, fn)` と `node:assert/strict` を使う（`describe` は使っていない）。

### 仕組み（`support.ts`）

`dungeon/game.js` を Node の `vm` で読み込みます。DOM・canvas・`localStorage`・`setTimeout`・`requestAnimationFrame` は偽物です。

- `getElementById` は id ごとに偽の要素を返す（`textContent`・`innerHTML`・`disabled`・`className`・`children`・`click()` など）。`createElement` で作った要素も同じ偽物。`innerHTML = ''` で `children` も空になる（オーバーレイのボタン一覧用）。
- canvas の `getContext()` は何を呼んでも壊れない何もしないオブジェクト。
- `Math.random` はシード付き（`loadGame({ seed })`）なので結果は毎回同じ。ゲーム内の `rnd()` の初期状態もそこから決まる。
- `setTimeout` は実行せずにためておく。`g.flushTimers()` でまとめて実行する（ゲームオーバー画面・技の選択画面など、遅れて出る画面のため）。
- `window.addEventListener` は登録だけされ、`g.key(k)` で `keydown` を発生させられる。

### ヘルパー

| ヘルパー | 説明 |
| --- | --- |
| `loadGame({ seed })` | ゲームを読み込んだ直後（タイトル画面）の `Game` を返す |
| `start({ seed, cls, mode, clear })` | 新しい冒険を始めた状態。既定で敵・罠・床のアイテムを消す（`clear: false` で残す） |
| `floorAt(g, dx, dy)` | プレイヤーから (dx, dy) のマスを床にして、その座標 `[x, y]` を返す |
| `putEnemy(g, kind, dx, dy, props)` | そのマスを床にして、起きている敵を置く（`props` で `hp`・`def`・`awake` などを上書き） |
| `fixRnd(g, v)` | ゲーム内の `rnd()` を常に `v` を返すようにする |
| `seqRnd(g, [a, b, ...])` | `rnd()` が順番に値を返すようにする（例: `enemyAttack` は「回避判定 → ダメージの揺れ → 追加効果」の順に使う） |
| `g.run(src)` | ゲーム内の式を評価する。`S`・`META`・`newFloor()` などグローバルをそのまま書ける。オブジェクトは JSON で複製して返る（`vm` の中と外でプロトタイプが違い、`deepEqual` が失敗するため） |
| `g.el(id)` | 偽の要素（`textContent`・`innerHTML`・`disabled`・`children`・`click()`） |
| `g.press(label)` / `g.button(label, exact)` | 表示中のオーバーレイのボタンを、ラベルの一部（`exact` なら完全一致）で探して押す / 取得する。見つからなければボタン一覧付きで例外 |
| `g.overlayTitle()` / `g.overlayShown()` | オーバーレイのタイトル / 表示中か |
| `g.flushTimers()` / `g.clearTimers()` | ためた `setTimeout` を実行 / 捨てる |
| `g.key(k)` | キーを押す（`'ArrowRight'`・`' '`・`'i'` など） |
| `g.store` | 偽の `localStorage` の中身（`'tomoshibi-save-v1'` など）。`loadGame({ storage })` で読み込み前の中身を指定できる |
| `g.tickIntervals()` | `setInterval` の処理を 1 回ずつ実行（スワイプの長押しで歩き続ける処理） |
| `g.windowEvent(type)` / `g.documentEvent(type)` | `window`（load・resize）/ `document`（gesturestart など）のイベントを発生。`documentEvent` は `preventDefault` されたかを返す |
| `g.vibrations` / `g.swRegistered` | `navigator.vibrate` に渡された値 / Service Worker の登録 URL |
| `g.el("view").dispatch(type, ev)` | canvas のタッチ・マウスイベント（`{ changedTouches: [{ clientX, clientY }] }`）。偽の canvas は 390×600 で中心が自分 |

### 書き方の型

```ts
import test from "node:test";
import assert from "node:assert/strict";
import { fixRnd, floorAt, putEnemy, start } from "./support.ts";

test("鍵がないと宝箱は開かず、鍵を使うと開く", () => {
  const g = start();                                   // 敵・罠・アイテムなしで冒険開始
  const [x, y] = floorAt(g, 1, 0);                     // 右隣を床に
  g.run(`S.npcs = [{ kind: 'chest', x: ${x}, y: ${y} }]; S.p.keys = 0`);
  g.run("playerAct(1, 0)");                            // 右へ進む＝宝箱にぶつかる
  assert.equal(g.run("S.npcs.length"), 1);             // 開かない
  g.run("S.p.keys = 1; playerAct(1, 0)");
  assert.equal(g.run("S.npcs.length"), 0);             // 開いた
  assert.equal(g.run("S.p.keys"), 0);
});

test("不意打ち：眠っている敵への攻撃は3倍", () => {
  const g = start({ cls: "thief" });
  fixRnd(g, 0.5);                                      // ダメージの揺れを 0 に（ri(-1,1) が 0）
  g.run("learnSkill('backstab')");
  putEnemy(g, "golem", 1, 0, { hp: 99, def: 0, awake: false });
  const base = g.run("dmgCalc(pAtk(), 0)");
  g.run("playerAct(1, 0)");
  assert.equal(g.run("99 - S.enemies[0].hp"), base * 3);
});
```

### 注意点（よくある落とし穴）

- `start()` はタイトル画面のオーバーレイを閉じるだけで、**ボタン一覧（`#ovButtons` の children）は残っている**。オーバーレイを確かめるときは、先にその画面を開く関数（`showSkillPick()`・`showShop()` など）を呼ぶ。
- `start()` 直後は `updateHud()` が呼ばれていないので、HUD を確かめる前に `g.run("updateHud()")` を呼ぶか、1 ターン進める。
- 1 ターン進むと灯油が 1 減り、`waitTurn()` は 2 ターンに 1 回 HP が 1 回復し（灯油 0 なら回復しない）、敵が動く。数値を厳密に比べるときはその分を考える。
- `fixRnd(g, 0)` は「すべての確率判定が成功」になる（回避判定も成功するので敵の攻撃が当たらない）。順番が大事なときは `seqRnd`。**`fixRnd` のまま `newFloor()` を呼ばない**（迷宮生成のループが終わらなくなる）。
- `rnd()` を固定しても、`skillChoices()` は `Math.random()` を使う（技の候補は迷宮の配置に関係しないため）。
- 敵を置いても `computeFov()` を呼ぶまで「見えている」扱いにならない（火の玉・閃光・狙撃・遠距離攻撃のテストでは呼ぶ）。
- `g.run()` が返すオブジェクトは複製なので、書き換えてもゲームには反映されない。書き換えは `g.run("S.p.hp = 5")` のようにゲーム内で行う。

### ファイルの分け方

| ファイル | 対象 |
| --- | --- |
| `game.test.ts` | 起動・迷宮の生成・保存と再開 |
| `combat.test.ts` | 戦闘・成長・灯り・状態異常・遠距離攻撃 |
| `skills.test.ts` | 共通の技（使う技・常に効く技） |
| `skill-events.test.ts` | 技の手に入れ方（技なしで始まる・レベルアップで増えない・🗿修行の石碑の選択/立ち去る/候補の保存/置かれる階と割合・転職の案内・古いセーブの未選択の技・ルール解説） |
| `arrows.test.ts` | 弓の矢（狩人の初期本数・1 本ずつ減る・投げ星への切り替え・拾う/買う・床に落ちる・連射・古いセーブ・ボタン・ルール解説） |
| `mp.test.ts` | 技の MP（職業ごとの最大MP・消費と不足・回復と闇・レベルアップと泉・古いセーブ・HUD と技ボタン・ルール解説） |
| `jobs.test.ts` | 職業・ジョブ専用の技・上位ジョブ（転職） |
| `equipment.test.ts` | 装備と、その強化・呪い |
| `items.test.ts` | 未鑑定アイテムと持ち物袋 |
| `extras.test.ts` | アイテム・商人・宝箱・イベント・仲間の細かい挙動 |
| `shop-events.test.ts` | 金貨・商人・宝箱・イベント部屋・仲間 |
| `floors.test.ts` | 罠・隠し部屋・番人・ボス・深層 |
| `monsters.test.ts` | 敵の特徴・湧き・特殊な階・罠の種類 |
| `meta.test.ts` | タイトル・永続強化・今日の迷宮・図鑑と実績・設定・冒険の終わり・キーボード・ルール解説 |
| `ui.test.ts` | 描画（どの状態でも例外を出さない）・地図・タッチ/マウス/キーボード入力・効果音と振動・PWA 登録 |
| `edge-cases.test.ts` | 使えない条件（S が null・終了後・ダイアログ表示中・麻痺中・対象なし）、壊れた保存データ、境界値、細かい表示の分岐 |
| `synth.test.ts` | 装備の合成（半分の印・印にならない装備・同名+1・呪いの継承・上限・弱める前の古いセーブ・画面） |
| `difficulty.test.ts` | 難易度・縛り・欠片の倍率・今日の迷宮では無効・統計・タイトルとルールの折りたたみ |
| `balance.test.ts` | バランス計測のボットが同じシードで同じ結果になること・条件の指定・集計と表・機能ごとの踏破率の表・人間らしいボット（human）の場面ごとの判断（ピンチの回復・休む・謎の薬・強化の巻物・商人・装備・隠し部屋）・置き物が通り道をふさがないこと |
| `usage.test.ts` | 機能の使用記録（各機能で数える・使えなかったときは数えない・冒険の終わりに集計・古いセーブと古い統計）・統計画面の「使うと勝てる/負ける機能」と表・記録のコピー・ルール解説 |
| `upgrades.test.ts` | 永続強化の上限・費用・新しい強化（爆弾・投げ星・路銀・修練・欠片集め・ランタン・守りの護符）・冒険中に買っても効かないこと・古いセーブ |
| `quests-events.test.ts` | 階のテーマ（氷で滑る/滑らない条件・毒沼の毒と僧侶・毒沼の置かれ方）・囚われた冒険者（3つのお礼・化けた精鋭）・謎解きの扉（正解/不正解/HP1残る/並びの保存/古いデータ）・呪われた宝物庫・新しいイベントの置かれる階・精鋭（出る階・強さ・報酬・名前）・深層の敵と装備・商人の依頼（受ける/ひとり1つ/4種類の達成と失敗/報酬/期限/古いセーブ）・ルール解説・記録と実績 |
| `sell-books.test.ts` | 商人に売る（値段・持っていないものは売れない・袋の薬と巻物）・職業の固有技（最初は覚えていない・石碑の候補に自分の分だけ出る・古いセーブ）・📕秘伝書と秘伝の技（各技の効果と使えない条件・全部覚えたとき・上位ジョブ）・ルール解説 |
| `progress.test.ts` | 記録と、自動操作での通しプレイ（全職業・転職・技・袋を使いながら数千ターン動かし、エラーが出ないこと） |

新しいシステムを足すときは、近いファイルに足すか、新しいファイル（`<システム名>.test.ts`）を作る。

## E2E テスト（`tests/e2e/`）

- 実行: `pnpm test:e2e`（Playwright）。設定は `playwright.config.ts`。
- スマホの 3 サイズ（`mobile-375x667`・`mobile-390x844`・`mobile-430x932`、`isMobile`・`hasTouch`・`deviceScaleFactor: 2`）で、**すべてのテストを画面サイズごとに実行**する。
- `serve` でリポジトリのルートを `http://127.0.0.1:4173/` に配信（自動起動）。Service Worker はブロック（キャッシュの影響を受けないため）。
- 失敗時はスクリーンショットとトレースが `test-results/` に残る。`dungeon.spec.ts` の最後のテストは主要画面のスクリーンショットを `test-results/screenshots/<画面サイズ>/` に保存する（見た目の確認用）。

### ヘルパー（`tests/e2e/support.ts`）

| ヘルパー | 説明 |
| --- | --- |
| `collectErrors(page)` | ページの例外・`console.error` を集める配列を返す。最後に `expect(errors).toEqual([])` |
| `openTitle(page)` | 保存データを消してタイトル画面を開く |
| `startAdventure(page, 職業名)` | タイトル → 冒険に出る → 職業を選んで B1F へ（既定は剣士） |
| `openTitleMore(page)` | タイトルの「▼ 図鑑・統計・設定・ルール」を開く（設定・図鑑・統計・ルール解説のボタンはこれを押さないと出ない） |
| `overlayButton(page, name)` | オーバーレイのボタン（文字列の一部か正規表現） |
| `game<T>(page, src)` | ページ内でゲームのグローバルを使う式を評価する（状態の準備・確認） |
| `clearAround(page)` | 敵・罠・アイテム・置き物・仲間を消し、周り 5×5 を床にする |
| `swipe(page, dx, dy)` | canvas の中央からスワイプ（CDP のタッチイベント） |
| `expectNoHorizontalOverflow(page)` | 横スクロールが出ていないこと |

### 書き方の型

```ts
import { expect, test } from "@playwright/test";
import { clearAround, game, overlayButton, startAdventure, swipe } from "./support.ts";

test("商人にぶつかると店が開き、買い物ができる", async ({ page }) => {
  await startAdventure(page);
  await clearAround(page);
  await game(page, "S.npcs = [{ kind: 'merchant', x: S.p.x + 1, y: S.p.y, stock: makeStock(3) }]; S.p.gold = 100; updateHud()");
  await swipe(page, 80, 0);                                  // 右へスワイプ
  await expect(page.locator("#ovTitle")).toHaveText("旅の商人");
  await overlayButton(page, "回復薬").tap();                // スマホなので click ではなく tap
  await overlayButton(page, "店を出る").tap();
  await expect(page.locator("#gold")).toContainText("💰70");
});
```

### 注意点

- 操作は `tap()`（`hasTouch` のため）。キーボード（`page.keyboard.press`）も使える。
- 状態の準備は `game()` で直接書き換えてよいが、**確かめたい操作そのもの（ボタン・スワイプ・タップ）は実際の UI で行う。**
- オーバーレイの表示・ログ・HUD は `expect(locator).toHaveText()` などの自動待ちで確かめる（`waitForTimeout` は使わない）。
- 長いオーバーレイ（ルール解説・商人）は `.panel` の中でスクロールする。下のボタンは `scrollIntoViewIfNeeded()` してから押す。
- 職業名は「剣士・盗賊・魔術師・狩人・僧侶」。ボタンは「<職業名>で始める」。
- 新しいボタン・HUD を足したら、「操作ボタンが画面内に収まる」テストの ID 一覧にも足す。

### ファイルの分け方

| ファイル | 対象 |
| --- | --- |
| `dungeon.spec.ts` | 起動・HUD とボタンの配置・移動（スワイプ/タップ）・待つ・メニュー・持ち物袋・商人・呪い装備・中断と再開・PWA・スクリーンショット |
| `jobs.spec.ts` | 職業選択・技なしで始まること・狩人の弓と矢の残り・転職の流れ・技ボタン・MP の消費と不足 |
| `screens.spec.ts` | タイトルの各画面・永続強化・設定・今日の迷宮・ゲームオーバー・階段・ルール解説 |
| `features.spec.ts` | 合成して印の力（半分）が付く・難易度と縛りの選択と保存・統計画面・機能ごとの踏破率と記録のコピー・メニューの折りたたみ |
| `events.spec.ts` | 商人の依頼を受けて📜が出て進み具合がメニューに載る・謎解きの扉に答える・囚われた冒険者と呪われた宝物庫（立ち去る/使う）・精鋭と氷/毒沼の階の表示と毒沼の毒 |
| `upgrades.spec.ts` | 強化画面の全ボタンがスクロールで押せる大きさか・新しい強化が次の冒険に効くか（スクリーンショット `upgrades.png`） |

## カバレッジ

- `pnpm test:coverage` で、ユニットテストが `dungeon/game.js` のどれだけを通ったか（行・分岐・関数）を表示する（Node 組み込みのカバレッジ）。
- 目安: **関数 100% を保つ。** 新しい関数・分岐を足したら、それを通るテストを足す。
- 2026-12 時点: 行 99.9%・分岐 97.8%・関数 100%。残りは次のような、テストする意味が薄い・通れないもの:
  - 通れない予防のコード（`randomEquip`・`rollBag` の最後の `return`、`freeIn` の `return null` など）
  - 古いセーブ・未定義に備えた `|| []`・`|| 0`
  - 描画の時間で変わる見た目の分岐（被弾の点滅 150ms 以内 など）
  - 迷宮生成で部屋に空きがないときの `continue`
- E2E（実ブラウザ）で通る描画・入力の部分はこの数値に入らない。

## 型チェック

- `pnpm typecheck`（`tsc --noEmit`、`strict`）。対象は `tests/**/*.ts` と `playwright.config.ts`。
- `g.run()` の戻り値は `any`。配列のコールバックで引数の型が必要なら `(e: Equip) => ...` のように書く。

## 実行と報告

- 作業中は関係するテストだけを実行してよい（`--test-name-pattern`・ファイル指定・`pnpm test:e2e -g`）。
- 完了前に `pnpm typecheck`・`pnpm test:unit`・`pnpm test:e2e` をすべて実行し、`pnpm test:coverage` で関数 100% を確認する。
- 報告には実行したコマンドと結果（例: `# pass 145 / # fail 0`、`75 passed`）を書く。実行できなかったものは理由とともに書き、成功扱いにしない。
