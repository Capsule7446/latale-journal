import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ItemRef, RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { databaseSha256, mountForge } from "./forge-mount";
import { BATTLE, buildEquipPackage } from "./equip-rows";

/**
 * 强化「各级详情」（`sub=stages`）与配方块：整条路线每阶一块，本件那阶标「本件」、跨升阶的标「升阶」。
 * 行是结构测试行（不是游戏资料）；道具取自物品固定子集，才打得开详情：
 * 路线 BATTLE →9701→ A →9702→ B →9703→ C →9704→ D，A 是 84905009。
 */
const A = 84905009;
const B = 13000402;
const C = 8000003;
const D = 9020200;
const SPARE = 1833011;
const ref = (id: number): ItemRef => ({ id, state: "resolved" });
const noLoss = {
  mainItem: { status: "unknown", value: null },
  materials: { status: "unknown", value: null },
  crystals: { status: "unknown", value: null },
} as const;

type Requirements = RuleRows["forgeRecipes"]["requirements"];
const NO_REQUIREMENTS: Requirements = {
  characterLevel: { status: "none", value: null },
  transcend: { status: "none", stage: null, value: null },
};
/** 验收样例 84905009（配方 27671）：角色等级 300、超越Ⅱ "0.01"。 */
const LEVEL_300_II: Requirements = {
  characterLevel: { status: "inferred", value: 300 },
  transcend: { status: "inferred", stage: "II", value: "0.01" },
};
/** 验收样例 51000644（配方 30027）：295、没有超越条件；超越Ⅰ 是整数文本。 */
const LEVEL_295: Requirements = {
  characterLevel: { status: "inferred", value: 295 },
  transcend: { status: "none", stage: null, value: null },
};
const TRANSCEND_I: Requirements = {
  characterLevel: { status: "inferred", value: 280 },
  transcend: { status: "inferred", stage: "I", value: "3" },
};
const UNKNOWN_LEVELS: Requirements = {
  characterLevel: { status: "unknown", value: null },
  transcend: { status: "unknown", stage: null, value: null },
};

