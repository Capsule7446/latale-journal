import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { enlargedFixture, readFixture } from "../fixture-package";
import { mountFixture } from "./data-fixture";

const fixture = readFixture();
const items = fixture.document.items;
const anchor = items.find((item) => item.id === "84905009")!;
// Items outside search keep their detail page but are never listed.
const listed = (list: typeof items) =>
  list.filter((item) => item.search.scope !== "excluded");
const listedCount = listed(items).length.toLocaleString("zh-CN");
// 搜索只查名称：某个名字应当命中的格数。
const byName = (list: typeof items, name: string) =>
  listed(list).filter((item) => item.name.toLowerCase().includes(name.toLowerCase()));
const total = (n: number | string) => `共 ${n} 条`;
// 「没有发生」的断言前用 page.clock 把时间推过对应延迟：桌面悬停约 0.3 秒出浮窗，搜索框停止输入约 0.22 秒才搜索。
// 推进 1 秒一定越过，不必和实现里的数值逐毫秒对齐。
const PAST_HOVER_DELAY = 1000;
const PAST_SEARCH_DELAY = 1000;
const cells = (page: Page) => page.locator(".item-cell");
const count = (page: Page) => page.locator(".items-count");
const resultIds = (page: Page) =>
  cells(page).evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("data-item-id")),
  );
const searchBox = (page: Page) =>
  page.getByRole("textbox", { name: "搜索道具名称", exact: true });
const panel = (page: Page) => page.locator("#item-filter-panel");
const openJob = (page: Page) => page.getByRole("button", { name: /职业/ });
// 重新读取资料入口：浏览器重新联网（online 事件）时重读；设置里的「联网」胶囊只显示状态。
const checkForUpdates = async (page: Page) => {
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
};
const state = (page: Page, label: string, option: string) =>
  page.getByRole("radiogroup", { name: label }).getByText(option, { exact: true });

test("real basic fields load through static files, ids no longer match, and retired URL filters do nothing", async ({
  page,
}) => {
  expect(anchor).toBeDefined();
  const transport = await mountFixture(page, fixture);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(
    "/?area=items&state=empty&destroy=0&auctioncat=1&source=x&job=unsupported&lvmin=invalid&buff=1&setname=1&desc=1&filters=1",
  );
  await expect(page.locator("#data-status")).toContainText(
    `真实测试子集：${items.length.toLocaleString("zh-CN")}`,
  );
  await expect(count(page)).toHaveText(total(listedCount));
  await expect(
    page.getByRole("checkbox", { name: "只查初始形态" }),
  ).toBeEnabled();
  await expect(
    page.getByRole("checkbox", { name: "只查初始形态" }),
  ).not.toBeChecked();
  // 「同时搜索」三项和编号搜索都已取消，说明文字也不再出现。
  await expect(page.getByText("同时搜索")).toHaveCount(0);
  await expect(page.getByText(/Buff名称与说明|未接入/)).toHaveCount(0);
  await expect(searchBox(page)).toHaveAttribute("placeholder", "搜索道具名称");
  // 搜编号得 0 条；搜名称才有。
  await searchBox(page).fill(anchor.id);
  await expect(count(page)).toHaveText(total(0));
  await expect(page.getByText("没有匹配的道具", { exact: true })).toBeVisible();
  await searchBox(page).fill(anchor.name);
  await expect(cells(page)).toHaveCount(byName(items, anchor.name).length);
  await page.locator(`[data-item-id="${anchor.id}"]`).click();
  await expect(page.locator("#detail-title")).toHaveText(anchor.name);
  expect(
    await page.locator('[data-description-status="success"]').textContent(),
  ).toBe(anchor.description.value.trimStart()); // 开头的换行不画（B18）
  await expect(
    page.getByRole("tab", { name: "获取方式" }),
  ).toBeDisabled();
  await expect(
    page.locator(".route-toggle,.permissions,.stat-list"),
  ).toHaveCount(0);
  // 详情是盖在列表上的弹出卡：先关掉才能再用搜索框。
  await page.keyboard.press("Escape");
  await expect(page.locator(".item-modal")).toHaveCount(0);
  await searchBox(page).fill(anchor.name.slice(0, 2) + "不存在");
  await expect(count(page)).toHaveText(total(0));
  expect(transport.apiCalls).toEqual([]);
  expect(errors).toEqual([]);
});

test("a cell shows icon, name and the category path from the type down, never the bag", async ({
  page,
}) => {
  await mountFixture(page, fixture);
  await page.goto(`/?area=items&q=${encodeURIComponent(anchor.name)}`);
  const cell = page.locator(`[data-item-id="${anchor.id}"]`);
  await expect(cell.locator(".item-cell-name")).toHaveText(anchor.name);
  // 觉醒·雨伞：装备 / 战斗物品 / 武器 / 雨伞 → 去掉背包。
  await expect(cell.locator(".item-cell-tag")).toHaveText("战斗物品 / 武器 / 雨伞");
  await expect(cell.locator(".item-icon")).toHaveCount(1);
  // 分类缺失的层不写，没有分类名时回到放置信息的类型名。
  const partial = items.find((item) => item.id === "9776001");
  if (partial) {
    await page.goto(`/?area=items&q=${encodeURIComponent(partial.name)}`);
    await expect(
      page.locator(`[data-item-id="${partial.id}"] .item-cell-tag`),
    ).toHaveText("战斗物品 / 武器");
  }
  // 同名的两层写一次：消耗 / 消耗 → 消耗。
  const same = items.find((item) => item.id === "1044408");
  if (same) {
    await page.goto(`/?area=items&q=${encodeURIComponent(same.name)}`);
    await expect(
      page.locator(`[data-item-id="${same.id}"] .item-cell-tag`),
    ).toHaveText("消耗");
  }
});

