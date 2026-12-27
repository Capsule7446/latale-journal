import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import { RULES_PREFIX } from "../fixtures/reading-rules-v1/package";
import { beauty } from "../fixtures/reading-rules-v1/beauty";
import { bond, buildBondPackage } from "../fixtures/reading-rules-v1/bond";
import { QUESTS_PREFIX, buildQuestsPackage, slice } from "../fixtures/quests-v1/package";
import { configureRoot, mountFixture } from "./data-fixture";

const fixture = readFixture();
const coverage = fixture.manifest.coverage;
const count = (value: number) => value.toLocaleString("zh-CN");
const anchor = fixture.document.items.find((item) => item.id === "84905009")!;

/** 道具资料包；`all` 时再接任务包和规则包（美容条数）。 */
async function mount(page: Page, all = false) {
  const state = await mountFixture(page, fixture);
  if (!all) return state;
  const quests = buildQuestsPackage();
  const rules = buildBondPackage(fixture.manifest.databaseSha256, () => {}, beauty.collections);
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
      )
      .replace(
        /<meta\b[^>]*name="quests-data-root"[^>]*>/,
        `<meta name="quests-data-root" content="${QUESTS_PREFIX}">`,
      );
    await route.fulfill({ response, body: html });
  });
  for (const [prefix, files] of [
    [RULES_PREFIX, rules.files],
    [QUESTS_PREFIX, quests.files],
  ] as const) {
    await page.route(`**${prefix}**`, async (route) => {
      const bytes = files.get(new URL(route.request().url()).pathname);
      await route.fulfill(
        bytes
          ? { status: 200, contentType: "application/json; charset=utf-8", body: bytes }
          : { status: 404, body: "Missing static file" },
      );
    });
  }
  return state;
}

const menu = (page: Page) => page.getByRole("region", { name: "全部功能" });
const trigger = (page: Page) => page.locator("#shell-nav-all");

let errors: string[];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => expect(errors).toEqual([]));

