// バランス計測: 自動操作のボットで何度も遊び、結果を集計する（pnpm balance から使う）
// ゲーム本体はユニットテストと同じ偽の DOM（tests/unit/support.ts）で動かす。
import { loadGame, type Game } from "../tests/unit/support.ts";

/** 1 回の冒険の結果 */
export type RunResult = {
  cls: string;
  diff: string;
  chal: string;
  won: boolean;
  depth: number;
  turns: number;
  lv: number;
  kills: number;
  /** 倒された原因（敵の名前・罠の名前・「闇」＝灯油切れ・「毒」）。踏破なら "踏破"、打ち切りなら "時間切れ" */
  cause: string;
  /** 灯油が 0 になったことがあるか */
  oilOut: boolean;
  /** 灯油 0 で過ごしたターン数 */
  darkTurns: number;
  usedPotion: boolean;
  promoted: boolean;
  /** 同じ階にいた敵の数の最大 */
  maxEnemies: number;
  /** この冒険で使った機能と回数（ゲームの runUsage()。キーは USES・skill:技・learn:技・bag:種類:正体・buy:品） */
  used: Record<string, number>;
};

export type Config = { cls: string; diff: string; chal: string };

export type Options = {
  /** 1 つの組み合わせで遊ぶ回数 */
  runs: number;
  /** 乱数のシード（同じシード・同じ回数なら同じ結果） */
  seed: number;
  /** 1 回の冒険でボットが行動する最大回数（超えたら「時間切れ」） */
  maxSteps: number;
  /** 永続強化: none = なし、max = すべて最大 */
  upg: "none" | "max";
  /** ボットの種類: human = 人間らしく遊ぶ（既定）、simple = 決まった順のルールで遊ぶ（以前のボット） */
  bot?: "human" | "simple";
};

// ボット本体（ゲームのグローバルを直接使うので、ゲームの中で評価する）。2 種類ある。
// - simple（そこそこのプレイヤー）: 決まった順のルールで動く。条件どうしを同じ腕前で比べる物差し。
// - human（人間らしいプレイヤー）: 危なさを見積もって回復・逃げる、MP・矢・灯油を節約する、
//   技や道具を場面で選ぶ、謎の薬・巻物を試す、階を探索してから降りる、ときどきうっかりする。
// 共通の道具: 置き物（商人・宝箱・泉など）を壁として扱う距離と、目標へ 1 歩進む処理
const BOT_COMMON = String.raw`
globalThis.__botNear = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
// 置き物を壁として扱う距離。置き物に何度もぶつかって止まらないように
globalThis.__botDists = (sx, sy) => {
  const dist = new Array(W * H).fill(-1), q = [idx(sx, sy)]; dist[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, ni = idx(nx, ny);
      if (!inB(nx, ny) || dist[ni] >= 0 || S.map[ni] === WALL || npcAt(nx, ny)) continue;
      dist[ni] = dist[i] + 1; q.push(ni);
    }
  }
  return dist;
};
globalThis.__botStep = (gx, gy) => {
  const p = S.p, dd = __botDists(gx, gy);
  let best = null, bd = 1e9;
  for (const [dx, dy] of DIRS) {
    const v = dd[idx(p.x + dx, p.y + dy)];
    if (v >= 0 && v < bd && walkable(p.x + dx, p.y + dy) && !npcAt(p.x + dx, p.y + dy)) { bd = v; best = [dx, dy]; }
  }
  // 道をふさぐ敵がいれば、そのまま攻撃する（playerAct が攻撃になる）
  return best && playerAct(best[0], best[1]);
};
`;

