import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ItemRef } from "../../contracts/reading-rules-v1/types.d.ts";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { BATTLE, buildEquipPackage } from "./equip-rows";
import { databaseSha256, mountForge } from "./forge-mount";

/**
 * 普通候选词条 · 洗练试算（原型 c1IYiH；design-fixes#114 第 4 批）。结构测试行（占位文字）：
 * 组 90001 有四张列表——力量（Lv1 权重 100、2～9；Lv2 权重 100、10～19）和体力、幸运、魔力（各一档）；
 * 费档 90006 的材料 × 20。
 */
const MATERIAL = 180190113;
const ref = (id: number): ItemRef => ({ id, state: "resolved" });

const option = (id: number, name: string, level: number, min: number, max: number) => ({
  id,
  nameTemplate: `${name} +%d`,
  rangeTemplate: "%d～%d",
  group: id,
  level,
  initialRange: { min, max },
  operationRange: { min: 1, max: 2 },
  enchantLimit: 10,
});
const list = (id: number, tiers: [number, number][]) => ({
  id,
  tiers: tiers.map(([optionId, weight], index) => ({
    slot: index + 1,
    optionId,
    state: "resolved" as const,
    weight,
    listSharePercent: null,
  })),
});
const candidate = (eligibility: "listedByText" | "disabledByText" | "unverified") => ({
  id: BATTLE,
  definitionLevel: 300,
  groupId: 90001,
  feeBandIds: [90006],
  eligibility,
  fixedLevel: null,
});

const baseRows = {
  enchantOptions: [
    option(90101, "<力量占位>", 1, 2, 9),
    option(90102, "<力量占位>", 2, 10, 19),
    option(90201, "<体力占位>", 1, 1, 1),
    option(90301, "<幸运占位>", 1, 1, 4),
    option(90401, "<魔力占位>", 1, 1, 4),
  ],
  puzzleResetLists: [
    list(90011, [[90101, 100], [90102, 100]]),
    list(90012, [[90201, 1]]),
    list(90013, [[90301, 1]]),
    list(90014, [[90401, 1]]),
  ],
  puzzleResetGroups: [{ id: 90001, lists: [90011, 90012, 90013, 90014].map((listId, index) => ({ slot: index + 1, listId })) }],
  puzzleResetFeeBands: [{ id: 90006, levels: { min: 300, max: 300 }, material: ref(MATERIAL), count: 20, elyFactor: 350000 }],
};

const open = async (page: Page, query = "") => {
  await page.goto(`/?item=${BATTLE}&tab=candidates&sub=sim${query}`);
  await expect(page.getByTestId("affix-sim-page")).toBeVisible();
};
const sim = (page: Page) => page.getByTestId("affix-sim-page");
const start = (page: Page) => sim(page).getByRole("button", { name: "开始计算" });
const chips = (page: Page, count: number) => page.getByTestId("sim-rounds").getByRole("radio", { name: `${count} 次` });

