import { defineConfig, devices } from "@playwright/test";

const isCI = Boolean(process.env.CI);
const port = Number(process.env.PLAYWRIGHT_PORT ?? 4173);
const baseURL = `http://127.0.0.1:${port}`;

// 灯火の迷宮はスマホで遊ぶ前提なので、代表的なスマホの画面サイズで確認する
const viewports = [
  { name: "mobile-375x667", width: 375, height: 667 },
  { name: "mobile-390x844", width: 390, height: 844 },
  { name: "mobile-430x932", width: 430, height: 932 },
];

// 手元のブラウザを使いたいとき（playwright install をしない環境など）は
// PLAYWRIGHT_CHROMIUM_PATH に Chromium の実行ファイルを指定する
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: "list",
  outputDir: "./test-results",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // service worker のキャッシュでテストが古いファイルを見ないようにする
    serviceWorkers: "block",
    locale: "ja-JP",
  },
  projects: viewports.map((viewport) => ({
    name: viewport.name,
    use: {
      ...devices["Desktop Chrome"],
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      ...(executablePath ? { launchOptions: { executablePath } } : {}),
    },
  })),
  webServer: {
    command: `pnpm exec serve . --listen tcp://127.0.0.1:${port} --no-clipboard`,
    url: `${baseURL}/dungeon/`,
    reuseExistingServer: !isCI,
    timeout: 60_000,
  },
});