// simple: 方針は 敵が隣にいれば戦う／見えている敵には技・遠距離攻撃／HP が減ったら回復薬・休む／
// 近くのアイテムを拾う／見つけた階段へ向かう／階段が見えなければ未探索の場所へ。
const BOT_SIMPLE = String.raw`
globalThis.__bot = function (maxSteps) {
  let darkTurns = 0, oilOut = false, promoted = false, maxEnemies = 0;
  const near = __botNear, dists = __botDists, stepToward = __botStep;
  for (let step = 0; step < maxSteps && !S.over && !S.won; step++) {
    busy = false;
    const p = S.p;
    if (p.oil <= 0) { darkTurns++; oilOut = true; }
    maxEnemies = Math.max(maxEnemies, S.enemies.length);
    if (S.offerEquip) {
      const it = S.offerEquip; S.offerEquip = null;
      const cur = curEquip(EQUIPS[it.eq].slot);
      if (S.items.includes(it)) {
        if (!cur.cursed && EQUIPS[it.eq].min > EQUIPS[cur.eq].min) takeEquip(it); else synthEquip(it);
      }
    }
    while (S.picks > 0) { const c = skillChoices(); if (c.length) learnSkill(c[0]); S.picks--; S.pickOffer = null; }
    if (canPromote()) { promote(); promoted = true; }
    const seen = S.enemies.filter(e => visible(e.x, e.y));
    const adj = S.enemies.filter(e => near(e, p));
    if (p.hp < p.maxHp * 0.35 && p.potions > 0) { usePotion(); continue; }
    if (p.oil < 25 && p.oils > 0) { useOil(); continue; }
    if (adj.length >= 2 && p.bombs > 0) { useBomb(); continue; }
    if (seen.length) {
      const ready = p.skills.filter(k => SKILLS[k].type === 'active' && !(p.cd[k] > 0));
      if (ready.length) { const t = S.turns; useSkill(ready[0]); busy = false; if (S.turns !== t) continue; }
    }
    if (adj.length) { playerAct(adj[0].x - p.x, adj[0].y - p.y); continue; }
    if (seen.length && (canShoot() || p.stars > 0) && nearestTarget(fireRange())) { fire(); continue; }
    // 敵が見えず、HP が半分未満で灯油に余裕があれば休む
    if (!seen.length && p.hp < p.maxHp * 0.5 && p.oil > 60) { waitTurn(); continue; }
    // 隣の置き物: 商人では回復薬→灯油の順に買える分だけ買い（弓があれば矢も2回まで）、宝箱は鍵があれば開ける（1 つにつき 1 回だけ）
    const npc = DIRS.map(([dx, dy]) => npcAt(p.x + dx, p.y + dy)).find(n => n && !n.__botDone && (n.kind !== 'chest' || p.keys > 0));
    if (npc) {
      npc.__botDone = true;
      if (npc.kind === 'merchant') {
        for (const i of [0, 1, 0, 1]) { const it = npc.stock[i]; if (it && !it.sold && (p.gold || 0) >= it.price) buy(npc, i); }
        // 弓を持っていれば矢も買う
        const ai = npc.stock.findIndex(it => it.kind === 'arrow');
        if (eqStat('ranged') > 0) for (let n = 0; n < 2; n++) if ((p.gold || 0) >= npc.stock[ai].price) buy(npc, ai);
        save(); updateHud(); continue;
      }
      playerAct(npc.x - p.x, npc.y - p.y);
      // 修行の石碑は最初の技を選ぶ
      if (npc.kind === 'stone' && busy) { const b = document.getElementById('ovButtons').children[0]; if (b) b.click(); busy = false; }
      continue;
    }
    // 近く（8 歩以内）の見えているアイテムを拾う
    const dist = dists(p.x, p.y);
    const item = S.items.filter(i => visible(i.x, i.y) && dist[idx(i.x, i.y)] > 0 && dist[idx(i.x, i.y)] <= 8)
      .sort((a, b) => dist[idx(a.x, a.y)] - dist[idx(b.x, b.y)])[0];
    if (item && stepToward(item.x, item.y)) continue;
    // 見つけた階段へ。なければ一番近い未探索の床へ
    const st = S.map.indexOf(STAIRS);
    let goal = st >= 0 && S.seen[st] ? st : -1;
    if (goal < 0) {
      let bd = 1e9;
      for (let i = 0; i < S.map.length; i++) if (!S.seen[i] && S.map[i] !== WALL && dist[i] > 0 && dist[i] < bd) { bd = dist[i]; goal = i; }
    }
    if (goal < 0 && st >= 0) goal = st;
    if (goal < 0) { const b = S.enemies[0]; if (b) goal = idx(b.x, b.y); }
    if (goal < 0 || !stepToward(goal % W, (goal / W) | 0)) waitTurn();
  }
  const cause = S.won ? '踏破' : S.over ? (S.killer || '不明') : '時間切れ';
  return { maxEnemies, won: !!S.won, depth: S.depth, turns: S.turns, lv: S.p.lv, kills: S.kills, cause, oilOut, darkTurns, usedPotion: !!S.usedPotion, promoted, used: runUsage() };
};
`;


