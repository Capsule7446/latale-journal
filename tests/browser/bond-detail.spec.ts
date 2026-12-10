import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { buildBondPackage } from "../fixtures/reading-rules-v1/bond";
import { fixture, mount } from "./bond-mount";

const cell = (page: Page, name: string) =>
  page.locator(".bond-cell").filter({ has: page.getByText(name, { exact: true }) });
const dialog = (page: Page) => page.getByRole("dialog");
const stat = (page: Page, label: string) =>
  dialog(page).locator(".bond-stats > div").filter({ hasText: label }).locator("dd");
const level = (page: Page, text: string) =>
  dialog(page).locator(".bond-levels .bond-segment-item").filter({ hasText: text });
const tab = (page: Page, name: string) => dialog(page).getByRole("tab", { name });
const group = (page: Page, index: number) => dialog(page).locator(".bond-group").nth(index);
const giftRows = (page: Page) => dialog(page).locator(".bond-gifts tbody tr");
const pageNumbers = (page: Page) => dialog(page).locator(".bond-page-number");

async function open(page: Page, rules: RulesPackage, name: string) {
  await mount(page, rules);
  await page.goto("/?area=bond");
  await expect(page.locator(".bond-cell")).toHaveCount(56);
  await cell(page, name).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole("heading", { name, level: 2 })).toBeVisible();
}

