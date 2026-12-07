// 装備の合成（synthResult・synthEquip）のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { start } from "./support.ts";

const put = (g: ReturnType<typeof start>, item: string) =>
  g.run(`S.items = [Object.assign({ kind: 'equip', plus: 0, cursed: false, known: false, x: S.p.x, y: S.p.y }, ${item})]; S.items[0]`);

test("合成すると見つけた装備はなくなり、特殊な力が印として受け継がれる", () => {
  const g = start();
  g.run("setEquip('weapon', 'sword2')");
  put(g, "{ eq: 'bow' }");
  assert.equal(g.run("eqStat('ranged')"), 0);
  assert.equal(g.run("synthEquip(S.items[0])"), true);
  assert.equal(g.run("S.items.length"), 0);
  assert.equal(g.run("S.p.eq.weapon"), "sword2");
  assert.deepEqual(g.run("S.p.eqm.weapon.seals"), ["bow"]);
  assert.equal(g.run("eqStat('ranged')"), 1);
  assert.equal(g.run("eqStat('atk')"), 3, "基本の攻撃は受け継がない");
  assert.ok(g.run("!!META.ach.synth"));
  assert.ok(g.run("META.equips.bow >= 1"), "図鑑に記録される");
  assert.match(g.run("eqLabel(curEquip('weapon'))"), /鋼の剣［🏹］/);
  assert.match(g.run("eqFullDesc(curEquip('weapon'))"), /印🏹（🎯で何度でも矢を射る）/);
});

test("同じ名前の装備を合成すると強化値+1、合成でだけ+5まで上がる", () => {
  const g = start();
  g.run("setEquip('armor', 'chain', { plus: 4, cursed: false })");
  put(g, "{ eq: 'chain', plus: 2 }");
  g.run("synthEquip(S.items[0])");
  assert.equal(g.run("S.p.eqm.armor.plus"), 5);
  assert.deepEqual(g.run("S.p.eqm.armor.seals"), [], "特殊な力のない装備は印にならない");
  put(g, "{ eq: 'chain' }");
  g.run("synthEquip(S.items[0])");
  assert.equal(g.run("S.p.eqm.armor.plus"), 5, "上限+5");
});

test("呪われた装備を混ぜると呪いとマイナスの強化値を受け継ぐ（最低-3）", () => {
  const g = start();
  g.run("setEquip('charm', 'ring', { plus: 1, cursed: false })");
  const hp = g.run("S.p.maxHp");
  put(g, "{ eq: 'coin', plus: -2, cursed: true }");
  g.run("synthEquip(S.items[0])");
  assert.deepEqual(g.run("[S.p.eqm.charm.plus, S.p.eqm.charm.cursed, S.p.eqm.charm.seals]"), [-1, true, ["coin"]]);
  assert.equal(g.run("S.p.maxHp"), hp - 2 * 3, "装飾品の強化値ぶん最大HPも下がる");
  assert.ok(g.run("S.logs.some(l => l.msg.includes('呪いまで受け継いで'))"));
  assert.ok(g.run("!!META.ach.cursed"));
  assert.equal(g.run("synthResult({ eq: 'ring', plus: -2, cursed: true }, { eq: 'ring', plus: -2, cursed: true }).plus"), -3);
});

test("印は最大3つで、同じ印は重ならず、見つけた装備の印もまとめて受け継ぐ", () => {
  const g = start();
  g.run("setEquip('charm', 'ring', { plus: 0, cursed: false, seals: ['owleye'] })");
  put(g, "{ eq: 'amber', known: true, seals: ['fang', 'owleye'] }");
  g.run("synthEquip(S.items[0])");
  assert.deepEqual(g.run("S.p.eqm.charm.seals"), ["owleye", "amber", "fang"]);
  assert.ok(g.run("!!META.ach.seal3"));
  put(g, "{ eq: 'coin' }");
  g.run("synthEquip(S.items[0])");
  assert.equal(g.run("S.p.eqm.charm.seals.length"), 3, "4つ目は受け継がない");
  assert.equal(g.run("eqStat('light')"), 1);
  assert.equal(g.run("eqStat('vamp')"), 2);
  assert.equal(g.run("eqStat('oilSave')"), 1);
  assert.match(g.run("eqFullDesc(curEquip('charm'))"), /印🧿（灯り\+1マス）・印🔶（灯油の減り半分）・印📿（倒すとHP\+2）/);
});

