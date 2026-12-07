import { expect, test } from "@playwright/test";
import { collectErrors, expectNoHorizontalOverflow, game, openTitle, openTitleMore, overlayButton, startAdventure } from "./support.ts";

test("タイトルの各画面（強化・図鑑・設定・遊び方）を開いて戻れる", async ({ page }) => {
  const errors = collectErrors(page);
  await openTitle(page);
  await expect(overlayButton(page, "⚙️ 設定")).toHaveCount(0);
  await openTitleMore(page);
  for (const [label, title] of [["強化", "強化"], ["図鑑・実績", "図鑑・実績"], ["📊 統計", "統計"], ["⚙️ 設定", "設定"], ["遊び方・ルール解説", "遊び方・ルール解説"]]) {
    await overlayButton(page, label).tap();
    await expect(page.locator("#ovTitle")).toHaveText(title);
    await expectNoHorizontalOverflow(page);
    const back = overlayButton(page, "もどる");
    await back.scrollIntoViewIfNeeded();
    await back.tap();
    await expect(page.locator("#ovTitle")).toHaveText("灯火の迷宮");
  }
  expect(errors).toEqual([]);
});

test("永続強化を買うと欠片が減り、次の冒険のHPが増える", async ({ page }) => {
  await openTitle(page);
  await game(page, "META.shards = 50; saveMeta(); showUpgrades()");
  await overlayButton(page, "体力").tap();
  await expect(page.locator("#ovBody")).toContainText("42");
  await overlayButton(page, "もどる").tap();
  await overlayButton(page, "冒険に出る").tap();
  await overlayButton(page, "剣士で始める").tap();
  await expect(page.locator("#hpText")).toHaveText("29/29");
});

test("設定で効果音をオフにすると、再読み込みしても保たれる", async ({ page }) => {
  await openTitle(page);
  await openTitleMore(page);
  await overlayButton(page, "⚙️ 設定").tap();
  await overlayButton(page, "効果音をオフにする").tap();
  await expect(page.locator("#ovBody")).toContainText("効果音：オフ");
  await page.reload();
  await openTitleMore(page);
  await overlayButton(page, "⚙️ 設定").tap();
  await expect(page.locator("#ovBody")).toContainText("効果音：オフ");
});

test("今日の迷宮を始めると📅が表示される", async ({ page }) => {
  await openTitle(page);
  await overlayButton(page, "今日の迷宮").tap();
  await expect(page.locator("#ovTitle")).toHaveText("今日の迷宮");
  await overlayButton(page, "盗賊で始める").tap();
  await expect(page.locator("#floor")).toContainText("📅");
});

test("倒れるとゲームオーバー画面になり、もう一度遊べる", async ({ page }) => {
  await startAdventure(page, "魔術師");
  await game(page, "hurtPlayer(999, '試練'); afterTurn()");
  await expect(page.locator("#ovTitle")).toHaveText("ゲームオーバー");
  await expect(page.locator("#ovBody")).toContainText("試練に倒れた");
  await overlayButton(page, "同じ職業でもう一度").tap();
  await expect(page.locator("#floor")).toHaveText(/^B1F/);
  await expect(page.locator("#lv")).toHaveText(/^🔮/);
});

test("階段を降りると次の階へ進む", async ({ page }) => {
  await startAdventure(page);
  await game(page, "S.enemies = []; S.traps = []; S.npcs = []; S.map[idx(S.p.x + 1, S.p.y)] = STAIRS; computeFov()");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#floor")).toHaveText(/^B2F/);
});

test("ルール解説に職業・上位ジョブ・ジョブ専用の技が載っている", async ({ page }) => {
  await openTitle(page);
  await openTitleMore(page);
  await overlayButton(page, "遊び方・ルール解説").tap();
  const body = page.locator("#ovBody");
  for (const text of ["上位ジョブ（転職）", "ジョブ専用の技", "狩人", "僧侶", "剣聖", "聖者", "狙撃", "復活の加護"]) {
    await expect(body).toContainText(text);
  }
});
