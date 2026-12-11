// 職業・ジョブ専用の技・上位ジョブ（転職）のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { floorAt, fixRnd, putEnemy, start, type Game } from "./support.ts";

const BASES = ["warrior", "thief", "mage", "hunter", "priest"];
const ADV: Record<string, string> = { warrior: "blademaster", thief: "ninja", mage: "sage", hunter: "ranger", priest: "saint" };

/** レベルを上げて転職できる状態にする */
function toLevel(g: Game, lv: number) {
  g.run(`S.p.lv = ${lv}; S.picks = 0;`);
}

// ---------- 職業 ----------
test("職業選択には基本の5職業だけが並び、上位ジョブは選べない", () => {
  const g = start();
  g.run("chooseClass('normal')");
  const labels = g.el("ovButtons").children.map((b) => b.textContent);
  for (const name of ["剣士", "盗賊", "魔術師", "狩人", "僧侶"]) assert.ok(labels.some((l) => l.includes(`${name}で始める`)), name);
  for (const name of ["剣聖", "忍", "賢者", "弓聖", "聖者"]) assert.ok(!labels.some((l) => l.includes(name)), name);
});

test("狩人は狩人の弓を装備し、投げ星6個と狙撃・影縫いを持って出発する", () => {
  const g = start({ cls: "hunter" });
  assert.equal(g.run("S.p.eq.weapon"), "bow");
  assert.equal(g.run("S.p.stars"), 6);
  assert.deepEqual(g.run("S.p.skills"), ["snipe", "pin"]);
  g.run("updateHud()");
  assert.equal(g.el("fireBtn").innerHTML.includes("🏹"), true, "弓なので🎯が🏹になる");
});

test("狩人の遠距離攻撃は1.3倍のダメージ", () => {
  const g = start({ cls: "hunter" });
  fixRnd(g, 0.5);
  putEnemy(g, "golem", 3, 0, { hp: 99, def: 0 });
  const base = g.run("dmgCalc(pAtk(), 0)");
  g.run("computeFov(); fire()");
  assert.equal(g.run("99 - S.enemies[0].hp"), Math.round(base * 1.3));
});

test("僧侶は祈りと清めの光を持ち、階を降りるとHPが30%回復し、毒を受けない", () => {
  const g = start({ cls: "priest" });
  assert.deepEqual(g.run("S.p.skills"), ["prayer", "bless"]);
  g.run("S.p.hp = 5; newFloor(2)");
  assert.equal(g.run("S.p.hp"), 5 + Math.ceil(g.run("S.p.maxHp") * 0.3));
  g.run("S.p.poison = 5; waitTurn()");
  assert.equal(g.run("S.p.poison"), 0);
});

test("どの職業もレベルアップの候補に自分の職業専用の技だけが出る", () => {
  for (const cls of BASES) {
    const g = start({ cls });
    const offered = new Set<string>();
    for (let i = 0; i < 60; i++) for (const k of g.run("skillChoices()")) offered.add(k);
    const jobs = g.run("Object.fromEntries(Object.entries(SKILLS).map(([k, s]) => [k, s.job || (s.adv ? 'adv' : '')]))");
    for (const k of offered) assert.ok(jobs[k] === "" || jobs[k] === cls, `${cls} に ${k}`);
    const own = Object.keys(jobs).filter((k) => jobs[k] === cls);
    assert.equal(own.length, 2, `${cls} の専用技は2つ`);
    const known: string[] = g.run("S.p.skills");
    for (const k of own) assert.ok(offered.has(k) || known.includes(k), `${cls} に ${k} が出ない`);
    for (const k of known) assert.ok(!offered.has(k), "覚えている技は出ない");
  }
});

test("上位ジョブになっても元の職業の専用技が候補に出る", () => {
  const g = start({ cls: "thief" });
  toLevel(g, 6);
  g.run("promote()");
  const offered = new Set<string>();
  for (let i = 0; i < 60; i++) for (const k of g.run("skillChoices()")) offered.add(k);
  assert.ok(offered.has("backstab") && offered.has("pickpocket"));
  assert.ok(!offered.has("assassin"), "上位ジョブの技は候補に出ない（転職で覚える）");
});

// ---------- ジョブ専用の技 ----------
test("狂戦士：HPが半分以下のときだけ攻撃+3", () => {
  const g = start();
  g.run("learnSkill('berserk')");
  const atk = g.run("S.p.atk");
  g.run("S.p.hp = S.p.maxHp");
  assert.equal(g.run("pAtk()"), atk);
  g.run("S.p.hp = Math.floor(S.p.maxHp / 2)");
  assert.equal(g.run("pAtk()"), atk + 3);
});

test("構え：3ターンのあいだ受けるダメージが半分になる", () => {
  const g = start();
  g.run("learnSkill('guard'); S.p.hp = 30; S.p.maxHp = 30; useSkill('guard')");
  assert.equal(g.run("S.p.guard"), 2, "使ったターンの終わりに1減る");
  g.run("hurtPlayer(10, 'テスト')");
  assert.equal(g.run("S.p.hp"), 25);
  g.run("waitTurn(); waitTurn()");
  assert.equal(g.run("S.p.guard"), 0);
  const hp = g.run("S.p.hp");
  g.run("hurtPlayer(10, 'テスト')");
  assert.equal(g.run("S.p.hp"), hp - 10, "構えが解けると等倍");
});