test("自分と同じ装備は印にならない（同じ名前の強化値+1だけ）", () => {
  const g = start();
  g.run("setEquip('armor', 'cloak')");
  put(g, "{ eq: 'cloak', plus: 1 }");
  g.run("synthEquip(S.items[0])");
  assert.deepEqual(g.run("[S.p.eqm.armor.plus, S.p.eqm.armor.seals]"), [1, []]);
});

test("合成した装備を外して置いても、印と強化値は残り、拾い直すと戻る", () => {
  const g = start();
  g.run("setEquip('weapon', 'sword2', { plus: 2, cursed: false, seals: ['spear'] })");
  put(g, "{ eq: 'dagger', known: true }");
  g.run("takeEquip(S.items[0])");
  const dropped = g.run("S.items.find(i => i.eq === 'sword2')");
  assert.deepEqual([dropped.plus, dropped.seals], [2, ["spear"]]);
  g.run("takeEquip(S.items.find(i => i.eq === 'sword2'))");
  assert.deepEqual(g.run("S.p.eqm.weapon"), { plus: 2, cursed: false, seals: ["spear"] });
  assert.equal(g.run("eqStat('light')"), 1);
});

test("装備がないとき・床にない装備では合成できない", () => {
  const g = start();
  g.run("S.p.eq.weapon = null");
  put(g, "{ eq: 'bow' }");
  assert.equal(g.run("synthEquip(S.items[0])"), false);
  g.run("setEquip('weapon', 'dagger')");
  assert.equal(g.run("synthEquip({ kind: 'equip', eq: 'bow', plus: 0, x: 0, y: 0 })"), false);
  assert.equal(g.run("S.items.length"), 1);
});

test("装備品の画面の「合成する」ボタンで合成でき、説明に受け継ぐ印が出る", () => {
  const g = start();
  g.run("setEquip('weapon', 'dagger')");
  put(g, "{ eq: 'bow' }");
  g.run("offerEquip(S.items[0]); showEquipOffer()");
  assert.equal(g.overlayTitle(), "装備品");
  assert.match(g.el("ovBody").innerHTML, /印🏹（🎯で何度でも矢を射る）を受け継ぐ/);
  g.press("🔗 合成する");
  assert.equal(g.run("S.offerEquip"), null);
  assert.deepEqual(g.run("S.p.eqm.weapon.seals"), ["bow"]);
  // 同じ名前・印なしの説明
  put(g, "{ eq: 'dagger' }");
  g.run("offerEquip(S.items[0]); showEquipOffer()");
  assert.match(g.el("ovBody").innerHTML, /印は増えない。同じ名前なので強化値\+1/);
});

test("呪われた装備をつけていても合成はできる（持ち替えはできない）", () => {
  const g = start();
  g.run("setEquip('armor', 'leather', { plus: -1, cursed: true })");
  put(g, "{ eq: 'cloak' }");
  g.run("offerEquip(S.items[0]); showEquipOffer()");
  assert.equal(g.button("持ち替える").disabled, true);
  assert.equal(g.button("合成する").disabled, false);
  g.press("合成する");
  assert.deepEqual(g.run("[S.p.eq.armor, S.p.eqm.armor.seals, S.p.eqm.armor.cursed]"), ["leather", ["cloak"], true]);
});

test("印のない古いセーブの装備でも、合成・表示・能力の計算ができる", () => {
  const g = start();
  g.run("setEquip('weapon', 'sword2'); delete S.p.eqm.weapon.seals; save(); S = null; resume(loadSave())");
  assert.equal(g.run("eqStat('ranged')"), 0);
  assert.match(g.run("eqLabel(curEquip('weapon'))"), /^⚔️ 鋼の剣$/);
  put(g, "{ eq: 'bow' }");
  g.run("synthEquip(S.items[0])");
  assert.deepEqual(g.run("S.p.eqm.weapon.seals"), ["bow"]);
});

test("ルール解説に合成の仕組みが載る", () => {
  const g = start();
  g.run("showRules(() => {})");
  const html = g.el("ovBody").innerHTML;
  assert.match(html, /<summary>装備の合成<\/summary>/);
  assert.match(html, /印は1つの装備に最大3つ/);
  assert.match(html, /最大\+5/);
});
