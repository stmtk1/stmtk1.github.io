// 商人の依頼・新しいイベント（囚われた冒険者・謎解きの扉・呪われた宝物庫）・精鋭・階のテーマの画面操作
import { expect, test } from "@playwright/test";
import { clearAround, collectErrors, expectNoHorizontalOverflow, game, overlayButton, startAdventure, swipe } from "./support.ts";

test("商人の依頼を選んで受けると、階数の横に📜が出てメニューに進み具合が載る", async ({ page }) => {
  const errors = collectErrors(page);
  await startAdventure(page);
  await clearAround(page);
  await game(page, `(() => {
    S.npcs = [{ kind: 'merchant', x: S.p.x + 1, y: S.p.y, stock: makeStock(3),
      quests: [{ type: 'hunt', kind: 'rat', need: 3, have: 0, until: 5, gold: 55, item: 'bomb' }, { type: 'reach', need: 50, have: 0, until: 5, gold: 55, item: 'oil' }] }];
    updateHud();
  })()`);
  await swipe(page, 80, 0);
  await expect(page.locator("#ovTitle")).toHaveText("旅の商人");
  const qb = overlayButton(page, "📜 依頼を受ける");
  await qb.scrollIntoViewIfNeeded();
  await qb.tap();
  await expect(page.locator("#ovTitle")).toHaveText("📜 商人の依頼");
  await expect(page.locator("#ovBody")).toContainText("苔ネズミを3体倒す");
  await expect(page.locator("#ovBody")).toContainText("55G＋💣 爆弾");
  await expectNoHorizontalOverflow(page);
  await overlayButton(page, "受ける：⚔️").tap();
  await expect(page.locator("#ovTitle")).toHaveText("旅の商人");
  const done = overlayButton(page, "📜 依頼（いまの依頼を終えてから）");
  await done.scrollIntoViewIfNeeded();
  await expect(done).toBeDisabled();
  const out = overlayButton(page, "店を出る");
  await out.scrollIntoViewIfNeeded();
  await out.tap();
  await expect(page.locator("#floor")).toContainText("📜");
  // 苔ネズミを1体倒すと進む
  await game(page, "S.npcs = []; S.enemies.push(Object.assign(makeMonster('rat', S.p.x + 1, S.p.y, 1), { hp: 1, def: 0, awake: true })); rnd = () => 0.99");
  await swipe(page, 80, 0);
  await page.locator("#menuBtn").tap();
  await expect(page.locator("#ovBody")).toContainText("苔ネズミを3体倒す（1/3）");
  expect(errors).toEqual([]);
});

test("謎解きの扉に正しく答えると扉が開き、装備品が出る", async ({ page }) => {
  const errors = collectErrors(page);
  await startAdventure(page);
  await clearAround(page);
  await game(page, "S.npcs = [{ kind: 'riddle', x: S.p.x + 1, y: S.p.y, q: 3 }]; updateHud()");
  await swipe(page, 80, 0);
  await expect(page.locator("#ovTitle")).toContainText("謎解きの扉");
  await expect(page.locator("#ovBody")).toContainText("割らないと使えないものは？");
  await expectNoHorizontalOverflow(page);
  await overlayButton(page, /^卵$/).tap();
  await expect(page.locator("#overlay")).not.toHaveClass(/show/);
  expect(await game(page, "[S.npcs.length, S.items.some(i => i.kind === 'equip')]")).toEqual([0, true]);
  expect(errors).toEqual([]);
});

test("囚われた冒険者と呪われた宝物庫は選んで使い、立ち去れば残る", async ({ page }) => {
  const errors = collectErrors(page);
  await startAdventure(page);
  await clearAround(page);
  await game(page, "S.npcs = [{ kind: 'captive', x: S.p.x + 1, y: S.p.y }, { kind: 'vault', x: S.p.x - 1, y: S.p.y }]; S.p.potions = 0; updateHud()");
  await swipe(page, 80, 0);
  await expect(page.locator("#ovTitle")).toContainText("囚われた冒険者");
  await overlayButton(page, "立ち去る").tap();
  expect(await game(page, "S.npcs.length")).toBe(2);
  await swipe(page, 80, 0);
  await game(page, "(() => { const v = [0.9, 0]; let i = 0; rnd = () => v[Math.min(i++, 1)]; })()"); // 本物の冒険者で、お礼は回復薬
  await overlayButton(page, "縄をほどく").tap();
  expect(await game(page, "[S.npcs.length, S.p.potions]")).toEqual([1, 2]);
  await swipe(page, -80, 0);
  await expect(page.locator("#ovTitle")).toContainText("呪われた宝物庫");
  await overlayButton(page, "封印を解く").tap();
  expect(await game(page, "[S.npcs.length, S.items.filter(i => i.kind === 'equip').length]")).toEqual([0, 2]);
  expect(errors).toEqual([]);
});

test("精鋭・氷の階・毒沼の階が画面に出ても崩れない", async ({ page }) => {
  const errors = collectErrors(page);
  await startAdventure(page);
  await clearAround(page);
  await game(page, `(() => {
    S.rule = 'swamp'; S.swamp = [idx(S.p.x, S.p.y + 1)];
    S.enemies.push(makeElite(makeMonster('skel', S.p.x + 2, S.p.y, 3)));
    computeFov(); updateHud();
  })()`);
  await expect(page.locator("#floor")).toContainText("🟢");
  await swipe(page, 0, 80);
  expect(await game(page, "S.p.poison > 0")).toBe(true);
  await game(page, "S.rule = 'ice'; updateHud()");
  await expect(page.locator("#floor")).toContainText("❄️");
  await page.waitForTimeout(100);
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});
