import { defineConfig } from "@playwright/test";

// 多个会话同时跑浏览器测试时，各自用 PLAYWRIGHT_PORT 指定端口，避免抢占 4175。
const port = Number(process.env.PLAYWRIGHT_PORT ?? 4175);
const origin = `http://127.0.0.1:${port}`;
// 用例各自用 page.route 提供资料，不共享服务端状态，所以按用例并行。PLAYWRIGHT_WORKERS 可覆盖进程数。
// 本机默认取四分之一逻辑核（32 核时 8 个）：每个进程带一个浏览器，取一半（16 个）时前一分钟 CPU 一直在 90%～100%，
// 机器上另有负载就会有用例在 page.goto 或资料读取上超时；8 个进程跑完反而更快，再加 12 个忙线程也全过。
const workers = process.env.PLAYWRIGHT_WORKERS ?? (process.env.CI ? "2" : "25%");

// 预览服务把空闲连接的保持时间从 Node 默认的 5 秒放长到 10 分钟。page.route 里的 route.fetch 复用保持中的连接，
// 并行时用例之间常空闲 5 秒左右，正好撞上服务端关连接，route.fetch 就报 read ECONNRESET。
// 这段在 sh 和 cmd 的双引号里都原样传给 node，所以不用双引号和美元符。
const previewServer = [
  "import('vite').then(async (vite) => {",
  `const server = await vite.preview({ preview: { host: '127.0.0.1', port: ${port}, strictPort: true } });`,
  "server.httpServer.keepAliveTimeout = 600000;",
  "server.printUrls();",
  "})",
].join(" ");

export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: true,
  workers: /^\d+$/.test(workers) ? Number(workers) : workers,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: origin,
    browserName: "chromium",
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: `node -e "${previewServer}"`,
    url: origin,
    reuseExistingServer: false,
  },
});