test.describe("首页", () => {
  test("状态行、卡片条数与资料包清单一致；未上线的功能没有入口，没有侧栏和预览条", async ({ page }) => {
    const transport = await mount(page, true);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "彩虹岛手札", level: 1 })).toBeVisible();
    await expect(page.locator("#data-status")).toHaveText(
      `已接入 ${count(coverage.count)} / ${count(coverage.fullPublicCount)} 条基础道具 · ${fixture.manifest.gameVersion}`,
    );
    await expect(page.locator("#home-card-items")).toContainText(`${count(coverage.count)} 条`);
    await expect(page.locator("#home-card-quests")).toContainText(
      `${count(slice.collections.questIndex.length + slice.collections.pointMissions.length)} 条`,
    );
    await expect(page.locator("#home-card-beauty")).toContainText(
      `${count(beauty.collections.beautyStyles.length)} 款`,
    );
    await expect(page.locator("#home-card-bond")).toContainText(
      `${count(new Set(bond.collections.diplomacySupports.map((row) => row.personType)).size)} 位支援者`,
    );
    // 装扮七类都已上线：首页各一张卡（条数见 fashion.spec.ts）。
    for (const id of ["beauty", "damage", "card", "mount", "motion", "weaponSkin", "footEffect"])
      await expect(page.locator(`#home-card-${id}`)).toHaveCount(1);
    await expect(page.getByRole("heading", { name: "成长" })).toBeVisible();
    await expect(page.locator(".side-nav,.preview-toolbar")).toHaveCount(0);
    await expect(page.getByText("页面预览")).toHaveCount(0);
    expect(transport.apiCalls).toEqual([]);
  });

  test("没接资料的写「—」，不写 0，也不写「资料未接入」", async ({ page }) => {
    await configureRoot(page);
    await page.goto("/");
    await expect(page.locator("#data-status")).toHaveText("—");
    for (const id of ["items", "quests", "bond", "beauty", "damage", "card", "mount", "motion", "weaponSkin", "footEffect"])
      await expect(page.locator(`#home-card-${id} .feature-count`)).toHaveText("—");
    await expect(page.getByText("资料未接入")).toHaveCount(0);
  });

  test("点卡片进功能；后退回首页并回到那张卡", async ({ page }) => {
    await mount(page, true);
    await page.goto("/");
    await page.locator("#home-card-quests").click();
    await expect(page).toHaveURL(/\/\?area=quests$/);
    await expect(page.getByRole("navigation", { name: "任务大类" })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "彩虹岛手札", level: 1 })).toBeVisible();
    await expect(page.locator("#home-card-quests")).toBeFocused();
    await page.locator("#home-card-items").click();
    await expect(page).toHaveURL(/\/\?area=items$/);
    await expect(page.locator("#shell-nav-items")).toHaveAttribute("aria-current", "page");
  });

  test("点版本号打开设置", async ({ page }) => {
    await mount(page);
    await page.goto("/");
    await page.locator("#data-status").getByRole("button", { name: fixture.manifest.gameVersion }).click();
    await expect(page.getByRole("dialog", { name: "设置" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("左右装饰图同大小、底边对齐、左右对称，不压状态行", async ({ page }) => {
    await mount(page);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      const [left, right, status, frame] = await Promise.all(
        [".deco-left", ".deco-right", "#data-status", ".app-frame"].map(async (selector) =>
          (await page.locator(selector).boundingBox())!,
        ),
      );
      expect(left.width).toBeCloseTo(right.width, 0);
      expect(left.height).toBeCloseTo(right.height, 0);
      expect(left.y + left.height).toBeCloseTo(right.y + right.height, 0);
      expect(left.x - frame.x).toBeCloseTo(frame.x + frame.width - (right.x + right.width), 0);
      for (const deco of [left, right])
        expect(
          deco.x + deco.width <= status.x ||
            deco.x >= status.x + status.width ||
            deco.y >= status.y + status.height,
        ).toBe(true);
      if (width === 390) {
        expect(await page.locator(".deco-left").boundingBox()).toMatchObject({ x: 0, width: 90 });
        // 手机装饰图在状态行下方，贴屏幕两边。
        expect(left.y).toBeGreaterThanOrEqual(status.y + status.height);
        expect(right.x + right.width).toBeCloseTo(390, 0);
      } else {
        expect(left).toMatchObject({ x: 0, width: 480 });
        expect(right.x + right.width).toBeCloseTo(1280, 0);
      }
    }
  });
});

test.describe("桌面外壳（原型 xLMks、LEYoN、lVJUc）", () => {
  test.use({ viewport: { width: 1440, height: 1000 } });

  test("外框铺满 1440，顶栏高 52，品牌对齐 1200 内容区，导航居中，当前项深色加下划线", async ({ page }) => {
    await mount(page, true);
    await page.goto("/?area=items");
    const frame = (await page.locator(".app-frame").boundingBox())!;
    expect(frame).toMatchObject({ x: 0, width: 1440 });
    expect((await page.locator(".site-header").boundingBox())!.height).toBe(52);
    expect((await page.locator("#shell-brand").boundingBox())!.x).toBeCloseTo(120, 0);
    await expect(page.locator(".brand-sub")).toHaveText("资料库");
    const nav = (await page.locator(".top-nav").boundingBox())!;
    expect(nav.x + nav.width / 2).toBeCloseTo(720, 0);
    await expect(page.locator("#shell-settings svg")).toHaveCount(1);
    const link = page.locator("#shell-nav-items");
    await expect(link).toHaveCSS("font-size", "14px");
    await expect(link).toHaveCSS("color", "rgb(29, 29, 31)");
    await expect(link).toHaveCSS("font-weight", "400");
    expect(await link.evaluate((node) => getComputedStyle(node, "::after").opacity)).toBe("1");
    // 悬停同样深色加下划线，不用蓝色。
    await page.goto("/?area=quests");
    const other = page.locator("#shell-nav-items");
    await expect(other).toHaveCSS("color", "rgb(82, 87, 96)");
    await other.hover();
    await expect(other).toHaveCSS("color", "rgb(29, 29, 31)");
  });

  test("全部功能下拉对齐 1200 内容区；当前项整行浅灰底、白图标块、蓝图标并打勾", async ({ page }) => {
    await mount(page, true);
    await page.goto("/?area=quests");
    await trigger(page).click();
    const first = (await menu(page).locator("#shell-menu-items").boundingBox())!;
    expect(first.x).toBeCloseTo(120, 0);
    const current = menu(page).locator("#shell-menu-quests");
    await expect(current).toHaveCSS("background-color", "rgb(245, 245, 247)");
    await expect(current.locator(".feature-icon")).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(current.locator(".feature-icon")).toHaveCSS("color", "rgb(0, 102, 204)");
    await expect(current.locator(".feature-check")).toBeVisible();
    await expect(menu(page).locator("#shell-menu-items")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  });

  test("页脚：彩虹小图标加「彩虹岛手札」，浅灰底，没有版本号", async ({ page }) => {
    await mount(page);
    await page.goto("/");
    const footer = page.locator(".site-footer");
    await expect(footer.locator(".footer-brand")).toHaveText("彩虹岛手札");
    await expect(footer.locator("svg")).toHaveCount(1);
    await expect(footer.getByRole("button")).toHaveCount(0);
    await expect(footer).toHaveCSS("background-color", "rgb(245, 245, 247)");
  });

  test("首页：竖卡 280×196、资料与成长同一行、「浏览资料库」标题、首屏白底下半浅灰、状态行蓝点", async ({ page }) => {
    await mount(page, true);
    await page.goto("/");
    const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
    const items = await box("#home-card-items");
    expect(items.width).toBeCloseTo(282, 0);
    expect(items.height).toBeGreaterThanOrEqual(196);
    expect(items.height).toBeLessThanOrEqual(200);
    const bond = await box("#home-card-bond");
    expect(bond.y).toBeCloseTo((await box("#home-card-quests")).y, 0);
    expect(bond.y).toBeCloseTo(items.y, 0);
    expect((await box("#home-card-beauty")).y).toBeGreaterThan(items.y + items.height);
    await expect(page.getByRole("heading", { name: "浏览资料库", level: 2 })).toBeVisible();
    await expect(page.locator(".home-heading h1")).toHaveCSS("font-size", "64px");
    await expect(page.locator(".home-hero")).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(page.locator(".home-page")).toHaveCSS("background-color", "rgb(245, 245, 247)");
    await expect(page.locator("#data-status .status-dot")).toHaveCount(1);
    // 状态行 13px、版本号 600（原型 xLMks › BMUt8／Jxef5，A-R4-1）。
    await expect(page.locator("#data-status")).toHaveCSS("font-size", "13px");
    const version = page.locator("#data-status .version-link");
    await expect(version).toHaveCSS("font-size", "13px");
    await expect(version).toHaveCSS("font-weight", "600");
    await expect(version).toHaveCSS("color", "rgb(29, 29, 31)");
    // 卡片里：图标块和「↗」在上，名称在下，条数最后。
    const card = page.locator("#home-card-items");
    await expect(card.locator(".feature-name")).toHaveCSS("font-size", "24px");
    // 悬停：白底不变，「↗」变深色实心圆。
    await card.hover();
    await expect(card).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(card.locator(".home-arrow")).toHaveCSS("background-color", "rgb(29, 29, 31)");
  });

  test("「任务」图标是带勾的剪贴板（首页和全部功能一致）", async ({ page }) => {
    await mount(page, true);
    await page.goto("/");
    await expect(page.locator("#home-card-quests svg.lucide-clipboard-check")).toHaveCount(1);
    await trigger(page).click();
    await expect(menu(page).locator("#shell-menu-quests svg.lucide-clipboard-check")).toHaveCount(1);
  });
});

test.describe("路由", () => {
  test("旧的 ?item= 链接打开道具详情；后退回到原处", async ({ page }) => {
    await mount(page);
    await page.goto(`/?area=items&q=${encodeURIComponent(anchor.name)}`);
    await page.locator(`[data-item-id="${anchor.id}"]`).click();
    await expect(page.locator("#detail-title")).toHaveText(anchor.name);
    await page.goBack();
    await expect(page.locator("#detail-title")).toHaveCount(0);
    await page.goto(`/?item=${anchor.id}`);
    await expect(page.locator("#detail-title")).toHaveText(anchor.name);
    await expect(page.locator("#shell-nav-items")).toHaveAttribute("aria-current", "page");
    await page.goto(`/?q=${encodeURIComponent(anchor.name)}`);
    await expect(page.locator(`[data-item-id="${anchor.id}"]`)).toHaveCount(1);
  });

  test("没上线的 area 回首页；品牌回首页", async ({ page }) => {
    await mount(page);
    await page.goto("/?area=tryOn");
    await expect(page.getByRole("heading", { name: "彩虹岛手札", level: 1 })).toBeVisible();
    await page.goto("/?area=items");
    await page.locator("#shell-brand").click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "彩虹岛手札", level: 1 })).toBeVisible();
  });
});

