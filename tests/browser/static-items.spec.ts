import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFixture } from "../fixture-package";
import { mountFixture } from "./data-fixture";

const fixture = readFixture();
const items = fixture.document.items;
const anchor = items.find((item) => item.id === "84905009")!;
// Items outside search keep their detail page but are never listed.
const listed = (list: typeof items) =>
  list.filter((item) => item.search.scope !== "excluded");
const listedCount = listed(items).length.toLocaleString("zh-CN");
const resultIds = (page: Page) =>
  page
    .locator(".item-result")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-item-id")),
    );

test("real basic fields load through static files, exact IDs stay exact, and retired URL filters do nothing", async ({
  page,
}) => {
  expect(anchor).toBeDefined();
  const transport = await mountFixture(page, fixture);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(
    "/?state=empty&destroy=0&auctioncat=1&source=x&job=unsupported&lvmin=invalid&buff=1&setname=1",
  );
  await expect(page.locator("#data-status")).toContainText(
    `真实测试子集：${items.length.toLocaleString("zh-CN")}`,
  );
  await expect(page.locator(".results-heading")).toHaveText(
    `资料结果 ${listedCount}`,
  );
  await expect(
    page.getByRole("checkbox", { name: "只查初始形态" }),
  ).toBeEnabled();
  await expect(
    page.getByRole("checkbox", { name: "只查初始形态" }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: /Buff名称与说明/ }),
  ).toBeDisabled();
  await expect(
    page.getByRole("checkbox", { name: /Buff名称与说明/ }),
  ).not.toBeChecked();
  await page
    .getByRole("textbox", { name: "搜索道具名称或精确编号" })
    .fill(anchor.id);
  await expect(page.locator(".item-result")).toHaveCount(1);
  await page.locator(`[data-item-id="${anchor.id}"]`).click();
  await expect(page.locator("#detail-title")).toHaveText(anchor.name);
  expect(
    await page.locator('[data-description-status="success"]').textContent(),
  ).toBe(anchor.description.value);
  await expect(
    page.getByRole("tab", { name: "获取方式（未接入）" }),
  ).toBeDisabled();
  await expect(
    page.locator(".route-toggle,.permissions,.stat-list"),
  ).toHaveCount(0);
  await page
    .getByRole("textbox", { name: "搜索道具名称或精确编号" })
    .fill("849050");
  await expect(page.locator(".results-heading")).toHaveText("资料结果 0");
  await expect(page.getByText("没有匹配的道具", { exact: true })).toBeVisible();
  expect(transport.apiCalls).toEqual([]);
  expect(errors).toEqual([]);
});

test("missing category stays missing in detail while bag placement drives the tree", async ({
  page,
}) => {
  const missingCategory = items.find(
    (item) => item.category.status !== "success",
  )!;
  expect(missingCategory).toBeDefined();
  await mountFixture(page, fixture);
  await page.goto(`/?q=${missingCategory.id}&item=${missingCategory.id}`);
  await expect(page.locator("#detail-title")).toHaveText(missingCategory.name);
  await expect(page.locator(".category-path")).toHaveAttribute(
    "data-category-status",
    "missing",
  );
  await expect(page.locator(".results-heading")).toHaveText("资料结果 1");
  // The legacy category path is missing, but the new bag placement is proven, so the
  // bag tree still reaches this record; clearing the tree keeps it too.
  await page.goto(
    `/?q=${missingCategory.id}&cats=equipment,consumables,other,quests,pets&filters=1`,
  );
  await expect(page.locator(".results-heading")).toHaveText("资料结果 1");
  await page.getByRole("button", { name: "清空分类", exact: true }).click();
  await expect(page.locator(".results-heading")).toHaveText("资料结果 1");
  await expect(
    page.getByRole("textbox", { name: "搜索道具名称或精确编号" }),
  ).toHaveValue(missingCategory.id);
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
  await expect(page.locator('[data-description-status="missing"]')).toHaveText(
    "说明缺失",
  );
});

test("request failures can retry; invalid updates keep the last verified release", async ({
  page,
}) => {
  const transport = await mountFixture(page, fixture);
  transport.failCurrent = true;
  await page.goto("/?area=items");
  await expect(page.locator("#data-status")).toHaveText("资料加载失败");
  await expect(page.locator(".results-panel").getByRole("alert")).toContainText(
    "HTTP 503",
  );
  await expect(page.locator(".results-heading")).toHaveText("资料结果 -");
  transport.failCurrent = false;
  await page
    .locator(".results-panel")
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
  await page.getByRole("button", { name: "检查资料更新" }).click();
  await expect(page.locator("#data-status")).toHaveText(
    "更新失败，继续显示已验证资料。",
  );
  await expect(page.locator("main")).toHaveAttribute(
    "data-data-version",
    fixture.current.dataVersion,
  );
  await expect(page.locator(".results-heading")).toHaveText(
    `资料结果 ${listedCount}`,
  );
  transport.files = fixture.files;
  await page
    .locator(".data-notice")
    .getByRole("button", { name: "重试" })
    .click();
  await expect(page.locator("#data-status")).toContainText("真实测试子集");
});