test.describe("普通候选词条 · 洗练试算（结构测试行）", () => {
  let rules: RulesPackage;
  let disabled: RulesPackage;
  test.beforeAll(() => {
    rules = buildEquipPackage(databaseSha256, { ...baseRows, puzzleResetCandidates: [candidate("listedByText")] });
    disabled = buildEquipPackage(databaseSha256, { ...baseRows, puzzleResetCandidates: [candidate("disabledByText")] });
  });

  test("原说明禁用拼图重置的装备：标签里没有「洗练试算」入口", async ({ page }) => {
    await mountForge(page, disabled);
    await page.goto(`/?item=${BATTLE}&tab=candidates`);
    await expect(page.locator("#detail-title")).toBeVisible();
    await expect(page.getByTestId("entry-affix-sim")).toHaveCount(0);
  });

  test("入口：普通候选词条标签右上角「洗练试算 →」，进子页、返回回到标签", async ({ page }) => {
    await mountForge(page, rules);
    await page.goto(`/?item=${BATTLE}&tab=candidates`);
    const entry = page.getByTestId("entry-affix-sim");
    await expect(entry).toHaveText("洗练试算");
    await entry.click();
    await expect(sim(page).getByRole("heading", { name: "普通候选词条 · 洗练试算" })).toBeVisible();
    expect(new URL(page.url()).searchParams.get("sub")).toBe("sim");
    await page.getByTestId("sub-back").click();
    await expect(page.getByTestId("entry-affix-sim")).toBeVisible();
    expect(new URL(page.url()).searchParams.get("sub")).toBeNull();
  });

  test("页面：① 指定词条 ② 品质 ③ 计算次数；品质没有资料写「—」，每次材料取费档，每次 Ely 写「—」；没有说明句", async ({ page }) => {
    await mountForge(page, rules);
    await open(page);
    await expect(page.getByTestId("affix-targets")).toContainText("指定词条");
    await expect(page.getByTestId("affix-quality")).toContainText("品质");
    await expect(page.getByTestId("sim-rounds")).toContainText("计算次数");
    await expect(page.getByTestId("affix-attribute").locator("option")).toHaveText([
      "<力量占位>",
      "<体力占位>",
      "<幸运占位>",
      "<魔力占位>",
    ]);
    await expect(page.getByTestId("affix-level").locator("option")).toHaveText(["不限", "Lv1", "Lv2"]);
    await expect(page.getByTestId("affix-min")).toHaveValue("");
    await expect(page.getByTestId("affix-min")).toHaveAttribute("placeholder", "2～19");
    await expect(page.getByTestId("affix-quality-select")).toBeDisabled();
    await expect(page.getByTestId("affix-quality-select").locator("option")).toHaveText(["—"]);
    await expect(page.getByTestId("affix-lines")).toHaveValue("1");
    const material = page.locator('[data-fact="material"]');
    await expect(material).toContainText("× 20");
    await expect(material.locator("[data-item-ref]")).toHaveAttribute("data-item-ref", String(MATERIAL));
    await expect(page.locator('[data-fact="ely"] dd')).toHaveText("—");
    await expect(chips(page, 100)).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("affix-result")).toHaveCount(0);
    const text = (await sim(page).textContent()) ?? "";
    for (const word of ["推算，非官方", "命中率", "模拟一次", "种子", "历史", "人民币兑", "清空本机设置", "说明"]) {
      expect(text).not.toContain(word);
    }
  });

  test("开始计算：单次概率按模型精确给出；KPI、分布、材料与 Ely；Ely、总值、人民币写「—」，材料价填了就折算", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await mountForge(page, rules);
    await open(page);
    await start(page).click();
    // 四张列表挑 1 条，力量不设下限：1/4
    await expect(page.getByTestId("sim-caption")).toHaveText("<力量占位> · 100 轮");
    await expect(page.getByTestId("sim-single-chance")).toContainText("25%");
    const kpis = page.getByTestId("sim-kpis");
    for (const label of ["平均", "中位数", "下限", "上限", "单次概率"]) await expect(kpis).toContainText(label);
    await expect(page.getByTestId("sim-distribution")).toContainText("洗练次数");
    const table = page.getByTestId("sim-material-table");
    await expect(table.locator("[data-item-ref]")).toHaveAttribute("data-item-ref", String(MATERIAL));
    const mean = Number((await page.getByTestId("sim-average-attempts").locator("strong").textContent())!.replace(/,/g, ""));
    expect(mean).toBeGreaterThanOrEqual(1);
    for (const row of ["ely", "total", "rmb"]) {
      await expect(table.locator(`[data-row="${row}"] td[data-label="平均"]`)).toHaveText("—");
    }
    await expect(table).toContainText("未定价 1 种");
    await table.getByRole("textbox").first().fill("1000");
    await expect(table.locator('[data-row="material"] td[data-label="折算 Ely"]')).not.toHaveText("—");
    expect(errors).toEqual([]);
  });

  test("最低档与最低数值改变单次概率；选择变了旧结果不留", async ({ page }) => {
    await mountForge(page, rules);
    await open(page);
    await chips(page, 10).click();
    await page.getByTestId("affix-level").selectOption("2");
    await start(page).click();
    // 1/4 × (Lv2 权重 100 / 200) = 12.5%
    await expect(page.getByTestId("sim-single-chance")).toContainText("12.5%");
    await page.getByTestId("affix-min").fill("15");
    await expect(page.getByTestId("affix-result")).toHaveCount(0);
    await start(page).click();
    // Lv2 里 ≥ 15 的占 5/10：1/4 × 0.5 × 0.5 = 6.25% → 6.3%（一位小数）
    await expect(page.getByTestId("sim-single-chance")).toContainText(/6\.[23]%/);
  });

  test("校验：数值超过可抽上限、条数超范围、条数不足时不能开始；多条词条要同时出现", async ({ page }) => {
    await mountForge(page, rules);
    await open(page);
    await page.getByTestId("affix-min").fill("20");
    await expect(page.getByTestId("sim-blocked")).toHaveText("超过可抽上限 19");
    await expect(start(page)).toBeDisabled();
    await page.getByTestId("affix-min").fill("");
    await page.getByTestId("affix-lines").fill("5");
    await expect(page.getByTestId("sim-blocked")).toHaveText("条数 1～4");
    await page.getByTestId("affix-lines").fill("1");
    await page.getByTestId("affix-add").click();
    await expect(page.getByTestId("affix-attribute")).toHaveCount(2);
    await expect(page.getByTestId("sim-blocked")).toHaveText("至少 2 条");
    await page.getByTestId("affix-lines").fill("2");
    await expect(page.getByTestId("sim-blocked")).toHaveCount(0);
    await chips(page, 10).click();
    await start(page).click();
    // 力量与体力都要在 2 条里：C(2,0)/C(4,2) = 1/6 ≈ 16.7%
    await expect(page.getByTestId("sim-single-chance")).toContainText("16.7%");
    await expect(page.getByTestId("sim-caption")).toHaveText("<力量占位>、<体力占位> · 10 轮");
  });

  test("链接直接还原指定词条、最低档与条数", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, `&wash-targets=90012%3A1%3A&wash-lines=2`);
    await expect(page.getByTestId("affix-attribute")).toHaveValue("90012");
    await expect(page.getByTestId("affix-level")).toHaveValue("1");
    await expect(page.getByTestId("affix-lines")).toHaveValue("2");
    await chips(page, 10).click();
    await start(page).click();
    // 体力一档、Lv1 达标：2/4 = 50%
    await expect(page.getByTestId("sim-single-chance")).toContainText("50%");
  });
});
