import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import { RULES_PREFIX } from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { bond, buildBondPackage } from "../fixtures/reading-rules-v1/bond";
import { mountFixture } from "./data-fixture";

// Real producer rows (all 56 supporters of 11.2.1.1) behind the real item fixture.
const fixture = readFixture();
const { diplomacyAreas } = bond.collections;
const area = (name: string) => diplomacyAreas.find((entry) => entry.name === name)!;

async function mount(page: Page, rules: RulesPackage) {
  const transport = await mountFixture(page, fixture);
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    const html = (await response.text())
      .replace(
        /<meta\b[^>]*name="items-data-root"[^>]*>/,
        `<meta name="items-data-root" content="${DATA_PREFIX}">`,
      )
      .replace(
        /<meta\b[^>]*name="rules-data-root"[^>]*>/,
        `<meta name="rules-data-root" content="${RULES_PREFIX}">`,
      );
    await route.fulfill({ response, body: html });
  });
  await page.route(`**${RULES_PREFIX}**`, async (route) => {
    const bytes = rules.files.get(new URL(route.request().url()).pathname);
    await route.fulfill(
      bytes
        ? { status: 200, contentType: "application/json; charset=utf-8", body: bytes }
        : { status: 404, body: "Missing static file" },
    );
  });
  return transport;
}

const cells = (page: Page) => page.locator(".bond-cell");
const names = (page: Page) => page.locator(".bond-cell .bond-name").allTextContents();
const chip = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const columns = (page: Page) =>
  page
    .locator(".bond-grid")
    .evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length);

