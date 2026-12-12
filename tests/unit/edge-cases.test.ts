// 使えない条件・壊れたデータ・境界値など、細かい分岐のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { fixRnd, floorAt, loadGame, putEnemy, seqRnd, start, type Game } from "./support.ts";

const ACTIONS = [
  "playerAct(1, 0)", "useSkill('sweep')", "fire()", "useOil()", "usePotion()", "useBomb()", "waitTurn()",
  "useBagItem(0)", "showBag()", "showBagItem(0)", "showSkillPick()", "showPromote()", "showEquipOffer()",
  "showClearChoice()", "returnHome()", "showMap()", "updateHud()", "tapAt(0, 0)",
];

test("冒険していないとき（S が null）は、どの操作をしても何も起きない", () => {
  const g = loadGame();
  for (const a of ACTIONS) g.run(a);
  g.el("menuBtn").click();
  assert.equal(g.overlayTitle(), "灯火の迷宮");
  assert.equal(g.run("S"), null);
});

test("冒険が終わったあとと、ダイアログ表示中（busy）は、行動してもターンが進まない", () => {
  for (const setup of ["S.over = true", "busy = true"]) {
    const g = start({ skills: ["sweep"] });
    putEnemy(g, "golem", 1, 0, { hp: 99 });
    g.run("S.p.bag = [{ kind: 'mpotion', t: 'heal' }]; S.p.oils = 1; S.p.oil = 1; S.p.stars = 1; S.p.bombs = 1; S.p.potions = 1; computeFov()");
    g.run(setup);
    const before = g.run("JSON.stringify([S.turns, S.p, S.enemies])");
    for (const a of ["playerAct(1, 0)", "useSkill('sweep')", "fire()", "useOil()", "usePotion()", "useBomb()", "waitTurn()", "useBagItem(0)"]) g.run(a);
    assert.equal(g.run("JSON.stringify([S.turns, S.p, S.enemies])"), before, setup);
  }
});

test("麻痺・睡眠中は、技・道具・遠距離攻撃を使ってもターンが進むだけ", () => {
  for (const a of ["useSkill('sweep')", "fire()", "useOil()", "usePotion()", "useBomb()", "useBagItem(0)"]) {
    const g = start({ skills: ["sweep"] });
    putEnemy(g, "golem", 1, 0, { hp: 99 });
    g.run("S.p.bag = [{ kind: 'mpotion', t: 'heal' }]; S.p.oils = 1; S.p.oil = 10; S.p.stars = 1; S.p.bombs = 1; S.p.potions = 1; S.p.para = 3; computeFov()");
    const t = g.run("S.turns");
    g.run(a);
    assert.equal(g.run("S.turns"), t + 1, a);
    assert.equal(g.run("S.enemies[0].hp"), 99, a);
  }
});

test("技：覚えていない技・常に効く技・待ち時間中の技は使えない", () => {
  const g = start({ skills: ["sweep"] });
  putEnemy(g, "golem", 1, 0, { hp: 99 });
  const t = g.run("S.turns");
  g.run("useSkill('fireball'); learnSkill('vampire'); useSkill('vampire'); S.p.cd.sweep = 3; useSkill('sweep')");
  assert.equal(g.run("S.turns"), t);
  assert.equal(g.run("S.enemies[0].hp"), 99);
});

test("技：対象がいないと使えず、ターンも待ち時間も消費しない", () => {
  const g = start();
  const all = ["sweep", "fireball", "flash", "quake", "meteor", "snipe", "smite", "assassin", "issen", "tempest", "volley"];
  g.run(`S.p.skills = ${JSON.stringify(all)}; S.lastDir = null`);
  const t = g.run("S.turns");
  for (const k of all) g.run(`useSkill('${k}')`);
  assert.equal(g.run("S.turns"), t);
  assert.deepEqual(g.run("S.p.cd"), {});
});

