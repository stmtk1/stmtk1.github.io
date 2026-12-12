// 描画・地図・タッチ/マウス/キーボード入力・効果音と振動・PWA 登録のテスト
// （canvas は何もしない偽物なので、見た目ではなく「どの状態でも描画処理が例外を出さないこと」と入力の結果を確かめる）
import test from "node:test";
import assert from "node:assert/strict";
import { floorAt, loadGame, putEnemy, start, type Game } from "./support.ts";

const touch = (g: Game, type: string, x: number, y: number) =>
  g.el("view").dispatch(type, { changedTouches: [{ clientX: x, clientY: y }] });

// 偽の canvas は 390×600 で、中心（自分）は (195, 300)
const CX = 195, CY = 300;

test("描画：冒険前（タイトル）でも、あらゆるものがある階でも例外を出さない", () => {
  const g = loadGame();
  g.run("frame(16)");
  g.run(`hideOverlay(); newGame('mage'); frame(32)`);
  floorAt(g, 1, 0);
  putEnemy(g, "boss", 2, 0);
  g.run(`(() => {
    S.rule = 'dark';
    S.items.push({ kind: 'equip', eq: 'sword2', plus: 1, known: false, x: S.p.x, y: S.p.y + 1 }, { kind: 'mpotion', t: 'heal', x: S.p.x - 1, y: S.p.y });
    S.npcs = [{ kind: 'merchant', x: S.p.x, y: S.p.y - 1, stock: [] }];
    S.pet = { kind: 'dog', name: '灯り犬', ch: '🐕', x: S.p.x - 1, y: S.p.y - 1, hp: 5, maxHp: 20, atk: 3 };
    S.traps = [{ kind: 'spike', x: S.p.x + 1, y: S.p.y + 1, found: true }];
    S.beacons = [{ x: S.p.x, y: S.p.y }];
    if (S.secret) S.secret.found = true;
    popup(S.p.x, S.p.y, 'テスト', '#fff'); shotFx(S.p.x, S.p.y, S.p.x + 2, S.p.y, '➶'); explosion = { x: S.p.x, y: S.p.y, t: 0 };
    flash(S.enemies[0]); bump(S.p, 1, 0);
    S.p.oil = 0; computeFov();
    S.map[idx(S.p.x, S.p.y + 1)] = STAIRS; S.enemies[0].hp = 1; S.enemies[0].x = S.p.x + 1; S.enemies[0].y = S.p.y; // 階段・傷ついた敵の HP バー
    for (let dx = -4; dx <= 4; dx++) S.seen[idx(S.p.x + dx, S.p.y - 3)] = 2; // 灯りの外の「通った道」
  })()`);
  for (let t = 48; t < 2000; t += 50) g.run(`frame(${t})`);
  g.run("S.won = true; S.over = true; frame(2100)");
});

test("地図：メニューから開くと、探索済みの場所・自分・階段を描いた地図が出る", () => {
  const g = start();
  g.run("S.seen = S.seen.map((v, i) => i % 3 === 0 ? 2 : i % 3 === 1 ? 1 : 0); S.map[idx(S.p.x + 1, S.p.y)] = STAIRS");
  g.el("menuBtn").click();
  g.press("地図を見る");
  assert.equal(g.overlayTitle(), `B1F の地図`);
  assert.match(g.el("ovBody").innerHTML, /mapCv/);
  g.press("もどる");
  assert.equal(g.overlayShown(), false);
});

test("タッチ：スワイプでその方向へ1歩、短いタップは自分から見た方向へ1歩、自分をタップしても動かない", () => {
  const g = start();
  for (const [dx, dy] of [[1, 0], [1, 1], [0, 1]]) floorAt(g, dx, dy);
  const x = g.run("S.p.x"), y = g.run("S.p.y");
  touch(g, "touchstart", CX, CY);
  touch(g, "touchend", CX + 60, CY); // 動かさずに離したが、離した位置が 22px 以上ずれている＝スワイプ
  assert.equal(g.run("S.p.x"), x + 1);
  touch(g, "touchstart", CX, CY + 100);
  touch(g, "touchend", CX, CY + 100); // 下をタップ
  assert.deepEqual(g.run("[S.p.x, S.p.y]"), [x + 1, y + 1]);
  const t = g.run("S.turns");
  touch(g, "touchstart", CX, CY);
  touch(g, "touchend", CX, CY);
  assert.equal(g.run("S.turns"), t, "自分のマスのタップは何もしない");
});