// human: 人間らしく遊ぶボット。上から順に、最初に当てはまる行動をする（詳しくは docs/balance.md）。
// 乱数はボット自身のもの（ゲームの rnd() を使うと迷宮の乱数がずれる）。冒険ごとに「性格」を引く。
const BOT_HUMAN = String.raw`
globalThis.__humanBot = function (maxSteps, seed) {
  let r = seed >>> 0;
  const rand = () => {
    r = (r + 0x6d2b79f5) >>> 0; let t = r;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // 性格: 回復する HP の割合・休む HP の割合・探索をやめて降りる灯油の割合・うっかりする確率
  const me = { healAt: 0.3 + rand() * 0.15, restAt: 0.5 + rand() * 0.25, leaveOil: 0.3 + rand() * 0.25, slip: 0.02 + rand() * 0.06 };
  let darkTurns = 0, oilOut = false, promoted = false, maxEnemies = 0, floor = 0, floorStart = 0, waited = 0;
  const near = __botNear, dists = __botDists, stepToward = __botStep;
  const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  const big = e => !!(MONSTERS[e.kind].mid || MONSTERS[e.kind].boss);
  // 1 ターン進んだら true（使えなかった技などはターンが進まない）
  const act = fn => { const t = S.turns, o = S.over; fn(); busy = false; return S.turns !== t || S.over !== o; };
  // 開いているダイアログのボタンを押す（人が画面で押すのと同じ）
  const press = label => {
    const b = Array.from(document.getElementById('ovButtons').children).find(b => String(b.textContent).includes(label) && !b.disabled);
    if (b) b.click();
    busy = false;
    return !!b;
  };
  const SLOTS = ['weapon', 'armor', 'charm'];
  // 装備の値打ち（未鑑定の強化値は 0 とみなす）
  const eqScore = (id, m) => {
    const e = EQUIPS[id], pl = m && m.known !== false ? m.plus || 0 : 0;
    const ranged = e.ranged && S.p.arrows > 0 ? 4 + (cls().rangedMul ? 6 : 0) : 0;
    return (e.atk || 0) * 3 + (e.def || 0) * 3 + (e.hp || 0) / 3 + (e.light || 0) * 1.5 + (e.dodge || 0) * 20 + (e.oilSave ? 3 : 0)
      + (e.vamp || 0) * 1.5 + (e.crit || 0) * 20 + ranged + (e.slot === 'charm' ? pl * PLUS_HP / 3 : pl * 3) + ((m && m.seals) || []).length * 2;
  };
  const decideEquip = () => {
    const it = S.offerEquip; S.offerEquip = null; hideOverlay();
    if (!S.items.includes(it)) return;
    const cur = curEquip(EQUIPS[it.eq].slot), seals = cur.seals || [];
    if (!cur.cursed && eqScore(it.eq, it) > eqScore(cur.eq, cur) + 0.5) takeEquip(it);
    // 合成で得をするとき（同じ名前・新しい印）だけ合成。得のない合成で呪いをもらうのは避ける
    else if (it.eq === cur.eq || (hasSeal(it.eq) && !seals.includes(it.eq) && seals.length < SEAL_MAX)) synthEquip(it);
    else it.__botSkip = true;
  };
  // 技の好み（候補の中から好きな順に選ぶ。ときどき気分で選ぶ）
  const PREF = ['might', 'iron', 'vampire', 'prayer', 'heal', 'fireball', 'warcry', 'bless', 'frost', 'pin', 'smoke', 'sweep', 'smite', 'snipe', 'eagle', 'crit', 'berserk', 'meteor', 'guard', 'thrift', 'mana', 'backstab', 'quake', 'flash', 'dash', 'pickpocket', 'owl', 'beacon'];
  const rank = k => { const i = PREF.indexOf(k); return i < 0 ? 99 : i; };
  const knownBag = (kind, t) => S.p.bag.findIndex(b => b.kind === kind && b.t === t && isKnown(b));
  // 持ち物袋を使う。強化の巻物の「選ぶ画面」では、武器→防具→装飾品の順に強化できるものを選ぶ
  const useBag = i => {
    const p = S.p, it = p.bag[i], t = S.turns;
    useBagItem(i); busy = false;
    if (it.kind === 'mscroll' && it.t === 'enhance' && S.turns === t && !S.over) {
      const sl = SLOTS.find(s => p.eq[s] && eqMod(s).plus < 3);
      hideOverlay(); if (sl) enhanceSlot(sl); afterChoice();
    }
  };
  const ready = k => hasSkill(k) && SKILLS[k].type === 'active' && !(S.p.cd[k] > 0) && S.p.mp >= SKILLS[k].mp;
  // 向いている方向（最後に動いた向き）の n マス以内にいる敵
  const inLine = n => {
    const p = S.p, [dx, dy] = S.lastDir || [0, 1], out = [];
    for (let i = 1; i <= n; i++) { const e = enemyAt(p.x + dx * i, p.y + dy * i); if (e) out.push(e); else if (!walkable(p.x + dx * i, p.y + dy * i)) break; }
    return out;
  };
  // 置き物の隣で一番近いマス
  const besideNpc = (n, dist) => {
    let best = -1, bd = 1e9;
    for (const [dx, dy] of DIRS) { const i = idx(n.x + dx, n.y + dy); if (inB(n.x + dx, n.y + dy) && dist[i] >= 0 && dist[i] < bd) { bd = dist[i]; best = i; } }
    return best;
  };
  const shop = npc => {
    const p = S.p, g = () => p.gold || 0;
    const buyKind = (kind, cond) => { const i = npc.stock.findIndex(it => it.kind === kind); while (i >= 0 && cond() && !npc.stock[i].sold && !stockLocked(npc.stock[i]) && g() >= npc.stock[i].price) { const before = g(); buy(npc, i); if (g() === before) break; } };
    playerAct(npc.x - p.x, npc.y - p.y); busy = false; // 店を開く
    buyKind('potion', () => p.potions < 3);
    buyKind('oil', () => (p.oils || 0) < 2);
    let arrows = 0; if (eqStat('ranged') > 0) buyKind('arrow', () => p.arrows < 25 && arrows++ < 2);
    if (S.npcs.some(n => n.kind === 'chest' && n !== npc)) buyKind('key', () => !(p.keys > 0));
    if (SLOTS.some(s => p.eq[s] && eqMod(s).cursed)) press('🕯️ 解呪');
    const eq = npc.stock.find(it => it.kind === 'equip');
    if (eq && !eq.sold && g() >= eq.price + 30) { const cur = curEquip(EQUIPS[eq.eq].slot); if (!cur || (!cur.cursed && eqScore(eq.eq, { plus: 0 }) > eqScore(cur.eq, cur) + 1)) buy(npc, npc.stock.indexOf(eq)); }
    if (g() >= SHOP_FEE.smith + 30 && press('⚒️ 鍛冶')) press(SLOT_NAME[SLOTS.find(s => p.eq[s] && eqMod(s).plus < 3)] + '：');
    buyKind('mscroll', () => p.bag.length < BAG_MAX && g() >= 100);
    buyKind('potion', () => p.potions < 5);
    // 依頼: 回復薬を我慢する依頼より、ほかの依頼を選ぶ
    if (!S.quest && !npc.questTaken) { showQuests(npc); const q = npc.quests.find(q => q.type !== 'nopotion') || npc.quests[0]; press('受ける：' + questText(q)); }
    if (!press('店を出る')) hideOverlay();
    save(); updateHud();
  };
  for (let step = 0; step < maxSteps && !S.over && !S.won; step++) {
    busy = false;
    const p = S.p;
    if (p.oil <= 0) { darkTurns++; oilOut = true; }
    maxEnemies = Math.max(maxEnemies, S.enemies.length);
    if (S.depth !== floor) { floor = S.depth; floorStart = S.turns; }
    if (S.offerEquip) decideEquip();
    while (S.picks > 0) {
      const c = skillChoices().sort((a, b) => rank(a) - rank(b));
      if (c.length) learnSkill(rand() < 0.2 ? c[Math.floor(rand() * c.length)] : c[0]);
      S.picks--; S.pickOffer = null;
    }
    if (canPromote()) { promote(); promoted = true; }
    if (incapacitated()) continue;
    const seen = S.enemies.filter(e => visible(e.x, e.y));
    const awake = seen.filter(e => e.awake);
    const adj = S.enemies.filter(e => near(e, p));
    const hpr = p.hp / p.maxHp;
    // 危なさ: 次のターンに受けそうなダメージ（隣の敵と、射程に入っている遠距離攻撃の敵）
    const hitOn = e => Math.max(1, e.atk - pDef()) * (p.guard > 0 ? 0.5 : 1);
    const danger = S.enemies.filter(e => e.awake && !(e.stun > 0)).reduce((s, e) => s + (cheb(e, p) <= 1 ? hitOn(e) : MONSTERS[e.kind].ranged && visible(e.x, e.y) && cheb(e, p) <= MONSTERS[e.kind].ranged ? hitOn(e) * 0.6 : 0), 0);
    const bossNear = seen.some(big);
    const tough = e => big(e) || e.hp > pAtk() * 1.5; // 普通に殴って 2 回以上かかる敵
    const dist = dists(p.x, p.y);
    const st = S.map.indexOf(STAIRS), stKnown = st >= 0 && S.seen[st] && dist[st] >= 0;
    const slip = rand() < me.slip; // うっかり: この行動では回復も技も考えない
    if (!slip) {
      // 1. ピンチ（2〜3 発で倒れそう、または HP が少なく敵か毒がいる）: 回復技 → 癒しの薬 → 回復薬 → 眠り・転移の巻物 → 階段へ逃げる
      if (p.hp <= danger * 2.5 + 1 || (hpr < me.healAt && (danger > 0 || p.poison > 0))) {
        const hs = ['prayer', 'heal'].find(k => ready(k) && (k !== 'heal' || p.oil >= 30));
        if (hs && act(() => useSkill(hs))) continue;
        const hb = knownBag('mpotion', 'heal'); if (hb >= 0) { useBag(hb); continue; }
        if (p.potions > 0) { usePotion(); continue; }
        const sb = knownBag('mscroll', 'slumber'); if (sb >= 0 && awake.some(e => !MONSTERS[e.kind].boss)) { useBag(sb); continue; }
        const tb = knownBag('mscroll', 'teleport'); if (tb >= 0 && adj.length) { useBag(tb); continue; }
        if (stKnown && dist[st] <= 6 && act(() => stepToward(st % W, (st / W) | 0))) continue;
        if (p.bombs > 0 && S.enemies.some(e => cheb(e, p) <= 2)) { useBomb(); continue; }
      }
      // 2. 灯りが弱くなったら（灯油 20 以下）灯りの薬か予備の灯油
      if (p.oil <= 20) {
        const lb = knownBag('mpotion', 'light'); if (lb >= 0) { useBag(lb); continue; }
        if (p.oils > 0) { useOil(); continue; }
      }
      // 3. 囲まれたら爆弾（周り 2 マスに 3 体以上、HP が半分未満なら 2 体以上）
      const around = S.enemies.filter(e => cheb(e, p) <= 2).length;
      if (p.bombs > 0 && (around >= 3 || (around >= 2 && hpr < 0.5))) { useBomb(); continue; }
      // 4. 技は場面で選ぶ。回復技を持っていれば、番人・ボス以外にはその分の MP を残す
      if (awake.length) {
        const reserve = (hasSkill('prayer') || hasSkill('heal')) && !bossNear ? 4 : 0;
        const can = k => ready(k) && (p.mp - SKILLS[k].mp >= reserve || bossNear);
        const r1 = S.enemies.filter(e => cheb(e, p) <= 1), tAdj = adj.find(tough);
        const nearest = seen.slice().sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
        const line3 = inLine(3), line4 = inLine(4);
        const want = [
          ['guard', (adj.some(big) || adj.length >= 2) && danger >= p.hp * 0.25],
          ['aegis', (adj.some(big) || adj.length >= 2) && danger >= p.hp * 0.25 && !(p.guard > 0)],
          ['smoke', S.enemies.filter(e => cheb(e, p) <= 2 && !(e.stun > 0)).length >= 2 || (hpr < 0.5 && adj.length > 0)],
          ['warcry', adj.length >= 2 || !!tAdj],
          ['bless', S.enemies.filter(e => cheb(e, p) <= 2).length >= 2 || (hpr < 0.6 && adj.length > 0)],
          ['sweep', r1.length >= 2],
          ['tempest', S.enemies.filter(e => cheb(e, p) <= 3).length >= 2 || (bossNear && S.enemies.some(e => big(e) && cheb(e, p) <= 3))],
          ['quake', S.enemies.filter(e => cheb(e, p) <= 2).length >= 2],
          ['meteor', seen.length >= 2 || bossNear],
          ['flash', awake.length >= 3 || (hpr < 0.5 && awake.length >= 2)],
          ['issen', line3.length >= 2 || line3.some(tough)],
          ['assassin', !!tAdj], ['smite', !!tAdj],
          ['volley', p.arrows >= 3 && !!nearestTarget(fireRange()) && tough(nearestTarget(fireRange()))],
          ['cleave', !!tAdj],
          ['pierce', inLine(6).length >= 2 || inLine(6).some(tough)],
          ['pin', !!nearestTarget(fireRange()) && tough(nearestTarget(fireRange()))],
          ['bolt', tough(nearest) || bossNear], ['frost', tough(nearest)],
          ['snipe', tough(nearest)], ['fireball', tough(nearest)],
          ['dash', !adj.length && line4.some(tough)],
        ];
        const k = want.find(([k, ok]) => ok && can(k));
        if (k && act(() => useSkill(k[0]))) continue;
      }
    }
    // 5. 隣の敵を攻撃（弱っている敵から）
    if (adj.length) { const e = adj.sort((a, b) => a.hp - b.hp)[0]; playerAct(e.x - p.x, e.y - p.y); continue; }
    // 6. 近づいてくる敵を撃つ。矢・投げ星が少ないときは手強い敵にだけ使う
    const tgt = awake.length && nearestTarget(fireRange());
    if (tgt && ((canShoot() && (p.arrows > 8 || tough(tgt))) || (!canShoot() && p.stars > 0 && (p.stars > 3 || tough(tgt))))) { fire(); continue; }
    // 7. 2 マス先の敵は、近づいてくるのを待って先に殴る（遠距離攻撃の敵には自分から近づく）
    const comer = awake.find(e => cheb(e, p) === 2 && !MONSTERS[e.kind].slow);
    // 近づくのは、撃たれる距離にいて 8 歩以内で届く遠距離攻撃の敵だけ（見えたり隠れたりする敵を追い回さない）
    const shooter = awake.find(e => MONSTERS[e.kind].ranged && cheb(e, p) <= MONSTERS[e.kind].ranged + 1 && dist[idx(e.x, e.y)] > 0 && dist[idx(e.x, e.y)] <= 8);
    if (shooter && act(() => stepToward(shooter.x, shooter.y))) continue;
    // 待つのは 2 ターンまで（壁の向こうなどで来ない敵を待ち続けない）
    if (comer && waited < 2) { waited++; waitTurn(); continue; }
    if (!comer) waited = 0;
    // 8. 混乱しているあいだは、敵が見えなければ治るのを待つ
    if (p.conf > 0 && !awake.length) { waitTurn(); continue; }
    // 9. 安全なら休む。休むと灯油が減るので、灯油（予備を含む）が最大量の 6 割以上あるときだけ
    const safe = !awake.length, oilLeft = p.oil + (p.oils || 0) * 60, oilOk = oilLeft >= p.maxOil * 0.6 && p.oil > 20;
    if (safe && hpr < me.restAt && oilOk && !(p.poison > 0)) { waitTurn(); continue; }
    // 10. 安全なときに持ち物袋を整理: 悪いものは捨て、よいものは使い、謎の薬・巻物は試す
    if (safe) {
      const bad = p.bag.findIndex(b => isKnown(b) && BAG_DEFS[b.kind][b.t].bad);
      if (bad >= 0) { p.bag.splice(bad, 1); save(); updateHud(); continue; }
      const cursed = SLOTS.some(s => p.eq[s] && eqMod(s).cursed);
      const use = [
        knownBag('mpotion', 'might'), knownBag('mscroll', 'enhance'),
        cursed ? knownBag('mscroll', 'uncurse') : -1,
        p.bag.some(b => !isKnown(b)) ? knownBag('mscroll', 'identify') : -1,
        p.oil < p.maxOil - 80 ? knownBag('mpotion', 'light') : -1,
        hpr >= 0.7 && !(p.poison > 0) ? p.bag.findIndex(b => b.kind === 'mpotion' && !isKnown(b)) : -1,
        !seen.length ? p.bag.findIndex(b => b.kind === 'mscroll' && !isKnown(b)) : -1,
      ].find(i => i >= 0);
      if (use !== undefined) { useBag(use); continue; }
    }
    // 11. 隣の置き物: 商人で買い物、宝箱を開ける、石碑で技を選ぶ、泉・祭壇・祠・檻（用のないものは素通りする）
    const useful = n => !n.__botDone && (n.kind === 'merchant' || n.kind === 'altar' || n.kind === 'shrine' || (n.kind === 'chest' && p.keys > 0) || (n.kind === 'cage' && !S.pet) || n.kind === 'stone' ||
      n.kind === 'riddle' || (n.kind === 'captive' && hpr >= 0.5) || (n.kind === 'vault' && hpr >= 0.8 && !adj.length) ||
      (n.kind === 'spring' && (hpr < 0.8 || p.oil < Math.max(50, p.maxOil * 0.6) || p.mp < p.maxMp / 2)));
    const n = DIRS.map(([dx, dy]) => npcAt(p.x + dx, p.y + dy)).find(n => n && useful(n));
    if (n) {
      n.__botDone = true;
      if (n.kind === 'merchant') shop(n);
      else if (n.kind === 'stone') {
        // 修行の石碑: 好みの順で一番の技を選ぶ（ときどき気まぐれに別の技）
        playerAct(n.x - p.x, n.y - p.y); busy = false;
        const c = (n.offer || []).slice().sort((a, b) => rank(a) - rank(b));
        const k = rand() < 0.2 ? c[Math.floor(rand() * c.length)] : c[0];
        if (!(k && press(SKILLS[k].ch + ' ' + SKILLS[k].name))) hideOverlay();
      }
      else if (n.kind === 'riddle') {
        // 謎解きの扉: たいてい正解するが、ときどき間違える
        playerAct(n.x - p.x, n.y - p.y); busy = false;
        const a = (RIDDLES[n.q] || RIDDLES[0]).a;
        if (!press(rand() < 0.8 ? a[0] : a[1 + Math.floor(rand() * 2)])) hideOverlay();
      } else if (n.kind === 'captive' || n.kind === 'vault') {
        playerAct(n.x - p.x, n.y - p.y); busy = false;
        if (!press(n.kind === 'captive' ? '縄をほどく' : '封印を解く')) hideOverlay();
      }
      else if (n.kind === 'altar') {
        playerAct(n.x - p.x, n.y - p.y); busy = false;
        if (!(p.maxHp >= 40 && press('血を捧げる')) && !(p.maxOil >= 150 && p.oil > 90 && press('灯りを捧げる'))) press('立ち去る');
      } else if (n.kind !== 'shrine' || ((p.gold || 0) >= 20 && hpr > 0.6 && rand() < 0.5)) playerAct(n.x - p.x, n.y - p.y);
      continue;
    }
    // 見つけた隠し部屋の亀裂は押し崩す（中の宝を取る。転移の巻物で閉じた隠し部屋に入ったときも出られる）
    const sd = S.secret && S.secret.found && !S.secret.opened ? S.secret.door : null;
    if (sd && !adj.length) {
      if (Math.abs(sd[0] - p.x) + Math.abs(sd[1] - p.y) === 1) { playerAct(sd[0] - p.x, sd[1] - p.y); continue; }
      const b = besideNpc({ x: sd[0], y: sd[1] }, dist);
      if (b >= 0 && act(() => stepToward(b % W, (b / W) | 0))) continue;
    }
    // 12. 見たことのあるアイテムを拾う（15 歩以内。灯油が少なければ 6 歩以内か灯油だけ。袋がいっぱいなら薬・巻物はあきらめる）
    const bagFull = p.bag.length >= BAG_MAX, reach = i => (oilOk || i.kind === 'oil' ? 15 : 6);
    const item = S.items.filter(i => !i.__botSkip && S.seen[idx(i.x, i.y)] && dist[idx(i.x, i.y)] > 0 && dist[idx(i.x, i.y)] <= reach(i) && !(bagFull && BAG_DEFS[i.kind]))
      .sort((a, b) => dist[idx(a.x, a.y)] - dist[idx(b.x, b.y)])[0];
    if (item && stepToward(item.x, item.y)) continue;
    // 13. 見つけた置き物のうち、用のあるものへ行く（商人は金貨があれば、宝箱は鍵があれば、泉は弱っていれば）
    // （隣に着けば 11 で必ず使うものだけを選ぶ。行ったり来たりしないように）
    const need = n => useful(n) && S.seen[idx(n.x, n.y)] && (
      (n.kind === 'merchant' && (p.gold || 0) >= 20) || n.kind === 'chest' || n.kind === 'cage' || n.kind === 'stone' || n.kind === 'riddle' || n.kind === 'captive' || n.kind === 'vault' ||
      (n.kind === 'spring' && (hpr < 0.6 || p.oil < 50)) || n.kind === 'altar' || (n.kind === 'shrine' && (p.gold || 0) >= 20));
    const npcGoal = S.npcs.filter(need).map(n => besideNpc(n, dist)).filter(i => i >= 0).sort((a, b) => dist[a] - dist[b])[0];
    if (npcGoal !== undefined && dist[npcGoal] > 0 && act(() => stepToward(npcGoal % W, (npcGoal / W) | 0))) continue;
    // 14. 探索か、階段か。灯油が減った・長居した・探す場所がないなら降りる。降りる前に、安全なら HP を戻す
    let unexplored = -1, bd = 1e9;
    for (let i = 0; i < S.map.length; i++) if (!S.seen[i] && S.map[i] !== WALL && dist[i] > 0 && dist[i] < bd) { bd = dist[i]; unexplored = i; }
    const leave = stKnown && (unexplored < 0 || oilLeft < p.maxOil * me.leaveOil || S.turns - floorStart > 300);
    if (leave && safe && hpr < 0.7 && oilOk && !(p.poison > 0)) { waitTurn(); continue; }
    let goal = leave ? st : unexplored;
    if (goal < 0 && stKnown) goal = st;
    if (goal < 0 && st >= 0) goal = st;
    if (goal < 0) { const b = S.enemies[0]; if (b) goal = idx(b.x, b.y); }
    if (goal < 0 || !stepToward(goal % W, (goal / W) | 0)) waitTurn();
  }
  const cause = S.won ? '踏破' : S.over ? (S.killer || '不明') : '時間切れ';
  return { maxEnemies, won: !!S.won, depth: S.depth, turns: S.turns, lv: S.p.lv, kills: S.kills, cause, oilOut, darkTurns, usedPotion: !!S.usedPotion, promoted, used: runUsage() };
};
`;

