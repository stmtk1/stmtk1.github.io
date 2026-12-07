import { expect, test } from "@playwright/test";
import {
  clearAround,
  collectErrors,
  expectNoHorizontalOverflow,
  game,
  openTitle,
  overlayButton,
  startAdventure,
  swipe,
} from "./support.ts";

type Pos = { x: number; y: number };
const playerPos = (page: Parameters<typeof game>[0]) => game<Pos>(page, "({ x: S.p.x, y: S.p.y })");

test("トップページから灯火の迷宮へ移動し、タイトル画面がエラーなく表示される", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await expect(page).toHaveURL(/\/dungeon\/$/);
  await expect(page).toHaveTitle("灯火の迷宮");
  await expect(page.locator("#ovTitle")).toHaveText("灯火の迷宮");
  await expect(overlayButton(page, "冒険に出る")).toBeVisible();
  await expect(overlayButton(page, "今日の迷宮")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("職業を選んで冒険を始めると、HUD・迷宮・操作ボタンが画面内に収まる", async ({ page }) => {
  const errors = collectErrors(page);
  await startAdventure(page, "盗賊");
  await expect(page.locator("#lv")).toContainText("Lv1");
  await expect(page.locator("#view")).toBeVisible();

  const viewport = page.viewportSize()!;
  for (const id of ["#menuBtn", "#potionBtn", "#oilBtn", "#bombBtn", "#fireBtn", "#bagBtn", "#waitBtn"]) {
    const box = await page.locator(id).boundingBox();
    expect(box, id).not.toBeNull();
    expect(box!.x, id).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width, id).toBeLessThanOrEqual(viewport.width + 0.5);
    expect(box!.y + box!.height, id).toBeLessThanOrEqual(viewport.height + 0.5);
    // 指で押せる大きさ
    expect(box!.height, id).toBeGreaterThanOrEqual(36);
  }
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("スワイプでその方向へ歩き、タップで1歩進む", async ({ page }) => {
  await startAdventure(page);
  await clearAround(page);

  const start = await playerPos(page);
  await swipe(page, 80, 0);
  const afterSwipe = await playerPos(page);
  expect(afterSwipe.y).toBe(start.y);
  expect(afterSwipe.x).toBeGreaterThan(start.x);

  // 自分より上をタップすると上へ1歩
  await clearAround(page);
  const box = (await page.locator("#view").boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2 - 90);
  const afterTap = await playerPos(page);
  expect(afterTap).toEqual({ x: afterSwipe.x, y: afterSwipe.y - 1 });
  expect(await game<number>(page, "S.turns")).toBeGreaterThanOrEqual(2);
});

test("⏳待つボタンでターンが進む", async ({ page }) => {
  await startAdventure(page);
  await clearAround(page);
  const before = await game<number>(page, "S.turns");
  await page.locator("#waitBtn").tap();
  expect(await game<number>(page, "S.turns")).toBe(before + 1);
});

test("メニューから地図とルール解説を開いて戻れる", async ({ page }) => {
  const errors = collectErrors(page);
  await startAdventure(page);
  await page.locator("#menuBtn").tap();
  await expect(page.locator("#ovTitle")).toHaveText("メニュー");

  await overlayButton(page, "地図を見る").tap();
  await expect(page.locator("#ovTitle")).toHaveText("B1F の地図");
  await expect(page.locator("#mapCv")).toBeVisible();
  await overlayButton(page, "もどる").tap();
  await expect(page.locator("#overlay")).not.toHaveClass(/show/);

  await page.locator("#menuBtn").tap();
  await overlayButton(page, "ルール解説").tap();
  const body = page.locator("#ovBody");
  for (const heading of ["操作", "持ち物袋と未鑑定アイテム", "装備の強化と呪い", "装備の合成", "金貨と商人", "難易度と縛り", "保存"]) {
    await expect(body.locator("summary", { hasText: heading })).toHaveCount(1);
  }
  // 見出しを押すと開き、もう一度押すとたたむ
  const section = body.locator("details", { has: page.locator("summary", { hasText: "装備の合成" }) });
  await expect(section.locator("li").first()).toBeHidden();
  await section.locator("summary").tap();
  await expect(section.locator("li").first()).toBeVisible();
  await section.locator("summary").tap();
  await expect(section.locator("li").first()).toBeHidden();
  // 長い解説はパネルの中でスクロールして最後まで読める
  const lastButton = page.locator("#ovButtons button").last();
  await lastButton.scrollIntoViewIfNeeded();
  await expect(lastButton).toBeInViewport();
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("🎒持ち物袋から謎の薬を飲むと正体がわかる", async ({ page }) => {
  await startAdventure(page);
  await clearAround(page);
  await game(page, "S.p.bag = [{ kind: 'mpotion', t: 'light' }]; S.p.oil = 10; updateHud()");
  await expect(page.locator("#bagN")).toHaveText("1");

  const look = await game<string>(page, "bagName(S.p.bag[0])");
  await page.locator("#bagBtn").tap();
  await expect(page.locator("#ovTitle")).toHaveText("🎒 持ち物袋");
  await overlayButton(page, `${look}（未鑑定）`).tap();
  await overlayButton(page, "飲む").tap();

  await expect(page.locator("#log")).toContainText(`${look}は灯りの薬だった！`);
  await expect(page.locator("#bagBtn")).toBeDisabled();
  expect(await game<number>(page, "S.p.oil")).toBeGreaterThan(80);
});

test("商人にぶつかると店が開き、買い物ができる", async ({ page }) => {
  await startAdventure(page);
  await clearAround(page);
  await game(page, "S.npcs = [{ kind: 'merchant', x: S.p.x + 1, y: S.p.y, stock: makeStock(3) }]; S.p.gold = 100; S.p.potions = 0; updateHud()");

  await swipe(page, 80, 0);
  await expect(page.locator("#ovTitle")).toHaveText("旅の商人");
  await overlayButton(page, "回復薬").tap();
  await expect(page.locator("#ovBody")).toContainText("70G");
  await overlayButton(page, "店を出る").tap();
  await expect(page.locator("#potionN")).toHaveText("1");
  await expect(page.locator("#gold")).toContainText("💰70");
});

test("呪われた装備は持ち替えられない", async ({ page }) => {
  await startAdventure(page);
  await clearAround(page);
  await game(page, `(() => {
    setEquip('armor', 'leather', { plus: -1, cursed: true });
    S.items = [{ kind: 'equip', eq: 'chain', plus: 1, cursed: false, known: false, x: S.p.x + 1, y: S.p.y }];
  })()`);
  await swipe(page, 80, 0);
  await expect(page.locator("#ovTitle")).toHaveText("装備品");
  await expect(page.locator("#ovBody")).toContainText("鎖かたびら？");
  await expect(page.locator("#ovBody")).toContainText("呪われていて外せない");
  await expect(overlayButton(page, "持ち替える")).toBeDisabled();
  await overlayButton(page, "置いていく").tap();
  expect(await game<string>(page, "S.p.eq.armor")).toBe("leather");
});

test("中断してタイトルへ戻り、続きから同じ場所で再開できる", async ({ page }) => {
  await startAdventure(page);
  await clearAround(page);
  await page.locator("#waitBtn").tap();
  const saved = await game<{ x: number; y: number; turns: number }>(page, "({ x: S.p.x, y: S.p.y, turns: S.turns })");

  await page.locator("#menuBtn").tap();
  await expect(overlayButton(page, "中断してタイトルへ")).toHaveCount(0);
  await overlayButton(page, "▼ 中断・あきらめる").tap();
  await overlayButton(page, "中断してタイトルへ").tap();
  await expect(page.locator("#ovTitle")).toHaveText("灯火の迷宮");

  // アプリを閉じて開き直したのと同じ
  await page.reload();
  await overlayButton(page, "続きから").tap();
  await expect(page.locator("#overlay")).not.toHaveClass(/show/);
  expect(await game(page, "({ x: S.p.x, y: S.p.y, turns: S.turns })")).toEqual(saved);
});

test("PWA のマニフェストとアイコンが読み込める", async ({ page, request }) => {
  await page.goto("/dungeon/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await request.get(`/dungeon/${href}`)).json();
  expect(manifest.display).toBe("fullscreen");
  for (const icon of manifest.icons as Array<{ src: string }>) {
    expect((await request.get(`/dungeon/${icon.src}`)).status(), icon.src).toBe(200);
  }
});

test("主要な画面のスクリーンショットを保存する", async ({ page }, testInfo) => {
  const dir = `test-results/screenshots/${testInfo.project.name}`;
  await openTitle(page);
  await page.screenshot({ path: `${dir}/title.png` });
  await startAdventure(page);
  await page.screenshot({ path: `${dir}/field.png` });
  await page.locator("#menuBtn").tap();
  await page.screenshot({ path: `${dir}/menu.png` });
  await overlayButton(page, "続ける").tap();
  await game(page, "S.p.gold = 300; showShop({ kind: 'merchant', stock: makeStock(3) })");
  await page.screenshot({ path: `${dir}/shop.png` });
});