test("desktop and 320px show producer text and preserve navigation and display settings", async ({
  page,
}) => {
  await mountFixture(page, fixture);
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(`/?q=${anchor.id}`);
    await expect(page.locator(".item-result")).toHaveCount(1);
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
    if (width === 320)
      await expect(page.locator(".results-panel")).toBeHidden();
    await page.screenshot({
      path: test.info().outputPath(`real-${width}-detail.png`),
      fullPage: true,
    });
    if (width === 1440) {
      const another = items.find((item) => item.id !== anchor.id)!;
      await page
        .getByRole("textbox", { name: "搜索道具名称或精确编号" })
        .fill(another.id);
      await page.locator(`[data-item-id="${another.id}"]`).click();
      await expect(page.locator("#detail-title")).toHaveText(another.name);
      await page
        .getByRole("button", { name: "返回上一页", exact: true })
        .click();
      await expect(page.locator("#detail-title")).toHaveText(anchor.name);
    }
    await page.getByRole("button", { name: "返回列表", exact: true }).click();
    await expect(page.locator(`[data-item-id="${anchor.id}"]`)).toBeFocused();
    await expect(
      page.getByRole("textbox", { name: "搜索道具名称或精确编号" }),
    ).toHaveValue(anchor.id);
  }
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: "深色", exact: true }).click();
  await page.getByRole("button", { name: "紧凑", exact: true }).click();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator("html")).toHaveClass("dark compact");
  await expect(page.locator(".item-result")).toHaveCount(1);
  await page.screenshot({
    path: test.info().outputPath("real-320-dark.png"),
    fullPage: true,
  });
});

test("IME composition completes before applying an actual producer name query", async ({
  page,
}) => {
  await mountFixture(page, fixture);
  await page.goto("/?area=items");
  await expect(page.locator(".results-heading")).toHaveText(
    `资料结果 ${listedCount}`,
  );
  const input = page.getByRole("textbox", { name: "搜索道具名称或精确编号" });
  await input.dispatchEvent("compositionstart");
  await input.fill(anchor.name);
  await page.waitForTimeout(300);
  await expect(page.locator(".results-heading")).toHaveText(
    `资料结果 ${listedCount}`,
  );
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
  await page.getByRole("button", { name: "检查资料更新" }).click();
  await expect(page.locator("main")).toHaveAttribute(
    "data-data-version",
    second.current.dataVersion,
  );
  await expect(page.locator(".results-heading")).toHaveText(
    `资料结果 ${listed(second.document.items).length.toLocaleString("zh-CN")}`,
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
  await page
    .getByRole("textbox", { name: "搜索道具名称或精确编号" })
    .fill(added.id);
  await page.locator(`[data-item-id="${added.id}"]`).click();
  await expect(page.locator("#detail-title")).toHaveText(added.name);
  expect(
    await page
      .locator("script[src]")
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("src"))),
  ).toEqual(scripts);
  expect(transport.apiCalls).toEqual([]);
});

test("category tree is bag > type > second layer, a ticked bag ticks its types, housing and excluded types are absent", async ({
  page,
}) => {
  await mountFixture(page, fixture);
  await page.goto("/?filters=1");
  const tree = page.locator(".category-tree").first();
  for (const bag of ["装备栏", "消耗品栏", "其他栏", "任务栏", "宠物栏"])
    await expect(
      tree.getByRole("checkbox", { name: bag, exact: true }),
    ).toBeVisible();
  await expect(tree.getByText("房屋装饰栏")).toHaveCount(0);
  const equipmentIds = listed(items)
    .filter((item) => item.placement.bag === "equipment")
    .map((item) => item.id);
  const equipment = tree.getByRole("checkbox", { name: "装备栏", exact: true });
  await equipment.check();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("cats"))
    .toBe("equipment");
  await expect(page.locator(".results-heading")).toHaveText(
    `资料结果 ${equipmentIds.length}`,
  );
  await page.getByRole("button", { name: "展开装备栏" }).click();
  const types = ["战斗物品", "时装", "特效物品", "宝石"];
  for (const type of types)
    await expect(
      tree.getByRole("checkbox", { name: type, exact: true }),
    ).toBeChecked();
  // Excluded or housing types never appear below any bag.
  for (const hidden of ["外壳", "家具", "定位仪", "种子"])
    await expect(tree.getByText(hidden, { exact: true })).toHaveCount(0);
  await tree.getByRole("checkbox", { name: "宝石", exact: true }).uncheck();
  await expect(equipment).not.toBeChecked();
  expect(
    await equipment.evaluate((node: HTMLInputElement) => node.indeterminate),
  ).toBe(true);
  const gems = listed(items).filter(
    (item) => item.placement.typeLabel === "宝石",
  );
  await expect(page.locator(".results-heading")).toHaveText(
    `资料结果 ${equipmentIds.length - gems.length}`,
  );
  const cats = new URL(page.url()).searchParams.get("cats")!.split(",");
  expect(cats).toHaveLength(3);
  expect(cats.every((key) => key.startsWith("equipment/"))).toBe(true);
  // Ticking the bag again goes back to the single bag key.
  await equipment.check();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("cats"))
    .toBe("equipment");
  await page.getByRole("button", { name: "清空分类", exact: true }).click();
  await expect(page.locator(".results-heading")).toHaveText(
    `资料结果 ${listedCount}`,
  );
});