test("missing category stays missing in detail while bag placement drives the tree", async ({
  page,
}) => {
  const missingCategory = items.find(
    (item) => item.category.status !== "success",
  )!;
  expect(missingCategory).toBeDefined();
  const hits = byName(items, missingCategory.name).length;
  const name = encodeURIComponent(missingCategory.name);
  await mountFixture(page, fixture);
  await page.goto(`/?area=items&q=${name}&item=${missingCategory.id}`);
  await expect(page.locator("#detail-title")).toHaveText(missingCategory.name);
  await expect(page.locator(".category-path")).toHaveAttribute(
    "data-category-status",
    "missing",
  );
  await expect(count(page)).toHaveText(total(hits));
  // The legacy category path is missing, but the new bag placement is proven, so the
  // bag tree still reaches this record; resetting the filters keeps it too.
  await page.goto(
    `/?area=items&q=${name}&cats=equipment,consumables,other,quests,pets&filters=1`,
  );
  await expect(count(page)).toHaveText(total(hits));
  await page.getByRole("button", { name: "重置筛选", exact: true }).click();
  await expect(count(page)).toHaveText(total(hits));
  await expect(searchBox(page)).toHaveValue(missingCategory.name);
  const absentId = String(
    Math.max(...items.map((item) => Number(item.id))) + 1,
  );
  await page.goto(`/?item=${absentId}`);
  await expect(
    page.getByText("此资料版本未收录该编号", { exact: true }),
  ).toBeVisible();
  await expect(page.locator("#detail-title")).toHaveCount(0);
});

// The items-v2 producer fixtures carry no record with a missing description (J#17 rebuilt
// them); the check returns once a producer fixture covers one. Nothing is invented here.
test("a missing description stays missing in the detail", async ({ page }) => {
  const missingDescription = items.find(
    (item) => item.description.status === "missing",
  );
  test.skip(
    !missingDescription,
    "no producer fixture record has a missing description",
  );
  await mountFixture(page, fixture);
  await page.goto(`/?item=${missingDescription!.id}`);
  await expect(page.locator("#detail-title")).toHaveText(
    missingDescription!.name,
  );
  await expect(page.locator('[data-description-status="missing"]')).toHaveText("—");
});

test("request failures can retry; invalid updates keep the last verified release", async ({
  page,
}) => {
  const transport = await mountFixture(page, fixture);
  transport.failCurrent = true;
  await page.goto("/?area=items");
  await expect(page.locator("#data-status")).toHaveText("资料加载失败");
  await expect(page.locator(".items-results").getByRole("alert")).toContainText(
    "HTTP 503",
  );
  await expect(count(page)).toHaveText(total("—"));
  transport.failCurrent = false;
  await page
    .locator(".items-results")
    .getByRole("button", { name: "重试" })
    .click();
  await expect(page.locator("main")).toHaveAttribute(
    "data-data-version",
    fixture.current.dataVersion,
  );
  const damaged = new Map(fixture.files);
  damaged.set(
    `/data/items-v1/${fixture.current.manifest.path}`,
    Buffer.from(" "),
  );
  transport.files = damaged;
  await checkForUpdates(page);
  await expect(page.locator("#data-status")).toHaveText(
    "更新失败，继续显示已验证资料。",
  );
  await expect(page.locator("main")).toHaveAttribute(
    "data-data-version",
    fixture.current.dataVersion,
  );
  await expect(count(page)).toHaveText(total(listedCount));
  transport.files = fixture.files;
  await page
    .locator(".items-status")
    .getByRole("button", { name: "重试" })
    .click();
  await expect(page.locator("#data-status")).toContainText("真实测试子集");
});

test("desktop and 320px show producer text and preserve navigation and display settings", async ({
  page,
}) => {
  const hits = byName(items, anchor.name).length;
  await mountFixture(page, fixture);
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(`/?area=items&q=${encodeURIComponent(anchor.name)}`);
    await expect(cells(page)).toHaveCount(hits);
    await page.screenshot({
      path: test.info().outputPath(`real-${width}-list.png`),
      fullPage: true,
    });
    await page.locator(`[data-item-id="${anchor.id}"]`).click();
    await expect(page.locator("#detail-title")).toHaveText(anchor.name);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    // 桌面是 960 宽的卡，手机整页（盖满屏幕）。
    const box = (await page.locator(".item-modal").boundingBox())!;
    if (width === 320) {
      expect(box.width).toBe(320);
      expect(box.height).toBe(1000);
    } else expect(box.width).toBe(960);
    await page.screenshot({
      path: test.info().outputPath(`real-${width}-detail.png`),
    });
    const close = page.getByRole("button", {
      name: width === 1440 ? "关闭" : "返回",
      exact: true,
    });
    if (width === 1440) {
      const another = listed(items).find((item) => item.id !== anchor.id)!;
      await page.keyboard.press("Escape");
      await expect(page.locator(`[data-item-id="${anchor.id}"]`)).toBeFocused();
      await searchBox(page).fill(another.name);
      await page.locator(`[data-item-id="${another.id}"]`).click();
      await expect(page.locator("#detail-title")).toHaveText(another.name);
      await close.click();
      await expect(page.locator(`[data-item-id="${another.id}"]`)).toBeFocused();
      await searchBox(page).fill(anchor.name);
      await page.locator(`[data-item-id="${anchor.id}"]`).click();
      await expect(page.locator("#detail-title")).toHaveText(anchor.name);
    }
    await close.click();
    await expect(page.locator(`[data-item-id="${anchor.id}"]`)).toBeFocused();
    await expect(searchBox(page)).toHaveValue(anchor.name);
  }
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("radio", { name: "深色", exact: true }).click();
  await page.getByRole("radio", { name: "紧凑", exact: true }).click();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator("html")).toHaveClass("dark compact");
  await expect(cells(page)).toHaveCount(hits);
  await page.screenshot({
    path: test.info().outputPath("real-320-dark.png"),
    fullPage: true,
  });
});