test("页面声明了图标，且每个都取得到：浏览器不再自动请求不存在的 /favicon.ico", async ({ page }) => {
  // 测试用的无头 Chromium 不自动请求网站图标，Edge 会；所以这里核对声明，而不是等那条请求。
  await mount(page);
  await page.goto("/");
  const hrefs = await page
    .locator('link[rel~="icon"]')
    .evaluateAll((links) => links.map((link) => (link as HTMLLinkElement).href));
  expect(hrefs.length).toBeGreaterThan(0);
  for (const href of hrefs) {
    if (href.startsWith("data:")) continue;
    expect((await page.request.get(href)).status(), href).toBe(200);
  }
});

test.describe("桌面顶栏与全部功能", () => {
  test("四种状态：无、道具图鉴、全部功能、全部功能展开", async ({ page }) => {
    await mount(page, true);
    await page.goto("/");
    await expect(page.locator("#shell-nav-items")).not.toHaveAttribute("aria-current", "page");
    await expect(trigger(page)).not.toHaveAttribute("data-current", /.*/);
    await expect(trigger(page)).toHaveAttribute("aria-expanded", "false");
    await page.goto("/?area=items");
    await expect(page.locator("#shell-nav-items")).toHaveAttribute("aria-current", "page");
    await page.goto("/?area=quests");
    await expect(trigger(page)).toHaveAttribute("data-current", "true");
    await trigger(page).click();
    await expect(trigger(page)).toHaveAttribute("aria-expanded", "true");
    await expect(trigger(page)).toHaveAttribute("data-open", "true");
    await expect(menu(page)).toBeVisible();
    // 顶栏不放主题切换。
    await expect(page.locator(".site-header").getByRole("button", { name: /主题|深色|浅色/ })).toHaveCount(0);
  });

  test("分资料、成长、装扮三组；所在功能打勾；条数按清单", async ({ page }) => {
    await mount(page, true);
    await page.goto("/?area=beauty");
    await trigger(page).click();
    await expect(menu(page).getByRole("heading", { level: 3 })).toHaveText(["资料", "成长", "装扮"]);
    await expect(menu(page).locator("#shell-menu-bond")).toContainText(
      `${count(new Set(bond.collections.diplomacySupports.map((row) => row.personType)).size)} 位支援者`,
    );
    await expect(menu(page).locator("#shell-menu-items")).toContainText(`${count(coverage.count)} 条`);
    await expect(menu(page).locator("#shell-menu-beauty")).toHaveAttribute("aria-current", "page");
    await expect(menu(page).locator("#shell-menu-beauty .feature-check")).toHaveCount(1);
    await expect(menu(page).locator(".feature-check")).toHaveCount(1);
    // 装扮只写类别名，不带条数副行。
    await expect(menu(page).locator("#shell-menu-beauty .feature-count")).toHaveCount(0);
    await menu(page).locator("#shell-menu-quests").click();
    await expect(page).toHaveURL(/\/\?area=quests$/);
    await expect(menu(page)).toHaveCount(0);
  });

  test("只用键盘：Enter 打开，Esc 关闭，焦点回到按钮", async ({ page }) => {
    await mount(page);
    await page.goto("/?area=items");
    await trigger(page).focus();
    await page.keyboard.press("Enter");
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(menu(page).locator("#shell-menu-items")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press("Space");
    await expect(menu(page)).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
  });

  test("点遮罩、再点按钮都能关；关闭后焦点回到按钮；遮罩不盖顶栏", async ({ page }) => {
    await mount(page);
    await page.goto("/?area=items");
    await trigger(page).click();
    const header = (await page.locator(".site-header").boundingBox())!;
    const mask = (await page.locator(".shell-mask").boundingBox())!;
    expect(mask.y).toBeCloseTo(header.y + header.height, 0);
    await page.mouse.click(40, header.y + header.height + 500);
    await expect(menu(page)).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
    await trigger(page).click();
    await expect(menu(page)).toBeVisible();
    await trigger(page).click();
    await expect(menu(page)).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
  });

  test("可点区域不小于 44px", async ({ page }) => {
    await mount(page, true);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await page.locator(width === 1280 ? "#shell-nav-all" : "#shell-tab-all").click();
      const small = await page
        .locator(".site-header, .bottom-bar, .home-page, .site-footer")
        .locator("a, button")
        .evaluateAll((nodes) =>
          nodes
            .map((node) => ({ node, box: node.getBoundingClientRect() }))
            .filter(({ box }) => box.width > 0 && (box.height < 44 || box.width < 44))
            .map(({ node, box }) => `${node.id || node.textContent} ${box.width}x${box.height}`),
        );
      expect(small, `${width}px`).toEqual([]);
    }
  });
});