/** ゲームにボットを読み込む（__bot = simple、__humanBot = human。テストでも使う） */
export function loadBots(g: Game): void {
  g.run(BOT_COMMON);
  g.run(BOT_SIMPLE);
  g.run(BOT_HUMAN);
}

/** 1 つの組み合わせを runs 回遊ぶ */
export function playConfig(config: Config, opts: Options): RunResult[] {
  const g: Game = loadGame({ seed: opts.seed });
  loadBots(g);
  const chal = Object.fromEntries(config.chal ? config.chal.split("+").map((k) => [k, true]) : []);
  const upg = opts.upg === "max" ? "Object.fromEntries(Object.entries(UPGRADES).map(([k, u]) => [k, u.max]))" : "{}";
  const out: RunResult[] = [];
  for (let i = 0; i < opts.runs; i++) {
    g.run(`hideOverlay(); META.upg = ${upg}; META.diff = ${JSON.stringify(config.diff)}; META.chal = ${JSON.stringify(chal)}; newGame(${JSON.stringify(config.cls)}, 'normal')`);
    const r = g.run(opts.bot === "simple" ? `__bot(${opts.maxSteps})` : `__humanBot(${opts.maxSteps}, ${opts.seed * 100003 + i})`);
    g.clearTimers();
    out.push({ ...config, ...r });
  }
  return out;
}