// 全量运行时偶发失败的原因：返回时列表用 useDeferredValue 的旧搜索词先渲染，焦点还原只试了一帧，
// 那一帧里目标格还没出现。现在还原最多重试到格子出现；这里把 CPU 压慢，让「先画旧列表、后画新列表」
// 的间隔稳定出现（修复前在 8 倍降速下会失败）。
test("going back to a list that renders late still restores focus", async ({
  page,
}) => {
  await mountFixture(page, fixture);
  await page.goto(`/?area=items&q=${encodeURIComponent(anchor.name)}`);
  await page.locator(`[data-item-id="${anchor.id}"]`).click();
  await expect(page.locator("#detail-title")).toHaveText(anchor.name);
  await page.keyboard.press("Escape");
  // 把这一条历史改成「全部道具」，并让第一格（不在 anchor.name 的结果里）拿到焦点；
  // 再前进到详情（列表换成 anchor.name 的结果），退回来时目标格只出现在稍后才画出的新列表里。
  await searchBox(page).fill("");
  await expect(count(page)).toHaveText(total(listedCount));
  const target = cells(page).first();
  const targetId = (await target.getAttribute("data-item-id"))!;
  expect(byName(items, anchor.name).some((item) => item.id === targetId)).toBe(false);
  await target.focus();
  await page.goForward();
  await expect(page.locator("#detail-title")).toHaveText(anchor.name);
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setCPUThrottlingRate", { rate: 8 });
  await page.goBack();
  // 格子要等低优先级的新列表画出来才有；整套测试里机器忙，等待上限放宽到 20 秒。
  await expect(page.locator(`[data-item-id="${targetId}"]`)).toBeFocused({ timeout: 20_000 });
  await session.send("Emulation.setCPUThrottlingRate", { rate: 1 });
});

