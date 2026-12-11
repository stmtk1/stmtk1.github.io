import { expect, test } from "@playwright/test";
import { clearAround, game, openTitle, overlayButton, startAdventure } from "./support.ts";

const CLASSES = ["剣士", "盗賊", "魔術師", "狩人", "僧侶"];

test("職業選択に5つの職業が並び、どれも押せる位置にある", async ({ page }) => {
  await openTitle(page);
  await overlayButton(page, "冒険に出る").tap();
  await expect(page.locator("#ovTitle")).toHaveText("職業を選ぶ");
  for (const name of CLASSES) {
    const btn = overlayButton(page, `${name}で始める`);
    await btn.scrollIntoViewIfNeeded();
    await expect(btn).toBeInViewport();
  }
  await expect(overlayButton(page, "剣聖")).toHaveCount(0);
});

for (const [name, skill, sig] of [["狩人", "狙撃", "影縫い"], ["僧侶", "祈り", "清めの光"]]) {
  test(`${name}で始めると初期技「${skill}」と固有技「${sig}」のボタンが出る`, async ({ page }) => {
    await startAdventure(page, name);
    await expect(page.locator("#skills button")).toHaveCount(2);
    await expect(page.locator("#skills button").nth(0)).toContainText(skill);
    await expect(page.locator("#skills button").nth(1)).toContainText(sig);
  });
}

test("狩人は🏹ボタンで矢を射て敵を攻撃でき、矢が1本ずつ減り、なくなると投げ星になる", async ({ page }) => {
  await startAdventure(page, "狩人");
  await clearAround(page);
  await expect(page.locator("#fireBtn")).toHaveText("🏹 20");
  await game(page, "S.enemies.push(Object.assign(makeMonster('golem', S.p.x + 2, S.p.y, 1), { awake: true, hp: 99 })); computeFov()");
  await page.locator("#fireBtn").tap();
  expect(await game<number>(page, "S.enemies[0].hp")).toBeLessThan(99);
  await expect(page.locator("#fireBtn")).toHaveText("🏹 19");
  await game(page, "S.p.arrows = 0; updateHud()");
  await expect(page.locator("#fireBtn")).toHaveText("🎯 6");
  await game(page, "S.p.stars = 0; updateHud()");
  await expect(page.locator("#fireBtn")).toBeDisabled();
});

test("Lv6で技を選ぶと転職の案内が出て、転職すると表示と技が変わる", async ({ page }) => {
  await startAdventure(page, "剣士");
  await clearAround(page);
  await game(page, "S.p.lv = 5; S.p.xp = S.p.next - 1; gainXp(1); afterTurn()");
  await expect(page.locator("#ovTitle")).toHaveText("レベル6！");
  await page.locator("#ovButtons button").first().tap();
  await expect(page.locator("#ovTitle")).toHaveText("転職");
  await expect(page.locator("#ovBody")).toContainText("剣士 → 🗡️ 剣聖");
  await overlayButton(page, "剣聖に転職する").tap();
  await expect(page.locator("#overlay")).not.toHaveClass(/show/);
  await expect(page.locator("#lv")).toHaveText(/^🗡️Lv6/);
  await expect(page.locator("#skills button", { hasText: "一閃" })).toHaveCount(1);
  await expect(page.locator("#log")).toContainText("剣聖に転職した");
});

test("「あとで」を選んでもメニューから転職できる", async ({ page }) => {
  await startAdventure(page, "僧侶");
  await game(page, "S.p.lv = 6; S.picks = 0; showPromote()");
  await overlayButton(page, "あとで").tap();
  await page.locator("#menuBtn").tap();
  await overlayButton(page, "聖者に転職する").tap();
  await overlayButton(page, "聖者に転職する").tap();
  expect(await game<string>(page, "cls().name")).toBe("聖者");
});

test("技ボタンを押すと技が出て、待ち時間が表示される", async ({ page }) => {
  await startAdventure(page, "剣士");
  await clearAround(page);
  await game(page, "S.enemies.push(Object.assign(makeMonster('golem', S.p.x + 1, S.p.y, 1), { awake: true, hp: 99 })); updateHud()");
  const btn = page.locator("#skills button").first();
  await btn.tap();
  await expect(btn).toBeDisabled();
  await expect(btn).toContainText(/\d/);
  expect(await game<number>(page, "S.enemies[0].hp")).toBeLessThan(99);
});

test("技を使うとMPが減り、MPが足りないと技ボタンが押せない", async ({ page }) => {
  await startAdventure(page, "剣士");
  await clearAround(page);
  await expect(page.locator("#mpText")).toHaveText("10/10");
  const btn = page.locator("#skills button").first();
  await expect(btn.locator("i.mp")).toHaveText("MP3");
  await game(page, "S.enemies.push(Object.assign(makeMonster('golem', S.p.x + 1, S.p.y, 1), { awake: true, hp: 99 })); updateHud()");
  await btn.tap();
  await expect(page.locator("#mpText")).toHaveText("7/10");
  await game(page, "S.p.cd = {}; S.p.mp = 2; updateHud()");
  await expect(btn).toBeDisabled();
  await expect(btn).toContainText("薙ぎ払い");
  await game(page, "S.p.mp = 3; updateHud()");
  await expect(btn).toBeEnabled();
});
