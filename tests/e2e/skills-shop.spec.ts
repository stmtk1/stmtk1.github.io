import { expect, test } from "@playwright/test";
import { clearAround, collectErrors, expectNoHorizontalOverflow, game, overlayButton, startAdventure, swipe } from "./support.ts";

test("商人の「売る」で回復薬と持ち物袋の巻物を売ると、金貨が増える", async ({ page }) => {
  const errors = collectErrors(page);
  await startAdventure(page);
  await clearAround(page);
  await game(page, "S.npcs = [{ kind: 'merchant', x: S.p.x + 1, y: S.p.y, stock: makeStock(3) }]; S.p.gold = 0; S.p.potions = 2; S.p.bag = [{ kind: 'mscroll', t: 'teleport' }]; updateHud()");
  await swipe(page, 80, 0);
  await expect(page.locator("#ovTitle")).toHaveText("旅の商人");
  await overlayButton(page, "💰 売る").tap();
  await expect(page.locator("#ovTitle")).toHaveText("商人に売る");
  await overlayButton(page, "🧪 回復薬").tap();
  await expect(page.locator("#ovBody")).toContainText("15G");
  await overlayButton(page, "巻物").tap();
  await expect(page.locator("#ovBody")).toContainText("25G");
  await expect(overlayButton(page, "📃")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await overlayButton(page, "もどる").tap();
  await expect(page.locator("#ovTitle")).toHaveText("旅の商人");
  await overlayButton(page, "店を出る").tap();
  await expect(page.locator("#potionN")).toHaveText("1");
  await expect(page.locator("#gold")).toContainText("💰25");
  expect(errors).toEqual([]);
});

test("🗿修行の石碑にぶつかると3つの技が出て、剣士の固有技「雄叫び」を選ぶとボタンが出て使える", async ({ page }) => {
  const errors = collectErrors(page);
  await startAdventure(page);
  await clearAround(page);
  await expect(page.locator("#skills button")).toHaveCount(0);
  await game(page, "S.npcs = [{ kind: 'stone', x: S.p.x + 1, y: S.p.y, offer: ['warcry', 'crit', 'flash'] }]; updateHud()");
  await swipe(page, 80, 0);
  await expect(page.locator("#ovTitle")).toHaveText("🗿 修行の石碑");
  await expect(page.locator("#ovButtons button")).toHaveCount(4);
  await expectNoHorizontalOverflow(page);
  await overlayButton(page, "立ち去る").tap();
  await expect(page.locator("#overlay")).not.toHaveClass(/show/);
  await swipe(page, 80, 0);
  await overlayButton(page, "雄叫び").tap();
  await expect(page.locator("#overlay")).not.toHaveClass(/show/);
  expect(await game<number>(page, "S.npcs.length")).toBe(0);
  const btn = page.locator("#skills button", { hasText: "雄叫び" });
  await expect(btn).toBeVisible();
  await btn.tap();
  await expect(page.locator("#log")).toContainText("雄叫び！");
  expect(await game<number>(page, "S.p.rage")).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("📕秘伝書を拾うと秘伝の技を覚え、技が増えても技ボタンは画面からはみ出さない", async ({ page }) => {
  const errors = collectErrors(page);
  await startAdventure(page, "魔術師");
  await clearAround(page);
  await game(page, "S.items = [{ kind: 'book', x: S.p.x + 1, y: S.p.y }]; S.p.skills.push('fireball', 'frost', 'flash', 'quake', 'heal', 'beacon', 'meteor'); updateHud()");
  await swipe(page, 80, 0);
  await expect(page.locator("#log")).toContainText("秘伝書");
  const learned = await game<string[]>(page, "S.p.skills.filter(k => SKILLS[k].book)");
  expect(learned.length).toBe(1);
  await expectNoHorizontalOverflow(page);
  const buttons = page.locator("#skills button");
  const n = await buttons.count();
  expect(n).toBeGreaterThanOrEqual(7);
  const vw = page.viewportSize()!.width;
  for (let i = 0; i < n; i++) {
    const b = (await buttons.nth(i).boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(vw);
    expect(b.height).toBeGreaterThanOrEqual(36);
  }
  expect(errors).toEqual([]);
});