test.describe("道具格悬停浮窗与详情弹出卡（#57）", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("hovering a cell shows a 204-wide panel to its right; moving away, Esc and a click close it", async ({
    page,
  }) => {
    await mountFixture(page, fixture);
    await page.goto(`/?area=items&q=${encodeURIComponent(anchor.name)}`);
    const cell = page.locator(`[data-item-id="${anchor.id}"]`);
    const preview = page.locator(`[data-cell-preview="${anchor.id}"]`);
    await page.mouse.move(2, 2);
    await cell.hover();
    await expect(preview).toBeVisible();
    await expect(preview).toContainText(anchor.name);
    const cellBox = (await cell.boundingBox())!;
    const box = (await preview.boundingBox())!;
    expect(Math.round(box.width)).toBe(204);
    expect(box.x).toBeGreaterThanOrEqual(cellBox.x + cellBox.width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(900);
    // 格子本身：边框 #858a92，上移 2px。
    await expect
      .poll(() =>
        cell.evaluate((node) => {
          const style = getComputedStyle(node);
          return [style.backgroundColor, style.transform];
        }),
      )
      .toEqual(["rgb(133, 138, 146)", "matrix(1, 0, 0, 1, 0, -2)"]);
    await page.keyboard.press("Escape");
    await expect(preview).toHaveCount(0);
    await cell.hover({ position: { x: 20, y: 20 } });
    await page.mouse.move(2, 2);
    await expect(preview).toHaveCount(0);
    // 点击进详情时浮窗已收起
    await cell.hover();
    await expect(preview).toBeVisible();
    await cell.click();
    await expect(preview).toHaveCount(0);
    await expect(page.locator(".item-modal")).toBeVisible();
  });

  test("reduced motion keeps the hover colour but does not lift the cell", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mountFixture(page, fixture);
    await page.goto(`/?area=items&q=${encodeURIComponent(anchor.name)}`);
    const cell = page.locator(`[data-item-id="${anchor.id}"]`);
    await cell.hover();
    await expect
      .poll(() => cell.evaluate((node) => getComputedStyle(node).backgroundColor))
      .toBe("rgb(133, 138, 146)");
    expect(await cell.evaluate((node) => getComputedStyle(node).transform)).toBe("none");
  });

  test("the popup card is 960 wide over a blurred overlay; header shows icon, #id, name and the path without the bag", async ({
    page,
  }) => {
    await mountFixture(page, fixture);
    await page.goto(`/?area=items&q=${encodeURIComponent(anchor.name)}`);
    await page.locator(`[data-item-id="${anchor.id}"]`).click();
    const card = page.locator(".item-modal");
    await expect(card).toBeVisible();
    expect((await card.boundingBox())!.width).toBe(960);
    const overlay = await page.locator(".item-modal-overlay").evaluate((node) => {
      const style = getComputedStyle(node);
      return [style.backgroundColor, style.backdropFilter];
    });
    expect(overlay).toEqual(["rgba(32, 35, 42, 0.38)", "blur(4px)"]);
    const heading = page.locator(".detail-heading");
    await expect(heading.locator(".item-icon")).toHaveCount(1);
    await expect(heading.locator(".eyebrow")).toHaveText(`道具 #${anchor.id}`);
    await expect(heading.locator("#detail-title")).toHaveText(anchor.name);
    await expect(heading.locator(".category-path")).toHaveText(
      "战斗物品 / 武器 / 雨伞",
    );
    // 列表留在下面不动
    await expect(searchBox(page)).toHaveValue(anchor.name);
  });

  test("Esc, the overlay and the close button each close the card and put focus back on the cell", async ({
    page,
  }) => {
    await mountFixture(page, fixture);
    await page.goto(`/?area=items&q=${encodeURIComponent(anchor.name)}`);
    const cell = page.locator(`[data-item-id="${anchor.id}"]`);
    const card = page.locator(".item-modal");
    for (const how of ["escape", "overlay", "button"] as const) {
      await cell.click();
      await expect(card).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`item=${anchor.id}`));
      if (how === "escape") await page.keyboard.press("Escape");
      else if (how === "overlay") await page.mouse.click(8, 450);
      else await page.getByRole("button", { name: "关闭", exact: true }).click();
      await expect(card).toHaveCount(0);
      await expect(page).not.toHaveURL(/item=/);
      await expect(cell).toBeFocused();
    }
  });

  test("back and refresh restore ?item= and &tab=; the card's tabs change only the URL", async ({
    page,
  }) => {
    await mountFixture(page, fixture);
    await page.goto(`/?area=items&q=${encodeURIComponent(anchor.name)}`);
    await page.locator(`[data-item-id="${anchor.id}"]`).click();
    const tabs = page.getByRole("tab");
    const second = (await tabs.nth(1).isEnabled()) ? tabs.nth(1) : tabs.nth(0);
    const key = (await second.getAttribute("id"))!.replace("detail-tab-", "");
    await second.click();
    if (key !== "display") await expect(page).toHaveURL(new RegExp(`tab=${key}`));
    await page.reload();
    await expect(page.locator("#detail-title")).toHaveText(anchor.name);
    await expect(second).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Escape");
    await expect(page.locator(".item-modal")).toHaveCount(0);
    await page.goForward();
    await expect(page.locator("#detail-title")).toHaveText(anchor.name);
    await page.goBack();
    await expect(page.locator(".item-modal")).toHaveCount(0);
  });

  test("an item the release does not have shows its id and a way back, and the URL is left alone", async ({
    page,
  }) => {
    await mountFixture(page, fixture);
    const absentId = String(Math.max(...items.map((item) => Number(item.id))) + 1);
    await page.goto(`/?area=items&item=${absentId}&tab=sources`);
    const card = page.locator(".item-modal");
    await expect(card.getByText("此资料版本未收录该编号", { exact: true })).toBeVisible();
    await expect(card.getByText(`编号 #${absentId}`)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`item=${absentId}&tab=sources`));
    await card.getByRole("button", { name: "返回列表", exact: true }).click();
    await expect(card).toHaveCount(0);
    await expect(page).not.toHaveURL(/item=/);
  });
});

test.describe("手机整页详情（390 宽）（#57）", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("no hover panel; a tap opens a full page with a 44-high bar; back restores page, scroll and focus", async ({
    page,
  }) => {
    await mountFixture(page, fixture);
    await page.clock.install();
    // 带着搜索词滚到列表中段，返回后搜索、滚动位置和焦点都要还在。
    await page.goto("/?area=items&size=10");
    const target = cells(page).nth(6);
    const id = (await target.getAttribute("data-item-id"))!;
    await target.scrollIntoViewIfNeeded();
    const scrolled = await page.evaluate(() => scrollY);
    expect(scrolled).toBeGreaterThan(0);
    await target.hover();
    await page.clock.runFor(PAST_HOVER_DELAY);
    await expect(page.locator("[data-cell-preview]")).toHaveCount(0);
    await target.tap();
    const card = page.locator(".item-modal");
    await expect(card).toBeVisible();
    expect(await card.boundingBox()).toMatchObject({ x: 0, y: 0, width: 390, height: 844 });
    const bar = page.locator(".detail-toolbar");
    expect(Math.round((await bar.boundingBox())!.height)).toBe(44);
    await expect(page.getByRole("button", { name: "关闭", exact: true })).toBeHidden();
    const back = page.getByRole("button", { name: "返回", exact: true });
    await expect(back).toBeVisible();
    expect((await back.boundingBox())!.x).toBeLessThan(40);
    // 标签条横向可滚动，没有撑破页面
    const strip = page.getByRole("tablist", { name: "道具详情标签" });
    expect(await strip.evaluate((node) => getComputedStyle(node).overflowX)).toMatch(/auto|scroll/);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(1);
    await back.tap();
    await expect(card).toHaveCount(0);
    await expect(page).toHaveURL(/size=10/);
    await expect(page).not.toHaveURL(/item=/);
    await expect(page.locator(`[data-item-id="${id}"]`)).toBeFocused();
    expect(Math.abs((await page.evaluate(() => scrollY)) - scrolled)).toBeLessThan(40);
  });
});

