// 記録と、自動操作での通しプレイのテスト
import test from "node:test";
import assert from "node:assert/strict";
import { loadGame, start } from "./support.ts";

// ---------- 記録 ----------
test('冒険が終わると灯りの欠片がもらえ、強化に使える', () => {
  const g = start();
  g.run(`S.depth = 4; S.kills = 5; S.over = true; finishRun()`);
  assert.equal(g.run('META.shards'), 4 * 2 + 5);
  g.run(`META.shards = 100; showUpgrades()`);
  g.press('体力');
  assert.equal(g.run('META.upg.hp'), 1);
  assert.equal(g.run('META.shards'), 100 - 8);
});

test('実績は一度だけ達成され、欠片が10もらえる', () => {
  const g = start();
  const s = g.run('META.shards');
  g.run(`unlock('b5'); unlock('b5')`);
  assert.equal(g.run('META.shards'), s + 10);
});

// ---------- 通しプレイ ----------
test('自動操作で何度遊んでもエラーが出ない（全職業・転職・技・今日の迷宮）', () => {
  const g = loadGame({ seed: 7 });
  const out = g.run(`(() => {
    const res = [];
    for (const [k, mode] of [['warrior','normal'],['thief','normal'],['mage','normal'],['hunter','normal'],['priest','normal'],['warrior','daily'],['hunter','daily'],['priest','normal']]) {
      hideOverlay(); newGame(k, mode);
      for (let step = 0; step < 3000 && !S.over; step++) {
        busy = false;
        const p = S.p;
        if (S.offerEquip) { const it = S.offerEquip; S.offerEquip = null; if (S.items.includes(it)) takeEquip(it); }
        while (S.picks > 0) { const c = skillChoices(); if (c.length) learnSkill(c[0]); S.picks--; S.pickOffer = null; }
        if (canPromote()) promote();
        const ready = S.p.skills.filter(k => SKILLS[k].type === 'active' && !(S.p.cd[k] > 0));
        if (ready.length && S.enemies.some(e => visible(e.x, e.y)) && step % 3 === 0) { const t = S.turns; useSkill(ready[0]); if (S.turns !== t) continue; }
        if (p.bag && p.bag.length && step % 50 === 0) { useBagItem(0); busy = false; continue; }
        if (p.hp < p.maxHp * 0.35 && p.potions > 0) { usePotion(); continue; }
        if (p.oil < 30 && p.oils > 0) { useOil(); continue; }
        const adj = S.enemies.filter(e => Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1);
        if (adj.length >= 2 && p.bombs > 0) { useBomb(); continue; }
        if (adj.length) { playerAct(adj[0].x - p.x, adj[0].y - p.y); continue; }
        const st = S.map.indexOf(STAIRS); const bo = S.enemies.find(e => e.guard) || S.enemies[0] || p;
        const goal = st >= 0 ? [st % W, (st / W) | 0] : [bo.x, bo.y];
        const dd = bfs(S.map, goal[0], goal[1]); let best = null, bd = 1e9;
        for (const [dx, dy] of DIRS) { const v = dd[idx(p.x + dx, p.y + dy)]; if (v >= 0 && v < bd && walkable(p.x + dx, p.y + dy)) { bd = v; best = [dx, dy]; } }
        if (!best || !playerAct(best[0], best[1])) waitTurn();
      }
      res.push(S.depth);
    }
    return res;
  })()`);
  assert.equal(out.length, 8);
  assert.ok(out.every((d: number) => d >= 1));
});