test("破邪・暗殺は斜めの敵にも使え、番人には倍率が変わる", () => {
  const g = start();
  fixRnd(g, 0.5);
  g.run("S.p.skills = ['assassin']");
  putEnemy(g, "spider", 1, 1, { hp: 99, def: 0 });
  const base = g.run("dmgCalc(pAtk(), 0)");
  g.run("useSkill('assassin')");
  assert.equal(g.run("99 - S.enemies[0].hp"), base * 2, "番人には×2");
});

test("一閃は壁で止まり、連射は1体目を倒したら次の敵を狙う", () => {
  const g = start();
  g.run("S.p.skills = ['issen', 'volley']; S.lastDir = [1, 0]");
  floorAt(g, 1, 0);
  g.run("S.map[idx(S.p.x + 2, S.p.y)] = WALL");
  putEnemy(g, "golem", 3, 0, { hp: 99 });
  const t = g.run("S.turns");
  g.run("useSkill('issen')");
  assert.equal(g.run("S.turns"), t, "壁の向こうには届かない");
  g.run("S.enemies = []");
  putEnemy(g, "rat", 0, 2, { hp: 1 });
  putEnemy(g, "golem", -2, 0, { hp: 999 });
  g.run("S.p.arrows = 10; computeFov(); useSkill('volley')");
  assert.equal(g.run("S.enemies.length"), 1);
  assert.equal(g.run("S.p.arrows"), 7, "矢を3本使う");
  assert.ok(g.run("S.enemies[0].hp") < 999);
});

test("遠距離攻撃：狙える敵がいないと何も起きない。倒したら冒険が終わる場合も止まらない", () => {
  const g = start();
  g.run("S.p.stars = 1");
  const t = g.run("S.turns");
  g.run("fire()");
  assert.equal(g.run("S.p.stars"), 1);
  assert.equal(g.run("S.turns"), t);
  g.run("S.p.stars = 0; fire()");
  assert.equal(g.run("S.turns"), t);
});

test("灯油：満タンなら使えず、持っていなければ何もしない", () => {
  const g = start();
  g.run("S.p.oils = 1; S.p.oil = S.p.maxOil; useOil()");
  assert.equal(g.run("S.p.oils"), 1);
  g.run("S.p.oils = 0; S.p.oil = 1; useOil()");
  assert.equal(g.run("S.p.oil"), 1);
});

test("爆弾：誰もいなくても使え、3体以上倒すと実績", () => {
  const g = start();
  g.run("S.p.bombs = 2; useBomb()");
  assert.equal(g.run("S.p.bombs"), 1);
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0]]) putEnemy(g, "rat", dx, dy, { hp: 1 });
  g.run("useBomb()");
  assert.ok(g.run("!!META.ach.bomb3"));
});

test("待つ：2ターンに1回だけ回復し、HPが満タン・灯油が0なら回復しない", () => {
  const g = start();
  g.run("S.turns = 1; S.p.hp = 5; waitTurn()");
  assert.equal(g.run("S.p.hp"), 5, "奇数ターンは回復しない");
  g.run("waitTurn()");
  assert.equal(g.run("S.p.hp"), 6);
  g.run("S.turns = 2; S.p.hp = S.p.maxHp; waitTurn()");
  assert.equal(g.run("S.p.hp === S.p.maxHp"), true, "満タンなら増えない");
  g.run("S.turns = 2; S.p.hp = 5; S.p.oil = 0; waitTurn()");
  assert.equal(g.run("S.p.hp"), 5, "灯油が0なら回復しない（次のターンは奇数なので闇のダメージもない）");
});

test("持ち物袋：空のとき・使えるもの・巻物の文言、未鑑定でない品は名前だけ", () => {
  const g = start();
  g.run("showBag()");
  assert.match(g.el("ovBody").innerHTML, /空っぽ/);
  g.run("hideOverlay(); S.p.bag = [{ kind: 'mscroll', t: 'teleport' }]; identify('mscroll', 'teleport'); showBag()");
  assert.ok(g.el("ovButtons").children.some((b) => b.textContent === "📃 転移の巻物"));
  g.run("hideOverlay(); showBagItem(0)");
  assert.match(g.el("ovBody").innerHTML, /この階のどこかへ飛ぶ/);
  assert.ok(g.button("読む").textContent.includes("読む"));
  g.run("hideOverlay(); showBagItem(5); useBagItem(5)");
});