export type Summary = {
  label: string;
  runs: number;
  clearRate: number;
  avgDepth: number;
  medianDepth: number;
  avgTurns: number;
  avgLv: number;
  oilOutRate: number;
  potionRate: number;
  promoteRate: number;
  timeoutRate: number;
  avgDarkTurns: number;
  maxEnemies: number;
  depthHist: Record<string, number>;
  causes: Array<[string, number]>;
};

const DEPTH_BUCKETS: Array<[string, number, number]> = [["B1-2", 1, 2], ["B3-4", 3, 4], ["B5-6", 5, 6], ["B7-8", 7, 8], ["B9-10", 9, 10], ["B11+", 11, Infinity]];
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function summarize(label: string, rs: RunResult[]): Summary {
  const n = rs.length || 1;
  const depthHist: Record<string, number> = {};
  for (const [name, lo, hi] of DEPTH_BUCKETS) depthHist[name] = rs.filter((r) => r.depth >= lo && r.depth <= hi).length / n;
  const causes = new Map<string, number>();
  for (const r of rs) if (!r.won) causes.set(r.cause, (causes.get(r.cause) || 0) + 1);
  return {
    label,
    runs: rs.length,
    clearRate: rs.filter((r) => r.won).length / n,
    avgDepth: mean(rs.map((r) => r.depth)),
    medianDepth: median(rs.map((r) => r.depth)),
    avgTurns: mean(rs.map((r) => r.turns)),
    avgLv: mean(rs.map((r) => r.lv)),
    oilOutRate: rs.filter((r) => r.oilOut).length / n,
    potionRate: rs.filter((r) => r.usedPotion).length / n,
    promoteRate: rs.filter((r) => r.promoted).length / n,
    timeoutRate: rs.filter((r) => r.cause === "時間切れ").length / n,
    avgDarkTurns: mean(rs.map((r) => r.darkTurns)),
    maxEnemies: Math.max(0, ...rs.map((r) => r.maxEnemies)),
    depthHist,
    causes: [...causes.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v / n] as [string, number]),
  };
}

