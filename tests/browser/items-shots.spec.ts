import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFixture } from "../fixture-package";
import { mountFixture } from "./data-fixture";

// 截图只在设了 ITEMS_SHOTS=<目录> 时生成（PR 附图用）：
//   ITEMS_SHOTS=docs/screenshots/j56-items npx playwright test tests/browser/items-shots.spec.ts
const dir = process.env.ITEMS_SHOTS;
test.skip(!dir, "设置 ITEMS_SHOTS 才生成截图");

const fixture = readFixture();
const listed = fixture.document.items.filter((item) => item.search.scope !== "excluded");
const shot = (page: Page, name: string, fullPage = true) =>
  page.screenshot({ path: `${dir}/${name}.png`, fullPage });
const count = (page: Page) => page.locator(".items-count");

for (const [label, viewport] of [
  ["desktop-1440", { width: 1440, height: 900 }],
  ["mobile-390", { width: 390, height: 844 }],
] as const) {
  test(label, async ({ page }) => {
    await page.setViewportSize(viewport);
    const transport = await mountFixture(page, fixture);
    await page.goto("/?area=items");
    await expect(count(page)).toHaveText(`共 ${listed.length} 条`);
    await shot(page, `${label}-list`);

    // 筛选：默认
    await page.goto("/?area=items&filters=1");
    await expect(page.locator("#item-filter-panel")).toBeVisible();
    await shot(page, `${label}-filter`);

    // 筛选：已选（装备栏 › 战斗物品 › 武器类、普通等级最低、职业）
    await page.goto("/?area=items&filters=1");
    const narrow = viewport.width < 768;
    if (narrow) {
      await page.getByRole("button", { name: "展开装备栏" }).click();
      await page.getByRole("button", { name: "展开战斗物品" }).click();
    } else {
      await page.getByRole("button", { name: "展开装备栏" }).click();
      await page.getByRole("button", { name: "展开战斗物品" }).click();
    }
    await page.getByRole("checkbox", { name: "雨伞", exact: true }).check({ force: true });
    await page.getByLabel("普通等级最低").fill("1");
    await page.getByRole("button", { name: /职业/ }).click();
    await page.getByRole("option", { name: "职业2", exact: true }).click();
    await expect(page.getByRole("button", { name: "分类与条件（3）" })).toBeVisible();
    await shot(page, `${label}-filter-selected`);
    await page.getByRole("button", { name: /职业/ }).click();
    await shot(page, `${label}-filter-job-open`, false);
    await page.keyboard.press("Escape");

    // 零命中
    await page.goto("/?area=items&q=%E4%B8%8D%E5%AD%98%E5%9C%A8%E7%9A%84%E5%90%8D%E5%AD%97");
    await expect(page.getByText("没有匹配的道具", { exact: true })).toBeVisible();
    await shot(page, `${label}-zero`);

    // 加载中
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/data/items-v1/current.json", async (route) => {
      await gate;
      await route.fallback();
    });
    await page.goto("/?area=items");
    await expect(page.getByRole("status", { name: "正在读取资料" })).toBeVisible();
    await shot(page, `${label}-loading`);
    release();
    await expect(count(page)).toHaveText(`共 ${listed.length} 条`);
    await page.unroute("**/data/items-v1/current.json");

    // 资料不可达
    transport.failCurrent = true;
    await page.goto("/?area=items");
    await expect(page.locator("#data-status")).toHaveText("资料加载失败");
    await shot(page, `${label}-unreachable`);
    transport.failCurrent = false;

    // 分页：每页 10 时 2 页；窄页码窗口见 catalog 测试
    await page.goto("/?area=items");
    await page.locator(".item-pager").scrollIntoViewIfNeeded();
    await page.locator(".item-pager").screenshot({ path: `${dir}/${label}-pager.png` });
  });
}