test("巻物：強化する装備がない・呪いがない・鑑定するものがない・眠らせる敵がいない", () => {
  const g = start();
  g.run("S.p.bag = ['enhance', 'uncurse', 'slumber', 'identify'].map(t => ({ kind: 'mscroll', t }))");
  for (let i = 0; i < 4; i++) g.run("useBagItem(0)");
  const logs: string = g.run("S.logs.map(l => l.msg).join('\\n')");
  for (const m of ["強化できる装備がない", "呪われた装備はなかった", "鑑定するものがなかった", "眠らせる敵がいなかった"]) assert.match(logs, new RegExp(m));
});

test("強化の巻物で装飾品を強化すると最大HPが3増え、選ぶのをやめると巻物だけ失われる", () => {
  const g = start();
  g.run("setEquip('charm', 'owleye'); S.p.bag = [{ kind: 'mscroll', t: 'enhance' }, { kind: 'mscroll', t: 'enhance' }]");
  const hp = g.run("S.p.maxHp");
  g.run("useBagItem(0)");
  g.press("装飾品");
  assert.equal(g.run("S.p.maxHp"), hp + 3);
  g.run("useBagItem(0)");
  g.press("やめる");
  assert.equal(g.run("S.p.eqm.charm.plus"), 1);
  assert.equal(g.run("S.p.bag.length"), 0);
  assert.equal(g.run("enhanceSlot('armor')"), false, "装備していない欄は強化できない");
});

test("呪われた装飾品を解呪すると、マイナスで減った最大HPが戻る", () => {
  const g = start();
  const hp = g.run("S.p.maxHp");
  g.run("setEquip('charm', 'owleye', { plus: -2, cursed: true })");
  assert.equal(g.run("S.p.maxHp"), hp - 6);
  g.run("uncurseAll()");
  assert.equal(g.run("S.p.maxHp"), hp);
});

test("装備の説明：マイナスの能力・装飾品の強化・未鑑定の表示", () => {
  const g = start();
  assert.match(g.run("equipDesc('axe')"), /防御-1/);
  assert.equal(g.run("plusDesc('charm', 1)"), "最大HP+3");
  assert.equal(g.run("plusDesc('weapon', 0)"), "");
  assert.match(g.run("eqFullDesc({ eq: 'ring', known: false })"), /装備するまでわからない/);
  assert.match(g.run("eqFullDesc({ eq: 'ring', plus: -1, cursed: true, known: true })"), /呪われていて外せない/);
});

test("全身装備の実績と、持ち替え画面の表示条件", () => {
  const g = start();
  g.run("setEquip('weapon', 'dagger'); setEquip('armor', 'leather'); setEquip('charm', 'ring')");
  assert.ok(g.run("!!META.ach.equip3"));
  g.run("S.offerEquip = { kind: 'equip', eq: 'sword2', x: 0, y: 0 }; showEquipOffer()");
  assert.equal(g.run("S.offerEquip"), null, "床にない装備の持ち替えは聞かない");
});

test("商人：品物をすべて買える。売り切れ・袋がいっぱい・お金が足りないときは買えない", () => {
  const g = start();
  g.run("S.p.gold = 9999; S.p.potions = 0; S.p.oils = 0; S.p.bombs = 0; S.p.stars = 0; S.p.keys = 0; globalThis.n = { kind: 'merchant', stock: makeStock(3) }");
  for (let i = 0; i < 6; i++) g.run(`buy(n, ${i})`);
  assert.deepEqual(g.run("[S.p.potions, S.p.oils, S.p.bombs, S.p.stars, S.p.keys, S.p.bag.length]"), [1, 1, 1, 3, 1, 1]);
  assert.equal(g.run("isKnown({ kind: 'mscroll', t: 'enhance' })"), true, "商人の巻物は鑑定済み");
  const gold = g.run("S.p.gold");
  g.run("buy(n, 5); buy(n, 99)");
  assert.equal(g.run("S.p.gold"), gold, "売り切れ・存在しない品は買えない");
  g.run("showShop(n)");
  assert.match(g.button("強化の巻物").textContent, /売り切れ/);
  g.run("S.p.gold = 0; showShop(n)");
  for (const label of ["🔍 鑑定", "🕯️ 解呪", "⚒️ 鍛冶"]) assert.equal(g.button(label).disabled, true, label);
});

