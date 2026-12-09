// 弓の矢（ARROW_START・canShoot・fire・連射・拾う・商人・古いセーブ・画面）のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { floorAt, putEnemy, start } from "./support.ts";

const lastLog = (g: ReturnType<typeof start>) => g.run("S.logs[S.logs.length - 1].msg");

test("狩人は弓と矢20本で出発し、ほかの職業は矢を持たない", () => {
  assert.deepEqual(start({ cls: "hunter" }).run("[S.p.eq.weapon, S.p.arrows]"), ["bow", 20]);
  assert.equal(start({ cls: "warrior" }).run("S.p.arrows"), 0);
});

test("弓で射ると矢が1本減り、矢も投げ星もなければ射られずターンも進まない", () => {
  const g = start({ cls: "hunter" });
  g.run("S.p.stars = 0; S.p.arrows = 2");
  putEnemy(g, "golem", 2, 0, { hp: 999, awake: false });
  floorAt(g, 1, 0);
  g.run("computeFov(); fire()");
  assert.equal(g.run("S.p.arrows"), 1);
  assert.match(lastLog(g), /矢を放った。（残り1本）/);
  g.run("fire()");
  assert.equal(g.run("S.p.arrows"), 0);
  assert.equal(g.run("canShoot()"), false);
  const t = g.run("S.turns");
  g.run("fire()");
  assert.equal(g.run("S.turns"), t, "矢がないと射られない");
});

test("矢の束を拾うと5本、商人で買うと10本増える", () => {
  const g = start({ cls: "hunter" });
  g.run("S.p.arrows = 0; S.items = [{ kind: 'arrow', x: S.p.x + 1, y: S.p.y }]");
  floorAt(g, 1, 0);
  g.run("playerAct(1, 0)");
  assert.equal(g.run("S.p.arrows"), 5);
  assert.match(g.run("S.logs.map(l => l.msg).join()"), /矢を5本拾った/);
  g.run("S.p.gold = 100; const n = { kind: 'merchant', stock: makeStock(3) }; buy(n, n.stock.findIndex(it => it.kind === 'arrow'))");
  assert.deepEqual(g.run("[S.p.arrows, S.p.gold]"), [15, 80]);
  assert.equal(g.run("stockLabel({ kind: 'arrow' })"), "🪶 矢×10");
  assert.equal(g.run("S.used['buy:arrow']"), 1);
});

test("床に矢の束が落ちることがある", () => {
  const g = start({ cls: "hunter", clear: false });
  let found = false;
  for (let d = 1; d <= 30 && !found; d++) found = g.run(`(() => { newFloor(${d % 9 + 1}); return S.items.some(i => i.kind === 'arrow'); })()`);
  assert.ok(found);
});

test("連射は矢を最大3本使い、矢がなければ使えずMPも減らない", () => {
  const g = start({ cls: "hunter" });
  g.run("S.p.skills = ['volley']; S.p.mp = 10; S.p.arrows = 2");
  putEnemy(g, "golem", 2, 0, { hp: 999 });
  floorAt(g, 1, 0);
  g.run("computeFov(); useSkill('volley')");
  assert.deepEqual(g.run("[S.p.arrows, S.p.mp]"), [0, 6], "2本しかなければ2回だけ射る");
  const t = g.run("S.turns");
  g.run("S.p.cd = {}; useSkill('volley')");
  assert.deepEqual(g.run("[S.turns, S.p.mp]"), [t, 6]);
  assert.match(lastLog(g), /矢がない/);
});

test("矢がなかった頃のセーブは、弓を持っていれば20本、なければ0本で再開する", () => {
  const g = start({ cls: "hunter" });
  g.run("const a = JSON.parse(JSON.stringify(S)); delete a.p.arrows; resume(a)");
  assert.equal(g.run("S.p.arrows"), 20);
  g.run("const b = JSON.parse(JSON.stringify(S)); delete b.p.arrows; b.p.eq.weapon = null; resume(b)");
  assert.equal(g.run("S.p.arrows"), 0);
  g.run("const c = JSON.parse(JSON.stringify(S)); c.p.arrows = 3; resume(c)");
  assert.equal(g.run("S.p.arrows"), 3);
});

test("🎯ボタンは矢の残りを出し、矢がなければ投げ星、どちらもなければ押せない", () => {
  const g = start({ cls: "hunter" });
  g.run("updateHud()");
  assert.equal(g.el("fireBtn").innerHTML, "🏹 <b>20</b>");
  g.run("S.p.arrows = 0; updateHud()");
  assert.equal(g.el("fireBtn").innerHTML, "🎯 <b>6</b>");
  g.run("S.p.stars = 0; updateHud()");
  assert.equal(g.el("fireBtn").disabled, true);
});

test("ルール解説・装備と職業の説明に矢の本数が出る", () => {
  const g = start();
  g.run("showRules(() => {})");
  const html = g.el("ovBody").innerHTML;
  assert.match(html, /1回に矢1本/);
  assert.match(html, /狩人は20本持って出発する。床の矢の束を拾うと5本、商人で10本ずつ買える/);
  assert.match(html, /狩人の弓と矢20本を持って出発/);
  assert.match(g.run("equipDesc('bow')"), /🎯で矢を射る（1回に矢1本）/);
});