test("盗み：敵が金貨を落としやすく、量も2倍", () => {
  const g = start({ cls: "thief" });
  fixRnd(g, 0.5);
  g.run("learnSkill('pickpocket'); S.p.gold = 0");
  putEnemy(g, "rat", 1, 0, { hp: 1 });
  g.run("playerAct(1, 0)");
  assert.equal(g.run("S.p.gold"), (2 + Math.floor(0.5 * 4) + 0) * 2, "rnd=0.5 でも70%以内なので落とす");
});

test("不意打ち：眠っている敵への攻撃は3倍", () => {
  const g = start({ cls: "thief" });
  fixRnd(g, 0.5);
  g.run("learnSkill('backstab')");
  putEnemy(g, "golem", 1, 0, { hp: 99, def: 0, awake: false });
  const base = g.run("dmgCalc(pAtk(), 0)");
  g.run("playerAct(1, 0)");
  assert.equal(g.run("99 - S.enemies[0].hp"), base * 3);
  const hp = g.run("S.enemies[0].hp");
  g.run("playerAct(1, 0)");
  assert.equal(g.run(`${hp} - S.enemies[0].hp`), base, "起きている敵には等倍");
});

test("流星：見えている敵すべてに当たる", () => {
  const g = start({ cls: "mage" });
  g.run("learnSkill('meteor')");
  putEnemy(g, "golem", 2, 0, { hp: 99 });
  putEnemy(g, "golem", -2, 0, { hp: 99 });
  g.run("computeFov(); useSkill('meteor')");
  assert.ok(g.run("S.enemies.every(e => e.hp < 99)"));
  assert.ok(g.run("S.p.cd.meteor") > 0);
});

test("魔力の泉：使う技の待ち時間が2短くなる", () => {
  const g = start();
  putEnemy(g, "golem", 1, 0, { hp: 99 });
  g.run("useSkill('sweep')");
  const normal = g.run("S.p.cd.sweep");
  g.run("S.p.cd = {}; learnSkill('mana'); useSkill('sweep')");
  assert.equal(g.run("S.p.cd.sweep"), normal - 2);
});

test("狙撃：射程外の遠い敵でも、見えていれば2.5倍で撃てる", () => {
  const g = start({ cls: "hunter" });
  fixRnd(g, 0.5);
  putEnemy(g, "golem", 2, 0, { hp: 99, def: 0 });
  const base = g.run("dmgCalc(pAtk(), 0)");
  g.run("computeFov(); useSkill('snipe')");
  assert.equal(g.run("99 - S.enemies[0].hp"), Math.round(base * 2.5 * 1.3));
  g.run("S.enemies = []; computeFov(); S.p.cd = {}");
  const t = g.run("S.turns");
  g.run("useSkill('snipe')");
  assert.equal(g.run("S.turns"), t, "敵が見えないと使えず、ターンも進まない");
});

test("鷹の目：遠距離攻撃の射程+2・ダメージ+30%", () => {
  const g = start();
  assert.equal(g.run("fireRange()"), 6);
  g.run("learnSkill('eagle')");
  assert.equal(g.run("fireRange()"), 8);
  assert.equal(g.run("rangedMul()"), 1.3);
});

test("祈り：HPを40%回復し、状態異常も治す", () => {
  const g = start({ cls: "priest" });
  g.run("S.p.hp = 1; S.p.para = 0; S.p.conf = 3; useSkill('prayer')");
  assert.equal(g.run("S.p.hp"), 1 + Math.ceil(g.run("S.p.maxHp") * 0.4));
  assert.equal(g.run("S.p.conf"), 0);
});

test("破邪：隣の敵に2倍、番人・ボスには3倍", () => {
  const g = start({ cls: "priest" });
  fixRnd(g, 0.5);
  g.run("learnSkill('smite')");
  putEnemy(g, "golem", 1, 0, { hp: 99, def: 0 });
  const base = g.run("dmgCalc(pAtk(), 0)");
  g.run("useSkill('smite')");
  assert.equal(g.run("99 - S.enemies[0].hp"), base * 2);
  g.run("S.enemies = []; S.p.cd = {}");
  putEnemy(g, "spider", 0, 1, { hp: 99, def: 0 });
  g.run("useSkill('smite')");
  assert.equal(g.run("99 - S.enemies[0].hp"), base * 3);
});