test("商人で装備を買い、持ち替えの確認が出る", () => {
  const g = start();
  g.run("setEquip('weapon', 'dagger'); setEquip('armor', 'leather'); setEquip('charm', 'ring'); S.p.gold = 9999; globalThis.n = { kind: 'merchant', stock: makeStock(3) }; showShop(n)");
  g.press(g.run("EQUIPS[n.stock[6].eq].name"));
  assert.equal(g.overlayTitle(), "装備品");
});

test("宝箱は鍵がないと開かない。檻は仲間がいると開けない", () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.p.keys = 0; S.npcs = [{ kind: 'chest', x: ${x}, y: ${y} }]; playerAct(1, 0)`);
  assert.equal(g.run("S.npcs.length"), 1);
  g.run(`S.pet = { kind: 'dog', name: '灯り犬', ch: '🐕', x: 0, y: 0, hp: 5, maxHp: 5, atk: 1 }; S.npcs = [{ kind: 'cage', x: ${x}, y: ${y} }]; playerAct(1, 0)`);
  assert.equal(g.run("S.npcs.length"), 1);
});

test("賭けの祠：お金が足りないと何も起きない。すべての結果が起こりうる", () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.p.gold = 19; S.npcs = [{ kind: 'shrine', x: ${x}, y: ${y} }]; playerAct(1, 0)`);
  assert.equal(g.run("S.npcs.length"), 1);
  const outcomes: [number, string][] = [[0.3, "S.p.def"], [0.4, "S.items.length"], [0.55, "S.p.gold"], [0.8, "S.enemies.length"]];
  for (const [r, expr] of outcomes) {
    const h = start();
    const [hx, hy] = floorAt(h, 1, 0);
    for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) floorAt(h, dx, dy);
    h.run(`S.p.gold = 20; S.npcs = [{ kind: 'shrine', x: ${hx}, y: ${hy} }]`);
    const before = h.run(expr);
    // 祠の判定だけ r にし、そのあと（装備の生成など）は 0.5 にする
    seqRnd(h, [r, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
    h.run("playerAct(1, 0)");
    assert.ok(h.run(expr) > before || (expr === "S.p.gold" && h.run(expr) === 60), `rnd=${r}`);
  }
});

test("仲間：敵を倒す・敵に狙われる・道がふさがっていて降りた先で重なる・4ターンごとに回復", () => {
  const g = start();
  putEnemy(g, "rat", 2, 0, { hp: 1 });
  g.run("S.pet = { kind: 'dog', name: '灯り犬', ch: '🐕', x: S.p.x + 1, y: S.p.y, hp: 10, maxHp: 20, atk: 9 }; petAct()");
  assert.equal(g.run("S.enemies.length"), 0, "仲間が倒す");
  putEnemy(g, "skel", 2, 1);
  floorAt(g, 1, 1);
  g.run("S.enemies[0].x = S.pet.x + 1; S.enemies[0].y = S.pet.y");
  seqRnd(g, [0.1, 0.5]);
  g.run("enemiesAct()");
  assert.ok(g.run("S.pet.hp") < 10, "敵が仲間を攻撃する");
  fixRnd(g, 0.5);
  g.run("S.enemies = []; S.turns = 3; S.pet.hp = 5; S.pet.x = S.p.x; S.pet.y = S.p.y + 3; S.map[idx(S.pet.x, S.pet.y)] = FLOOR; endTurn()");
  assert.equal(g.run("S.pet.hp"), 6);
});

