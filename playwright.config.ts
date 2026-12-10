import { defineConfig } from "@playwright/test";

// 多个会话同时跑浏览器测试时，各自用 PLAYWRIGHT_PORT 指定端口，避免抢占 4175。
const port = Number(process.env.PLAYWRIGHT_PORT ?? 4175);
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: origin,
    browserName: "chromium",
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: origin,
    reuseExistingServer: false,
  },
});
