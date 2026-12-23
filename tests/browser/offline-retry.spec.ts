import { expect, test } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import { ICONS_PREFIX, ICON_FILES, buildIconsFixture } from "../fixtures/icons-v1/package";

// 断网与浏览器缓存的模拟（journal#182）。page.route 一开就关掉了浏览器自己的 HTTP 缓存，所以这里由路由
// 扮演「网络＋HTTP 缓存」：联网时照常答复并记下答过的字节；`context.setOffline(true)` 之后只有
// `cache: "force-cache"` 的请求从记下的副本里答，其余按断网中止（`fetch` 本身失败）。请求用的缓存方式由
// 页面里的 `fetch` 包装写进 `x-test-cache` 请求头带给路由（同源请求，不触发预检）。应用自己的页面和脚本
// 由路由在 Node 一侧取来，断网时也能打开——相当于已安装的应用外壳。
const fixture = readFixture();
const OK_RED = "751601";
const CACHE_HEADER = "x-test-cache";

type Net = {
  offline: boolean;
  /** 浏览器缓存里的副本（路径 → 字节）。 */
  cached: Map<string, Buffer>;
  /** 资料请求：路径和缓存方式，按发生顺序。 */
  requests: { path: string; cache: string }[];
};

async function mount(
  page: Page,
  context: BrowserContext,
  { icons = false, serve = (_path: string, bytes: Buffer | undefined) => bytes } = {},
) {
  const iconsPack = buildIconsFixture({
    items: [{ id: Number(OK_RED), icon: { state: "frame", resourceId: 10000001, index: 1 } }],
    frames: [{ resourceId: 10000001, index: 1, frame: { state: "ok", file: ICON_FILES.red, width: 32, height: 32 } }],
  });
  const files = new Map([...fixture.files, ...(icons ? iconsPack.files : [])]);
  const net: Net = { offline: false, cached: new Map(), requests: [] };
  await page.addInitScript((header) => {
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const headers = new Headers(init?.headers);
      headers.set(header, init?.cache ?? "default");
      return original(input, { ...init, headers });
    };
  }, CACHE_HEADER);
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const isData = url.pathname.startsWith(DATA_PREFIX) || url.pathname.startsWith(ICONS_PREFIX);
    if (!isData) {
      // 应用外壳：Node 一侧取来，不受断网影响。只改资料地址配置。
      const response = await route.fetch();
      if (request.resourceType() !== "document") return route.fulfill({ response });
      const html = (await response.text())
        .replace(/<meta\b[^>]*name="items-data-root"[^>]*>/, `<meta name="items-data-root" content="${DATA_PREFIX}">`)
        .replace(
          /<meta\b[^>]*name="icons-data-root"[^>]*>/,
          `<meta name="icons-data-root" content="${icons ? ICONS_PREFIX : ""}">`,
        );
      return route.fulfill({ response, body: html });
    }
    const cache = (await request.headerValue(CACHE_HEADER)) ?? "default";
    net.requests.push({ path: url.pathname, cache });
    const kept = net.cached.get(url.pathname);
    if (net.offline || (cache === "force-cache" && kept)) {
      if (cache === "force-cache" && kept) return route.fulfill({ status: 200, body: kept });
      return route.abort("internetdisconnected");
    }
    const bytes = serve(url.pathname, files.get(url.pathname));
    if (!bytes) return route.fulfill({ status: 404, body: "Missing static file" });
    net.cached.set(url.pathname, bytes);
    return route.fulfill({
      status: 200,
      contentType: url.pathname.endsWith(".webp") ? "image/webp" : "application/json; charset=utf-8",
      body: bytes,
    });
  });
  const setOffline = async (offline: boolean) => {
    net.offline = offline;
    await context.setOffline(offline);
  };
  return { net, setOffline, files };
}

const status = (page: Page) => page.locator("#data-status");
const subsetText = `真实测试子集：${fixture.document.items.length.toLocaleString("zh-CN")}`;
const entry = `${DATA_PREFIX}current.json`;