const pct = (x: number) => `${(x * 100).toFixed(0)}%`;

/** 集計を Markdown の表にする */
export function formatTable(title: string, sums: Summary[]): string {
  const lines = [
    `### ${title}`,
    "",
    "| 条件 | 回数 | 踏破率 | 平均到達階 | 中央値 | 平均ターン | 平均Lv | 灯油切れ | 闇の平均ターン | 回復薬使用 | 転職 | 時間切れ | 敵の最大数 |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...sums.map((s) => `| ${s.label} | ${s.runs} | ${pct(s.clearRate)} | ${s.avgDepth.toFixed(1)} | ${s.medianDepth} | ${s.avgTurns.toFixed(0)} | ${s.avgLv.toFixed(1)} | ${pct(s.oilOutRate)} | ${s.avgDarkTurns.toFixed(0)} | ${pct(s.potionRate)} | ${pct(s.promoteRate)} | ${pct(s.timeoutRate)} | ${s.maxEnemies} |`),
    "",
    `到達階の分布`,
    "",
    `| 条件 | ${DEPTH_BUCKETS.map((b) => b[0]).join(" | ")} |`,
    `| --- | ${DEPTH_BUCKETS.map(() => "---:").join(" | ")} |`,
    ...sums.map((s) => `| ${s.label} | ${DEPTH_BUCKETS.map((b) => pct(s.depthHist[b[0]])).join(" | ")} |`),
    "",
    `倒された原因（上位 5、全体に対する割合。「闇」は灯油切れのダメージ）`,
    "",
    "| 条件 | 原因 |",
    "| --- | --- |",
    ...sums.map((s) => `| ${s.label} | ${s.causes.slice(0, 5).map(([k, v]) => `${k} ${pct(v)}`).join("、") || "-"} |`),
    "",
  ];
  return lines.join("\n");
}

