# アーキテクチャ（AI エージェント向け）

「灯火の迷宮」のコードの構造をまとめた資料です。作業ルールは [`AGENTS.md`](../../AGENTS.md)、ゲームの仕様は [`game-systems.md`](game-systems.md)、テストは [`testing.md`](testing.md) を参照してください。

> 行番号は変わるので書いていません。関数は `grep -n "^function 名前" dungeon/game.js` で探してください。

## ファイル構成

```
/
├── index.html               … dungeon/ へ転送するだけのページ（meta refresh・favicon）
├── dungeon/                 … 公開されるゲーム本体（静的ファイルのみ・ビルドなし）
│   ├── index.html           … 画面の骨組み（HUD・canvas・下部ボタン・オーバーレイ）
│   ├── style.css            … 見た目（スマホ縦画面前提）
│   ├── game.js              … ゲームのすべてのロジック・描画・入力（1 ファイル）
│   ├── sw.js                … Service Worker（オフライン用キャッシュ。VERSION を毎回上げる）
│   ├── manifest.webmanifest … PWA の設定（display: fullscreen・縦向き）
│   └── icon-192.png / icon-512.png
├── tests/
│   ├── unit/                … ユニットテスト（node:test + TypeScript）。support.ts が偽の DOM
│   └── e2e/                 … E2E テスト（Playwright）。support.ts が操作ヘルパー
├── docs/agents/             … この資料
├── AGENTS.md / CLAUDE.md    … エージェント向けの作業ルール
├── package.json / pnpm-lock.yaml / tsconfig.json / playwright.config.ts … テスト用
└── README.md                … 人向けの説明（遊び方・テストの実行方法）
```

GitHub Pages は `master` のルートをそのまま公開します（Jekyll の既定設定。`package.json` や `tests/` も URL 上は見えますが無害）。

## `dungeon/index.html` の要素

| ID | 役割 | 更新する関数 |
| --- | --- | --- |
| `#floor` | 階数（`B3F`）＋特殊な階のマーク・📅（今日の迷宮）・🏆（踏破済み） | `updateHud()` |
| `#lv` | 職業の絵文字＋レベル（`⚔️Lv3`） | `updateHud()` |
| `#stats` | 攻撃・防御と状態異常（☠毒 ⚡麻痺 💫混乱 💤睡眠） | `updateHud()` |
| `#gold` | 💰所持金・🔑鍵・仲間の HP | `updateHud()` |
| `#menuBtn` | ☰ メニュー | クリックでメニューのオーバーレイ |
| `#hpFill` `#hpText` / `#oilFill` `#oilText` / `#mpFill` `#mpText` | HP・灯油・MP のバー | `updateHud()` |
| `#view` | 迷宮を描く canvas。タッチ・クリックで移動 | `frame()`・入力ハンドラ |
| `#log` | 直近 3 件のメッセージ | `updateHud()` |
| `#skills` | 使う技のボタン（待ち時間中は数字・無効） | `renderSkills()` |
| `#potionBtn` `#oilBtn` `#bombBtn` `#fireBtn` `#bagBtn` `#waitBtn` | 回復薬・灯油・爆弾・遠距離攻撃（🎯/🏹）・持ち物袋・待つ。中の `<b id="...N">` が個数 | `updateHud()` |
| `#overlay` `.panel` `#ovTitle` `#ovBody` `#ovButtons` | すべてのダイアログ。`.show` クラスで表示 | `showOverlay()` / `hideOverlay()` |

## `dungeon/game.js` の構成（上から順）