test("タッチ：指を離さずに動かすと歩き続け、敵が見えたら止まる", () => {
  const g = start();
  for (let dx = 1; dx <= 6; dx++) floorAt(g, dx, 0);
  const x = g.run("S.p.x");
  touch(g, "touchstart", CX, CY);
  touch(g, "touchmove", CX + 40, CY);
  assert.equal(g.run("S.p.x"), x + 1, "動かした時点で1歩");
  g.tickIntervals();
  g.tickIntervals();
  assert.equal(g.run("S.p.x"), x + 3, "押している間は連続で歩く");
  putEnemy(g, "rat", 3, 0, { awake: false });
  g.run("computeFov()");
  g.tickIntervals();
  assert.equal(g.run("S.p.x"), x + 3, "敵が見えたら止まる");
  touch(g, "touchend", CX + 40, CY);
  touch(g, "touchcancel", 0, 0);
});

test("タッチ：最初から敵が見えているときは連続移動しない", () => {
  const g = start();
  for (let dx = 1; dx <= 4; dx++) floorAt(g, dx, 0);
  putEnemy(g, "rat", -2, 0, { awake: false });
  g.run("computeFov()");
  const x = g.run("S.p.x");
  touch(g, "touchstart", CX, CY);
  touch(g, "touchmove", CX + 40, CY);
  g.tickIntervals();
  assert.equal(g.run("S.p.x"), x + 1);
});

test("マウス：canvas をクリックするとその方向へ1歩", () => {
  const g = start();
  floorAt(g, -1, 0);
  const x = g.run("S.p.x");
  g.el("view").dispatch("mousedown", { clientX: CX - 100, clientY: CY });
  assert.equal(g.run("S.p.x"), x - 1);
});

test("キーボード：3〜8で使う技、2で爆弾、f で遠距離攻撃、0で灯油", () => {
  const g = start({ skills: ["sweep"] });
  putEnemy(g, "golem", 1, 0, { hp: 99 });
  g.key("3");
  assert.ok(g.run("S.p.cd.sweep") > 0, "3 で1つ目の技");
  g.run("S.p.bombs = 1; S.p.stars = 1; S.p.oils = 1; S.p.oil = 10");
  g.key("2");
  assert.equal(g.run("S.p.bombs"), 0);
  g.run("S.enemies = []");
  putEnemy(g, "golem", 2, 0, { hp: 99 });
  g.run("computeFov()");
  g.key("f");
  assert.equal(g.run("S.p.stars"), 0);
  g.key("0");
  assert.equal(g.run("S.p.oils"), 0);
});

test("効果音と振動：設定がオンなら鳴らし、オフなら鳴らさない", () => {
  const g = start();
  g.run("Object.keys(SOUNDS).forEach(sfx)");
  g.run("vibe(50)");
  assert.deepEqual(g.vibrations, [50]);
  g.run("META.settings.vibe = false; vibe(50)");
  assert.equal(g.vibrations.length, 1);
  g.run("META.settings.sound = false; sfx('hit')");
});

test("PWA：読み込みが終わると Service Worker を登録する", () => {
  const g = loadGame();
  g.windowEvent("load");
  assert.deepEqual(g.swRegistered, ["sw.js"]);
});

test("画面サイズが変わると1マスの大きさを計算し直す", () => {
  const g = loadGame();
  g.windowEvent("resize");
  assert.equal(g.run("ts"), Math.floor(390 / 11));
});

