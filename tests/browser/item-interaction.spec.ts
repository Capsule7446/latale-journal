import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ItemRef } from "../../contracts/reading-rules-v1/types.d.ts";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import { RULES_PREFIX } from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { mountFixture } from "./data-fixture";
import { BATTLE, buildEquipPackage } from "./equip-rows";

/**
 * 道具详情整体交互（docs/features/H01-items/INTERACTION.md 验收 1～5）。
 * 行是结构测试行（见 equip-rows.ts）：BATTLE 只有一条强化配方 9301，材料里的 9020200（王者的奥丁勋章）
 * 在道具目录 fixture 里，所以名字链接有「展示」预览；成功率按用例给定。
 */
const fixture = readFixture();
const databaseSha256 = fixture.manifest.databaseSha256;
const ref = (id: number): ItemRef => ({ id, state: "resolved" });
const CHAIN_FIRST = 40101901;
const MATERIAL_A = 180190113; // 镶嵌与强化共用的材料
const PREVIEWED = 9020200;

const rulesAt = (percent: number): RulesPackage =>
  buildEquipPackage(databaseSha256, {
    forgeRecipes: [
      {
        id: 9301,
        mainItem: ref(BATTLE),
        mainQualityCheck: 1,
        requirements: { characterLevel: { status: "none", value: null }, transcend: { status: "none", stage: null, value: null } },
        result: ref(CHAIN_FIRST),
        materials: [
          { slot: 1, item: ref(PREVIEWED), count: 10, quality: 0 },
          { slot: 2, item: ref(MATERIAL_A), count: 1, quality: 0 },
        ],
        conditions: [],
        probability: {
          openCode: 1,
          minRaw: percent,
          maxRaw: percent,
          modifierRaw: 0,
          state: "open",
          configuredRangePercent: { min: percent, max: percent },
        },
        failure: { hintCode: 6, hint: null, result: null, extra: null, losses: { mainItem: { status: "unknown", value: null }, materials: { status: "unknown", value: null }, crystals: { status: "unknown", value: null } } },
      },
    ],
    itemGrowthLinks: [
      {
        id: BATTLE,
        routes: [{ slot: 1, recipeId: 9301, kind: "strengthen", partChange: "same" }],
        refiningRecipeIds: [],
        specialUpgrades: [],
      },
    ],
  });

async function mount(page: Page, rules: RulesPackage) {
  const transport = await mountFixture(page, fixture);
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    const html = (await response.text())
      .replace(/<meta\b[^>]*name="items-data-root"[^>]*>/, `<meta name="items-data-root" content="${DATA_PREFIX}">`)
      .replace(/<meta\b[^>]*name="rules-data-root"[^>]*>/, `<meta name="rules-data-root" content="${RULES_PREFIX}">`);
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

/**
 * 让后台模拟的「完成」消息停在一道门后面：门不开，页面就一直处于「进行中」，进度与取消可以确定地验证。
 * 只改消息送达时机，计算本身仍在真正的 Worker 里跑。
 */
async function gateSimulationDone(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as {
      Worker: typeof Worker;
      __simGate: Promise<void> | null;
      __openSimGate: () => void;
    };
    w.__simGate = new Promise<void>((resolve) => (w.__openSimGate = resolve));
    const Native = w.Worker;
    w.Worker = class extends Native {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        let inner: ((event: MessageEvent) => void) | null = null;
        Object.defineProperty(this, "onmessage", {
          configurable: true,
          get: () => inner,
          set: (handler) => {
            inner = handler;
          },
        });
        this.addEventListener("message", (event) => {
          const type = (event.data as { type?: string } | undefined)?.type;
          if (type === "done") void w.__simGate!.then(() => inner?.(event));
          else inner?.(event);
        });
      }
    };
  });
}

const FORGE = "tab=strengthen&forge-plan=9301&forge-target=1";
const open = async (page: Page, query = FORGE) => {
  await page.goto(`/?item=${BATTLE}&${query}`);
  await expect(page.locator("#detail-title")).toBeVisible();
};
const params = (page: Page) => new URL(page.url()).searchParams;
const runBar = (page: Page) => page.getByTestId("sim-run-bar");
const multi = (page: Page) => runBar(page).getByRole("button", { name: "模拟多次" });
const rounds = (page: Page, value: string) => runBar(page).getByLabel("轮数").selectOption(value);
const historyCount = (page: Page) => page.getByTestId("sim-history-count");
const priceInput = (page: Page, material: number) =>
  page.locator(".sim-settings .price-row").filter({ hasText: String(material) }).locator("input");