test.describe("羁绊列表", () => {
  let rules: RulesPackage;
  let errors: string[];
  test.beforeAll(() => {
    rules = buildBondPackage(fixture.manifest.databaseSha256);
  });
  test.beforeEach(({ page }) => {
    errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
  });
  test.afterEach(() => expect(errors).toEqual([]));

  test("共 56 位；格子只放头像、名称、地区；没有地区的 7 位排最后且不带标签", async ({ page }) => {
    const transport = await mount(page, rules);
    await page.goto("/?area=bond");
    await expect(page.getByRole("heading", { name: "羁绊", level: 1 })).toBeVisible();
    await expect(page.locator(".bond-count")).toHaveText("共 56 位");
    await expect(page.locator("#data-status")).toContainText("已接入 56 位支援者");
    await expect(page.locator("#data-status").getByRole("button", { name: fixture.manifest.gameVersion })).toBeVisible();
    await expect(cells(page)).toHaveCount(56);
    const first = cells(page).first();
    await expect(first.locator(".bond-name")).toHaveText("阿修斯");
    await expect(first.locator(".bond-tag")).toHaveText("贝罗斯");
    // 最后 7 位：人物类型 5、10…35，没有地区标签。
    const tail = cells(page).nth(49);
    await expect(tail.locator(".bond-name")).toHaveText("爱丽丝的幻影");
    await expect(page.locator(".bond-tag")).toHaveCount(49);
    for (let index = 49; index < 56; index += 1)
      await expect(cells(page).nth(index).locator(".bond-tag")).toHaveCount(0);
    await expect(page).toHaveTitle("羁绊 · 彩虹岛手札");
    expect(transport.apiCalls).toEqual([]);
  });

  test("地区芯片：全部＋12 个；选艾尔法只剩 4 位，其中有玛丽", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=bond");
    await expect(page.locator(".bond-chip")).toHaveCount(13);
    await expect(chip(page, "全部")).toHaveAttribute("aria-pressed", "true");
    await chip(page, "艾尔法").click();
    await expect(page).toHaveURL(new RegExp(`bregion=${area("艾尔法").id}$`));
    await expect(page.locator(".bond-count")).toHaveText("共 4 位");
    expect(await names(page)).toContain("玛丽");
    await expect(chip(page, "全部")).toHaveAttribute("aria-pressed", "false");
    await expect(chip(page, "艾尔法")).toHaveAttribute("aria-pressed", "true");
    // 再选一个地区：并集；点「全部」清空。
    await chip(page, "贝斯").click();
    await expect(page.locator(".bond-count")).toHaveText("共 8 位");
    await chip(page, "全部").click();
    await expect(page.locator(".bond-count")).toHaveText("共 56 位");
    await expect(page).not.toHaveURL(/bregion/);
    // 取消最后一个已选地区也回到「全部」。
    await chip(page, "上京").click();
    await chip(page, "上京").click();
    await expect(chip(page, "全部")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".bond-count")).toHaveText("共 56 位");
  });

  test("搜支援奖励「拉达特的秘宝」得到拉达特；搜人物名；没有匹配写状态不写说明", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=bond");
    const search = page.getByRole("searchbox", { name: "搜索人物名或支援奖励" });
    await expect(search).toHaveAttribute("placeholder", "搜索人物名或支援奖励");
    await search.fill("拉达特的秘宝");
    await expect(cells(page)).toHaveCount(1);
    await expect(cells(page).first().locator(".bond-name")).toHaveText("拉达特");
    await expect(page.locator(".bond-count")).toHaveText("共 1 位");
    await expect(page).toHaveURL(/bq=/);
    await search.fill("玛丽");
    await expect(cells(page)).toHaveCount(1);
    await expect(cells(page).first().locator(".bond-name")).toHaveText("玛丽");
    await search.fill("不存在的人物ZZZ");
    await expect(page.getByText("没有匹配的支援者")).toBeVisible();
    await expect(cells(page)).toHaveCount(0);
    // 清空搜索回到全部。
    await page.getByRole("button", { name: "清空搜索" }).click();
    await expect(cells(page)).toHaveCount(56);
    await expect(page).not.toHaveURL(/bq=/);
  });

  test("搜索词和地区写在网址里：刷新、分享链接还原；「/」聚焦搜索框", async ({ page }) => {
    await mount(page, rules);
    await page.goto(`/?area=bond&bregion=${area("贝斯").id}&bq=${encodeURIComponent("拉达特")}`);
    await expect(cells(page)).toHaveCount(1);
    await expect(page.getByRole("searchbox", { name: "搜索人物名或支援奖励" })).toHaveValue("拉达特");
    await expect(chip(page, "贝斯")).toHaveAttribute("aria-pressed", "true");
    // 网址里不认识的地区被忽略。
    await page.goto("/?area=bond&bregion=99,abc");
    await expect(cells(page)).toHaveCount(56);
    await page.locator("main").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("/");
    await expect(page.locator("#bond-search")).toBeFocused();
  });

  test("入口：全部功能下拉的「成长」组和首页卡片；当前页在下拉里打勾", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/");
    await expect(page.locator("#home-card-bond")).toContainText("56 位支援者");
    await page.locator("#home-card-bond").click();
    await expect(page).toHaveURL(/\/\?area=bond$/);
    await expect(page.locator("#shell-nav-all")).toHaveAttribute("data-current", /.*/);
    await page.locator("#shell-nav-all").click();
    const menu = page.getByRole("region", { name: "全部功能" });
    await expect(menu.locator("#shell-menu-bond")).toHaveAttribute("aria-current", "page");
    await expect(menu.locator("#shell-menu-bond")).toContainText("56 位支援者");
    await expect(menu.getByRole("heading", { name: "成长" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
  });

  test("资料版本号可点，打开设置", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=bond");
    await page.locator("#data-status").getByRole("button", { name: fixture.manifest.gameVersion }).click();
    await expect(page.getByRole("dialog", { name: "设置" })).toBeVisible();
  });

  test("没接规则资料写「—」，读失败给重试", async ({ page }) => {
    await mountFixture(page, fixture);
    await page.route("**/*", async (route) => {
      if (route.request().resourceType() !== "document") return route.fallback();
      const response = await route.fetch();
      const html = (await response.text())
        .replace(/<meta\b[^>]*name="items-data-root"[^>]*>/, `<meta name="items-data-root" content="${DATA_PREFIX}">`)
        .replace(/<meta\b[^>]*name="rules-data-root"[^>]*>/, `<meta name="rules-data-root" content="${RULES_PREFIX}">`);
      await route.fulfill({ response, body: html });
    });
    let fail = true;
    await page.route(`**${RULES_PREFIX}**`, async (route) => {
      if (fail) return route.fulfill({ status: 503, body: "Unavailable" });
      const bytes = rules.files.get(new URL(route.request().url()).pathname);
      await route.fulfill(
        bytes
          ? { status: 200, contentType: "application/json; charset=utf-8", body: bytes }
          : { status: 404, body: "Missing static file" },
      );
    });
    await page.goto("/?area=bond");
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(cells(page)).toHaveCount(0);
    fail = false;
    await page.getByRole("button", { name: "重试" }).click();
    await expect(cells(page)).toHaveCount(56);
  });

  test("桌面 1440 六列", async ({ page }) => {
    await mount(page, rules);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/?area=bond");
    await expect(cells(page)).toHaveCount(56);
    expect(await columns(page)).toBe(6);
    const box = (await cells(page).first().boundingBox())!;
    expect(box.width).toBeGreaterThan(180);
    expect(box.width).toBeLessThan(190);
    expect(Math.abs(box.width - box.height)).toBeLessThan(1);
  });

  test("手机 390 两列；芯片可横向滚动；格子可读", async ({ page }) => {
    await mount(page, rules);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?area=bond");
    await expect(cells(page)).toHaveCount(56);
    expect(await columns(page)).toBe(2);
    const box = (await cells(page).first().boundingBox())!;
    expect(box.width).toBeGreaterThan(165);
    expect(box.width).toBeLessThan(180);
    const chips = page.locator(".bond-chips");
    expect(await chips.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // 点最后一个芯片会把它滚进视野。
    await chip(page, "尘世城").click();
    await expect(page.locator(".bond-count")).toHaveText("共 4 位");
    for (const control of await page.locator(".bond-chip, .bond-search-submit").all()) {
      const rect = (await control.boundingBox())!;
      expect(rect.height).toBeGreaterThanOrEqual(44);
    }
  });
});