test.describe("羁绊支援者详情", () => {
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

  test("拉达特：默认最高级 Lv.5；两个奖励组；灵宠口粮 10.71%；拉达特的秘宝 100%", async ({ page }) => {
    await open(page, rules, "拉达特");
    await expect(page).toHaveURL(/supporter=27$/);
    await expect(page).toHaveTitle("拉达特 · 羁绊 · 彩虹岛手札");
    await expect(dialog(page).locator(".bond-eyebrow").first()).toHaveText("支援者 #27");
    await expect(level(page, "Lv.5")).toHaveAttribute("aria-checked", "true");
    await expect(stat(page, "支援力")).toHaveText("100");
    await expect(stat(page, "支援次数")).toHaveText("5");
    // 最高级没有下一级，不画升级所需羁绊值。
    await expect(dialog(page).locator(".bond-stats > div")).toHaveCount(2);
    await expect(dialog(page).getByRole("heading", { name: "支援奖励" })).toBeVisible();
    await expect(group(page, 0).locator("tbody tr")).toHaveCount(12);
    await expect(group(page, 0).locator("h4")).toContainText("奖励组 1");
    await expect(group(page, 0).locator("h4 small")).toHaveText("12 项");
    await expect(group(page, 0).locator("tbody tr").filter({ hasText: "灵宠口粮" })).toContainText("10.71%");
    await expect(group(page, 1).locator("h4")).toContainText("奖励组 2");
    await expect(group(page, 1).locator("tbody tr")).toHaveCount(1);
    await expect(group(page, 1).locator("tbody tr")).toContainText("拉达特的秘宝");
    await expect(group(page, 1).locator("tbody tr")).toContainText("100%");
    await expect(dialog(page).getByRole("heading", { name: "支援效果" })).toHaveCount(0);
  });

  test("拉达特 Lv.4：升到 Lv.5 需要 100,000；只有一个奖励组，不写「奖励组 1」", async ({ page }) => {
    await open(page, rules, "拉达特");
    await level(page, "Lv.4").click();
    await expect(page).toHaveURL(/supporter=27&lv=4$/);
    await expect(level(page, "Lv.4")).toHaveAttribute("aria-checked", "true");
    await expect(stat(page, "升到 Lv.5 所需羁绊值")).toHaveText("100,000");
    await expect(dialog(page).locator(".bond-group")).toHaveCount(1);
    await expect(dialog(page).locator(".bond-group h4")).toHaveCount(0);
    // 切回最高级时网址不再带 lv。
    await level(page, "Lv.5").click();
    await expect(page).toHaveURL(/supporter=27$/);
  });

  test("森生 Lv.1：羁绊之石 × 2；网址直达 lv=1 也一样", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=bond&supporter=26&lv=1");
    await expect(dialog(page).getByRole("heading", { name: "森生", level: 2 })).toBeVisible();
    await expect(level(page, "Lv.1")).toHaveAttribute("aria-checked", "true");
    const row = dialog(page).locator(".bond-rewards tbody tr");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("羁绊之石");
    await expect(row.locator(".bond-quantity")).toHaveText("× 2");
    await expect(row).toContainText("100%");
  });

  test("森生喜爱礼物：共 30 件分 6 页；第一行埃及羁绊礼盒 1,000／1,000／2,000", async ({ page }) => {
    await open(page, rules, "森生");
    await tab(page, "喜爱礼物").click();
    await expect(page).toHaveURL(/tab=gifts$/);
    await expect(dialog(page).locator(".bond-count-inline")).toHaveText("共 30 件");
    await expect(giftRows(page)).toHaveCount(5);
    const first = giftRows(page).first();
    await expect(first).toContainText("埃及羁绊礼盒");
    await expect(first.locator("td.base")).toHaveText("1,000");
    await expect(first.locator("td.extra")).toHaveText("1,000");
    await expect(first.locator("td.total")).toHaveText("2,000");
    await expect(pageNumbers(page)).toHaveCount(6);
    await expect(pageNumbers(page).first()).toHaveAttribute("aria-current", "page");
    await pageNumbers(page).nth(5).click();
    await expect(page).toHaveURL(/gpage=6$/);
    await expect(pageNumbers(page).nth(5)).toHaveAttribute("aria-current", "page");
    await expect(giftRows(page)).toHaveCount(5);
    await expect(dialog(page).getByRole("button", { name: "下一页" })).toBeDisabled();
    // 每页 20 条：2 页。
    await dialog(page).locator(".bond-size .bond-segment-item").filter({ hasText: "20" }).click();
    await expect(giftRows(page)).toHaveCount(20);
    await expect(pageNumbers(page)).toHaveCount(2);
    await expect(page).toHaveURL(/gsize=20$/);
    // 搜索：换词回第 1 页，写进网址。
    await dialog(page).getByRole("searchbox", { name: "搜索礼物" }).fill("埃及");
    await expect(giftRows(page)).toHaveCount(1);
    await expect(dialog(page).locator(".bond-count-inline")).toHaveText("共 1 件");
    await expect(page).toHaveURL(/gq=/);
    await dialog(page).getByRole("searchbox", { name: "搜索礼物" }).fill("不存在ZZZ");
    await expect(dialog(page).getByText("没有匹配的礼物")).toBeVisible();
  });

  test("欧罗拉没有喜爱礼物：没有这个标签；爱丽丝的幻影只有 1 级：没有等级切换", async ({ page }) => {
    await open(page, rules, "欧罗拉");
    await expect(tab(page, "支援能力")).toBeVisible();
    await expect(tab(page, "喜爱礼物")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await cell(page, "爱丽丝的幻影").click();
    await expect(dialog(page).getByRole("heading", { name: "爱丽丝的幻影", level: 2 })).toBeVisible();
    await expect(dialog(page).locator(".bond-levels .bond-segment")).toHaveCount(0);
    await expect(dialog(page).locator(".bond-levels h3")).toHaveText("羁绊等级");
    await expect(stat(page, "支援力")).not.toHaveText("");
  });

  test("西门宏 1,145 件：229 页，页码折叠成「…」，可跳页", async ({ page }) => {
    await open(page, rules, "西门宏");
    await tab(page, "喜爱礼物").click();
    await expect(dialog(page).locator(".bond-count-inline")).toHaveText("共 1,145 件", { timeout: 30_000 });
    await expect(giftRows(page)).toHaveCount(5);
    await expect(pageNumbers(page).last()).toHaveText("229");
    await expect(dialog(page).locator(".bond-page-gap")).toHaveCount(1);
    await dialog(page).getByRole("textbox", { name: "跳至页码" }).fill("100");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/gpage=100$/);
    await expect(dialog(page).locator('.bond-page-number[aria-current="page"]')).toHaveText("100");
    await expect(dialog(page).locator(".bond-page-gap")).toHaveCount(2);
    // 超出范围夹到末页。
    await dialog(page).getByRole("textbox", { name: "跳至页码" }).fill("9999");
    await page.keyboard.press("Enter");
    await expect(dialog(page).locator('.bond-page-number[aria-current="page"]')).toHaveText("229");
  });

  test("玛丽：只有支援效果，参数写「—」，持续时间 60 分钟；没有支援奖励块", async ({ page }) => {
    await open(page, rules, "玛丽");
    await expect(dialog(page).getByRole("heading", { name: "支援奖励" })).toHaveCount(0);
    await expect(dialog(page).getByRole("heading", { name: "支援效果" })).toBeVisible();
    const row = dialog(page).locator(".bond-effects tbody tr");
    await expect(row).toHaveCount(1);
    await expect(row.locator("td").nth(0)).toHaveText("羁绊·玛丽Lv.5");
    await expect(row.locator("td").nth(1)).toHaveText("—");
    await expect(row.locator("td").nth(2)).toHaveText("60 分钟");
    await level(page, "Lv.1").click();
    await expect(row.locator("td").nth(0)).toHaveText("羁绊·玛丽Lv.1");
    await expect(row.locator("td").nth(1)).toHaveText("—");
  });

  test("关闭：焦点回到格子；Esc、关闭键、后退都能关；刷新保留；没有这个人则只显示列表", async ({ page }) => {
    await open(page, rules, "拉达特");
    await dialog(page).getByRole("button", { name: "关闭" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).not.toHaveURL(/supporter/);
    await expect(cell(page, "拉达特")).toBeFocused();
    await cell(page, "拉达特").click();
    await expect(dialog(page)).toBeVisible();
    await page.goBack();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).not.toHaveURL(/supporter/);
    await page.goForward();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(cell(page, "拉达特")).toBeFocused();
    // 直达与刷新。
    await page.goto("/?area=bond&supporter=27&lv=2&tab=gifts");
    await expect(dialog(page).getByRole("heading", { name: "拉达特", level: 2 })).toBeVisible();
    await expect(tab(page, "喜爱礼物")).toHaveAttribute("aria-selected", "true");
    await page.reload();
    await expect(dialog(page).getByRole("heading", { name: "拉达特", level: 2 })).toBeVisible();
    // 不存在的人：只有列表。
    await page.goto("/?area=bond&supporter=9999");
    await expect(page.locator(".bond-cell")).toHaveCount(56);
    await expect(dialog(page)).toHaveCount(0);
  });

  test("道具名是链接，跳到道具图鉴；后退回到打开的详情卡", async ({ page }) => {
    await open(page, rules, "拉达特");
    const link = group(page, 0).getByRole("link", { name: "灵宠口粮" });
    await expect(link).toHaveAttribute("href", /^\/\?item=\d+$/);
    await link.click();
    await expect(page).toHaveURL(/\/\?item=\d+$/);
    // J#57 起 ?item= 打开道具详情卡（也是对话框），所以只断言羁绊详情卡已关。
    await expect(dialog(page).getByRole("heading", { name: "拉达特", level: 2 })).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/supporter=27/);
    await expect(dialog(page).getByRole("heading", { name: "拉达特", level: 2 })).toBeVisible();
  });

  test("打印：只印当前人物；喜爱礼物印全部、不分页", async ({ page }) => {
    await open(page, rules, "森生");
    await tab(page, "喜爱礼物").click();
    await expect(giftRows(page)).toHaveCount(5);
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    await page.emulateMedia({ media: "print" });
    await expect(giftRows(page)).toHaveCount(30);
    await expect(page.locator("#root")).toBeHidden();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page).getByRole("heading", { name: "森生", level: 2 })).toBeVisible();
    await expect(dialog(page).locator(".bond-topbar")).toBeHidden();
    await expect(dialog(page).locator(".bond-tablist")).toBeHidden();
    await expect(dialog(page).locator(".bond-pager")).toBeHidden();
    await expect(dialog(page).locator(".bond-gift-search")).toBeHidden();
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await page.emulateMedia({ media: "screen" });
    await expect(giftRows(page)).toHaveCount(5);
    await expect(dialog(page).locator(".bond-topbar")).toBeVisible();
  });

  test("手机 390：全屏、有返回键、没有关闭键；不横向溢出；控件不小于 44", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, rules, "拉达特");
    const box = (await dialog(page).boundingBox())!;
    expect(box.width).toBe(390);
    await expect(dialog(page).getByRole("button", { name: "返回" })).toBeVisible();
    await expect(dialog(page).getByRole("button", { name: "关闭" })).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await dialog(page).evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    for (const control of await dialog(page).locator(".bond-segment-item, .bond-tab, .bond-back, .bond-icon-button").all()) {
      if (!(await control.isVisible())) continue;
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    // 等级分段撑满面板宽度，不是缩在左边。
    const panel = (await dialog(page).locator(".bond-panel").boundingBox())!;
    const segment = (await dialog(page).locator(".bond-levels .bond-segment").boundingBox())!;
    expect(Math.abs(segment.width - (panel.width - 32))).toBeLessThan(2);
    await tab(page, "喜爱礼物").click();
    await expect(giftRows(page)).toHaveCount(5);
    const search = (await dialog(page).locator(".bond-gift-search").boundingBox())!;
    expect(Math.abs(search.width - (panel.width - 32))).toBeLessThan(2);
    expect(await dialog(page).evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await expect(dialog(page).locator(".bond-page-compact")).toHaveText(/1 \/ \d+/);
    await dialog(page).getByRole("button", { name: "返回" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(cell(page, "拉达特")).toBeFocused();
  });
});