const settingsSummary = (page: Page) => page.locator(".sim-settings-details > summary").first();
const itemLink = (page: Page) => page.locator(`a[data-item-ref="${PREVIEWED}"]`).first();
const preview = (page: Page) => page.locator(`[data-item-preview="${PREVIEWED}"]`);
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("道具详情整体交互（桌面）", () => {
  test.use({ viewport: { width: 1440, height: 640 } });
  let easy: RulesPackage;
  test.beforeAll(() => {
    easy = rulesAt(50);
  });
  const openGate = (page: Page) =>
    page.evaluate(() => (window as unknown as { __openSimGate: () => void }).__openSimGate());

  test("验收 1：展开收起列表，切到分解仍是全宽，刷新保持展开；没有查询 API 请求", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const transport = await mount(page, easy);
    await open(page);

    const list = page.locator(".results-panel");
    const detail = page.locator(".detail-inner");
    await expect(list).toBeVisible();
    const narrow = (await detail.boundingBox())!.width;

    await page.getByRole("button", { name: "展开" }).click();
    await expect(page.locator(".site-content.detail-expanded")).toHaveCount(1);
    await expect(list).toBeHidden();
    expect((await detail.boundingBox())!.width).toBeGreaterThan(narrow);
    await expect(page.getByRole("button", { name: "收起" })).toBeVisible();

    await page.getByRole("tab", { name: "分解" }).click();
    expect(params(page).get("tab")).toBe("breakdown");
    await expect(list).toBeHidden();
    await expect(page.locator(".site-content.detail-expanded")).toHaveCount(1);

    await page.reload();
    await expect(page.locator("#detail-title")).toBeVisible();
    await expect(page.locator(".site-content.detail-expanded")).toHaveCount(1);
    await expect(list).toBeHidden();

    await page.getByRole("button", { name: "收起" }).click();
    await expect(list).toBeVisible();
    await page.reload();
    await expect(page.locator(".site-content.detail-expanded")).toHaveCount(0);

    expect(transport.apiCalls).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("验收 2：1,000 轮有进度、分布图、一条历史；改单价两处一致；取消不留半截结果", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await gateSimulationDone(page);
    await mount(page, easy);
    await open(page);
    await expect(historyCount(page)).toHaveText("0 / 50");

    await rounds(page, "1000");
    await multi(page).click();
    // 进行中：有进度和取消，按钮不能重复点
    await expect(page.getByTestId("sim-progress")).toBeVisible();
    await expect(page.getByTestId("sim-progress-text")).toContainText("1,000");
    await expect(page.getByRole("button", { name: "取消" })).toBeVisible();
    await expect(multi(page)).toBeDisabled();
    await expect(page.getByTestId("sim-multi-result")).toHaveCount(0);
    await openGate(page);

    const result = page.getByTestId("sim-multi-result");
    await expect(result).toHaveAttribute("data-rounds", "1000");
    await expect(page.getByTestId("sim-progress")).toHaveCount(0);
    // 强化没有 Ely 资料、材料没定价：不画全零的花费图，改画每轮尝试次数并注明
    const chart = page.getByTestId("sim-distribution");
    await expect(chart).toBeVisible();
    await expect(chart).toHaveAttribute("data-basis", "attempts");
    await expect(page.getByTestId("sim-distribution-note")).toContainText("没填单价");
    await expect(page.locator(".distribution-bar").first()).toBeVisible();
    await expect(historyCount(page)).toHaveText("1 / 50");
    await expect(page.locator(".history-list li")).toHaveCount(1);
    await expect(page.locator(".history-list li").first()).toContainText("多次 1,000 轮");
    await expect(page.locator(".history-list li").first()).toContainText("+1");

    // 单价是全局设置：在镶嵌标签填，回强化标签看到同一个数
    await page.getByRole("tab", { name: "镶嵌" }).click();
    await page.locator(".sim-settings-details summary").first().click();
    await priceInput(page, MATERIAL_A).fill("100");
    await page.getByRole("tab", { name: "强化" }).click();
    await settingsSummary(page).click();
    await expect(priceInput(page, MATERIAL_A)).toHaveValue("100");
    // 改了设置：旧结果还在，但标明与当前设置不符，不悄悄换数
    await expect(page.getByTestId("sim-multi-result")).toBeVisible();
    await expect(page.getByTestId("sim-stale")).toBeVisible();

    // 历史跨标签是同一份；清空只清当前道具
    await page.getByRole("button", { name: "清空历史" }).click();
    await expect(historyCount(page)).toHaveText("0 / 50");
    await expect(page.getByTestId("sim-history-empty")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("验收 2：取消后显示已取消、没有结果也没有历史", async ({ page }) => {
    await gateSimulationDone(page);
    await mount(page, easy);
    await open(page);
    await rounds(page, "10000");
    await multi(page).click();
    await expect(page.getByTestId("sim-progress")).toBeVisible();
    await expect(page.getByTestId("sim-progress-text")).toContainText("10,000");
    await page.getByRole("button", { name: "取消" }).click();
    await expect(page.getByTestId("sim-cancelled")).toBeVisible();
    await expect(page.getByTestId("sim-progress")).toHaveCount(0);
    await expect(page.getByTestId("sim-multi-result")).toHaveCount(0);
    await expect(historyCount(page)).toHaveText("0 / 50");
    // 取消后即使完成消息迟到也不出结果；可以立刻再跑
    await openGate(page);
    await page.waitForTimeout(300);
    await expect(page.getByTestId("sim-multi-result")).toHaveCount(0);
    await expect(historyCount(page)).toHaveText("0 / 50");
    await expect(multi(page)).toBeEnabled();
  });

  test("验收 3：悬停出「展示」面板，点击跳转，后退还原目标阶、方案、结果与位置，前进也对", async ({ page }) => {
    await mount(page, easy);
    await open(page);
    await rounds(page, "1000");
    await multi(page).click();
    await expect(page.getByTestId("sim-multi-result")).toHaveAttribute("data-rounds", "1000");

    await page.mouse.move(2, 2);
    await itemLink(page).scrollIntoViewIfNeeded();
    await itemLink(page).hover();
    await expect(preview(page)).toBeVisible();
    await expect(preview(page)).toHaveAttribute("data-mode", "hover");
    await expect(preview(page)).toContainText("王者的奥丁勋章");
    // 浮窗里的面板与详情里同宽 204（journal#41）。
    await expect(preview(page).locator(".item-panel")).toHaveCSS("width", "204px");
    // 移开后收起
    await page.mouse.move(2, 2);
    await expect(preview(page)).toBeHidden();

    // 滚到结果附近再点名字
    await page.getByTestId("sim-distribution").scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => scrollY);
    expect(before).toBeGreaterThan(50);
    await itemLink(page).evaluate((anchor) => (anchor as HTMLElement).scrollIntoView({ block: "center" }));
    const clicked = await page.evaluate(() => scrollY);
    await itemLink(page).click();
    await expect(page).toHaveURL(new RegExp(`item=${PREVIEWED}`));
    expect(params(page).get("forge-plan")).toBeNull();
    expect(params(page).get("forge-target")).toBeNull();

    await page.goBack();
    await expect(page.locator("#detail-title")).toHaveText("吴刚猛男斧头");
    expect(params(page).get("forge-plan")).toBe("9301");
    await expect(page.locator("#forge-target")).toHaveValue("1");
    await expect(page.getByTestId("sim-multi-result")).toHaveAttribute("data-rounds", "1000");
    await expect(page.getByTestId("sim-distribution")).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(clicked - 120);
    await expect(historyCount(page)).toHaveText("1 / 50");

    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`item=${PREVIEWED}`));
    await page.goBack();
    await expect(page.getByTestId("sim-multi-result")).toBeVisible();
  });

  test("验收 3：键盘聚焦名字也弹出预览，Esc 收起，Enter 跳转", async ({ page }) => {
    await mount(page, easy);
    await open(page);
    await page.locator("#detail-title").focus();
    for (let step = 0; step < 120; step += 1) {
      await page.keyboard.press("Tab");
      const onLink = await page.evaluate(
        (id) => (document.activeElement as HTMLElement | null)?.getAttribute("data-item-ref") === id,
        String(PREVIEWED),
      );
      if (onLink) break;
    }
    await expect(preview(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(preview(page)).toBeHidden();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`item=${PREVIEWED}`));
  });

  test("验收 4：复制的链接在新窗口只还原路线，没有模拟结果和历史", async ({ page, browser }) => {
    await mount(page, easy);
    await open(page);
    await rounds(page, "1000");
    await multi(page).click();
    await expect(page.getByTestId("sim-multi-result")).toBeVisible();
    await expect(historyCount(page)).toHaveText("1 / 50");

    // 链接里只有道具、标签、目标阶、所选方案（不带轮数、结果、展开状态）
    const link = (await page.locator("[data-share-url]").getAttribute("data-share-url"))!;
    const shared = new URL(link);
    expect(Object.fromEntries(shared.searchParams)).toEqual({
      item: String(BATTLE),
      tab: "strengthen",
      "forge-plan": "9301",
      "forge-target": "1",
    });

    const fresh = await browser.newContext({ viewport: { width: 1440, height: 640 } });
    try {
      const other = await fresh.newPage();
      const errors: string[] = [];
      other.on("pageerror", (error) => errors.push(error.message));
      await mount(other, easy);
      await other.goto(link);
      await expect(other.locator("#detail-title")).toHaveText("吴刚猛男斧头");
      expect(params(other).get("tab")).toBe("strengthen");
      expect(params(other).get("forge-plan")).toBe("9301");
      await expect(other.locator("#forge-target")).toHaveValue("1");
      await expect(other.getByTestId("sim-multi-result")).toHaveCount(0);
      await expect(other.getByTestId("sim-result")).toHaveCount(0);
      await expect(historyCount(other)).toHaveText("0 / 50");
      await expect(other.locator(".site-content.detail-expanded")).toHaveCount(0);
      expect(errors).toEqual([]);
    } finally {
      await fresh.close();
    }
  });
});