// ---------- 上位ジョブ ----------
test("Lv6で技を選んだあと転職の案内が出て、転職すると能力と専用技が増える", () => {
  for (const cls of BASES) {
    const g = start({ cls });
    g.run("S.p.lv = 5; S.p.xp = S.p.next - 1; gainXp(1)");
    assert.equal(g.run("S.p.lv"), 6);
    g.run("showSkillPick()");
    assert.match(g.overlayTitle(), /レベル6/);
    g.el("ovButtons").children[0].click(); // 技を選ぶ
    g.flushTimers();
    assert.equal(g.overlayTitle(), "転職", cls);
    const before = g.run("({ maxHp: S.p.maxHp, atk: S.p.atk, def: S.p.def })");
    const adv = g.run(`CLASSES['${ADV[cls]}']`);
    g.press("に転職する");
    assert.equal(g.run("S.cls"), ADV[cls]);
    assert.equal(g.run("baseCls()"), cls);
    assert.deepEqual(g.run("({ maxHp: S.p.maxHp, atk: S.p.atk, def: S.p.def })"), {
      maxHp: before.maxHp + adv.promo.hp, atk: before.atk + adv.promo.atk, def: before.def + adv.promo.def,
    });
    assert.ok(g.run(`S.p.skills.includes('${adv.skill}')`));
    assert.ok(g.run("!!META.ach.promote"));
    assert.equal(g.el("lv").textContent.startsWith(adv.ch), true);
  }
});

test("Lv5以下では転職できず、「あとで」を選んでもメニューから転職できる", () => {
  const g = start();
  toLevel(g, 5);
  assert.equal(g.run("canPromote()"), false);
  assert.equal(g.run("promote()"), false);
  toLevel(g, 6);
  g.run("showPromote()");
  g.press("あとで");
  assert.equal(g.run("S.cls"), "warrior");
  g.el("menuBtn").click();
  g.press("剣聖に転職する");
  g.press("に転職する");
  assert.equal(g.run("S.cls"), "blademaster");
  g.el("menuBtn").click();
  assert.throws(() => g.button("転職する"), "上位ジョブはもう転職できない");
});

test("転職したデータは保存され、続きからでも上位ジョブのまま", () => {
  const g = start();
  toLevel(g, 6);
  g.run("promote(); save()");
  g.run("S = null; resume(loadSave())");
  assert.equal(g.run("S.cls"), "blademaster");
  assert.equal(g.run("cls().name"), "剣聖");
});

test("剣聖の一閃：向いている方向3マス以内の敵すべてに当たる", () => {
  const g = start();
  toLevel(g, 6);
  g.run("promote(); S.lastDir = [1, 0]");
  for (const dx of [1, 2, 3]) floorAt(g, dx, 0);
  putEnemy(g, "golem", 1, 0, { hp: 99 });
  putEnemy(g, "golem", 3, 0, { hp: 99 });
  g.run("useSkill('issen')");
  assert.ok(g.run("S.enemies.every(e => e.hp < 99)"));
});

test("忍の暗殺：隣の敵に4倍、回避は35%", () => {
  const g = start({ cls: "thief" });
  fixRnd(g, 0.5);
  toLevel(g, 6);
  g.run("promote()");
  assert.equal(g.run("cls().dodge"), 0.35);
  putEnemy(g, "golem", 1, 0, { hp: 99, def: 0 });
  const base = g.run("dmgCalc(pAtk(), 0)");
  g.run("useSkill('assassin')");
  assert.equal(g.run("99 - S.enemies[0].hp"), base * 4);
});

test("賢者の雷嵐：周囲3マスの敵にダメージと足止め、爆弾は2倍", () => {
  const g = start({ cls: "mage" });
  toLevel(g, 6);
  g.run("promote()");
  assert.equal(g.run("cls().bombMul"), 2);
  putEnemy(g, "golem", 3, 0, { hp: 99 });
  g.run("useSkill('tempest')");
  assert.ok(g.run("S.enemies[0].hp") < 99);
});

test("弓聖の連射：3回射る、射程+2", () => {
  const g = start({ cls: "hunter" });
  toLevel(g, 6);
  g.run("promote()");
  assert.equal(g.run("fireRange()"), 8);
  putEnemy(g, "golem", 3, 0, { hp: 999, def: 0 });
  g.run("computeFov(); useSkill('volley')");
  const one = g.run("dmgCalc(pAtk(), 0) * rangedMul()");
  assert.ok(g.run("999 - S.enemies[0].hp") >= Math.floor(one * 3 * 0.6), "3回分のダメージ");
});

test("聖者の復活の加護：一度だけ倒れてもHP50%で立ち上がる", () => {
  const g = start({ cls: "priest" });
  toLevel(g, 6);
  g.run("promote(); S.p.hp = 3; hurtPlayer(99, 'テスト')");
  assert.equal(g.run("S.over"), false);
  assert.equal(g.run("S.p.hp"), Math.ceil(g.run("S.p.maxHp") / 2));
  g.run("hurtPlayer(999, 'テスト')");
  assert.equal(g.run("S.over"), true, "2回目は倒れる");
});

test("上位ジョブで踏破すると元の職業の踏破実績になる", () => {
  const g = start({ cls: "hunter" });
  toLevel(g, 6);
  g.run("promote(); S.won = true; S.over = true; finishRun()");
  assert.ok(g.run("!!META.ach.clear_hunter"));
});
