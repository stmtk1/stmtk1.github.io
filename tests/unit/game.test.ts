// 起動・迷宮の生成・保存と再開のテスト
import test from "node:test";
import assert from "node:assert/strict";
import { floorAt, loadGame, start, type Game } from "./support.ts";

// ---------- 起動・新規ゲーム ----------
test('起動するとタイトル画面が出る', () => {
  const g = loadGame();
  assert.equal(g.overlayShown(), true);
  assert.equal(g.overlayTitle(), '灯火の迷宮');
});

test('職業ごとに初期ステータスと初期技・固有技が違う', () => {
  for (const [cls, skill, sig] of [['warrior', 'sweep', 'warcry'], ['thief', 'dash', 'smoke'], ['mage', 'fireball', 'frost']]) {
    const g = start({ cls });
    const c = g.run(`CLASSES[${JSON.stringify(cls)}]`);
    assert.equal(g.run('S.p.maxHp'), c.hp);
    assert.deepEqual(g.run('S.p.skills'), [skill, sig]);
    assert.equal(g.run('S.depth'), 1);
  }
});

test('永続強化が新しい冒険の初期値に反映される', () => {
  const g = loadGame();
  g.run(`META.upg = { hp: 2, oil: 1, atk: 1 }; hideOverlay(); newGame('warrior');`);
  assert.equal(g.run('S.p.maxHp'), 26 + 6);
  assert.equal(g.run('S.p.oil'), 110 + 15);
  assert.equal(g.run('S.p.atk'), 4 + 1);
});

// ---------- 迷宮の生成 ----------
test('どの階も階段（または番人）まで歩いて行ける', () => {
  const g = start();
  for (let d = 1; d <= 30; d++) {
    g.run(`newFloor(${d})`);
    const ok = g.run(`(() => {
      const dist = bfs(S.map, S.p.x, S.p.y);
      const st = S.map.indexOf(STAIRS);
      const goal = st >= 0 ? st : idx(S.enemies.find(e => e.guard).x, S.enemies.find(e => e.guard).y);
      return dist[goal] > 0;
    })()`);
    assert.ok(ok, `B${d}F: goal unreachable`);
    const guard = g.run('S.enemies.some(e => e.guard)');
    assert.equal(guard, d % 5 === 0, `B${d}F guard`);
    assert.equal(g.run('S.map.includes(STAIRS)'), d % 5 !== 0, `B${d}F stairs`);
  }
});

test('今日の迷宮は職業が違っても同じ地形・配置になる', () => {
  const a = start({ mode: 'daily', cls: 'warrior', clear: false });
  const b = start({ mode: 'daily', cls: 'mage', clear: false, seed: 99 });
  const snap = (g: Game) => g.run('JSON.stringify([S.map, S.items, S.traps, S.rule, S.enemies.map(e => [e.kind, e.x, e.y])])');
  assert.equal(snap(a), snap(b));
  a.run('newFloor(7)'); b.run('newFloor(7)');
  assert.equal(snap(a), snap(b));
});

// ---------- 保存と再開 ----------
test('1ターンごとに保存され、続きから再開できる', () => {
  const g = start();
  floorAt(g, 1, 0);
  g.run('playerAct(1, 0)');
  const saved = JSON.parse(g.store['tomoshibi-save-v1']);
  assert.equal(saved.turns, 1);
  g.run(`S = null; resume(loadSave());`);
  assert.equal(g.run('S.turns'), 1);
  assert.equal(g.run('S.p.x'), saved.p.x);
});

test('古い形式のセーブ（職業・装備・罠なし）でも再開できる', () => {
  const g = start();
  g.run(`(() => { const o = JSON.parse(JSON.stringify(S));
    delete o.cls; delete o.mode; delete o.rng; delete o.p.eq; delete o.p.skills; delete o.p.cd; delete o.traps; delete o.secret; delete o.rule;
    localStorage.setItem(SAVE_KEY, JSON.stringify(o)); S = null; resume(loadSave()); })()`);
  assert.equal(g.run('cls().name'), '冒険者');
  assert.deepEqual(g.run('S.p.eq'), { weapon: null, armor: null, charm: null });
  floorAt(g, 1, 0);
  assert.equal(g.run('playerAct(1, 0)'), true);
});

test('中断してタイトルへ戻ってもセーブは残り、あきらめると消える', () => {
  const g = start();
  g.run(`document.getElementById('menuBtn').click()`);
  g.press('▼ 中断・あきらめる');
  g.press('中断してタイトルへ');
  assert.ok(g.store['tomoshibi-save-v1']);
  g.press('続きから');
  g.run(`document.getElementById('menuBtn').click()`);
  g.press('▼ 中断・あきらめる');
  g.press('あきらめて');
  assert.equal(g.store['tomoshibi-save-v1'], undefined);
});