test.describe("手机 390 宽", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("底栏三项固定在屏幕底部，当前项只在图标下垫 #ebf3fc 小胶囊；顶栏没有桌面导航", async ({ page }) => {
    await mount(page);
    await page.goto("/");
    const bar = page.getByRole("navigation", { name: "底栏" });
    await expect(bar.getByRole("link").or(bar.getByRole("button"))).toHaveText(["首页", "道具图鉴", "全部功能"]);
    await expect(page.locator("#shell-tab-home")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(page.locator("#shell-tab-home .tab-icon")).toHaveCSS("background-color", "rgb(235, 243, 252)");
    await expect(page.locator("#shell-tab-home")).toHaveCSS("color", "rgb(0, 102, 204)");
    await expect(page.locator("#shell-tab-items .tab-icon")).not.toHaveCSS("background-color", "rgb(235, 243, 252)");
    await expect(page.locator(".top-nav")).toBeHidden();
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const box = (await bar.boundingBox())!;
    expect(box.y + box.height).toBeCloseTo(844, 0);
    await page.locator("#shell-tab-items").click();
    await expect(page).toHaveURL(/\?area=items$/);
    await expect(page.locator("#shell-tab-items .tab-icon")).toHaveCSS("background-color", "rgb(235, 243, 252)");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("全部功能弹层从顶部 44 铺到屏底并盖住底栏；底栏只高亮「全部功能」；按 Esc 关闭、焦点回到底栏按钮", async ({ page }) => {
    await mount(page, true);
    await page.goto("/");
    await page.locator("#shell-tab-all").click();
    await expect(menu(page)).toBeVisible();
    const sheet = (await menu(page).boundingBox())!;
    const bar = (await page.getByRole("navigation", { name: "底栏" }).boundingBox())!;
    expect(sheet.y).toBeCloseTo(44, 0);
    expect(sheet.y + sheet.height).toBeCloseTo(844, 0);
    expect(bar.y + bar.height).toBeCloseTo(844, 0);
    // 弹层盖住底栏：底栏中心点上命中的是弹层。
    expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest("#all-features"), [195, bar.y + 30])).toBe(true);
    await expect(page.locator("#shell-tab-all")).toHaveAttribute("data-current", "true");
    await expect(page.locator("#shell-tab-home")).not.toHaveAttribute("data-current", /.*/);
    await expect(menu(page).locator(".sheet-head h2")).toHaveCSS("font-size", "30px");
    await expect(menu(page).locator(".sheet-close")).toHaveText("关闭");
    await expect(page.locator(".shell-mask")).toHaveCSS("backdrop-filter", "blur(4px)");
    await expect(menu(page).locator(".feature-check")).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveCount(0);
    await expect(page.locator("#shell-tab-all")).toBeFocused();
    await page.locator("#shell-tab-all").click();
    await menu(page).getByRole("button", { name: "关闭全部功能" }).click();
    await expect(menu(page)).toHaveCount(0);
    await page.locator("#shell-tab-all").click();
    await menu(page).locator("#shell-menu-quests").click();
    await expect(page).toHaveURL(/\?area=quests$/);
    await expect(page.locator("#shell-tab-all")).toHaveAttribute("data-current", "true");
  });

  test("首页状态行 13px、版本号 600（原型 obfDg › RY8R5／QfED5）", async ({ page }) => {
    await mount(page);
    await page.goto("/");
    await expect(page.locator("#data-status")).toHaveCSS("font-size", "13px");
    const version = page.locator("#data-status .version-link");
    await expect(version).toHaveCSS("font-size", "13px");
    await expect(version).toHaveCSS("font-weight", "600");
  });

  test("页脚在页面底部；顶栏有设置", async ({ page }) => {
    await mount(page);
    await page.goto("/");
    await expect(page.locator(".site-footer")).toBeVisible();
    await page.getByRole("button", { name: "设置", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "设置" })).toBeVisible();
  });
});

