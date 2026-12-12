// 商人に売る・職業の固有技・📕秘伝書と秘伝の技のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { fixRnd, floorAt, putEnemy, start } from "./support.ts";

// ---------- 商人に売る ----------
const shopGame = () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: 'merchant', x: ${x}, y: ${y}, stock: makeStock(3) }]; S.p.gold = 0`);
  return g;
};

test("商人の「売る」で持ち物を売ると金貨が増え、持ち物が減り、ターンは進まない", () => {
  const g = shopGame();
  g.run("S.p.potions = 1; S.p.oils = 1; S.p.bombs = 1; S.p.stars = 3; S.p.keys = 1; S.p.arrows = 10");
  const t = g.run("S.turns");
  g.run("playerAct(1, 0)");
  g.press("💰 売る");
  assert.equal(g.overlayTitle(), "商人に売る");
  for (const label of ["回復薬", "灯油", "爆弾", "投げ星", "宝箱の鍵", "矢×"]) g.press(label);
  assert.deepEqual(g.run("[S.p.potions, S.p.oils, S.p.bombs, S.p.stars, S.p.keys, S.p.arrows]"), [0, 0, 0, 0, 0, 0]);
  assert.equal(g.run("S.p.gold"), 15 + 12 + 15 + 10 + 17 + 10);
  assert.equal(g.run("S.turns"), t);
  assert.equal(g.run("S.used.sell"), 6);
  assert.equal(g.run("S.used['sell:potion']"), 1);
  g.press("もどる");
  assert.equal(g.overlayTitle(), "旅の商人");
});

test("持っていないもの・足りないもの（投げ星2つ・矢9本）は売れず、何も売れなければ「売る」ボタンは押せない", () => {
  const g = shopGame();
  g.run("S.p.potions = 0; S.p.oils = 0; S.p.bombs = 0; S.p.stars = 2; S.p.keys = 0; S.p.arrows = 9; S.p.bag = []");
  g.run("showShop(S.npcs[0])");
  assert.equal(g.button("💰 売る").disabled, true);
  g.run("showSell(S.npcs[0])");
  for (const label of ["回復薬", "灯油", "爆弾", "投げ星", "宝箱の鍵", "矢×"]) assert.equal(g.button(label).disabled, true, label);
  assert.equal(g.run("sell('star')"), false);
  assert.equal(g.run("sell('nothing')"), false);
  assert.equal(g.run("S.p.gold"), 0);
});

test("持ち物袋の薬・巻物は未鑑定10G・鑑定済み15G・悪いもの5Gで売れる", () => {
  const g = shopGame();
  g.run("S.p.bag = [{ kind: 'mpotion', t: 'heal' }, { kind: 'mscroll', t: 'enhance' }, { kind: 'mpotion', t: 'poison' }]");
  g.run("identify('mscroll', 'enhance'); identify('mpotion', 'poison')");
  const list = g.run("sellList().filter(s => s.key.startsWith('bag:')).map(s => s.price)");
  assert.deepEqual(list, [10, 15, 5]);
  g.run("showSell(S.npcs[0])");
  g.press("強化の巻物");
  assert.equal(g.run("S.p.gold"), 15);
  assert.deepEqual(g.run("S.p.bag.map(b => b.t)"), ["heal", "poison"]);
  assert.equal(g.overlayTitle(), "商人に売る", "売ったあとも売る画面のまま");
});

// ---------- 固有技 ----------
test("固有技は最初は覚えておらず、修行の石碑の候補に自分の職業の固有技だけが出る。秘伝の技は出ない", () => {
  const sig: Record<string, string> = { warrior: "warcry", thief: "smoke", mage: "frost", hunter: "pin", priest: "bless" };
  for (const cls of Object.keys(sig)) {
    const g = start({ cls });
    assert.ok(!g.run(`S.p.skills.includes('${sig[cls]}')`), cls);
    assert.equal(g.run(`SIG_SKILL['${cls}']`), sig[cls]);
    const offered = new Set<string>();
    for (let i = 0; i < 80; i++) for (const k of g.run("skillChoices()") as string[]) offered.add(k);
    assert.ok(offered.has(sig[cls]), `${cls} の固有技が出る`);
    for (const k of offered) assert.ok(!g.run(`SKILLS['${k}'].book`) && [undefined, cls].includes(g.run(`SKILLS['${k}'].sig`)), k);
  }
});

test("最初から技を覚えていた頃のセーブは、覚えていた技をそのまま持って再開し、技を足しも消しもしない", () => {
  const g = start({ cls: "thief" });
  g.run("const old = JSON.parse(JSON.stringify(S)); old.cls = 'ninja'; old.p.skills = ['dash']; resume(old)");
  assert.deepEqual(g.run("S.p.skills"), ["dash"]);
  g.run("const o2 = JSON.parse(JSON.stringify(S)); o2.p.skills = ['dash', 'smoke']; resume(o2)");
  assert.deepEqual(g.run("S.p.skills"), ["dash", "smoke"]);
});

test("雄叫びは周囲2マスの敵を1ターン止め、4ターン攻撃+2。敵がいなくても使える", () => {
  const g = start({ skills: ["warcry"] });
  putEnemy(g, "golem", 2, 0, { hp: 99 });
  const atk = g.run("pAtk()");
  g.run("computeFov(); useSkill('warcry')");
  assert.equal(g.run("S.p.rage"), 3, "使ったターンの終わりに1減る");
  assert.equal(g.run("pAtk()"), atk + 2);
  assert.equal(g.run("S.p.mp"), 7);
  g.run("waitTurn(); waitTurn(); waitTurn()");
  assert.equal(g.run("S.p.rage"), 0);
  assert.equal(g.run("pAtk()"), atk);
  g.run("S.enemies = []; S.p.cd = {}; useSkill('warcry')");
  assert.equal(g.run("S.p.rage"), 3);
});

test("煙玉は周囲2マスの敵を3ターン動けなくし、敵がいなければ使えない", () => {
  const g = start({ cls: "thief", skills: ["smoke"] });
  g.run("useSkill('smoke')");
  assert.equal(g.run("S.p.mp"), 10, "敵がいなければMPも減らない");
  putEnemy(g, "golem", 2, 1, { hp: 99 });
  g.run("computeFov(); useSkill('smoke')");
  assert.equal(g.run("S.enemies[0].stun"), 2, "使ったターンの終わりに敵の番で1減る");
});

test("氷の槍は見えている一番近い敵に1.5倍＋2ターン足止め、見えなければ使えない", () => {
  const g = start({ cls: "mage", skills: ["frost"] });
  g.run("useSkill('frost')");
  assert.equal(g.run("S.p.cd.frost || 0"), 0);
  fixRnd(g, 0.5);
  putEnemy(g, "golem", 3, 0, { hp: 99, def: 0 });
  g.run("computeFov(); useSkill('frost')");
  assert.equal(g.run("99 - S.enemies[0].hp"), Math.round(g.run("dmgCalc(pAtk(), 0)") * 1.5));
  assert.ok(g.run("S.enemies[0].stun") >= 1);
});

test("影縫いは射程内の一番近い敵に遠距離倍率のダメージ＋3ターン足止め、矢は使わない", () => {
  const g = start({ cls: "hunter", skills: ["pin"] });
  g.run("useSkill('pin')");
  assert.equal(g.run("S.p.cd.pin || 0"), 0, "敵がいなければ使えない");
  fixRnd(g, 0.5);
  putEnemy(g, "golem", 3, 0, { hp: 99, def: 0 });
  const arrows = g.run("S.p.arrows");
  g.run("computeFov(); useSkill('pin')");
  assert.equal(g.run("99 - S.enemies[0].hp"), Math.round(g.run("dmgCalc(pAtk(), 0)") * 1.3));
  assert.ok(g.run("S.enemies[0].stun") >= 2);
  assert.equal(g.run("S.p.arrows"), arrows);
});

test("清めの光は周囲2マスの敵に攻撃（番人は2倍）してHPを15%回復し、敵もいなくHPも満タンなら使えない", () => {
  const g = start({ cls: "priest", skills: ["bless"] });
  g.run("useSkill('bless')");
  assert.equal(g.run("S.p.cd.bless || 0"), 0);
  g.run("S.p.hp = 10; useSkill('bless')");
  assert.equal(g.run("S.p.hp"), 10 + Math.ceil(g.run("S.p.maxHp") * 0.15), "敵がいなくても回復はできる");
  fixRnd(g, 0.5);
  putEnemy(g, "golem", 1, 0, { hp: 99, def: 0 });
  putEnemy(g, "spider", -2, 0, { hp: 99, def: 0 });
  g.run("S.p.cd = {}; S.p.hp = S.p.maxHp; computeFov(); useSkill('bless')");
  const base = g.run("dmgCalc(pAtk(), 0)");
  assert.deepEqual(g.run("S.enemies.map(e => 99 - e.hp)"), [base, base * 2]);
});

// ---------- 秘伝書 ----------
test("📕秘伝書を拾うと自分の職業の秘伝の技を1つ覚え、全部覚えていたらMPが全回復する", () => {
  const g = start({ cls: "warrior" });
  for (let i = 0; i < 3; i++) {
    const [x, y] = floorAt(g, 1, 0);
    g.run(`S.items.push({ kind: 'book', x: ${x}, y: ${y} }); S.p.mp = 2; playerAct(1, 0); S.p.x -= 1`);
  }
  assert.deepEqual(g.run("S.p.skills.filter(k => SKILLS[k].book).sort()"), ["cleave", "tough"]);
  assert.equal(g.run("S.p.mp"), g.run("S.p.maxMp"), "3冊目は全回復");
  assert.equal(g.run("S.used.book"), 3);
  assert.ok(g.run("META.items.book") >= 3);
});

test("上位ジョブでも元の職業の秘伝の技を覚える", () => {
  const g = start({ cls: "mage" });
  g.run("S.cls = 'sage'");
  assert.deepEqual(g.run("bookLeft().sort()"), ["bolt", "flow"]);
});

test("秘伝書は迷宮の床に落ちることがある", () => {
  const g = start({ clear: false });
  let found = false;
  for (let d = 1; d <= 40 && !found; d++) { g.run(`newFloor(${(d % 9) + 1})`); found = g.run("S.items.some(it => it.kind === 'book')"); }
  assert.ok(found);
});

test("兜割りは隣の敵に3倍、隣にいなければ使えない。不屈は最大HP+10", () => {
  const g = start();
  g.run("learnSkill('cleave'); useSkill('cleave')");
  assert.equal(g.run("S.p.cd.cleave || 0"), 0);
  fixRnd(g, 0.5);
  putEnemy(g, "golem", 1, 0, { hp: 99, def: 0 });
  g.run("useSkill('cleave')");
  assert.equal(g.run("99 - S.enemies[0].hp"), g.run("dmgCalc(pAtk(), 0)") * 3);
  const hp = g.run("[S.p.hp, S.p.maxHp]");
  g.run("learnSkill('tough')");
  assert.deepEqual(g.run("[S.p.hp, S.p.maxHp]"), [hp[0] + 10, hp[1] + 10]);
});

test("身軽は回避+10%、目利きは拾った謎の薬・巻物の正体がすぐわかる", () => {
  const g = start({ cls: "thief" });
  putEnemy(g, "golem", 1, 0, { hp: 99 });
  fixRnd(g, 0.3);
  const hp = g.run("S.p.hp");
  g.run("enemyAttack(S.enemies[0])");
  assert.ok(g.run("S.p.hp") < hp, "盗賊25%では30%の乱数をかわせない");
  g.run("learnSkill('nimble'); S.p.hp = S.p.maxHp; enemyAttack(S.enemies[0])");
  assert.equal(g.run("S.p.hp"), g.run("S.p.maxHp"), "身軽で35%になりかわせる");
  g.run("S.enemies = []; learnSkill('appraise')");
  const [x, y] = floorAt(g, 0, 1);
  g.run(`S.items.push({ kind: 'mscroll', t: 'teleport', x: ${x}, y: ${y} }); playerAct(0, 1)`);
  assert.ok(g.run("isKnown({ kind: 'mscroll', t: 'teleport' })"));
  const [x2, y2] = floorAt(g, 0, 1);
  g.run(`S.items.push({ kind: 'mscroll', t: 'teleport', x: ${x2}, y: ${y2} }); playerAct(0, 1)`);
  assert.equal(g.run("S.p.bag.length"), 2, "わかっているものはそのまま拾う");
});

test("雷撃は見えている敵のうちHPが一番多い敵に2.5倍、見えなければ使えない。魔力循環はMP回復が2倍", () => {
  const g = start({ cls: "mage" });
  g.run("learnSkill('bolt'); useSkill('bolt')");
  assert.equal(g.run("S.p.cd.bolt || 0"), 0);
  fixRnd(g, 0.5);
  putEnemy(g, "golem", 1, 0, { hp: 20, def: 0 });
  putEnemy(g, "golem", 3, 0, { hp: 99, def: 0 });
  g.run("computeFov(); useSkill('bolt')");
  assert.equal(g.run("S.enemies[0].hp"), 20);
  assert.equal(g.run("99 - S.enemies[1].hp"), Math.round(g.run("dmgCalc(pAtk(), 0)") * 2.5));
  // 魔力循環: 10ターンで2回 → 4回
  g.run("S.enemies = []; S.p.mp = 0; S.turns = 0; for (let i = 0; i < 10; i++) endTurn()");
  assert.equal(g.run("S.p.mp"), 2);
  g.run("learnSkill('flow'); S.p.mp = 0; S.turns = 0; for (let i = 0; i < 10; i++) endTurn()");
  assert.equal(g.run("S.p.mp"), 4);
});

test("貫通矢は向いている方向6マス以内の敵すべてに当たり、敵がいなければ使えない。矢づくりは階を降りると矢+5", () => {
  const g = start({ cls: "hunter" });
  const a0 = g.run("S.p.arrows");
  g.run("learnSkill('fletch'); newFloor(2)");
  assert.equal(g.run("S.p.arrows"), a0 + 5);
  g.run("S.enemies = []; S.traps = []; S.items = []");
  g.run("learnSkill('pierce'); S.lastDir = [1, 0]; useSkill('pierce')");
  assert.equal(g.run("S.p.cd.pierce || 0"), 0);
  fixRnd(g, 0.5);
  floorAt(g, 1, 0); floorAt(g, 2, 0); floorAt(g, 3, 0); floorAt(g, 4, 0);
  putEnemy(g, "golem", 2, 0, { hp: 99, def: 0 });
  putEnemy(g, "golem", 5, 0, { hp: 99, def: 0 });
  const arrows = g.run("S.p.arrows");
  g.run("useSkill('pierce')");
  const d = Math.round(g.run("dmgCalc(pAtk(), 0)") * 1.5 * 1.3);
  assert.deepEqual(g.run("S.enemies.map(e => 99 - e.hp)"), [d, d]);
  assert.equal(g.run("S.p.arrows"), arrows, "矢は使わない");
});

test("守護の祈りは5ターン被ダメージ半分。光輪は階を降りるとMP+5（最大まで）", () => {
  const g = start({ cls: "priest" });
  g.run("learnSkill('aegis'); useSkill('aegis')");
  assert.equal(g.run("S.p.guard"), 4, "使ったターンの終わりに1減る");
  g.run("learnSkill('halo'); S.p.mp = 1; newFloor(2)");
  assert.equal(g.run("S.p.mp"), 6);
  g.run("S.p.mp = S.p.maxMp - 2; newFloor(3)");
  assert.equal(g.run("S.p.mp"), g.run("S.p.maxMp"));
  g.run("newFloor(4)");
  assert.equal(g.run("S.p.mp"), g.run("S.p.maxMp"), "満タンなら何もしない");
});

test("ルール解説に売る・固有技・秘伝書と秘伝の技がすべて載っている", () => {
  const g = start();
  g.run("showRules()");
  const html = g.el("ovBody").innerHTML;
  for (const t of ["💰 売る", "固有技", "📕 秘伝書", "秘伝の技"]) assert.ok(html.includes(t), t);
  const names: string[] = g.run("Object.values(SKILLS).filter(s => s.sig || s.book).map(s => s.name)");
  assert.equal(names.length, 15);
  for (const n of names) assert.ok(html.includes(n), n);
});