1. **定数と乱数**: 盤面サイズ `W = H = 32`、タイル `WALL=0 / FLOOR=1 / STAIRS=2`、`MAX_FLOOR = 10`（深淵の目の階）、`isBossFloor`（10 の倍数）・`isMidFloor`（5 の倍数で 10 の倍数でない）・`isGuardFloor`、`VIEW_COLS = 11`（画面の横に並ぶマス数）、保存キー。乱数 `rnd()`（mulberry32、状態は `rngState`）、`ri(a, b)`、`pick(arr)`、`DIRS`（上・右・下・左）。
2. **データテーブル**: `MONSTERS`、`ITEMS`、`MPOTIONS`・`MSCROLLS`・`BAG_DEFS`・`LOOKS`（未鑑定）、`EQUIPS`・`SLOT_NAME`（装備）と表示用の `equipDesc`・`plusStr`・`plusDesc`・`eqLabel`・`eqFullDesc`、`RULES`（特殊な階）、`TRAPS`、`NPCS`（置き物）、`CLASSES`（基本職と上位ジョブ）・`PROMO_LV`・`ADV_OF`・`BASE_CLASSES`、`UPGRADES`（永続強化）、`ACHS`（実績）、`SKILLS`・`START_SKILL`。
3. **効果音と振動**: `audio()`（Web Audio。最初のタッチで有効化）、`SOUNDS`・`sfx(name)`、`vibe(pattern)`。設定でオフにできる。
4. **メタデータ**（冒険をまたいで残る）: `defaultMeta()`・`loadMeta()`・`saveMeta()`・`META`、`upLv(k)`、`unlock(id)`、`todayStr()`・`strSeed(str)`。
5. **状態**: `S`（進行中の冒険。なければ `null`）、`cls()`（現在の職業データ）、`baseCls()`（上位ジョブなら元の職業キー）。
6. **迷宮の生成**: `idx`・`inB`・`tile`・`walkable`、`genFloor(depth)`、`bfs(map, sx, sy)`、`makeMonster`、`kindsFor(depth)`、`randomEquip`・`rollEquip`・`rollBag`、`initIds`・`isKnown`・`bagName`・`identify`、`newFloor(depth)`、`newGame(cls, mode)`。
7. **保存と記録**: `save()`・`loadSave()`・`getBest()`・`finishRun()`・`runScore()`・`recordBest()`、`log()`。
8. **視界**: `lightRadius()`、`los()`、`computeFov()`（`vis` 配列と `S.seen` を更新）、`visible(x, y)`。
9. **行動とルール**: `enemyAt`・`npcAt`・`petAt`・`blockedAt`、`eqStat`・`eqMod`・`eqPlus`・`pAtk`・`pDef`、`dmgCalc`、`incapacitated`、`playerAct`、`stepOn`、金貨・商人・置き物（`addGold`・`makeStock`・`buy`・`showShop`・`interact`・`spawnNear`）、仲間（`petScale`・`petAct`・`hurtPet`）、`playerHit`・`killEnemy`・`gainXp`・`pickUp`、装備（`setEquip`・`takeEquip`・`offerEquip`・`curEquip`・`showEquipOffer`）、踏破（`showClearChoice`・`returnHome`）、ターン進行（`endTurn`・`afterTurn`・`spawnWanderer`）、技（`useSkill`・`learnSkill`・`skillChoices`・`showSkillPick`）、転職（`canPromote`・`showPromote`・`promote`）、`hurtPlayer`、敵（`enemiesAct`・`wander`・`enemyAttack`）、遠距離（`shotFx`・`nearestTarget`・`fireRange`・`rangedMul`・`fire`）、道具（`useOil`・`usePotion`・`showBag`・`showBagItem`・`useBagItem`・`applyBag`・`enhanceSlot`・`uncurseAll`・`useBomb`・`waitTurn`）。
10. **描画**: `cv`・`ctx`・`ts`（1 マスの CSS px）・`dpr`、`popups`・`explosion`・`busy`・`flashes`、`resize()`、`popup`・`flash`・`bump`、`drawEmoji`、`frame(now)`（`requestAnimationFrame` のループ）。
11. **UI**: `$`（`getElementById`）、`updateHud`・`renderSkills`、`showOverlay`・`hideOverlay`、`showSettings`、`monTraits`・`showRules`、`bestHtml`・`recStr`、折りたたみ（`fold`・`foldH3`）、`showTitle(more)`（「▼ 図鑑・統計・設定・ルール」で開閉、`titleMore`）、`resume`、`chooseClass`・`showDifficulty`、`showUpgrades`、`showCollection`・`showStats`、`showEnd`、メニュー `showMenu(more)`（「▼ 中断・あきらめる」で開閉、装備・技は `<details>`）、`showMap`。
12. **入力**: タッチ（`touchstart`/`touchmove`/`touchend`、`SWIPE = 22`px、`startDir`・`stopRepeat`・`dirOf`・`tapAt`）、マウス（`mousedown` → `tapAt`）、キーボード（`keydown`）、ボタンのクリック。
13. **起動**: `resize()`・`requestAnimationFrame(frame)`・`showTitle()`、Service Worker の登録。

## ターンの流れ