// 验收截图：SHELL_SHOTS=<目录> npx playwright test tests/browser/shell.spec.ts -g 截图
test.describe("截图", () => {
  test.skip(!process.env.SHELL_SHOTS, "只在需要截图时运行");
  const shot = (page: Page, name: string) =>
    page.screenshot({ path: `${process.env.SHELL_SHOTS}/${name}.png`, fullPage: true });
  for (const [label, viewport] of [
    ["desktop-1280", { width: 1280, height: 900 }],
    ["mobile-390", { width: 390, height: 844 }],
  ] as const) {
    test(label, async ({ page }) => {
      await page.setViewportSize(viewport);
      await mount(page, true);
      await page.goto("/");
      await expect(page.locator("#home-card-beauty")).toContainText("款");
      await shot(page, `${label}-home`);
      await page.locator(viewport.width > 700 ? "#shell-nav-all" : "#shell-tab-all").click();
      await expect(menu(page)).toBeVisible();
      await page.screenshot({ path: `${process.env.SHELL_SHOTS}/${label}-home-menu.png` });
      await page.keyboard.press("Escape");
      await page.locator("#home-card-items").click();
      await expect(page.locator(".item-cell").first()).toBeVisible();
      await page.screenshot({ path: `${process.env.SHELL_SHOTS}/${label}-items.png` });
      await page.goto("/?area=quests");
      await page.locator(viewport.width > 700 ? "#shell-nav-all" : "#shell-tab-all").click();
      await expect(menu(page)).toBeVisible();
      await page.screenshot({ path: `${process.env.SHELL_SHOTS}/${label}-quests-menu.png` });
    });
  }
});