test("class, level, exact match and states filter all bags; unknown stays only for any", async ({
  page,
}) => {
  await mountFixture(page, fixture);
  await page.goto("/?filters=1");
  const heading = page.locator(".results-heading");
  await page.getByLabel("职业条件").selectOption({ label: "职业2" });
  await expect
    .poll(() => new URL(page.url()).searchParams.get("job"))
    .toBe("class:2");
  // Default: no class requirement or class 2. Unknown and other classes are out.
  await expect(heading).toHaveText("资料结果 6");
  expect(await resultIds(page)).toEqual([
    "751601",
    "1044408",
    "1833017",
    "8000003",
    "10318202",
    "162300006",
  ]);
  await page.getByRole("checkbox", { name: "精准匹配" }).check();
  await expect(heading).toHaveText("资料结果 2");
  expect(await resultIds(page)).toEqual(["1044408", "162300006"]);
  await page.getByRole("checkbox", { name: "精准匹配" }).uncheck();
  // A normal level range also applies to non-equipment bags; unknown levels drop out.
  await page.getByLabel("普通等级最低").fill("1");
  await expect(heading).toHaveText("资料结果 4");
  expect(await resultIds(page)).toEqual([
    "751601",
    "1833017",
    "8000003",
    "10318202",
  ]);
  await page.getByRole("checkbox", { name: "精准匹配" }).check();
  await expect(heading).toHaveText("资料结果 0");
  // Inverted range is reported in place, the text is kept and the field is ignored.
  await page.getByLabel("普通等级最低").fill("60");
  await page.getByLabel("普通等级最高").fill("50");
  await expect(
    page.getByRole("alert").filter({ hasText: "最低值不能大于最高值" }),
  ).toBeVisible();
  await expect(page.getByLabel("普通等级最低")).toHaveValue("60");
  await expect(heading).toHaveText("资料结果 2");
  await page.getByLabel("普通等级最低").fill("");
  await page.getByLabel("普通等级最高").fill("");
  await page.getByRole("checkbox", { name: "精准匹配" }).uncheck();
  await page.getByLabel("职业条件").selectOption({ label: "不限" });
  await expect(heading).toHaveText(`资料结果 ${listedCount}`);
  // States: 可以/不可以 never include unknown.
  await page.getByLabel("交易筛选").selectOption("1");
  const yes = listed(items).filter(
    (item) => item.states.trade === "yes",
  ).length;
  await expect(heading).toHaveText(`资料结果 ${yes}`);
  await page.getByLabel("交易筛选").selectOption("0");
  const no = listed(items).filter((item) => item.states.trade === "no").length;
  await expect(heading).toHaveText(`资料结果 ${no}`);
  expect(yes + no).toBeLessThan(listed(items).length);
  await expect(page.getByLabel("破坏筛选")).toHaveCount(0);
});

test("initial form only narrows the equipment bag", async ({ page }) => {
  await mountFixture(page, fixture);
  await page.goto("/?area=items");
  await page.getByRole("checkbox", { name: "只查初始形态" }).check();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("initial"))
    .toBe("1");
  const expected = listed(items).filter(
    (item) =>
      item.placement.bag !== "equipment" || item.initialForm.value === true,
  );
  expect(expected.length).toBeLessThan(listed(items).length);
  await expect(page.locator(".results-heading")).toHaveText(
    `资料结果 ${expected.length}`,
  );
  await page.getByRole("checkbox", { name: "只查初始形态" }).uncheck();
  await expect(page.locator(".results-heading")).toHaveText(
    `资料结果 ${listedCount}`,
  );
});

test("old links with retired or stale parameters are ignored without an error", async ({
  page,
}) => {
  await mountFixture(page, fixture);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(
    "/?destroy=0&auctioncat=3&cats=old%2Fpath,legacy&job=gone&lvmin=x&limin=-1&exact=maybe&trade=maybe&initial=0&filters=1",
  );
  await expect(page.locator(".results-heading")).toHaveText(
    `资料结果 ${listedCount}`,
  );
  await expect(
    page.getByRole("alert").filter({ hasText: "请输入非负" }),
  ).toHaveCount(1);
  await expect(page.getByLabel("职业条件")).toHaveValue("");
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
  await page.goto(`/?q=${excluded.id}`);
  await expect(page.locator(".results-heading")).toHaveText("资料结果 0");
  await page.goto(`/?item=${excluded.id}`);
  await expect(page.locator("#detail-title")).toHaveText(excluded.name);
  await page.goto(`/?q=${unknown.id}`);
  await expect(page.locator(".results-heading")).toHaveText("资料结果 1");
  await page.goto(
    `/?q=${unknown.id}&cats=equipment,consumables,other,quests,pets`,
  );
  await expect(page.locator(".results-heading")).toHaveText("资料结果 0");
});