test("offline: a visited items page reopens from the cached entry and shows its data", async ({ page, context }) => {
  const { net, setOffline } = await mount(page, context);
  await page.goto("/?area=items");
  await expect(status(page)).toContainText(subsetText);
  const online = await status(page).textContent();

  await setOffline(true);
  net.requests.length = 0;
  await page.reload();
  await expect(status(page)).toContainText(subsetText);
  // 状态行与联网时逐字相同：与另三包一样，离线退回缓存不另加文字。
  await expect(status(page)).toHaveText(online!);
  await expect(page.locator(".item-cell").first()).toBeVisible();
  expect(net.requests.filter((r) => r.path === entry).map((r) => r.cache)).toEqual(["no-cache", "force-cache"]);

  // 从没访问过（缓存里没有入口）：照常是读取失败，不是空资料。
  net.cached.clear();
  await page.reload();
  await expect(page.getByText("资料入口请求失败，请检查网络后重试。").first()).toBeVisible();
});

test("an icon that failed while offline is read again by itself once the browser is back online", async ({
  page,
  context,
}) => {
  const { net, setOffline } = await mount(page, context, { icons: true });
  // 先联网打开过道具资料（图标没读过），再断网打开：道具从缓存出来，图标读取失败。
  await page.goto("/?area=items");
  await expect(status(page)).toContainText(subsetText);
  net.cached.forEach((_, path) => path.startsWith(ICONS_PREFIX) && net.cached.delete(path));
  await setOffline(true);
  await page.goto(`/?q=${encodeURIComponent("中秋月儿圆上衣")}`);
  const slot = page.locator(`#item-link-${OK_RED} .item-icon`);
  await expect(slot).toHaveAttribute("data-icon-status", "error");
  await expect(page.getByTestId("icons-notice")).toContainText("图标资料读取失败");

  await setOffline(false);
  const image = page.locator(`#item-link-${OK_RED} img.pixel-icon`);
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((node: HTMLImageElement) => [node.naturalWidth, node.naturalHeight]))
    .toEqual([32, 32]);
  await expect(page.getByTestId("icons-notice")).not.toContainText("读取失败");
});

test("a bad cached copy of a versioned file is read again with cache: reload, and the data comes back", async ({
  page,
  context,
}) => {
  const itemsPath = `${DATA_PREFIX}versions/${fixture.current.dataVersion}/items.json`;
  const { net } = await mount(page, context, { icons: true });
  // 缓存里留着一份长度对、内容坏的 items.json，和一张坏了最后一个字节的图标。
  const good = fixture.files.get(itemsPath)!;
  net.cached.set(itemsPath, Buffer.concat([good.subarray(0, -1), Buffer.from("x")]));
  const iconsPack = buildIconsFixture({
    items: [{ id: Number(OK_RED), icon: { state: "frame", resourceId: 10000001, index: 1 } }],
    frames: [{ resourceId: 10000001, index: 1, frame: { state: "ok", file: ICON_FILES.red, width: 32, height: 32 } }],
  });
  const imagePath = [...iconsPack.files.keys()].find((path) => path.endsWith(".webp"))!;
  const badImage = Buffer.from(iconsPack.files.get(imagePath)!);
  badImage[badImage.byteLength - 1] ^= 1;
  net.cached.set(imagePath, badImage);

  await page.goto(`/?q=${encodeURIComponent("中秋月儿圆上衣")}`);
  await expect(status(page)).toContainText(subsetText);
  await expect(page.locator(`#item-link-${OK_RED} img.pixel-icon`)).toBeVisible();
  for (const path of [itemsPath, imagePath])
    expect(net.requests.filter((r) => r.path === path).map((r) => r.cache)).toEqual(["force-cache", "reload"]);
  // 重读的好副本替换了缓存里的坏副本。
  expect(net.cached.get(itemsPath)!.equals(good)).toBe(true);
});