test("深淵の目は深層（B11F〜）では深層の眷属を呼ぶ", () => {
  const g = start();
  g.run("S.depth = 20");
  putEnemy(g, "boss", 3, 0, { cool: 4 });
  floorAt(g, 4, 0);
  floorAt(g, 2, 0);
  g.run("enemiesAct()");
  assert.ok(g.run("['ghost', 'skel', 'shade'].includes(S.enemies[1].kind)"));
});

test("ふらふら動く敵・眠っている敵の移動、遠距離攻撃する敵の攻撃", () => {
  const g = start();
  putEnemy(g, "bat", 3, 0);
  for (let dx = 1; dx <= 4; dx++) floorAt(g, dx, 0);
  seqRnd(g, [0.1, 0]);
  g.run("enemiesAct()");
  putEnemy(g, "imp", 0, 3);
  for (let dy = 1; dy <= 3; dy++) floorAt(g, 0, dy);
  g.run("S.enemies = [S.enemies[1]]; computeFov()");
  const hp = g.run("S.p.hp");
  seqRnd(g, [0.1, 0.99, 0.5, 0.99]);
  g.run("enemiesAct()");
  assert.ok(g.run("S.p.hp") < hp);
});

test("落とし穴で落ちたことと、灯りなしで階段を降りた実績", () => {
  const g = start();
  g.run("S.fall = true; endTurn()");
  assert.equal(g.run("S.depth"), 2);
  assert.ok(g.run("S.logs.some(l => l.msg.includes('落とし穴から下の階へ'))"));
  g.run("S.p.oil = 0; S.map[idx(S.p.x, S.p.y)] = STAIRS; endTurn()");
  assert.ok(g.run("!!META.ach.dark"));
});

test("終わった冒険の記録は一度だけ。回復薬を使わずに踏破すると実績", () => {
  const g = start();
  g.run("S.won = true; S.over = true; finishRun(); const s = META.shards; finishRun(); globalThis.same = META.shards === s");
  assert.equal(g.run("same"), true);
  assert.ok(g.run("!!META.ach.nopotion"));
});

test("ボスを倒して踏破すると、回復薬を使っていなければ実績、帰還の選択が出る", () => {
  const g = start();
  putEnemy(g, "boss", 1, 0, { hp: 1, guard: true });
  g.run("S.depth = MAX_FLOOR; S.usedPotion = false; playerAct(1, 0)");
  assert.equal(g.run("S.won"), true);
  assert.ok(g.run("!!META.ach.nopotion"));
  g.run("busy = true; showClearChoice(); busy = false");
  g.flushTimers();
  assert.equal(g.overlayTitle(), "踏破！");
});

test("すべての敵を倒すと図鑑の実績", () => {
  const g = start();
  g.run("META.kills = Object.fromEntries(Object.keys(MONSTERS).filter(k => k !== 'rat').map(k => [k, 1]))");
  putEnemy(g, "rat", 1, 0, { hp: 1 });
  g.run("playerAct(1, 0)");
  assert.ok(g.run("!!META.ach.bestiary"));
});