```
入力（スワイプ・タップ・キー・ボタン）
  └─ playerAct(dx, dy) / useSkill / fire / usePotion / useOil / useBomb / useBagItem / waitTurn
        ├─ busy（オーバーレイ表示中）や S.over なら何もしない
        ├─ incapacitated(): 麻痺・睡眠中ならターンだけ進める
        ├─ 行動の処理（攻撃・移動・stepOn・置き物とのやりとり など）
        └─ endTurn()
              ├─ S.turns++、技の待ち時間 -1、灯油 -1（節約なら 2 ターンに 1）、灯りが 0 なら `DARK_EVERY`（2）ターンごとに闇ダメージ
              ├─ 毒・構え・麻痺・混乱・睡眠のカウントダウン
              ├─ 階段の上 / 落とし穴 → newFloor(depth + 1) → afterTurn()
              ├─ computeFov()、20 ターン（群れの階は 10）ごとに spawnWanderer()
              ├─ enemiesAct()、petAct()、computeFov()
              └─ afterTurn()
                    ├─ HP 0 → S.over、ゲームオーバー画面（showEnd）を予約
                    ├─ S.over → finishRun()（欠片・記録）
                    ├─ save()（毎ターン自動保存）・updateHud()
                    └─ 装備の持ち替え（showEquipOffer）・技の選択（showSkillPick）を順に表示
```

- 技の選択が終わると、Lv6 以上で転職できるなら転職の案内（`showPromote`）を 1 回だけ出す（`S.promoAsked`）。
- 商人・置き物とのやりとり（`interact`）はターンを進めない。
- オーバーレイのボタンは `hideOverlay()` → 関数の順に呼ばれる。オーバーレイの中で次のオーバーレイを開いてよい。

## 状態 `S`（進行中の冒険）

`newGame()` が作り、`save()` が毎ターン `localStorage['tomoshibi-save-v1']` に JSON で保存します。

| フィールド | 型 | 意味 |
| --- | --- | --- |
| `p` | object | プレイヤー（下表） |
| `cls` | string | 職業キー（`warrior`・`thief`・`mage`・`hunter`・`priest`、転職後は `blademaster`・`ninja`・`sage`・`ranger`・`saint`）。職業導入前のセーブには無い（`OLD_CLASS` 扱い） |
| `mode` / `date` | `'normal' \| 'daily'` / `'YYYY-MM-DD' \| null` | 今日の迷宮かどうかと、その日付 |
| `depth` / `turns` / `kills` | number | 現在の階・経過ターン・撃破数 |
| `map` | number[1024] | 32×32 のタイル（`idx(x, y) = y * 32 + x`） |
| `seen` | number[1024] | 0: 未発見、1: 見たことがある、2: 通った（地図で明るく表示） |
| `enemies` | object[] | `{ kind, x, y, hp, maxHp, atk, def, awake, vx, vy, guard?, stun?, cool?, elite? }`（`guard`: 番人・ボス、`cool`: 深淵の目の召喚カウンター、`elite`: 精鋭（中ボス）） |
| `items` | object[] | 床のアイテム `{ kind, x, y, ... }`。装備は `{ kind: 'equip', eq, plus, cursed, known }`、金貨袋は `amt`、未鑑定品は `t`（種類キー） |
| `traps` | object[] | `{ kind, x, y, found }` |
| `npcs` | object[] | 置き物 `{ kind, x, y, stock?, quests?, questTaken?, offer?, q?, order? }`（`stock` は商人の品揃え。`sold` で売り切れ。`quests` は商人の依頼 2 つ、`questTaken` は受け済み。`offer` は石碑の候補、`q`・`order` は謎解きの扉の問題番号と選択肢の並び） |
| `pet` | object \| null | 仲間 `{ kind: 'dog', name, ch, x, y, hp, maxHp, atk }` |
| `secret` | object \| null | 隠し部屋 `{ door: [x, y], room: {x, y, w, h}, found, opened }` |
| `beacons` | `{x, y}[]` | 灯火の技で置いた灯り（最大 3） |
| `rule` | string \| null | 特殊な階（`RULES` のキー） |
| `swamp` | number[] | 毒沼のマス（`idx(x, y)`）。毒沼の階以外は空。古いセーブは `resume()` が `[]` を補う |
| `quest` | object \| null | 受けている商人の依頼 `{ type, kind?, need, have, until, gold, item }`（`QUESTS` のキー・期限の階・報酬）。古いセーブは `resume()` が `null` を補う |
| `fall` | boolean | 落とし穴に落ちた（次の `endTurn` で下の階へ） |
| `ids` | `{ looks, known }` | 未鑑定品の見た目（`'mpotion:heal' → '赤い薬'`）と、鑑定済みの種類 |
| `picks` / `pickOffer` | number / string[] | 古い版（レベルアップで技を選んでいた頃）のセーブに残った未選択の技の数と 3 択。新しい冒険では増えない |
| `offerEquip` | object \| null | 持ち替えを聞いている床の装備（`S.items` の要素そのもの） |
| `promoAsked` | boolean | 転職の案内を出したか |
| `logs` | `{msg, cls}[]` | メッセージ（最大 30） |
| `lastDir` | `[dx, dy]` | 最後に動いた方向（突進・一閃が使う） |
| `over` / `won` / `returned` / `finished` / `endShown` | boolean | 終了・踏破・帰還・記録済み・終了画面表示済み |
| `usedPotion` | boolean | 回復薬を使ったか（実績用） |
| `used` | object | この冒険で使った機能の回数（`track(キー)` が数える。キーは `USES`・`skill:技`・`bag:種類:正体`・`buy:品`）。古いセーブは `resume()` が `{}` を補う |
| `killer` | string | 倒された相手の名前 |
| `newAch` | string[] | この冒険で達成した実績 |
| `earned` | number | この冒険でもらった欠片 |
| `diff` / `chal` | string / object | 難易度（`DIFFS` のキー）と縛り `{ halfOil: true, ... }`。古いセーブは `resume()` が `'normal'`・`{}` を補う |
| `upg` | object | 冒険中に効く永続強化の段階 `{ xp, shard, lantern }`（`newGame()` 時点。古いセーブにはない＝0） |
| `rng` | number | 保存時の `rngState`（再開後も同じ乱数列を続ける） |

