// 未鑑定アイテムと持ち物袋のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { floorAt, start } from "./support.ts";

// ---------- 未鑑定アイテム・持ち物袋 ----------
test('謎の薬・巻物は拾うと持ち物袋に入り、見た目の名前で表示される', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.items = [{ kind: 'mpotion', t: 'heal', x: ${x}, y: ${y} }]`);
  g.run('playerAct(1, 0)');
  assert.deepEqual(g.run('S.p.bag'), [{ kind: 'mpotion', t: 'heal' }]);
  const look = g.run(`S.ids.looks['mpotion:heal']`);
  assert.ok(look.endsWith('の薬'));
  assert.equal(g.run('bagName(S.p.bag[0])'), look);
  assert.equal(g.el('bagN').textContent, 1);
});

test('見た目と正体の組み合わせは冒険ごとに変わり、種類ごとに重複しない', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 6; seed++) {
    const g = start({ seed });
    const looks = g.run(`Object.keys(MPOTIONS).map(t => S.ids.looks['mpotion:' + t])`);
    assert.equal(new Set(looks).size, looks.length);
    seen.add(looks.join());
  }
  assert.ok(seen.size > 1);
});

test('使うと正体がわかり、同じ見た目のものも本当の名前になる', () => {
  const g = start();
  g.run(`S.p.bag = [{ kind: 'mpotion', t: 'might' }, { kind: 'mpotion', t: 'might' }]; S.p.atk = 4`);
  const t = g.run('S.turns');
  g.run('useBagItem(0)');
  assert.equal(g.run('S.p.atk'), 5);
  assert.equal(g.run('S.turns'), t + 1, '使うと1ターン進む');
  assert.equal(g.run('bagName(S.p.bag[0])'), '力の薬');
});

test('悪い薬は状態異常になる', () => {
  const g = start();
  g.run(`S.p.bag = [{ kind: 'mpotion', t: 'poison' }, { kind: 'mpotion', t: 'confuse' }]`);
  g.run('useBagItem(0)');
  assert.ok(g.run('S.p.poison') > 0);
  g.run('useBagItem(0)');
  assert.ok(g.run('S.p.conf') > 0);
});

test('持ち物袋は8個までで、いっぱいだと拾えない', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.p.bag = Array.from({ length: BAG_MAX }, () => ({ kind: 'mscroll', t: 'teleport' })); S.items = [{ kind: 'mpotion', t: 'heal', x: ${x}, y: ${y} }]`);
  g.run('playerAct(1, 0)');
  assert.equal(g.run('S.p.bag.length'), 8);
  assert.equal(g.run('S.items.length'), 1, '床に残る');
});

test('鑑定の巻物は袋の未鑑定品を1種類鑑定する', () => {
  const g = start();
  g.run(`S.p.bag = [{ kind: 'mscroll', t: 'identify' }, { kind: 'mpotion', t: 'sleep' }]`);
  g.run('useBagItem(0)');
  assert.equal(g.run('bagName(S.p.bag[0])'), '眠り薬');
  assert.equal(g.run('S.p.sleep || 0'), 0, '鑑定しただけでは飲まない');
});

test('眠りの巻物は見えている敵を眠らせる', () => {
  const g = start();
  const [x, y] = floorAt(g, 1, 0);
  g.run(`S.enemies = [makeMonster('rat', ${x}, ${y}, 1)]; S.enemies[0].awake = true; computeFov(); S.p.bag = [{ kind: 'mscroll', t: 'slumber' }]`);
  g.run('useBagItem(0)');
  assert.ok(g.run('S.enemies[0].stun') >= 5);
});

test('🎒ボタンで袋が開き、選んで使える', () => {
  const g = start();
  g.run(`S.p.bag = [{ kind: 'mpotion', t: 'light' }]; S.p.oil = 10; updateHud()`);
  g.el('bagBtn').click();
  assert.equal(g.overlayTitle(), '🎒 持ち物袋');
  g.press('🧴');
  g.press('飲む');
  assert.ok(g.run('S.p.oil') >= 88, '灯油+80（1ターン分減る）');
  assert.equal(g.run('S.p.bag.length'), 0);
});
