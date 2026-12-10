import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { filterStyles } from "../../src/beauty";
import type { BeautyQuery } from "../../src/beauty";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import { RULES_PREFIX } from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { beauty, buildBeautyPackage } from "../fixtures/reading-rules-v1/beauty";
import { mountFixture } from "./data-fixture";

// Real producer rows (all 1,611 public styles of 11.2.1.1) behind the real item fixture.
const fixture = readFixture();
const styles = beauty.collections.beautyStyles;
const expected = (patch: Partial<BeautyQuery>) =>
  filterStyles(styles, { part: "hair", q: "", levels: [], color: "", gender: "", ...patch });
const num = (value: number) => value.toLocaleString("zh-CN");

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

const heading = (page: Page) => page.locator(".results-heading");
const resultIds = (page: Page) =>
  page.locator(".item-result").evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-style-id")));
const detail = (page: Page) => page.locator(".beauty-detail");

test.describe("美容美发", () => {
  let rules: RulesPackage;
  let errors: string[];
  test.beforeAll(() => {
    rules = buildBeautyPackage(fixture.manifest.databaseSha256);
  });
  test.beforeEach(({ page }) => {
    errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
  });
  test.afterEach(() => expect(errors).toEqual([]));

  test("入口、三个分页数量与资料包一致，查询 API 不可达也不请求", async ({ page }) => {
    const transport = await mount(page, rules);
    await page.goto("/");
    await expect(page.locator("#home-card-beauty")).toContainText(`${num(styles.length)} 款`);
    await page.locator("#home-card-beauty").click();
    await expect(page).toHaveURL(/\?area=beauty$/);
    await page.locator("#shell-nav-all").click();
    await expect(page.locator("#shell-menu-beauty")).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "美容美发", level: 1 })).toBeVisible();
    await expect(page.getByRole("tab", { name: /^发型\s*1,191$/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tab", { name: /^表情\s*401$/ })).toBeVisible();
    await expect(page.getByRole("tab", { name: /^皮肤\s*19$/ })).toBeVisible();
    await expect(heading(page)).toHaveText("款式 1,191");
    await expect(page.locator("#data-status")).toContainText("发型 1,191、表情 401、皮肤 19");
    await page.getByRole("tab", { name: /^表情/ }).click();
    await expect(heading(page)).toHaveText("款式 401");
    await page.getByRole("tab", { name: /^皮肤/ }).click();
    await expect(heading(page)).toHaveText("款式 19");
    await expect(page.getByRole("combobox", { name: "颜色筛选" })).toHaveCount(0);
    await expect(page.getByText("皮肤只按名称和性别筛选")).toBeVisible();
    expect(transport.apiCalls).toEqual([]);
  });

  test("性别：发型选男只有男和不限；皮肤选男或女都是全部 19 款；切换分页保持", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty");
    const gender = page.getByRole("combobox", { name: "性别筛选" });
    await gender.selectOption("1");
    await expect(heading(page)).toHaveText(`款式 ${num(expected({ gender: "1" }).length)}`);
    await expect(page).toHaveURL(/gender=1/);
    const first = await resultIds(page);
    expect(first.length).toBeGreaterThan(0);
    await expect(page.locator(".item-result small").first()).toContainText("男");
    await expect(page.locator(".item-result small", { hasText: "女" })).toHaveCount(0);
    await page.getByRole("tab", { name: /^皮肤/ }).click();
    await expect(gender).toHaveValue("1");
    await expect(heading(page)).toHaveText("款式 19");
    await gender.selectOption("2");
    await expect(heading(page)).toHaveText("款式 19");
    await expect(page.locator(".item-result small").first()).toContainText("不限");
  });

  test("名称搜索覆盖颜色名：搜「挑染」；等级多选与颜色筛选叠加", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty");
    await page.getByRole("textbox", { name: "搜索款式名或颜色名" }).fill("挑染");
    await expect(heading(page)).toHaveText(`款式 ${num(expected({ q: "挑染" }).length)}`);
    await expect(page).toHaveURL(/q=%E6%8C%91%E6%9F%93/);
    await page.getByRole("textbox", { name: "搜索款式名或颜色名" }).fill("");
    await expect(heading(page)).toHaveText("款式 1,191");
    await page.getByRole("checkbox", { name: "闪耀" }).check();
    await expect(heading(page)).toHaveText("款式 934");
    await page.getByRole("checkbox", { name: "专家" }).check();
    await expect(heading(page)).toHaveText(`款式 ${num(expected({ levels: ["1", "3"] }).length)}`);
    await page.getByRole("combobox", { name: "颜色筛选" }).selectOption("multi");
    await expect(heading(page)).toHaveText(
      `款式 ${num(expected({ levels: ["1", "3"], color: "multi" }).length)}`,
    );
    await page.getByRole("textbox", { name: "搜索款式名或颜色名" }).fill("zzzz不存在");
    await expect(page.getByText("没有匹配的款式")).toBeVisible();
    await expect(heading(page)).toHaveText("款式 0");
  });

  test("月歌 11585：随机 0.10%（2/2084，404 款）、7 色、橙色 41.0%（50/122）、时尚分 70、两张券未证", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty&style=11585");
    await expect(page.locator("#detail-title")).toHaveText("月歌");
    const facts = page.locator(".beauty-facts");
    await expect(facts).toContainText("闪耀");
    await expect(facts).toContainText("男");
    await expect(facts).toContainText("0.10%");
    await expect(facts).toContainText("2/2084");
    await expect(facts).toContainText("同组 404 款");
    await expect(facts).toContainText("推算、非公告");
    await expect(facts.locator("div", { hasText: "时尚分" })).toContainText("70");
    await expect(facts).toContainText("#11585");
    await expect(page.getByRole("heading", { name: "颜色 7 种" })).toBeVisible();
    const orange = page.locator(".beauty-rows li", { hasText: "橙色" });
    await expect(orange).toContainText("41.0%");
    await expect(orange).toContainText("50/122");
    await expect(page.locator(".beauty-rows li")).toHaveCount(7);
    await expect(page.locator("#beauty-draw-note")).toHaveText(
      "概率＝配置权重 ÷ 同组权重和；没有游戏公告核对（推算、非公告）。",
    );
    await expect(page.getByText("两项是都要还是任选一未证")).toHaveCount(2);
    await expect(page.locator(".beauty-activation")).toHaveCount(2);
    await expect(page.locator(".beauty-activation").first()).toContainText("暂时激活");
    await expect(page.locator(".beauty-activation").nth(1)).toContainText("永久激活");
    await expect(page.locator(".beauty-activation li")).toHaveCount(4);
    await expect(page.locator(".beauty-dye")).toContainText("随机染色需要：");
    await expect(page.getByRole("img", { name: "图标未接入" })).toBeVisible();
    // The selected style's own tab is the active one even when the link has no part.
    await expect(page.getByRole("tab", { name: /^发型/ })).toHaveAttribute("aria-selected", "true");
  });

  test("炯炯有神的眼 31101：8 色，前 7 种写无公开道具，页面不出现「头发测试」", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty&style=31101");
    await expect(page.locator("#detail-title")).toHaveText("炯炯有神的眼");
    await expect(page.getByRole("tab", { name: /^表情/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: "颜色 8 种" })).toBeVisible();
    const rows = page.locator(".beauty-rows li");
    await expect(rows).toHaveCount(8);
    for (let at = 0; at < 7; at++) {
      await expect(rows.nth(at)).toContainText(`颜色 ${at + 1}`);
      await expect(rows.nth(at)).toContainText("无公开道具");
    }
    await expect(rows.nth(7)).not.toContainText("无公开道具");
    await expect(page.locator(".beauty-facts")).not.toContainText("随机到这款");
    expect(await page.locator("body").innerText()).not.toContain("头发测试");
    await expect(page.locator(".beauty-activation").first()).not.toContainText("未证");
  });

  test("颜色道具链到道具详情，浏览器后退回到款式详情", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty");
    await page.getByRole("textbox", { name: "搜索款式名或颜色名" }).fill("燕尾头发型");
    await page.locator('[data-style-id="11203"]').click();
    await expect(page).toHaveURL(/style=11203/);
    await expect(page.locator("#detail-title")).toHaveText("燕尾头发型");
    // 11203 colour 1 is 130117001, which the items fixture carries; the others are not listed.
    const link = page.getByRole("link", { name: "银色燕尾头_橙红色" });
    await expect(link).toHaveAttribute("href", "/?item=130117001");
    await expect(page.getByText("道具资料未接入该编号").first()).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(/\/\?item=130117001$/);
    await expect(page.locator("#detail-title")).toHaveText("银色燕尾头_橙红色");
    await expect(page.locator("#shell-nav-items")).toHaveAttribute("aria-current", "page");
    await page.goBack();
    await expect(page).toHaveURL(/area=beauty/);
    await expect(page.locator("#detail-title")).toHaveText("燕尾头发型");
    await page.goForward();
    await expect(page.locator("#detail-title")).toHaveText("银色燕尾头_橙红色");
  });

  test("键盘与历史：回车打开款式、后退回列表、方向键切换分页", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty");
    await expect(heading(page)).toHaveText("款式 1,191");
    const firstId = (await resultIds(page))[0]!;
    await page.locator(`#beauty-link-${firstId}`).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`style=${firstId}`));
    await expect(page.locator("#detail-title")).toBeFocused();
    await page.getByRole("button", { name: "返回列表" }).click();
    await expect(page).not.toHaveURL(/style=/);
    await page.getByRole("tab", { name: /^发型/ }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: /^表情/ })).toBeFocused();
    await expect(page.getByRole("tab", { name: /^表情/ })).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/part=face/);
    await expect(heading(page)).toHaveText("款式 401");
  });

  test("未收录的款式编号：说明并可返回", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty&style=999999999");
    await expect(page.getByText("此资料版本未收录该款式")).toBeVisible();
    await expect(page.getByText("款式编号 #999999999")).toBeVisible();
  });

  test("手机窄屏：选款式后只显示详情，返回恢复列表", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mount(page, rules);
    await page.goto("/?area=beauty");
    await expect(heading(page)).toHaveText("款式 1,191");
    await page.getByRole("textbox", { name: "搜索款式名或颜色名" }).fill("月歌");
    await page.locator('[data-style-id="11585"]').click();
    await expect(detail(page)).toBeVisible();
    await expect(page.locator(".results-panel")).toBeHidden();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "返回列表" }).click();
    await expect(page.locator(".results-panel")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "搜索款式名或颜色名" })).toHaveValue("月歌");
  });
});

test("资料包读取失败：显示错误并可重试，不当作没有款式", async ({ page }) => {
  const rules = buildBeautyPackage(fixture.manifest.databaseSha256);
  await mount(page, rules);
  let fail = true;
  await page.route(`**${RULES_PREFIX}**`, async (route) => {
    if (fail && route.request().url().includes("/beautyStyles/")) {
      await route.fulfill({ status: 503, body: "Unavailable" });
      return;
    }
    await route.fallback();
  });
  await page.goto("/?area=beauty");
  await expect(page.getByText("美容美发资料加载失败").first()).toBeVisible();
  await expect(page.locator(".results-heading")).toHaveText("款式 -");
  fail = false;
  await page.getByRole("button", { name: "重试" }).click();
  await expect(page.locator(".results-heading")).toHaveText("款式 1,191");
});