プレイヤー `S.p`:

| フィールド | 意味 |
| --- | --- |
| `x, y` / `vx, vy` / `bx, by` | 位置 / 描画用の補間位置 / 攻撃時の揺れ |
| `hp, maxHp, atk, def` | 基本値（装備・技の補正は `pAtk()`・`pDef()` で足す。`maxHp` は装飾品の HP も含んだ値） |
| `lv, xp, next` | レベル・経験値・次のレベルまで |
| `oil, maxOil` | 灯油の残りと最大量 |
| `darkT` | 灯油 0 のまま続けて過ごしたターン数（闇のダメージ `darkDmg` が増える。灯油が戻ると 0。古いセーブは `resume()` が 0 を補う） |
| `poison, para, conf, sleep` | 状態異常の残りターン |
| `guard` | 構え・守護の祈りの残りターン |
| `rage` | 雄叫び（攻撃+2）の残りターン（古いセーブにはない＝0） |
| `revived` | 復活の加護を使ったか |
| `ward` | 守りの護符の残り回数（古いセーブにはない＝0） |
| `potions, bombs, stars, arrows, oils, keys, gold` | 回復薬・爆弾・投げ星・矢・持ち物の灯油・鍵・金貨 |
| `bag` | 持ち物袋 `{ kind: 'mpotion' \| 'mscroll', t }[]`（最大 `BAG_MAX = 8`） |
| `skills` / `cd` | 覚えた技のキー / 使う技の残り待ち時間 |
| `mp` / `maxMp` | 技に使う MP / 最大 MP（古いセーブは `resume()` が補う） |
| `eq` | `{ weapon, armor, charm }`（`EQUIPS` のキーか `null`） |
| `eqm` | `{ weapon: { plus, cursed, seals }, armor: ..., charm: ... }`（装備中の強化値・呪い・合成の印。`seals` は古いセーブにない） |

### 古いセーブとの互換

`resume(saved)` が足りないフィールドを補います（`mode`、`p.skills`（なければ空。覚えていた技は足しも消しもしない）、`p.cd`、`lastDir`、`p.eq`、`traps`、`p.eqm`、`p.bag`、`ids`、`swamp`、`quest`、旧版で踏破済みのときの階段）。**`S` に新しいフィールドを足したら、ここに既定値を足し、テスト（`tests/unit/game.test.ts` / `equipment.test.ts` の「古い…セーブ」）を追加してください。** 読み出し側でも `(p.gold || 0)` のように未定義に強い書き方をしている箇所が多いです。

## メタデータ `META`（冒険をまたいで残る）

`localStorage['tomoshibi-meta-v1']`。`defaultMeta()` の形に `Object.assign` で既存データを重ねて読み込むので、**新しいフィールドは `defaultMeta()` に足せば古いデータでも動きます。**