test.describe("道具详情整体交互（320px 手机）", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test("验收 5：标签条横向滚动且当前标签可见，长按名字出预览，没有「展开」按钮", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await mount(page, rulesAt(50));
    await open(page);

    await expect(page.getByRole("button", { name: /^(展开|收起)$/ })).toBeHidden();

    const bar = page.getByRole("tablist", { name: "道具详情标签" });
    const metrics = await bar.evaluate((node) => ({
      scroll: node.scrollWidth,
      client: node.clientWidth,
      overflowX: getComputedStyle(node).overflowX,
      top: node.getBoundingClientRect().top,
      tops: Array.from(node.querySelectorAll("[role=tab]")).map((tab) => Math.round(tab.getBoundingClientRect().top)),
    }));
    expect(metrics.scroll).toBeGreaterThan(metrics.client);
    expect(["auto", "scroll"]).toContain(metrics.overflowX);
    expect(new Set(metrics.tops).size).toBe(1); // 一行，不换行

    // 切到最后一个标签：条自己滚过去，该标签完整在可见范围内
    const last = page.getByRole("tab").last();
    await last.click();
    await expect(last).toHaveAttribute("aria-selected", "true");
    await expect
      .poll(() =>
        page.evaluate(() => {
          const strip = document.querySelector('[role="tablist"]')!.getBoundingClientRect();
          const tab = document.querySelector('[role="tab"][aria-selected="true"]')!.getBoundingClientRect();
          return tab.left >= strip.left - 1 && tab.right <= strip.right + 1;
        }),
      )
      .toBe(true);
    expect(await overflow(page)).toBeLessThanOrEqual(1);

    // 回强化：长按名字出预览（触摸），抬手不跳转；点「打开详情」才去
    await page.getByRole("tab", { name: "强化" }).click();
    const link = itemLink(page);
    await link.scrollIntoViewIfNeeded();
    const box = (await link.boundingBox())!;
    const point = { clientX: box.x + 8, clientY: box.y + box.height / 2 };
    const touch = { pointerType: "touch", pointerId: 7, isPrimary: true, button: 0, bubbles: true, ...point };
    await link.dispatchEvent("pointerdown", { ...touch, buttons: 1 });
    await expect(preview(page)).toBeVisible({ timeout: 3000 });
    await expect(preview(page)).toHaveAttribute("data-mode", "touch");
    await link.dispatchEvent("pointerup", touch);
    await link.dispatchEvent("click", { button: 0, bubbles: true });
    expect(params(page).get("item")).toBe(String(BATTLE));
    await expect(preview(page)).toBeVisible();
    await preview(page).getByRole("link", { name: "打开详情" }).click();
    await expect(page).toHaveURL(new RegExp(`item=${PREVIEWED}`));
    await page.goBack();
    await expect(page.locator("#detail-title")).toHaveText("吴刚猛男斧头");
    expect(params(page).get("forge-target")).toBe("1");

    // 轻点（没到长按时间）直接跳转，不出预览
    const again = itemLink(page);
    await again.scrollIntoViewIfNeeded();
    await again.tap();
    await expect(page).toHaveURL(new RegExp(`item=${PREVIEWED}`));
    await expect(preview(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("验收 5：窄屏跑多次模拟，结果与分布图不横向撑破页面", async ({ page }) => {
    await mount(page, rulesAt(50));
    await open(page);
    await rounds(page, "1000");
    await multi(page).tap();
    await expect(page.getByTestId("sim-multi-result")).toBeVisible();
    await expect(page.getByTestId("sim-distribution")).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
  });
});