test("IME composition completes before applying an actual producer name query", async ({
  page,
}) => {
  await mountFixture(page, fixture);
  await page.clock.install();
  await page.goto("/?area=items");
  await expect(count(page)).toHaveText(total(listedCount));
  const input = searchBox(page);
  await input.dispatchEvent("compositionstart");
  await input.fill(anchor.name);
  await page.clock.runFor(PAST_SEARCH_DELAY);
  await expect(count(page)).toHaveText(total(listedCount));
  await input.dispatchEvent("compositionend", { data: anchor.name });
  await expect
    .poll(() => new URL(page.url()).searchParams.get("q"))
    .toBe(anchor.name);
  await expect(page.locator(`[data-item-id="${anchor.id}"]`)).toBeVisible();
});

test("one unchanged application switches whole producer releases after successful verification", async ({
  page,
}) => {
  const second = readFixture("items-v1-b");
  const transport = await mountFixture(page, fixture);
  await page.goto("/?area=items");
  await expect(page.locator("main")).toHaveAttribute(
    "data-data-version",
    fixture.current.dataVersion,
  );
  const scripts = await page
    .locator("script[src]")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("src")));
  transport.files = second.files;
  await checkForUpdates(page);
  await expect(page.locator("main")).toHaveAttribute(
    "data-data-version",
    second.current.dataVersion,
  );
  await expect(count(page)).toHaveText(
    total(listed(second.document.items).length.toLocaleString("zh-CN")),
  );
  await expect(page.locator("#data-status")).toContainText(
    `真实测试子集：${second.document.items.length} / ${second.manifest.coverage.fullPublicCount.toLocaleString("zh-CN")}`,
  );
  // Both producer releases share IDs; pick a listed record whose content differs.
  const added = listed(second.document.items).find(
    (item) =>
      JSON.stringify(item) !==
      JSON.stringify(items.find((original) => original.id === item.id)),
  )!;
  expect(added).toBeDefined();
  await searchBox(page).fill(added.name);
  await page.locator(`[data-item-id="${added.id}"]`).click();
  await expect(page.locator("#detail-title")).toHaveText(added.name);
  expect(
    await page
      .locator("script[src]")
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("src"))),
  ).toEqual(scripts);
  expect(transport.apiCalls).toEqual([]);
});

test("category cascade is bag > type > second layer, a ticked bag ticks its types, chips remove, housing and excluded types are absent", async ({
  page,
}) => {
  await mountFixture(page, fixture);
  await page.goto("/?area=items&filters=1");
  const bags = panel(page).getByRole("group", { name: "背包", exact: true });
  const types = panel(page).getByRole("group", { name: "道具类型", exact: true });
  for (const bag of ["装备栏", "消耗品栏", "其他栏", "任务栏", "宠物栏"])
    await expect(
      bags.getByRole("checkbox", { name: bag, exact: true }),
    ).toBeVisible();
  await expect(panel(page).getByText("房屋装饰栏")).toHaveCount(0);
  const equipmentIds = listed(items)
    .filter((item) => item.placement.bag === "equipment")
    .map((item) => item.id);
  const equipment = bags.getByRole("checkbox", { name: "装备栏", exact: true });
  await equipment.check({ force: true });
  await expect
    .poll(() => new URL(page.url()).searchParams.get("cats"))
    .toBe("equipment");
  await expect(count(page)).toHaveText(total(equipmentIds.length));
  await expect(page.getByRole("button", { name: "分类与条件（1）" })).toBeVisible();
  await page.getByRole("button", { name: "展开装备栏" }).click();
  const names = ["战斗物品", "时装", "特效物品", "宝石"];
  for (const type of names)
    await expect(
      types.getByRole("checkbox", { name: type, exact: true }),
    ).toBeChecked();
  // Excluded or housing types never appear below any bag.
  for (const hidden of ["外壳", "家具", "定位仪", "种子"])
    await expect(panel(page).getByText(hidden, { exact: true })).toHaveCount(0);
  await types.getByRole("checkbox", { name: "宝石", exact: true }).uncheck({ force: true });
  await expect(equipment).not.toBeChecked();
  expect(
    await equipment.evaluate((node: HTMLInputElement) => node.indeterminate),
  ).toBe(true);
  const gems = listed(items).filter(
    (item) => item.placement.typeLabel === "宝石",
  );
  await expect(count(page)).toHaveText(total(equipmentIds.length - gems.length));
  const cats = new URL(page.url()).searchParams.get("cats")!.split(",");
  expect(cats).toHaveLength(3);
  expect(cats.every((key) => key.startsWith("equipment/"))).toBe(true);
  // 已选项是可移除的标签，不写背包。
  const chips = panel(page).getByRole("list", { name: "已选分类" });
  await expect(chips.getByRole("button")).toHaveCount(3);
  await expect(chips).not.toContainText("装备栏");
  await chips.getByRole("button", { name: "移除分类 时装" }).click();
  await expect(chips.getByRole("button")).toHaveCount(2);
  // Ticking the bag again goes back to the single bag key.
  await equipment.check({ force: true });
  await expect
    .poll(() => new URL(page.url()).searchParams.get("cats"))
    .toBe("equipment");
  await page.getByRole("button", { name: "重置筛选", exact: true }).click();
  await expect(count(page)).toHaveText(total(listedCount));
  await expect(page.getByRole("button", { name: "分类与条件", exact: true })).toBeVisible();
});