/** 機能の表示名（ゲームの USES） */
export function useLabels(): Array<[string, string]> {
  return loadGame().run("USES");
}

/** 機能ごとに、使った冒険と使わなかった冒険の踏破率を比べる表（差が大きい順） */
export function formatUsage(title: string, rs: RunResult[], labels: Array<[string, string]>): string {
  const rate = (xs: RunResult[]) => (xs.length ? xs.filter((r) => r.won).length / xs.length : null);
  const show = (x: number | null) => (x === null ? "-" : pct(x));
  const rows = labels.map(([k, label]) => {
    const used = rs.filter((r) => r.used[k]), not = rs.filter((r) => !r.used[k]);
    const a = rate(used), b = rate(not);
    const diff = a === null || b === null ? null : Math.round((a - b) * 100);
    return { label, used: used.length, avg: mean(used.map((r) => r.used[k])), a, b, diff };
  }).sort((x, y) => (y.diff ?? -1e9) - (x.diff ?? -1e9));
  return [
    `### ${title}`,
    "",
    "ボットは決まったルールで機能を使うので、人の遊び方とは違う。差は「使ったから勝てた」とは限らない（長く生きた冒険ほど多くの機能を使う）。",
    "",
    "| 機能 | 使った冒険 | 1回の冒険での平均回数 | 踏破率（使った） | 踏破率（使わなかった） | 差 |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
    ...rows.map((r) => `| ${r.label} | ${pct(r.used / (rs.length || 1))} | ${r.avg.toFixed(1)} | ${show(r.a)} | ${show(r.b)} | ${r.diff === null ? "-" : r.diff > 0 ? `+${r.diff}` : r.diff} |`),
    "",
  ].join("\n");
}
