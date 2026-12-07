import { expect, type Page } from "@playwright/test";

/** ページのエラー（例外・console.error）を集める */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

/** 保存データのない状態でタイトル画面を開く */
export async function openTitle(page: Page): Promise<void> {
  await page.goto("/dungeon/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator("#ovTitle")).toHaveText("灯火の迷宮");
}

/** オーバーレイのボタン */
export function overlayButton(page: Page, name: string | RegExp) {
  return page.locator("#ovButtons button", { hasText: name });
}

/** タイトルの折りたたまれた項目（図鑑・統計・設定・ルール）を開く */
export async function openTitleMore(page: Page): Promise<void> {
  await overlayButton(page, "▼ 図鑑・統計・設定・ルール").tap();
  await expect(overlayButton(page, "▲ 図鑑・統計・設定・ルールをたたむ")).toBeVisible();
}

/** タイトルから職業を選んで冒険を始める */
export async function startAdventure(page: Page, className = "剣士"): Promise<void> {
  await openTitle(page);
  await overlayButton(page, "冒険に出る").click();
  await overlayButton(page, `${className}で始める`).click();
  await expect(page.locator("#overlay")).not.toHaveClass(/show/);
  await expect(page.locator("#floor")).toHaveText(/^B1F/);
}

/** ゲーム内の状態を読む・書き換える（game.js のグローバル変数を使う） */
export function game<T>(page: Page, src: string): Promise<T> {
  return page.evaluate((code) => (0, eval)(code), src) as Promise<T>;
}

/** 敵や罠を消し、プレイヤーのまわり（上下左右2マス）を床にして、落ち着いて操作できる状態にする */
export async function clearAround(page: Page): Promise<void> {
  await game(page, `(() => {
    S.enemies = []; S.traps = []; S.items = []; S.npcs = []; S.pet = null;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) S.map[idx(S.p.x + dx, S.p.y + dy)] = FLOOR;
    computeFov(); updateHud();
  })()`);
}

/** 画面（canvas）上でスワイプする。dx, dy は CSS ピクセル */
export async function swipe(page: Page, dx: number, dy: number): Promise<void> {
  const box = await page.locator("#view").boundingBox();
  if (!box) throw new Error("canvas が見つからない");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const point = (px: number, py: number) => [{ x: px, y: py, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(x, y) });
  for (let i = 1; i <= 4; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(x + (dx * i) / 4, y + (dy * i) / 4) });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

/** 横方向にはみ出していないか（スマホで横スクロールが出ないか） */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
