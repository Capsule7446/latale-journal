import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ItemRef, RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";
import { BATTLE, buildEquipPackage } from "./equip-rows";
import { databaseSha256, mountForge } from "./forge-mount";

/**
 * 使用效果 › 同组道具（J#60，评审第十九节）。行是结构测试行：本件冷却 10 秒、组 10001；
 * 成员 = 本件 + 1 个道具表里有名字的真实道具（名师葡萄药剂）+ 一个非公开 + 一串普通成员。
 * 「共 N 件」不计本件。
 */
const SELF = BATTLE;
const NAMED = 1044408; // 名师葡萄药剂，道具表里有，可按名称搜索
const ref = (id: number): ItemRef => ({ id, state: "resolved" });
// 道具表（图鉴）里有的真实道具，成员里借用它们的编号，避免资料包校验拒绝未知道具。
const POOL = [130117001, 8000003, 911112843, 170200601, 160100501, 162300006, 40101901, 40101902, 40101903, 40101904, 40101905, 180190113, 180190130];

type Group = RuleRows["cooldownGroups"];
const members: Group["members"] = [
  { item: ref(SELF), cooldownTenthsOfSecond: 100 },
  { item: ref(NAMED), cooldownTenthsOfSecond: 300 },
  { item: { id: null, state: "excluded" }, cooldownTenthsOfSecond: null },
  // 冷却：偶数位 5 秒（小于本件），奇数位 10 分钟；最后一件 1 小时
  ...POOL.map((id, index): Group["members"][number] => ({
    item: ref(id),
    cooldownTenthsOfSecond: index === POOL.length - 1 ? 36000 : index % 2 === 0 ? 50 : 6000,
  })),
];
const usePrefix = {
  id: SELF,
  cooldownTenthsOfSecond: 100,
  cooldownGroupId: 10001,
  cooldownApplyGroupId: 10001,
  validityHours: null,
  grantedSkills: [],
  effects: [],
  statedDurations: [],
} satisfies RuleRows["itemUseEffects"];

const open = async (page: Page) => {
  await page.goto(`/?item=${SELF}&tab=effects`);
  await expect(page.getByTestId("cooldown-group")).toBeVisible();
};
const count = (page: Page) => page.getByTestId("cooldown-group-count");
const rows = (page: Page) => page.locator(".cooldown-group-table tbody tr");
// 筛选是下拉（全部／冷却时间小于本件）：点开按钮再选项。
const filterButton = (page: Page) => page.getByTestId("cooldown-group").getByRole("button", { name: /同组道具筛选/ });
const choose = async (page: Page, name: string) => {
  await filterButton(page).click();
  await page.getByRole("option", { name }).click();
};