// 验收截图：BOND_SHOTS=<目录> npx playwright test tests/browser/bond.spec.ts -g 截图
test.describe("截图", () => {
  test.skip(!process.env.BOND_SHOTS, "只在需要截图时运行");
  const dir = process.env.BOND_SHOTS;
  for (const [label, viewport] of [
    ["desktop-1440", { width: 1440, height: 1000 }],
    ["mobile-390", { width: 390, height: 844 }],
  ] as const) {
    test(label, async ({ page }) => {
      await page.setViewportSize(viewport);
      await mount(page, buildBondPackage(fixture.manifest.databaseSha256));
      await page.goto("/?area=bond");
      await expect(cells(page)).toHaveCount(56);
      await page.screenshot({ path: `${dir}/${label}-list.png`, fullPage: true });
      await chip(page, "艾尔法").click();
      await expect(page.locator(".bond-count")).toHaveText("共 4 位");
      await page.screenshot({ path: `${dir}/${label}-region.png` });
      await chip(page, "全部").click();
      await page.getByRole("searchbox", { name: "搜索人物名或支援奖励" }).fill("拉达特的秘宝");
      await expect(cells(page)).toHaveCount(1);
      await page.screenshot({ path: `${dir}/${label}-search.png` });
      await page.getByRole("button", { name: "清空搜索" }).click();
      await expect(cells(page)).toHaveCount(56);
      await page.locator(viewport.width > 700 ? "#shell-nav-all" : "#shell-tab-all").click();
      await expect(page.getByRole("region", { name: "全部功能" })).toBeVisible();
      await page.screenshot({ path: `${dir}/${label}-menu.png` });
    });
  }
});
