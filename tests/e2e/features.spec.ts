import { expect, test } from "@playwright/test";
import { clearAround, collectErrors, expectNoHorizontalOverflow, game, openTitle, openTitleMore, overlayButton, startAdventure, swipe } from "./support.ts";

test("同じ種類の装備を見つけて合成すると、印を受け継いで半分の力が付く", async ({ page }) => {
  const errors = collectErrors(page);
  await startAdventure(page);
  await clearAround(page);
  await game(page, `(() => {
    setEquip('weapon', 'sword2');
    S.items = [{ kind: 'equip', eq: 'spear', plus: 0, cursed: false, known: false, x: S.p.x + 1, y: S.p.y }];
    updateHud();
  })()`);
  await swipe(page, 80, 0);
  await expect(page.locator("#ovTitle")).toHaveText("装備品");
  await expect(page.locator("#ovBody")).toContainText("印🔱（灯り+0.5マス）");
  await overlayButton(page, "🔗 合成する").tap();
  await expect(page.locator("#overlay")).not.toHaveClass(/show/);
  expect(await game(page, "[S.p.eq.weapon, S.p.eqm.weapon.seals]")).toEqual(["sword2", ["spear"]]);
  expect(await game(page, "eqStat('light')")).toBe(0.5);
  // メニューの装備欄に印が出る
  await page.locator("#menuBtn").tap();
  await expect(page.locator("#ovBody")).toContainText("鋼の剣［🔱］");
  expect(errors).toEqual([]);
});

test("難易度と縛りを選ぶと保存され、その条件で冒険が始まる", async ({ page }) => {
  const errors = collectErrors(page);
  await openTitle(page);
  await overlayButton(page, "冒険に出る").tap();
  await expect(page.locator("#ovBody")).toContainText("難易度：🕯️ふつう");
  await overlayButton(page, "難易度・縛りを変える").tap();
  await expect(page.locator("#ovTitle")).toHaveText("難易度・縛り");
  await expectNoHorizontalOverflow(page);
  await overlayButton(page, "むずかしい").tap();
  await overlayButton(page, "縛り：灯油半分").tap();
  await expect(page.locator("#ovBody")).toContainText("欠片×1.95");
  await expect(overlayButton(page, "縛り：灯油半分")).toContainText("☑");
  const done = overlayButton(page, "決定してもどる");
  await done.scrollIntoViewIfNeeded();
  await done.tap();
  await expect(page.locator("#ovBody")).toContainText("難易度：🔥むずかしい・🛢️灯油半分");
  // 再読み込みしても選んだものが残る
  await page.reload();
  await overlayButton(page, "冒険に出る").tap();
  await expect(page.locator("#ovBody")).toContainText("🔥むずかしい");
  await overlayButton(page, "剣士で始める").tap();
  expect(await game(page, "[S.diff, S.chal.halfOil, S.p.oil]")).toEqual(["hard", true, 55]);
  await page.locator("#menuBtn").tap();
  await expect(page.locator("#ovBody")).toContainText("🔥むずかしい・🛢️灯油半分");
  expect(errors).toEqual([]);
});

test("統計画面に冒険の結果が職業ごとに出る", async ({ page }) => {
  await startAdventure(page, "盗賊");
  await game(page, "S.depth = 4; hurtPlayer(999, 'スライム'); afterTurn()");
  await expect(page.locator("#ovTitle")).toHaveText("ゲームオーバー");
  await overlayButton(page, "タイトルへ").tap();
  await openTitleMore(page);
  await overlayButton(page, "📊 統計").tap();
  await expect(page.locator("#ovTitle")).toHaveText("統計");
  const body = page.locator("#ovBody");
  await expect(body).toContainText("冒険を終えた回数1回");
  await expect(body).toContainText("最深到達B4F");
  await expect(body.locator("tr", { hasText: "盗賊" })).toContainText("B4F");
  await expect(body.locator("tr", { hasText: "スライム" })).toContainText("1回");
  await expectNoHorizontalOverflow(page);
});

test("使った機能が記録され、統計画面で使った冒険と使わなかった冒険の踏破率を比べ、記録をコピーできる", async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await startAdventure(page);
  await clearAround(page);
  await page.locator("#waitBtn").tap();
  await game(page, "S.p.hp = S.p.maxHp - 5; S.p.potions = 1; updateHud()");
  await page.locator("#potionBtn").tap();
  expect(await game(page, "[S.used.wait, S.used.potion]")).toEqual([1, 1]);
  await game(page, "hurtPlayer(999, 'スライム'); afterTurn()");
  await expect(page.locator("#ovTitle")).toHaveText("ゲームオーバー");
  await overlayButton(page, "タイトルへ").tap();
  await openTitleMore(page);
  await overlayButton(page, "📊 統計").tap();
  const body = page.locator("#ovBody");
  const sec = body.locator("details", { has: page.locator("summary", { hasText: "使うと勝てる機能・負ける機能を見る" }) }).first();
  await expect(sec.locator("table").first()).toBeHidden();
  await sec.locator("summary").first().tap();
  await expect(sec.locator("tr", { hasText: "⏳ その場で待つ" })).toContainText("0%/-");
  await expect(sec).toContainText("まだ分からない");
  await expect(sec).toContainText("🔗 合成");
  await sec.locator("summary", { hasText: "技ごと" }).tap();
  await expect(sec.locator("tr", { hasText: "薙ぎ払い" }).first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: `test-results/screenshots/${testInfo.project.name}/stats-usage.png`, fullPage: true });
  await overlayButton(page, "📋 機能の記録をコピー").tap();
  await expect(page.locator("#ovTitle")).toHaveText("機能の記録");
  const data = JSON.parse(await page.locator("#useData").inputValue());
  expect(data.use.wait).toEqual({ runs: 1, wins: 0, n: 1 });
  await expectNoHorizontalOverflow(page);
  await overlayButton(page, "統計にもどる").tap();
  await expect(page.locator("#ovTitle")).toHaveText("統計");
  expect(errors).toEqual([]);
});

test("ゲーム中のメニューは技の一覧と中断ボタンが折りたたまれていて、開ける", async ({ page }) => {
  await startAdventure(page);
  await page.locator("#menuBtn").tap();
  const skills = page.locator("#ovBody details", { has: page.locator("summary", { hasText: "覚えた技" }) });
  await expect(skills.locator("p").first()).toBeHidden();
  await skills.locator("summary").tap();
  await expect(skills.locator("p").first()).toBeVisible();
  await expect(overlayButton(page, "あきらめて")).toHaveCount(0);
  await overlayButton(page, "▼ 中断・あきらめる").tap();
  await expect(overlayButton(page, "あきらめてタイトルへ")).toBeVisible();
  await overlayButton(page, "▲ 中断・あきらめるをたたむ").tap();
  await expect(overlayButton(page, "あきらめて")).toHaveCount(0);
});
