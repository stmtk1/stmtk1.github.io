# stmtk1.github.io

スマホ向けのターン制ローグライト「灯火の迷宮」を公開しています。

- 遊ぶ: https://stmtk1.github.io/ （`dungeon/` へ転送されます）
- ソース: `dungeon/`（HTML・CSS・JavaScript のみ。ビルド不要）

## テストの実行（手元で）

Node.js 18 以上があれば、追加のインストールなしで実行できます。

```sh
node tests/dungeon.test.js
```

名前の一部を渡すと、そのテストだけを実行します。

```sh
node tests/dungeon.test.js 装備
```

- `tests/harness.js` … ブラウザなしで `dungeon/game.js` を読み込むための偽の DOM・Canvas・localStorage
- `tests/dungeon.test.js` … テスト本体（迷宮の生成、保存と再開、戦闘、技、灯り、装備、罠、ボス、状態異常、遠距離攻撃、記録、自動操作での通しプレイ など）

すべて通ると最後に `N passed, 0 failed` と表示され、失敗があると終了コードが 1 になります。

## ブラウザで確認する

```sh
python3 -m http.server 8000
```

を実行して http://localhost:8000/dungeon/ を開きます。

## 更新するとき

`dungeon/sw.js` の `VERSION` を上げると、ホーム画面に追加したアプリにも新しい版が届きやすくなります。
