import { expect, test } from "@playwright/test";
import { collectErrors, expectNoHorizontalOverflow, game, openTitle, overlayButton } from "./support.ts";

test("強化画面は全項目がスクロールで押せ、新しい強化（爆弾・路銀）が次の冒険に効く", async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await openTitle(page);
  await game(page, "META.shards = 100; saveMeta(); showUpgrades()");
  await expect(page.locator("#ovBody")).toContainText("強化 0/");
  await expectNoHorizontalOverflow(page);
  const buttons = page.locator("#ovButtons button");
  const count = await buttons.count();
  expect(count).toBe(13);
  for (let i = 0; i < count; i++) {
    const b = buttons.nth(i);
    await b.scrollIntoViewIfNeeded();
    const box = await b.boundingBox();
    expect(box && box.height).toBeGreaterThanOrEqual(36);
  }
  await page.screenshot({ path: `test-results/screenshots/${testInfo.project.name}/upgrades.png` });
  const bomb = overlayButton(page, "爆弾");
  await bomb.scrollIntoViewIfNeeded();
  await bomb.tap();
  await expect(page.locator("#ovBody")).toContainText("85");
  const gold = overlayButton(page, "路銀");
  await gold.scrollIntoViewIfNeeded();
  await gold.tap();
  await expect(page.locator("#ovBody")).toContainText("75");
  await expect(overlayButton(page, "守りの護符")).toBeDisabled();
  const back = overlayButton(page, "もどる");
  await back.scrollIntoViewIfNeeded();
  await back.tap();
  await overlayButton(page, "冒険に出る").tap();
  await overlayButton(page, "剣士で始める").tap();
  await expect(page.locator("#bombN")).toHaveText("1");
  await expect(page.locator("#gold")).toContainText("15");
  expect(errors).toEqual([]);
});