test("class, level, exact match and states filter all bags; unknown stays only for any", async ({
  page,
}) => {
  await mountFixture(page, fixture);
  await page.goto("/?area=items&filters=1");
  await openJob(page).click();
  await page.getByRole("option", { name: "职业2", exact: true }).click();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("job"))
    .toBe("class:2");
  // Default: no class requirement or class 2. Unknown and other classes are out.
  await expect(count(page)).toHaveText(total(6));
  expect(await resultIds(page)).toEqual([
    "751601",
    "1044408",
    "1833017",
    "8000003",
    "10318202",
    "162300006",
  ]);
  await page.getByRole("checkbox", { name: "精准匹配" }).check({ force: true });
  await expect(count(page)).toHaveText(total(2));
  expect(await resultIds(page)).toEqual(["1044408", "162300006"]);
  await page.getByRole("checkbox", { name: "精准匹配" }).uncheck({ force: true });
  // A normal level range also applies to non-equipment bags; unknown levels drop out.
  await page.getByLabel("普通等级最低").fill("1");
  await expect(count(page)).toHaveText(total(4));
  expect(await resultIds(page)).toEqual([
    "751601",
    "1833017",
    "8000003",
    "10318202",
  ]);
  await page.getByRole("checkbox", { name: "精准匹配" }).check({ force: true });
  await expect(count(page)).toHaveText(total(0));
  // Inverted range is reported in place, the text is kept and the field is ignored.
  await page.getByLabel("普通等级最低").fill("60");
  await page.getByLabel("普通等级最高").fill("50");
  await expect(
    page.getByRole("alert").filter({ hasText: "最低值不能大于最高值" }),
  ).toBeVisible();
  await expect(page.getByLabel("普通等级最低")).toHaveValue("60");
  await expect(count(page)).toHaveText(total(2));
  await page.getByLabel("普通等级最低").fill("");
  await page.getByLabel("普通等级最高").fill("");
  await page.getByRole("checkbox", { name: "精准匹配" }).uncheck({ force: true });
  await openJob(page).click();
  await page.getByRole("option", { name: "不限职业", exact: true }).click();
  await expect(count(page)).toHaveText(total(listedCount));
  // States: 可以/不可以 never include unknown.
  await state(page, "交易", "可以").click();
  const yes = listed(items).filter(
    (item) => item.states.trade === "yes",
  ).length;
  await expect(count(page)).toHaveText(total(yes));
  await state(page, "交易", "不可以").click();
  const no = listed(items).filter((item) => item.states.trade === "no").length;
  await expect(count(page)).toHaveText(total(no));
  expect(yes + no).toBeLessThan(listed(items).length);
  await expect(page.getByLabel("破坏")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "分类与条件（1）" })).toBeVisible();
});

test("the filter panel works from the keyboard alone", async ({ page }) => {
  await mountFixture(page, fixture);
  await page.goto("/?area=items");
  const toggle = page.getByRole("button", { name: "分类与条件", exact: true });
  // 版本载入前按钮是禁用的，回车不会生效；等可用再按。
  await expect(toggle).toBeEnabled();
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeVisible();
  // 三段选择：方向键在「不限／可以／不可以」之间移动并选中。
  await state(page, "存仓", "不限").focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => new URL(page.url()).searchParams.get("storage"))
    .toBe("1");
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => new URL(page.url()).searchParams.get("storage"))
    .toBe("0");
  // 下拉：回车打开，方向键移动，回车选中，Esc 关闭。
  await openJob(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect
    .poll(() => new URL(page.url()).searchParams.get("job"))
    .not.toBeNull();
  // 勾选：空格。
  const initial = page.getByRole("checkbox", { name: "只查初始形态" });
  await initial.focus();
  await page.keyboard.press("Space");
  await expect(initial).toBeChecked();
});

test("initial form only narrows the equipment bag", async ({ page }) => {
  await mountFixture(page, fixture);
  await page.goto("/?area=items&filters=1");
  await page.getByRole("checkbox", { name: "只查初始形态" }).check({ force: true });
  await expect
    .poll(() => new URL(page.url()).searchParams.get("initial"))
    .toBe("1");
  const expected = listed(items).filter(
    (item) =>
      item.placement.bag !== "equipment" || item.initialForm.value === true,
  );
  expect(expected.length).toBeLessThan(listed(items).length);
  await expect(count(page)).toHaveText(total(expected.length));
  await page.getByRole("checkbox", { name: "只查初始形态" }).uncheck({ force: true });
  await expect(count(page)).toHaveText(total(listedCount));
});

test("old links with retired or stale parameters are ignored without an error", async ({
  page,
}) => {
  await mountFixture(page, fixture);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(
    "/?area=items&destroy=0&auctioncat=3&cats=old%2Fpath,legacy&job=gone&lvmin=x&limin=-1&exact=maybe&trade=maybe&initial=0&filters=1",
  );
  await expect(count(page)).toHaveText(total(listedCount));
  await expect(
    page.getByRole("alert").filter({ hasText: "请输入非负" }),
  ).toHaveCount(2);
  await expect(openJob(page)).toContainText("不限");
  expect(errors).toEqual([]);
});