test.describe("同组道具（结构测试行）", () => {
  const rules = buildEquipPackage(databaseSha256, {
    itemUseEffects: [usePrefix],
    cooldownGroups: [{ id: 10001, members }],
  });

  test("顺序：冷却时间 → 效果 → 同组道具；冷却写成「10 秒」；共 N 件不计本件", async ({ page }) => {
    await mountForge(page, rules);
    await open(page);
    await expect(page.locator(".fact-list")).toContainText("10 秒");
    const [factsY, groupY] = await Promise.all([
      page.locator(".fact-list").boundingBox(),
      page.getByTestId("cooldown-group").boundingBox(),
    ]);
    expect(factsY!.y).toBeLessThan(groupY!.y);
    // 成员 = 本件 + 1 + 非公开 1 + POOL（13）= 16，去掉本件 = 15
    await expect(count(page)).toHaveText(`共 ${members.length - 1} 件`);
    await expect(page.getByRole("heading", { name: "同组道具" })).toBeVisible();
    // 每页固定 10 条，按编号（契约顺序）排；本件不列
    await expect(rows(page)).toHaveCount(10);
    await expect(page.locator(`.cooldown-group-table a[data-item-ref="${SELF}"]`)).toHaveCount(0);
    // 冷却时间进位：30 秒、没有写「—」、5 秒、10 分钟；第 2 页末尾是 1 小时
    const times = await page.getByTestId("cooldown-group-time").allTextContents();
    expect(times.slice(0, 4)).toEqual(["30 秒", "—", "5 秒", "10 分钟"]);
    await page.getByTestId("cooldown-group").getByRole("button", { name: "第 2 页" }).click();
    await expect(page.getByTestId("cooldown-group-time").last()).toHaveText("1 小时");
  });

  test("筛选「冷却时间小于本件」：只剩比 10 秒短的；全部／小于单选；搜索按名称；换页", async ({ page }) => {
    await mountForge(page, rules);
    await open(page);
    const total = members.length - 1;
    await choose(page, "冷却时间小于本件");
    await expect(filterButton(page)).toContainText("冷却时间小于本件");
    const shorter = POOL.filter((_, index) => index !== POOL.length - 1 && index % 2 === 0).length;
    await expect(count(page)).toHaveText(`共 ${shorter} 件`);
    await expect(rows(page)).toHaveCount(shorter);
    await expect(page.locator(".cooldown-group-table td").filter({ hasText: "5 秒" })).toHaveCount(shorter);
    await choose(page, "全部");
    await expect(count(page)).toHaveText(`共 ${total} 件`);

    // 名称搜索（按钮或 Enter），不分大小写；没有命中写「—」
    const search = page.getByRole("searchbox", { name: "搜索道具名称" });
    await search.fill("葡萄");
    await page.getByTestId("cooldown-group").getByRole("button", { name: "搜索" }).click();
    await expect(count(page)).toHaveText("共 1 件");
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first().locator(`a[data-item-ref="${NAMED}"]`)).toHaveCount(1);
    await expect(rows(page).first().getByTestId("cooldown-group-time")).toHaveText("30 秒");
    await search.fill("不存在的名字");
    await search.press("Enter");
    await expect(count(page)).toHaveText("共 0 件");
    await expect(page.locator(".cooldown-group-empty")).toHaveText("—");
    await search.fill("");
    await search.press("Enter");
    await expect(count(page)).toHaveText(`共 ${total} 件`);

    // 第 2 页：剩 5 件；回第 1 页
    const pager = page.getByRole("navigation", { name: "同组道具分页" });
    await pager.getByRole("button", { name: "第 2 页" }).click();
    await expect(rows(page)).toHaveCount(total - 10);
    await expect(pager.getByRole("button", { name: "第 2 页" })).toHaveAttribute("aria-current", "page");
    await expect(pager.getByRole("button", { name: "下一页" })).toBeDisabled();
    await pager.getByRole("button", { name: "上一页" }).click();
    await expect(rows(page)).toHaveCount(10);
  });

  test("手机 390：筛选与搜索各占一行，每件一行「道具｜冷却时间」，有表头，表占满宽度，不横向溢出", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mountForge(page, rules);
    await open(page);
    const filter = await page.locator(".cooldown-group-filter").boundingBox();
    const search = await page.locator(".cooldown-group-search").boundingBox();
    expect(search!.y).toBeGreaterThan(filter!.y + filter!.height - 1);
    const first = rows(page).first();
    const name = await first.locator("th").boundingBox();
    const time = await first.locator("td").boundingBox();
    // 一件一行：冷却时间在名称右边、同一行；表头可见
    expect(time!.x).toBeGreaterThan(name!.x + name!.width - 1);
    expect(Math.abs(time!.y - name!.y)).toBeLessThan(2);
    await expect(page.locator(".cooldown-group-table thead")).toBeVisible();
    const table = await page.locator(".cooldown-group-table").boundingBox();
    const section = await page.getByTestId("cooldown-group").boundingBox();
    expect(table!.width).toBeGreaterThanOrEqual(section!.width - 2);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("没有使用后锁住的组、或组里除本件外没有成员：整块不画", async ({ page }) => {
    const none = buildEquipPackage(databaseSha256, {
      itemUseEffects: [{ ...usePrefix, cooldownApplyGroupId: null }],
      cooldownGroups: [{ id: 10001, members }],
    });
    await mountForge(page, none);
    await page.goto(`/?item=${SELF}&tab=effects`);
    await expect(page.locator(".fact-list")).toContainText("10 秒");
    await expect(page.getByTestId("cooldown-group")).toHaveCount(0);

    const alone = buildEquipPackage(databaseSha256, {
      itemUseEffects: [usePrefix],
      cooldownGroups: [{ id: 10001, members: [members[0]!] }],
    });
    await mountForge(page, alone);
    await page.goto(`/?item=${SELF}&tab=effects`);
    await expect(page.locator(".fact-list")).toContainText("10 秒");
    await expect(page.getByTestId("cooldown-group")).toHaveCount(0);
  });
});

// 验收截图：J60_SHOTS=<目录> npx playwright test tests/browser/cooldown-group.spec.ts -g 截图
test.describe("截图", () => {
  test.skip(!process.env.J60_SHOTS, "只在需要截图时运行");
  const dir = process.env.J60_SHOTS;
  for (const [label, size] of [["desktop", { width: 1280, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const) {
    test(label, async ({ page }) => {
      await page.setViewportSize(size);
      await mountForge(
        page,
        buildEquipPackage(databaseSha256, { itemUseEffects: [usePrefix], cooldownGroups: [{ id: 10001, members }] }),
      );
      await open(page);
      await page.screenshot({ path: `${dir}/${label}-3-effects-group.png`, fullPage: true });
      await choose(page, "冷却时间小于本件");
      await page.screenshot({ path: `${dir}/${label}-4-effects-group-shorter.png`, fullPage: true });
    });
  }
});