const recipe = (
  id: number,
  main: number,
  result: number,
  percent: number,
  failureResult: number | null,
  extra: { item: ItemRef; count: number } | null = null,
  requirements: RuleRows["forgeRecipes"]["requirements"] = NO_REQUIREMENTS,
): RuleRows["forgeRecipes"] => ({
  id,
  mainItem: ref(main),
  mainQualityCheck: 1,
  result: ref(result),
  materials: [
    { slot: 1, item: ref(main), count: 1, quality: 0 },
    { slot: 2, item: ref(180190113), count: 10, quality: 0 },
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
  failure: {
    hintCode: 6,
    hint: null,
    result: failureResult === null ? null : ref(failureResult),
    extra,
    losses: noLoss,
  },
  requirements,
});
const only = (id: number, recipeId: number): RuleRows["itemGrowthLinks"] => ({
  id,
  routes: [{ slot: 1, recipeId, kind: "strengthen", partChange: "same" }],
  refiningRecipeIds: [],
  specialUpgrades: [],
});

const open = async (page: Page, item: number, query = "") => {
  await page.goto(`/?item=${item}&tab=strengthen&sub=stages${query}`);
  await expect(page.locator("#detail-title")).toBeVisible();
  await expect(page.getByTestId("stage-details")).toBeVisible();
};
const params = (page: Page) => new URL(page.url()).searchParams;

test.describe("强化各级详情与配方块（结构测试行）", () => {
  let chain: RulesPackage;
  let fork: RulesPackage;
  test.beforeAll(() => {
    fork = buildEquipPackage(databaseSha256);
    chain = buildEquipPackage(databaseSha256, {
      forgeRecipes: [
        recipe(9701, BATTLE, A, 60, null, null, LEVEL_295),
        recipe(9702, A, B, 50, BATTLE, null, LEVEL_300_II),
        recipe(9703, B, C, 40, A, { item: ref(SPARE), count: 6 }, TRANSCEND_I),
        recipe(9704, C, D, 35, B, null, UNKNOWN_LEVELS),
      ],
      itemGrowthLinks: [only(BATTLE, 9701), only(A, 9702), only(B, 9703), only(C, 9704)],
      // A 由上一阶强化得到：倒着走才知道本件之前有哪几阶
      itemSources: [
        {
          id: A,
          entries: [
            { slot: 1, how: "strengthen", source: "forgeRecipes", sourceId: 9701, count: null, evidence: "verified" },
          ],
        },
      ],
    });
  });

  test("本件在中间：整条路线 4 阶，本件那阶标「本件」且底色不同，之前的阶也列出", async ({ page }) => {
    await mountForge(page, chain);
    await open(page, A);
    await expect(page.locator(".recipe-stage")).toHaveCount(4);
    const current = page.locator('.recipe-stage[data-current="true"]');
    await expect(current).toHaveCount(1);
    await expect(current).toHaveAttribute("data-stage", "2");
    await expect(current).toContainText("本件");
    await expect(page.locator('.recipe-block[data-current="true"]')).toHaveCount(1);
    // 成功率按路线顺序：60 / 50 / 40 / 35
    const rates = await page.locator(".recipe-rate [data-probability]").allTextContents();
    expect(rates).toEqual(["60%", "50%", "40%", "35%"]);
    // 本件的底色 #faedf2，其余不是
    const background = (selector: string) =>
      page.locator(selector).first().evaluate((node) => getComputedStyle(node).backgroundColor);
    expect(await background('.recipe-block[data-current="true"]')).toBe("rgb(250, 237, 242)");
    expect(await background('.recipe-block:not([data-current="true"])')).not.toBe("rgb(250, 237, 242)");
    // 表头只出一次；没有晶石列；没有说明文字
    await expect(page.locator(".recipe-stage-head")).toHaveCount(1);
    await expect(page.getByTestId("recipe-stages")).not.toContainText("晶石");
    await expect(page.getByTestId("recipe-stages")).not.toContainText("资料未接入");
    // 标题「强化 · 各级详情」；表头上一行写路线与阶数
    await expect(page.getByTestId("stage-details").locator(".sub-head h3")).toHaveText("强化 · 各级详情");
    const route = page.getByTestId("recipe-route");
    await expect(route).toContainText("路线");
    await expect(route.locator("div").nth(1).locator("dd")).toHaveText("4");
    // 本件标签蓝底白字；目标道具是纯文字，不带链接
    const mark = page.locator(".recipe-mark-current");
    expect(await mark.evaluate((node) => getComputedStyle(node).color)).toBe("rgb(255, 255, 255)");
    await expect(page.locator(".recipe-target a")).toHaveCount(0);
    // 配方块浅灰底、无边框
    expect(
      await page.locator('.recipe-block:not([data-current="true"])').first().evaluate((node) => getComputedStyle(node).borderTopWidth),
    ).toBe("0px");
  });

  test("目标道具列在最左；「失败后／失败产物」只在配了失败结果的配方出现", async ({ page }) => {
    await mountForge(page, chain);
    await open(page, A);
    const blocks = page.locator(".recipe-block");
    await expect(blocks).toHaveCount(4);
    await expect(blocks.nth(0).locator(".recipe-target")).not.toBeEmpty();
    await expect(blocks.nth(0).locator(".recipe-failure")).toHaveCount(0); // 9701 没配失败结果
    for (const index of [1, 2, 3]) {
      await expect(blocks.nth(index).locator(".recipe-failure")).toContainText("失败后");
      // 桌面也显示「失败后」「失败产物」小标签
      await expect(blocks.nth(index).locator(".recipe-failure dt").first()).toBeVisible();
    }
    // 失败产物：道具 × 数量；没配的写「—」
    await expect(blocks.nth(2).locator(".recipe-failure")).toContainText("失败产物");
    await expect(blocks.nth(2).locator(".recipe-failure")).toContainText("× 6");
    await expect(blocks.nth(1).locator(".recipe-failure .recipe-empty")).toHaveText("—");
  });

  test("角色等级、超越等级读 requirements：已推算的写数值，没有条件或读不出的写「—」；界面不写证据等级", async ({ page }) => {
    await mountForge(page, chain);
    await open(page, A);
    const level = (index: number) => page.locator(".recipe-block").nth(index).getByTestId("recipe-character-level");
    const transcend = (index: number) => page.locator(".recipe-block").nth(index).getByTestId("recipe-transcend-level");
    // 295／没有超越条件；300／超越Ⅱ 0.01（不去尾零）；280／超越Ⅰ 3；两项都读不出
    await expect(level(0)).toHaveText("295");
    await expect(transcend(0)).toHaveText("—");
    await expect(level(1)).toHaveText("300");
    await expect(transcend(1)).toHaveText("0.01");
    await expect(level(2)).toHaveText("280");
    await expect(transcend(2)).toHaveText("3");
    await expect(level(3)).toHaveText("—");
    await expect(transcend(3)).toHaveText("—");
    const text = (await page.getByTestId("recipe-stages").textContent()) ?? "";
    for (const word of ["inferred", "推算", "未证", "unknown", "未定"]) expect(text).not.toContain(word);
    // 强化主页同一块也显示
    await page.goto(`/?item=${A}&tab=strengthen`);
    await expect(page.getByTestId("recipe-character-level")).toHaveText("300");
    await expect(page.getByTestId("recipe-transcend-level")).toHaveText("0.01");
  });

  test("路线在本件处分叉（强化与升阶）：一阶并排两块，升阶那块标「升阶」；选定方案后才继续往后列", async ({ page }) => {
    await mountForge(page, fork);
    await open(page, BATTLE);
    await expect(page.locator(".recipe-stage")).toHaveCount(1);
    await expect(page.locator(".recipe-stage .recipe-block")).toHaveCount(2);
    const advance = page.locator('.recipe-block[data-advance="true"]');
    await expect(advance).toHaveCount(1);
    await expect(advance).toHaveAttribute("data-recipe", "9005");
    await expect(advance).toContainText("升阶");
    await expect(page.locator('.recipe-stage[data-current="true"]')).toHaveAttribute("data-stage", "1");

    await open(page, BATTLE, "&forge-plan=9001");
    await expect(page.locator(".recipe-stage")).toHaveCount(4);
  });

  test("返回：从强化主页进入时回到主页并可前进；直接打开子页时回到主页并去掉子页参数", async ({ page }) => {
    await mountForge(page, chain);
    await page.goto(`/?item=${A}&tab=strengthen`);
    await expect(page.locator(".recipe-card")).toHaveCount(1);
    await page.getByTestId("entry-stages").click();
    await expect(page).toHaveURL(/sub=stages/);
    await page.getByTestId("sub-back").click();
    await expect(page.locator(".recipe-card")).toHaveCount(1);
    expect(params(page).get("sub")).toBeNull();
    await page.goForward();
    await expect(page.getByTestId("stage-details")).toBeVisible();

    await open(page, A);
    await page.getByTestId("sub-back").click();
    await expect(page.getByTestId("stage-details")).toHaveCount(0);
    expect(params(page).get("sub")).toBeNull();
  });

  test("手机 390 宽：每块竖排、标签在左，不横向撑破页面；材料行 32 高、图标 24", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mountForge(page, chain);
    await open(page, A);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.locator(".recipe-stage-head")).toBeHidden();
    const row = await page.locator(".recipe-block .material-row").first().boundingBox();
    expect(Math.round(row!.height)).toBeGreaterThanOrEqual(32);
    const icon = await page.locator(".recipe-block .material-icon").first().boundingBox();
    expect(Math.round(icon!.width)).toBe(24);
    // 每项一行：成功率格与主件格上下排列
    const first = page.locator(".recipe-block").first();
    const rate = await first.locator(".recipe-rate").boundingBox();
    const main = await first.locator(".recipe-main").boundingBox();
    expect(main!.y).toBeGreaterThan(rate!.y);
  });
});