test("仲間は敵がいないとき、プレイヤーの近くへついてくる", () => {
  const g = start();
  for (let dx = 1; dx <= 5; dx++) floorAt(g, dx, 0);
  g.run("S.pet = { kind: 'dog', name: '灯り犬', ch: '🐕', x: S.p.x + 5, y: S.p.y, hp: 20, maxHp: 20, atk: 3 }; petAct()");
  assert.equal(g.run("S.pet.x - S.p.x"), 4);
  g.run("S.map[idx(S.pet.x - 1, S.pet.y)] = WALL; S.map[idx(S.pet.x, S.pet.y - 1)] = WALL; S.map[idx(S.pet.x, S.pet.y + 1)] = WALL; S.map[idx(S.pet.x + 1, S.pet.y)] = WALL; petAct()");
  assert.deepEqual(g.run("[S.pet.x, S.pet.y]"), g.run("[S.p.x, S.p.y]"), "道がなければプレイヤーの位置へ呼び戻す");
});

test("旧版で踏破済みのセーブは、再開すると階段が出る", () => {
  const g = start();
  g.run("S.depth = MAX_FLOOR; S.won = true; S.enemies = []; S.map = S.map.map(t => t === STAIRS ? FLOOR : t)");
  g.run("resume(JSON.parse(JSON.stringify(S)))");
  assert.ok(g.run("S.map.includes(STAIRS)"));
});

test("最初のタッチで効果音を準備し、ダブルタップ拡大・ピンチは止める", () => {
  const g = loadGame();
  g.documentEvent("touchstart");
  assert.equal(g.documentEvent("gesturestart"), true);
  assert.equal(g.documentEvent("dblclick"), true);
});

test("画面のボタンはすべて、押すと決まった画面へ進む・戻る", () => {
  const g = loadGame();
  // タイトル
  g.press("冒険に出る");
  assert.equal(g.overlayTitle(), "職業を選ぶ");
  g.press("もどる");
  g.press("今日の迷宮");
  assert.equal(g.overlayTitle(), "今日の迷宮");
  g.press("もどる");
  g.press("▼ 図鑑・統計・設定・ルール");
  g.press("遊び方・ルール解説");
  assert.equal(g.overlayTitle(), "遊び方・ルール解説");
  g.press("もどる");
  g.press("冒険に出る");
  g.press("剣士で始める");
  assert.equal(g.run("S.cls"), "warrior");
  assert.equal(g.overlayShown(), false);
  // メニュー
  g.el("menuBtn").click();
  g.press("続ける");
  assert.equal(g.overlayShown(), false);
  g.el("menuBtn").click();
  g.press("ルール解説");
  g.press("もどる");
  assert.equal(g.overlayShown(), false, "冒険中のルール解説はゲームに戻る");
  // 持ち物袋
  g.run("showBag()");
  g.press("とじる");
  assert.equal(g.overlayShown(), false);
  // 商人
  g.run("S.p.gold = 999; setEquip('weapon', 'dagger'); showShop({ kind: 'merchant', stock: makeStock(3) })");
  g.press("⚒️ 鍛冶");
  g.press("やめる");
  assert.equal(g.overlayTitle(), "旅の商人");
  g.press("店を出る");
  assert.equal(g.overlayShown(), false);
  // 祭壇
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.enemies = []; S.npcs = [{ kind: 'altar', x: ${x}, y: ${y} }]; playerAct(1, 0)`);
  g.press("立ち去る");
  assert.equal(g.run("S.npcs.length"), 1, "立ち去っても祭壇は残る");
  // 踏破
  g.run("showClearChoice()");
  g.press("深層へ進む");
  assert.equal(g.run("S.over"), false);
});

test("遠距離攻撃は見えている敵のうち一番近い敵を狙う", () => {
  const g = start();
  putEnemy(g, "golem", 3, 0, { hp: 99 });
  putEnemy(g, "golem", 0, 2, { hp: 99 });
  g.run("S.p.stars = 1; computeFov(); fire()");
  assert.equal(g.run("S.enemies[0].hp"), 99);
  assert.ok(g.run("S.enemies[1].hp") < 99);
});

test("ボスが残っている最深部のセーブは、再開しても階段を出さない", () => {
  const g = start();
  putEnemy(g, "boss", 3, 0);
  g.run("S.depth = MAX_FLOOR; S.won = true; S.map = S.map.map(t => t === STAIRS ? FLOOR : t)");
  g.run("resume(JSON.parse(JSON.stringify(S)))");
  assert.ok(!g.run("S.map.includes(STAIRS)"));
});
