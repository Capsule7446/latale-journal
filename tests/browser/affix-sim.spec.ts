import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ItemRef } from "../../contracts/reading-rules-v1/types.d.ts";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { BATTLE, buildEquipPackage } from "./equip-rows";
import { databaseSha256, mountForge } from "./forge-mount";

/**
 * 普通候选词条 · 洗练试算（原型 c1IYiH；design-fixes#114 第 4 批）。结构测试行（占位文字）：
 * 候选集 90001 有两行——力量（Lv1 2～9、占比 60%；Lv2 10～19、占比 40%）和体力（一档）；
 * 费档 90006 的材料 × 20。抽取方式未证：命中率、平均次数、分布、品质、条数、每次 Ely 都写「—」，开始计算置灰。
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
const line = (slot: number, name: string, tiers: [number, number][]) => ({
  slot,
  group: "initial" as const,
  optionIds: tiers.map(([optionId]) => optionId),
  nameTemplate: `${name} +%d`,
  rangeTemplate: "%d～%d",
  range: null,
  hammerRange: null,
  rerollRange: null,
  reference85: null,
  tiers: tiers.map(([optionId, share]) => ({ optionId, reference85: null, listSharePercent: share, spawnPercent: null })),
});

const rows = {
  enchantOptions: [
    option(90101, "<力量占位>", 1, 2, 9),
    option(90102, "<力量占位>", 2, 10, 19),
    option(90201, "<体力占位>", 1, 1, 1),
  ],
  itemAffixCandidates: [{ id: BATTLE, setId: 90001 }],
  affixCandidateSets: [
    {
      id: 90001,
      statedMaxLines: null,
      pools: [],
      lines: [line(1, "<力量占位>", [[90101, 60], [90102, 40]]), line(2, "<体力占位>", [[90201, 100]])],
    },
  ],
  puzzleResetFeeBands: [{ id: 90006, levels: { min: 300, max: 300 }, material: ref(MATERIAL), count: 20, elyFactor: 350000 }],
};
const candidate = (eligibility: "listedByText" | "disabledByText" | "unverified") => ({
  id: BATTLE,
  definitionLevel: 300,
  groupId: 90001,
  feeBandIds: [90006],
  eligibility,
  fixedLevel: null,
});

const open = async (page: Page, query = "") => {
  await page.goto(`/?item=${BATTLE}&tab=candidates&sub=sim${query}`);
  await expect(page.getByTestId("affix-sim-page")).toBeVisible();
};
const sim = (page: Page) => page.getByTestId("affix-sim-page");

test.describe("普通候选词条 · 洗练试算（结构测试行）", () => {
  let rules: RulesPackage;
  let disabled: RulesPackage;
  test.beforeAll(() => {
    rules = buildEquipPackage(databaseSha256, { ...rows, puzzleResetCandidates: [candidate("listedByText")] });
    disabled = buildEquipPackage(databaseSha256, { ...rows, puzzleResetCandidates: [candidate("disabledByText")] });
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

  test("版式：① 指定词条 ② 品质 ③ 计算次数 ④ 结果；只显示已证的值，其余写「—」，开始计算置灰", async ({ page }) => {
    await mountForge(page, rules);
    await open(page);
    await expect(page.getByTestId("affix-targets")).toContainText("指定词条");
    await expect(page.getByTestId("affix-quality")).toContainText("品质");
    await expect(page.getByTestId("sim-rounds")).toContainText("计算次数");
    await expect(page.getByTestId("affix-result")).toContainText("结果");
    await expect(page.getByTestId("affix-attribute").locator("option")).toHaveText(["<力量占位>", "<体力占位>"]);
    await expect(page.getByTestId("affix-level").locator("option")).toHaveText(["不限", "Lv1", "Lv2"]);
    await expect(page.getByTestId("affix-min")).toHaveValue("");
    await expect(page.getByTestId("affix-min")).toHaveAttribute("placeholder", "2～19");
    // 已证：目标词条各档的初始范围与档内占比（与普通候选词条标签同一来源）
    const tiers = page.getByTestId("affix-tiers").first().locator("tbody tr");
    await expect(tiers).toHaveCount(2);
    await expect(tiers.nth(0)).toContainText("Lv1");
    await expect(tiers.nth(0)).toContainText("2 ~ 9");
    await expect(tiers.nth(0)).toContainText("60");
    await expect(tiers.nth(1)).toContainText("Lv2");
    await expect(tiers.nth(1)).toContainText("10 ~ 19");
    await expect(tiers.nth(1)).toContainText("40");
    // 已证：每次材料与数量（费档）；没有证据的：品质、条数、每次 Ely
    const material = page.locator('[data-fact="material"]');
    await expect(material.locator("dt")).toContainText("每次");
    await expect(material.locator("dd")).toHaveText("× 20");
    await expect(material.locator("[data-item-ref]")).toHaveAttribute("data-item-ref", String(MATERIAL));
    await expect(page.getByTestId("affix-quality-select")).toBeDisabled();
    await expect(page.getByTestId("affix-quality-select").locator("option")).toHaveText(["—"]);
    await expect(page.locator('[data-fact="lines"] dd')).toHaveText("—");
    await expect(page.locator('[data-fact="ely"] dd')).toHaveText("—");
    // 结果区：统计与分布全部「—」
    const kpis = page.getByTestId("sim-kpis");
    for (const label of ["平均", "中位数", "下限", "上限", "单次概率"]) await expect(kpis).toContainText(label);
    await expect(kpis.locator("strong")).toHaveText(["—", "—", "—", "—", "—"]);
    await expect(page.getByTestId("sim-distribution")).toContainText("—");
    const table = page.getByTestId("sim-material-table");
    await expect(table.locator("[data-item-ref]")).toHaveAttribute("data-item-ref", String(MATERIAL));
    for (const row of ["material", "ely", "total"]) {
      await expect(table.locator(`[data-row="${row}"] td[data-label="平均"]`)).toHaveText("—");
    }
    // 单价：「未定价」输入框，不预填；没填按未定价计，表下注「未定价 1 种」；填了也不推算任何数
    const price = table.locator(`input[data-material="${MATERIAL}"]`);
    await expect(price).toHaveValue("");
    await expect(price).toHaveAttribute("placeholder", "未定价");
    await expect(table).toContainText("单价（Ely）");
    await expect(table).toContainText("未定价 1 种");
    await price.fill("100");
    await expect(table).not.toContainText("未定价 1 种");
    await expect(table.locator('[data-row="material"] td[data-label="折算 Ely"]')).toHaveText("—");
    await expect(table.locator('[data-row="total"] td[data-label="折算 Ely"]')).toHaveText("—");
    // 说明行：品质（没有证据写「—」）· 词条 · 轮数
    await expect(page.getByTestId("sim-caption")).toHaveText("— · <力量占位> · 100 轮");
    // 开始计算置灰，点不动
    await expect(page.getByTestId("sim-rounds").getByRole("button", { name: "开始计算" })).toBeDisabled();
    const text = (await sim(page).textContent()) ?? "";
    for (const word of ["推算", "命中率", "模拟一次", "种子", "历史", "人民币兑", "清空本机设置", "说明"]) {
      expect(text).not.toContain(word);
    }
  });

  test("添加词条／删除：已选的词条不再出现在别的行；选择写进网址", async ({ page }) => {
    await mountForge(page, rules);
    await open(page);
    const add = page.getByTestId("affix-add");
    await add.click();
    const selects = page.getByTestId("affix-attribute");
    await expect(selects).toHaveCount(2);
    await expect(selects.nth(0).locator("option")).toHaveText(["<力量占位>"]);
    await expect(selects.nth(1).locator("option")).toHaveText(["<体力占位>"]);
    await expect(add).toBeDisabled(); // 只有两行候选
    expect(new URL(page.url()).searchParams.get("wash-targets")).toBe("1::;2::");
    await expect(page.getByTestId("affix-result")).toContainText("<力量占位>、<体力占位>");
    await page.getByRole("button", { name: "删除词条 1" }).click();
    await expect(selects).toHaveCount(1);
    await expect(selects.first()).toHaveValue("2");
    await expect(add).toBeEnabled();
  });

  test("链接直接还原指定词条、最低档与最低数值；换词条时清掉档与数值", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&wash-targets=1%3A2%3A12");
    await expect(page.getByTestId("affix-attribute")).toHaveValue("1");
    await expect(page.getByTestId("affix-level")).toHaveValue("2");
    await expect(page.getByTestId("affix-min")).toHaveValue("12");
    await page.getByTestId("affix-attribute").selectOption("2");
    await expect(page.getByTestId("affix-level")).toHaveValue("");
    await expect(page.getByTestId("affix-min")).toHaveValue("");
    await expect(page.getByTestId("affix-tiers").locator("tbody tr")).toHaveCount(1);
  });
});
