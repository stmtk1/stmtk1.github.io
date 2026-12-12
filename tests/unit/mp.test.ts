// 技の MP（mpMax・useSkill の消費・endTurn の回復・レベルアップ・泉・古いセーブ・画面）のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { floorAt, loadGame, putEnemy, start } from "./support.ts";

test("最大MPは職業で決まり、満タンで始まる（魔術師+4・僧侶+2）", () => {
  for (const [cls, mp] of [["warrior", 10], ["thief", 10], ["mage", 14], ["hunter", 10], ["priest", 12]] as const) {
    const g = start({ cls });
    assert.deepEqual(g.run("[S.p.mp, S.p.maxMp]"), [mp, mp], cls);
  }
});

test("すべての使う技にMPがあり、常に効く技にはない", () => {
  const g = loadGame();
  assert.equal(g.run("Object.values(SKILLS).filter(s => s.type === 'active').every(s => s.mp >= 2 && s.mp <= 6)"), true);
  assert.equal(g.run("Object.values(SKILLS).filter(s => s.type === 'passive').every(s => s.mp === undefined)"), true);
});

test("技を使うとMPが減り、足りなければターンを進めずに使えない", () => {
  const g = start({ skills: ["sweep"] });
  putEnemy(g, "rat", 1, 0, { hp: 999 });
  g.run("useSkill('sweep')");
  assert.equal(g.run("S.p.mp"), 7);
  const turns = g.run("S.turns");
  g.run("S.p.cd = {}; S.p.mp = 2; useSkill('sweep')");
  assert.equal(g.run("S.turns"), turns, "ターンは進まない");
  assert.equal(g.run("S.p.mp"), 2);
  assert.match(g.run("S.logs[S.logs.length - 1].msg"), /MPが足りない。（薙ぎ払いはMP3、いまMP2）/);
  g.run("S.p.mp = 3; useSkill('sweep')");
  assert.equal(g.run("S.p.mp"), 0, "ちょうど足りれば使える");
});

test("MPは灯りがあるとき5ターンごとに1回復し、灯油0では回復しない。最大は超えない", () => {
  const g = start();
  g.run("S.p.mp = 0; S.p.oil = 100; S.turns = 0");
  for (let i = 0; i < 4; i++) g.run("waitTurn()");
  assert.equal(g.run("S.p.mp"), 0);
  g.run("waitTurn()");
  assert.equal(g.run("S.p.mp"), 1);
  g.run("S.p.oil = 0; S.p.hp = 999");
  for (let i = 0; i < 10; i++) g.run("waitTurn()");
  assert.equal(g.run("S.p.mp"), 1, "闇の中では回復しない");
  g.run("S.p.oil = 100; S.p.mp = S.p.maxMp");
  for (let i = 0; i < 10; i++) g.run("waitTurn()");
  assert.equal(g.run("S.p.mp"), g.run("S.p.maxMp"));
});

test("レベルアップで最大MPとMPが2増え、灯りの泉でMPが全回復する", () => {
  const g = start();
  g.run("S.p.mp = 1; gainXp(S.p.next)");
  assert.deepEqual(g.run("[S.p.lv, S.p.mp, S.p.maxMp]"), [2, 3, 12]);
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.npcs = [{ kind: 'spring', x: ${x}, y: ${y} }]; playerAct(1, 0)`);
  assert.equal(g.run("S.p.mp"), 12);
});

test("MPがない古いセーブはレベルと職業から最大MPを決め、満タンで再開する", () => {
  const g = start({ cls: "mage" });
  g.run("const old = JSON.parse(JSON.stringify(S)); delete old.p.mp; delete old.p.maxMp; old.p.lv = 4; old.cls = 'sage'; resume(old)");
  assert.deepEqual(g.run("[S.p.mp, S.p.maxMp]"), [20, 20], "10 + 魔術師4 + (4-1)×2（上位ジョブは元の職業で数える）");
  g.run("const old2 = JSON.parse(JSON.stringify(S)); delete old2.p.mp; delete old2.p.maxMp; old2.p.lv = 1; old2.cls = 'old'; resume(old2)");
  assert.deepEqual(g.run("[S.p.mp, S.p.maxMp]"), [10, 10], "職業のない古いセーブ");
  g.run("const old3 = JSON.parse(JSON.stringify(S)); old3.p.mp = 3; resume(old3)");
  assert.equal(g.run("S.p.mp"), 3, "MP があるセーブはそのまま");
});

test("HUDにMPが出て、技のボタンはいるMPを表示し、足りないと押せない", () => {
  const g = start({ skills: ["sweep"] });
  g.run("updateHud()");
  assert.equal(g.el("mpText").textContent, "10/10");
  const btn = () => g.el("skills").children[0];
  assert.match(btn().innerHTML, /<i class="mp">MP3<\/i>/);
  assert.equal(btn().disabled, false);
  g.run("S.p.mp = 2; updateHud()");
  assert.equal(btn().disabled, true);
  assert.equal(g.el("mpText").textContent, "2/10");
});

test("ルール解説・修行の石碑・メニューにMPの説明といるMPが出る", () => {
  const g = start({ skills: ["sweep"] });
  g.run("showRules(() => {})");
  const html = g.el("ovBody").innerHTML;
  assert.match(html, /最大MPは最初10（魔術師\+4・僧侶\+2）、レベルアップごとに最大MP\+2・MP\+2/);
  assert.match(html, /MPは5ターンごとに1回復する。<b>灯油が0のときは回復しない<\/b>/);
  assert.match(html, /薙ぎ払い<\/b>（MP3・6ターンごと）/);
  assert.match(html, /一閃<\/b>（使う技・MP4・8ターンごと）/);
  g.run("hideOverlay(); S.npcs = [{ kind: 'stone', x: 0, y: 0, offer: ['fireball', 'vampire'] }]; interact(S.npcs[0])");
  assert.match(g.el("ovBody").innerHTML, /火の玉<\/b>（使う技・MP3・5ターンごと）/);
  g.run("hideOverlay(); showMenu()");
  assert.match(g.el("ovBody").innerHTML, /薙ぎ払い<\/b>（使う技・MP3・6ターンごと）/);
});
