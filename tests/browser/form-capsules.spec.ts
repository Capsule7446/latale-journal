import { expect, test } from "@playwright/test";
import type { ItemRef, RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { databaseSha256, mountForge } from "./forge-mount";
import { buildEquipPackage } from "./equip-rows";

/**
 * 展示标签顶部的强化形态胶囊（design-fixes#129）。行是结构测试行（不是游戏资料）：
 * 道具取自物品固定子集才打得开详情，系列里的其余件用测试 ID，名称只写 ☆／★ 后缀。
 * 系列：A（初始，84905009）→ S1（☆）→ S2（★）→ S3（★☆）。
 */
const A = 84905009;
const NAME = "[觉醒]黯灭·雨伞";
const S1 = 99100001;
const S2 = 99100002;
const S3 = 99100003;
const PLUS = 99100011;
const POTION = 1044408;
const ref = (id: number): ItemRef => ({ id, state: "resolved" });
const recipe = (id: number, main: number, result: number): RuleRows["forgeRecipes"] => ({
  id,
  mainItem: ref(main),
  mainQualityCheck: 1,
  result: ref(result),
  materials: [{ slot: 1, item: ref(main), count: 1, quality: 0 }],
  conditions: [],
  probability: {
    openCode: 1,
    minRaw: 50,
    maxRaw: 50,
    modifierRaw: 0,
    state: "open",
    configuredRangePercent: { min: 50, max: 50 },
  },
  failure: {
    hintCode: 6,
    hint: null,
    result: null,
    extra: null,
    losses: {
      mainItem: { status: "unknown", value: null },
      materials: { status: "unknown", value: null },
      crystals: { status: "unknown", value: null },
    },
  },
  requirements: {
    characterLevel: { status: "none", value: null },
    transcend: { status: "none", stage: null, value: null },
  },
});
const only = (id: number, recipeId: number): RuleRows["itemGrowthLinks"] => ({
  id,
  routes: [{ slot: 1, recipeId, kind: "strengthen", partChange: "same" }],
  refiningRecipeIds: [],
  specialUpgrades: [],
});

test.describe("强化形态胶囊（结构测试行）", () => {
  let stars: RulesPackage;
  let plus: RulesPackage;
  test.beforeAll(() => {
    stars = buildEquipPackage(databaseSha256, {
      publicItems: [
        { id: A, name: NAME },
        { id: S1, name: `${NAME} ☆` },
        { id: S2, name: `${NAME} ★` },
        { id: S3, name: `${NAME} ★☆` },
      ],
      forgeRecipes: [recipe(9801, A, S1), recipe(9802, S1, S2), recipe(9803, S2, S3)],
      itemGrowthLinks: [only(A, 9801), only(S1, 9802), only(S2, 9803)],
    });
    plus = buildEquipPackage(databaseSha256, {
      publicItems: [
        { id: A, name: NAME },
        { id: PLUS, name: `${NAME}+1` },
      ],
      forgeRecipes: [recipe(9811, A, PLUS)],
      itemGrowthLinks: [only(A, 9811)],
    });
  });

  test("按强化顺序列出初始与各形态，当前形态高亮，点一个就换到那件道具", async ({ page }) => {
    await mountForge(page, stars);
    await page.goto(`/?item=${A}`);
    const row = page.getByTestId("form-capsules");
    await expect(row.getByRole("button")).toHaveText(["初始", "☆", "★", "★☆"]);
    await expect(row.getByRole("button", { name: "初始" })).toHaveAttribute("aria-pressed", "true");
    await expect(row.locator('[aria-pressed="true"]')).toHaveCount(1);
    // 在「展示」面板顶部，面板在它下面
    const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
    expect((await box('[data-testid="form-capsules"]')).y).toBeLessThan((await box(".item-panel")).y);
    await row.getByRole("button", { name: "★", exact: true }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get("item")).toBe(String(S2));
  });

  test("系列是「+N」强化等级、或本件没有强化系列：不画这一行", async ({ page }) => {
    await mountForge(page, plus);
    await page.goto(`/?item=${A}`);
    await expect(page.locator(".item-panel")).toBeVisible();
    await expect(page.getByTestId("form-capsules")).toHaveCount(0);
    await page.goto(`/?item=${POTION}`);
    await expect(page.locator(".item-panel")).toBeVisible();
    await expect(page.getByTestId("form-capsules")).toHaveCount(0);
  });
});