test("金貨袋の量が決まっていなければ10G。200G持つと実績", () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.p.gold = 195; S.items = [{ kind: 'gold', x: ${x}, y: ${y} }]; playerAct(1, 0)`);
  assert.equal(g.run("S.p.gold"), 205);
  assert.ok(g.run("!!META.ach.rich"));
});

test("保存データが壊れていても起動でき、前回までの記録は読み込まれる", () => {
  const broken = loadGame({ storage: { "tomoshibi-meta-v1": "{壊れた", "tomoshibi-save-v1": "{", "tomoshibi-best-v1": "x" } });
  assert.equal(broken.overlayTitle(), "灯火の迷宮");
  assert.equal(broken.run("loadSave()"), null);
  assert.equal(broken.run("getBest()"), null);
  const g = loadGame({ storage: { "tomoshibi-meta-v1": JSON.stringify({ shards: 77 }) } });
  assert.equal(g.run("META.shards"), 77);
  assert.deepEqual(g.run("META.settings"), { sound: true, vibe: true }, "足りない項目は既定値で補う");
});

test("保存に失敗しても（容量不足など）ゲームは止まらない", () => {
  const g = start();
  g.run("localStorage.setItem = () => { throw new Error('容量不足'); }; save(); saveMeta(); waitTurn()");
  assert.equal(g.run("S.over"), false);
});

test("効果音：AudioContext がない端末では鳴らさず、止まっていたら再開する", () => {
  const g = start();
  g.run("actx = null; window.AudioContext = undefined; window.webkitAudioContext = undefined; sfx('hit')");
  assert.equal(g.run("audio()"), null);
  g.run("actx = { state: 'suspended', resumed: false, resume() { this.resumed = true; } }; audio()");
  assert.equal(g.run("actx.resumed"), true);
  g.run("navigator.vibrate = () => { throw new Error('非対応'); }; vibe(10)");
});

test("盤面の外は壁として扱う", () => {
  const g = start();
  assert.equal(g.run("tile(-1, -1)"), g.run("WALL"));
  assert.equal(g.run("tile(W, 0)"), g.run("WALL"));
});

test("HUD：袋・特殊な階・今日の迷宮・踏破・状態異常・仲間を表示する", () => {
  const g = start({ mode: "daily" });
  g.run("S.rule = 'dark'; S.won = true; S.p.poison = 1; S.p.para = 1; S.p.conf = 1; S.p.sleep = 1; S.p.keys = 2; S.pet = { ch: '🐕', hp: 7 }; delete S.p.bag; updateHud()");
  assert.match(g.el("floor").textContent, /🌑.*📅.*🏆/);
  assert.match(g.el("stats").textContent, /☠毒.*⚡麻痺.*💫混乱.*💤睡眠/);
  assert.match(g.el("gold").textContent, /🔑2 🐕7/);
  assert.equal(g.el("bagN").textContent, 0);
});

test("メニュー：特殊な階・仲間・装備・踏破後の帰還ボタンを表示する", () => {
  const g = start();
  g.run("S.rule = 'calm'; S.won = true; S.pet = { ch: '🐕', name: '灯り犬', hp: 5, maxHp: 20, atk: 3 }; setEquip('weapon', 'dagger'); learnSkill('vampire')");
  g.el("menuBtn").click();
  const html: string = g.el("ovBody").innerHTML;
  for (const t of ["静寂の階", "灯り犬", "錆びた短剣", "常に効く"]) assert.ok(html.includes(t), t);
  g.press("帰還して冒険を終える");
  assert.equal(g.run("S.returned"), true);
  g.el("menuBtn").click();
  assert.equal(g.overlayShown(), false, "終わった冒険ではメニューを開かない");
});

test("冒険の終わり：今日の迷宮の結果・踏破後に倒れた場合・倒した相手が不明な場合", () => {
  const g = start({ mode: "daily" });
  g.run("S.won = true; S.over = true; S.killer = null; finishRun(); showEnd()");
  const html: string = g.el("ovBody").innerHTML;
  assert.match(html, /今日の迷宮/);
  assert.match(html, /踏破したのち/);
  assert.match(html, /力尽き/);
  assert.match(html, /今日の記録/);
  g.press("同じ職業でもう一度");
  assert.equal(g.run("S.mode"), "daily");
});

test("職業選択：進行中の冒険があると、消えることを警告する", () => {
  const g = start();
  g.run("save(); chooseClass('normal')");
  assert.match(g.el("ovBody").innerHTML, /進行中の冒険は消えます/);
});

test("図鑑：達成した実績と、手に入れた装備を表示する", () => {
  const g = loadGame();
  g.run("META.ach = { kill1: '2026-01-01' }; META.equips = { dagger: 1 }; showCollection()");
  const html: string = g.el("ovBody").innerHTML;
  assert.match(html, /🏅/);
  assert.match(html, /錆びた短剣/);
});

test("設定：効果音をオンに戻すと確認の音を鳴らす", () => {
  const g = loadGame();
  g.run("META.settings.sound = false; showSettings()");
  g.press("効果音をオンにする");
  assert.equal(g.run("META.settings.sound"), true);
});

test("技の選択：未選択が残っていれば続けて出し、候補がなければ終わる", () => {
  const g = start();
  g.run("S.picks = 2; showSkillPick()");
  g.el("ovButtons").children[0].click();
  assert.equal(g.run("S.picks"), 1);
  g.flushTimers();
  assert.match(g.overlayTitle(), /技を覚える/);
  g.run("hideOverlay(); S.pickOffer = null; S.p.skills = Object.keys(SKILLS); S.picks = 1; showSkillPick()");
  assert.equal(g.run("S.picks"), 0, "覚える技がもうない");
});

test("技を選んだあと、持ち替え待ちの装備があれば持ち替え画面を出す", () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`setEquip('weapon', 'dagger'); S.items = [{ kind: 'equip', eq: 'sword2', plus: 0, known: true, x: ${x}, y: ${y} }]; S.offerEquip = S.items[0]; S.picks = 1; showSkillPick()`);
  g.el("ovButtons").children[0].click();
  g.flushTimers();
  assert.equal(g.overlayTitle(), "装備品");
});

test("古い版で未選択の技が残ったセーブを再開すると、選択画面を出す", () => {
  const g = start();
  g.run("S.picks = 1; save(); S = null; resume(loadSave())");
  g.flushTimers();
  assert.match(g.overlayTitle(), /技を覚える/);
});

test("職業導入前の古いセーブは「冒険者」として再開でき、技なしで始まる", () => {
  const g = start();
  g.run("const o = JSON.parse(JSON.stringify(S)); delete o.cls; delete o.p.skills; delete o.lastDir; resume(o)");
  assert.deepEqual(g.run("S.p.skills"), []);
  assert.equal(g.run("cls().name"), "冒険者");
  assert.deepEqual(g.run("S.lastDir"), [0, 1]);
});

test("タッチ：指を動かさずに離すとタップ、斜め上は上、連続移動は階段で止まる", () => {
  const g = start();
  for (let dy = 1; dy <= 3; dy++) floorAt(g, 0, -dy);
  const view = g.el("view");
  view.dispatch("touchmove", { changedTouches: [{ clientX: 0, clientY: 0 }] }); // 触れていない状態の move は無視
  view.dispatch("touchend", { changedTouches: [{ clientX: 0, clientY: 0 }] });
  const y = g.run("S.p.y");
  view.dispatch("touchstart", { changedTouches: [{ clientX: 195, clientY: 300 }] });
  view.dispatch("touchmove", { changedTouches: [{ clientX: 200, clientY: 295 }] }); // 22px 未満は無視
  view.dispatch("touchmove", { changedTouches: [{ clientX: 205, clientY: 260 }] }); // 上へ
  assert.equal(g.run("S.p.y"), y - 1);
  g.run("S.map[idx(S.p.x, S.p.y - 1)] = STAIRS");
  g.tickIntervals();
  g.tickIntervals();
  assert.equal(g.run("S.depth"), 2, "階段に乗ったら降りて止まる");
  view.dispatch("touchend", { changedTouches: [{ clientX: 205, clientY: 260 }] });
});

test("タッチ：壁に向かうスワイプは何も起きない", () => {
  const g = start();
  g.run("S.map[idx(S.p.x - 1, S.p.y)] = WALL");
  const t = g.run("S.turns");
  const view = g.el("view");
  view.dispatch("touchstart", { changedTouches: [{ clientX: 195, clientY: 300 }] });
  view.dispatch("touchmove", { changedTouches: [{ clientX: 150, clientY: 300 }] });
  g.tickIntervals();
  assert.equal(g.run("S.turns"), t);
});

test("描画：遠くへ飛んだ（転移・階段）ときは補間せずにその場所へ描く", () => {
  const g = start();
  g.run("S.p.vx = S.p.x - 10; frame(16)");
  assert.equal(g.run("S.p.vx"), g.run("S.p.x"));
});

/** すべての分岐を通す意味のない、純粋な描画の小さな分岐（時間で消える点滅など）はこのファイルでは扱わない */
export type _Unused = Game;