test("items outside search keep their detail; unproven placement shows only without a category", async ({
  page,
}) => {
  const second = readFixture("items-v1-b");
  const excluded = second.document.items.find(
    (item) => item.search.scope === "excluded",
  )!;
  const unknown = second.document.items.find(
    (item) => item.search.scope === "unknown",
  )!;
  expect(excluded && unknown).toBeTruthy();
  await mountFixture(page, second);
  await page.goto(`/?area=items&q=${encodeURIComponent(excluded.name)}`);
  await expect(
    page.locator(`[data-item-id="${excluded.id}"]`),
  ).toHaveCount(0);
  await page.goto(`/?item=${excluded.id}`);
  await expect(page.locator("#detail-title")).toHaveText(excluded.name);
  await page.goto(`/?area=items&q=${encodeURIComponent(unknown.name)}`);
  await expect(page.locator(`[data-item-id="${unknown.id}"]`)).toHaveCount(1);
  await page.goto(
    `/?area=items&q=${encodeURIComponent(unknown.name)}&cats=equipment,consumables,other,quests,pets`,
  );
  await expect(page.locator(`[data-item-id="${unknown.id}"]`)).toHaveCount(0);
});

test("pager: 默认每页 24，首页末页写文字，跳页、页码省略号和每页 24／48／96 可用", async ({
  page,
}) => {
  // 夹具复制到 156 条可列出：每页 24 得 7 页。
  await mountFixture(page, enlargedFixture(fixture, 12));
  await page.goto("/?area=items");
  await expect(count(page)).toHaveText(total(156));
  await expect(cells(page)).toHaveCount(24);
  const pager = page.getByRole("navigation", { name: "道具分页" });
  await expect(pager.getByRole("button", { name: "第 1 页" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // 首页、末页写文字；页数超过 5 画省略号。
  await expect(pager.getByRole("button", { name: "首页" })).toHaveText("首页");
  await expect(pager.getByRole("button", { name: "末页" })).toHaveText("末页");
  await expect(pager.locator(".pager-gap")).toHaveCount(1);
  await expect(pager.getByRole("button", { name: "首页" })).toBeDisabled();
  await expect(pager.getByRole("button", { name: "上一页" })).toBeDisabled();
  await pager.getByRole("button", { name: "末页" }).click();
  await expect(pager.getByRole("button", { name: "第 7 页" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(cells(page)).toHaveCount(12);
  await expect(pager.getByRole("button", { name: "末页" })).toBeDisabled();
  // 跳页：越界就地报错，合法则跳转。
  const jump = page.getByRole("textbox", { name: "道具跳转页码" });
  await jump.fill("9");
  await jump.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "请输入 1–7" })).toBeVisible();
  await jump.fill("1");
  await jump.press("Enter");
  await expect(pager.getByRole("button", { name: "第 1 页" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // 每页条数：24／48／96，换后页数跟着变，网址带上 size。
  const size = page.getByRole("button", { name: /每页/ });
  await expect(size).toContainText("每页 24 条");
  await size.click();
  await expect(page.getByRole("option")).toHaveText(["24 条", "48 条", "96 条"]);
  await page.getByRole("option", { name: "96 条" }).click();
  await expect(size).toContainText("每页 96 条");
  await expect(cells(page)).toHaveCount(96);
  await expect(pager.getByRole("button", { name: "第 2 页" })).toBeVisible();
  await expect(pager.getByRole("button", { name: "第 3 页" })).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("size")).toBe("96");
});

test("pager: 只有 1 页时四个翻页按钮都不可用、跳页隐藏；旧链接的每页 10 按 24 处理", async ({
  page,
}) => {
  await mountFixture(page, fixture);
  await page.goto("/?area=items&size=10&page=3");
  await expect(count(page)).toHaveText(total(listedCount));
  await expect(cells(page)).toHaveCount(listed(items).length);
  const pager = page.getByRole("navigation", { name: "道具分页" });
  for (const name of ["首页", "上一页", "下一页", "末页"])
    await expect(pager.getByRole("button", { name })).toBeDisabled();
  await expect(page.getByRole("textbox", { name: "道具跳转页码" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /每页/ })).toContainText("每页 24 条");
});

test("zero hits, loading and unreachable data each get their own state", async ({
  page,
}) => {
  const transport = await mountFixture(page, fixture);
  await page.goto("/?area=items&q=%E4%B8%8D%E5%AD%98%E5%9C%A8%E7%9A%84%E5%90%8D%E5%AD%97");
  await expect(page.getByText("没有匹配的道具", { exact: true })).toBeVisible();
  await expect(count(page)).toHaveText(total(0));
  // 零命中不画分页，也没有说明句。
  await expect(page.locator(".item-pager")).toHaveCount(0);
  await expect(page.getByText("调整名称")).toHaveCount(0);
  // 加载中：资料请求被拖住时是骨架格。
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/data/items-v1/current.json", async (route) => {
    await gate;
    await route.fallback();
  });
  await page.goto("/?area=items");
  await expect(page.getByRole("status", { name: "正在读取资料" })).toBeVisible();
  await expect(page.locator("#data-status")).toHaveText("正在读取资料…");
  release();
  await expect(count(page)).toHaveText(total(listedCount));
  expect(transport.apiCalls).toEqual([]);
});

test("筛选面板桌面：默认展开装备栏 › 战斗物品；标签只写末级名；职业下拉限高向下、已选带勾；重置是蓝字链接", async ({
  page,
}) => {
  await mountFixture(page, fixture);
  await page.goto("/?area=items&filters=1");
  const bags = panel(page).getByRole("group", { name: "背包" });
  const types = panel(page).getByRole("group", { name: "道具类型" });
  const second = panel(page).getByRole("group", { name: "第二层" });
  await expect(bags.getByRole("button", { name: "展开装备栏" })).toHaveAttribute("aria-expanded", "true");
  await expect(types.getByRole("button", { name: /展开战斗物品/ })).toHaveAttribute("aria-expanded", "true");
  await expect(second.getByRole("checkbox").first()).toBeVisible();
  // 选一个第二层：标签只写末级名，不写「战斗物品 ›」。
  const name = await second.getByRole("checkbox").first().evaluate(
    (node) => node.closest("label")!.textContent!.trim(),
  );
  await second.getByRole("checkbox").first().check({ force: true });
  const chips = panel(page).getByRole("list", { name: "已选分类" });
  await expect(chips.getByRole("button")).toHaveText([name]);
  // 网址里带 tree 时照网址，不再套默认。
  await page.goto("/?area=items&filters=1&tree=equipment");
  await expect(panel(page).getByRole("group", { name: "第二层" }).getByRole("checkbox")).toHaveCount(0);
  // 重置筛选：蓝字链接，没有分隔线。
  const reset = page.getByRole("button", { name: "重置筛选", exact: true });
  await expect(reset).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(panel(page).locator(".fp-footer")).toHaveCSS("border-top-width", "0px");
  // 职业触发框写「不限职业」，展开后箭头翻转、已选项带勾。
  const job = openJob(page);
  await expect(job).toContainText("不限职业");
  await job.click();
  await expect(job).toHaveAttribute("aria-expanded", "true");
  const options = page.getByRole("option");
  await expect(options.first()).toHaveText("不限职业");
  await expect(options.first().locator(".select-check")).toBeVisible();
  const box = await job.boundingBox();
  const list = await page.locator(".select-list").boundingBox();
  expect(list!.y).toBeGreaterThan(box!.y); // 一律向下展开
  expect(list!.height).toBeLessThanOrEqual(6 * 38 + 1);
});

test.describe("道具图鉴列表手机（390 宽）", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("「分类与条件」按内容宽度靠右；分页写「第 1 / N 页」，下一行只有跳页，没有每页控件", async ({
    page,
  }) => {
    await mountFixture(page, enlargedFixture(fixture, 12));
    await page.goto("/?area=items");
    await expect(count(page)).toHaveText(total(156));
    const toggle = page.getByRole("button", { name: "分类与条件", exact: true });
    const box = (await toggle.boundingBox())!;
    expect(box.width).toBeLessThan(250);
    expect(Math.round(box.x + box.width)).toBe(390 - 16);
    const pager = page.getByRole("navigation", { name: "道具分页" });
    await expect(pager).toContainText("第 1 / 7 页");
    // 按钮位置固定：行起点 x=16，按钮在 37、81 ｜ 233、277，内侧两颗之间留 108（原型 d4Tdn › QQWqy，C9）。
    const xs: number[] = [];
    for (const name of ["首页", "上一页", "下一页", "末页"]) {
      const button = (await pager.getByRole("button", { name }).boundingBox())!;
      expect(Math.round(button.width)).toBe(44);
      xs.push(Math.round(button.x - 16));
    }
    expect(xs).toEqual([37, 81, 233, 277]);
    await expect(page.getByRole("textbox", { name: "道具跳转页码" })).toBeVisible();
    await expect(page.getByRole("button", { name: /每页/ })).toBeHidden();
    await expect(cells(page)).toHaveCount(24);
  });

  test("320 宽三位、四位页码都是一行，内侧两颗按钮之间固定 108、按钮不随页码移动（C9）", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    // 夹具复制到 2,412 条：每页 24 得 101 页。
    await mountFixture(page, enlargedFixture(fixture, 200));
    await page.goto("/?area=items&page=100");
    const pager = page.getByRole("navigation", { name: "道具分页" });
    await expect(pager).toContainText("第 100 / 101 页");
    // 页码不折行，宽度定死 108、整块留给文字（没有左右内边距，「第 1000 / 3348 页」在 320 宽也是一行）。
    const text = pager.locator(".pager-compact");
    await expect(text).toHaveCSS("white-space", "nowrap");
    await expect(text).toHaveCSS("padding-left", "0px");
    await expect(text).toHaveCSS("padding-right", "0px");
    const compact = (await text.boundingBox())!;
    expect(Math.round(compact.height)).toBe(21);
    const buttonXs = async () => {
      const xs: number[] = [];
      for (const name of ["首页", "上一页", "下一页", "末页"])
        xs.push((await pager.getByRole("button", { name }).boundingBox())!.x);
      return xs;
    };
    const before = await buttonXs();
    expect(Math.round(before[2] - (before[1] + 44))).toBe(108);
    // 全量道具包是 3,348 页：换成最长的四位／四位页码（约 109 宽，比 108 宽），页码块仍是 108，按钮一个像素都不动。
    await text.evaluate((node) => {
      node.textContent = "第 3348 / 3348 页";
    });
    expect(Math.round((await text.boundingBox())!.width)).toBe(108);
    expect(await buttonXs()).toEqual(before);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    ).toBeLessThanOrEqual(0);
  });
});
