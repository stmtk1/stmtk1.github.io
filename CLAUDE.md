# CLAUDE.md — stmtk1/stmtk1.github.io

Claude Code 用のプロジェクト指示です。常に守るルールの正本はリポジトリ直下の `AGENTS.md` で、次の行で読み込みます。

@AGENTS.md

## Claude Code 向けの補足

- 作業内容に応じて `docs/agents/` の資料を読んでください。
  - コードの構造・状態・セーブ形式: `docs/agents/architecture.md`
  - ゲームの仕様と関係する関数: `docs/agents/game-systems.md`
  - テストの書き方とヘルパー: `docs/agents/testing.md`
- `dungeon/game.js` は 2000 行を超える 1 ファイルです。全体を読む前に `grep -n "^function 名前" dungeon/game.js` や定数テーブル名で場所を探し、必要な範囲だけ読んでください。
- ユーザーとのやりとりは日本語で行います。ユーザーは主にスマホで遊んでいるので、見た目の変更はスマホ幅で確認してください。
- `AGENTS.md` とこのファイル・資料が食い違って見える場合は `AGENTS.md` に従い、食い違いを報告してください。