// 验收截图：BOND_SHOTS=<目录> npx playwright test tests/browser/bond-detail.spec.ts -g 截图
test.describe("详情截图", () => {
  test.skip(!process.env.BOND_SHOTS, "只在需要截图时运行");
  const dir = process.env.BOND_SHOTS;
  for (const [label, viewport] of [
    ["desktop-1440", { width: 1440, height: 1000 }],
    ["mobile-390", { width: 390, height: 1500 }],
  ] as const) {
    test(label, async ({ page }) => {
      const rules = buildBondPackage(fixture.manifest.databaseSha256);
      await page.setViewportSize(viewport);
      await open(page, rules, "拉达特");
      await expect(group(page, 1).locator("tbody tr")).toHaveCount(1);
      await page.screenshot({ path: `${dir}/${label}-ability.png` });
      await dialog(page).getByRole("button", { name: viewport.width > 700 ? "关闭" : "返回" }).click();
      await cell(page, "玛丽").click();
      await expect(dialog(page).locator(".bond-effects tbody tr")).toHaveCount(1);
      await page.screenshot({ path: `${dir}/${label}-effects.png` });
      await dialog(page).getByRole("button", { name: viewport.width > 700 ? "关闭" : "返回" }).click();
      await cell(page, "森生").click();
      await tab(page, "喜爱礼物").click();
      await expect(giftRows(page)).toHaveCount(5);
      await page.screenshot({ path: `${dir}/${label}-gifts.png` });
      await dialog(page).getByRole("button", { name: viewport.width > 700 ? "关闭" : "返回" }).click();
      await cell(page, "西门宏").click();
      await tab(page, "喜爱礼物").click();
      await expect(dialog(page).locator(".bond-count-inline")).toHaveText("共 1,145 件", { timeout: 30_000 });
      if (viewport.width > 700) {
        await dialog(page).getByRole("textbox", { name: "跳至页码" }).fill("100");
        await page.keyboard.press("Enter");
        await expect(dialog(page).locator('.bond-page-number[aria-current="page"]')).toHaveText("100");
      }
      await page.screenshot({ path: `${dir}/${label}-gifts-paged.png` });
    });
  }
});