| フィールド | 意味 |
| --- | --- |
| `settings` | `{ sound, vibe }`（効果音・振動のオン/オフ） |
| `shards` / `totalShards` | 灯りの欠片（所持 / 累計） |
| `upg` | 永続強化のレベル `{ hp, oil, atk, def, potion, bomb, star, gold, xp, shard, lantern, ward }`（キーは `UPGRADES`） |
| `kills` / `totalKills` | 敵ごとの撃破数（図鑑）/ 合計 |
| `items` / `equips` | 拾ったアイテム・装備の数（図鑑） |
| `ach` | 達成した実績 `{ id: 'YYYY-MM-DD' }` |
| `daily` | 今日の迷宮の日ごとの最高記録 `{ 'YYYY-MM-DD': { score, depth, won, turns, cls } }` |
| `runs` | 冒険を始めた回数 |
| `diff` / `chal` | 次の冒険の難易度と縛り（`showDifficulty` で変える） |
| `stats` | 統計 `defaultStats()` の形（`runs`・`wins`・`deepest`・`turns`・`kills`・`maxLv`・`byClass`・`byDiff`・`killers`、機能の記録 `useRuns`・`useWins`・`use`（キー → `{ runs, wins, n }`））。`finishRun` → `recordStats` が更新 |

自己ベストは `localStorage['tomoshibi-best-v1']`（`{ score, depth, won, turns, lv }`）。評価は `runScore()`: 踏破していれば `1000 + 階 × 20 − ターン / 1000`、していなければ `階 × 10`。

## 乱数と「今日の迷宮」

- `rnd()` は mulberry32。`newGame()` で `rngState` をランダムに初期化する。
- 今日の迷宮（`mode === 'daily'`）では、**`newFloor(depth)` の最初に `rngState = strSeed(`${date}#${depth}`)` で毎階シードし直す**ので、同じ日・同じ階なら職業に関係なく地形・敵・アイテム・罠・特殊な階が同じになる。
- そのため、迷宮の配置に影響する処理は必ず `rnd()` 系を使い、`newFloor()` の中で乱数を使う順番を変えると、その日の迷宮の中身が変わる（問題ではないが、テストの期待値に注意）。
- `S.rng` に保存し、`resume()` で戻す。

## 描画

- `requestAnimationFrame(frame)` で毎フレーム描く。盤面はプレイヤー中心のカメラで、横に `VIEW_COLS = 11` マス（`ts = canvas幅 / 11`）。
- 敵・プレイヤー・仲間は `vx, vy` を目標位置へ補間して滑らかに動かす。攻撃の揺れは `bump()`、被弾の白い点滅は `flash()`、浮き文字は `popup()`、飛び道具は `shotFx()`、爆発は `explosion`。
- 見えているマス（`vis`）は明るさ付きで描き、見たことのあるマス（`seen`）は暗く、通ったマス（`seen === 2`）は少し明るく描く。
- 絵文字で描く（`drawEmoji`）。新しい敵・アイテムはテーブルの `ch` に絵文字を入れるだけで描かれる。

## 入力

- **スワイプ**: 22px 以上動かすとその方向へ 1 歩。指を離さなければ 140ms ごとに歩き続ける（敵が見えている・階段に乗った・オーバーレイが出たら止まる。最初から敵が見えていたら連続移動しない）。
- **タップ**: canvas の中心（自分）から見た方向へ 1 歩（自分のマスをタップしても何もしない）。
- **キーボード**: 矢印/WASD/hjkl で移動、スペース/`.` で待つ、`1` 回復薬、`2` 爆弾、`0`/`o` 灯油、`f` 遠距離攻撃、`i`/`b` 持ち物袋、`3`〜`8` 使う技。
- iOS のダブルタップ拡大・ピンチを `gesturestart`・`dblclick` で止めている。

## PWA と Service Worker

- `manifest.webmanifest`: `display: fullscreen`、縦向き、アイコン 192/512。
- `sw.js`: `install` で `FILES` をキャッシュ `VERSION` に入れ、`activate` で古いキャッシュを消す。`fetch` は **ネット優先・失敗したらキャッシュ**。
- `dungeon/` のファイルを変えたら `VERSION`（`'tomoshibi-vN'`）を上げる。新しいファイル（画像など）を足したら `FILES` にも足す。
- E2E テストでは `serviceWorkers: 'block'` にして、キャッシュの影響を受けないようにしている。
