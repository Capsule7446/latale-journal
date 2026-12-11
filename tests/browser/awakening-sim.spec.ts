import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ItemRef } from "../../contracts/reading-rules-v1/types.d.ts";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { BATTLE, buildEquipPackage } from "./equip-rows";
import { databaseSha256, mountForge } from "./forge-mount";

/**
 * 觉醒词条（阶段标签、材料／Ely／条数门槛各一行、洗练试算胶囊）与觉醒洗练试算子页（J#59，评审第七、八节）。
 * 行是结构测试行（占位文字，数字取自验收样例的形状）：
 * 阶段 189/190 共用池 36081（两条正权重 + 一条零权重），阶段 191 的池 30010 全零。
 */
const MATERIAL_A = 180190113;
const MATERIAL_B = 180190130;
const ref = (id: number): ItemRef => ({ id, state: "resolved" });
const THRESHOLDS = [100, 50, 3, 0.1];

const stage = (id: number, step: number, poolId: number, ely: number, materials: { item: number; count: number }[]) => ({
  id,
  step,
  poolId,
  countThresholdPercents: THRESHOLDS,
  ely,
  materials: materials.map(({ item, count }, index) => ({ slot: index + 1, item: ref(item), count, rarityCode: 0 })),
});
const candidate = (id: number, attributeId: number, weight: number, min: number, max: number, name: string) => ({
  id,
  checkCode: 1,
  weight,
  type: 1,
  attributeId,
  range: { min, max },
  nameTemplate: `${name} +%d`,
  rangeTemplate: "%d～%d",
});

const rows = {
  equipmentAwakenings: [{ id: BATTLE, kind: 1, stageIds: [189, 190, 191] }],
  equipmentAwakeningStages: [
    stage(189, 1, 36081, 50_000_000, [{ item: MATERIAL_A, count: 1 }]),
    stage(190, 2, 36081, 200_000_000, [{ item: MATERIAL_B, count: 2 }]),
    stage(191, 3, 30010, 1_000, []),
  ],
  equipmentAwakeningPools: [
    {
      id: 30010,
      candidates: [1, 2].map((id) => ({ ...candidate(id, 50 + id, 0, 1, 5, `<零权重词条${id}>`) })),
    },
    {
      id: 36081,
      candidates: [
        candidate(1, 7, 20, 1, 5, "<词条甲>"),
        candidate(2, 8, 20, 1, 3, "<词条乙>"),
        { ...candidate(3, 9, 0, 1, 3, "<词条丙>"), checkCode: 2 },
      ],
    },
  ],
};

/** 慢池：40 个等权候选，目标是第 1 个词条的最大值，每轮平均要洗几万次，足够在整批跑完之前点「停止」。 */
const slowRows = {
  ...rows,
  equipmentAwakeningPools: [
    ...rows.equipmentAwakeningPools.filter((pool) => pool.id !== 36081),
    {
      id: 36081,
      candidates: Array.from({ length: 40 }, (_, index) =>
        candidate(index + 1, 100 + index, 20, 0, 2000, `<慢词条${index + 1}>`),
      ),
    },
  ],
};

const tab = async (page: Page, query = "") => {
  await page.goto(`/?item=${BATTLE}&tab=awakening${query}`);
  await expect(page.locator("#detail-title")).toBeVisible();
};
const open = async (page: Page, query = "") => {
  await tab(page, `&sub=sim${query}`);
  await expect(page.getByTestId("awakening-sim-page")).toBeVisible();
};
const sim = (page: Page) => page.getByTestId("awakening-sim-page");
const single = (page: Page) => sim(page).getByRole("button", { name: "模拟一次" });
const toNumber = (text: string | null) => Number((text ?? "").replace(/[^\d]/g, ""));

test.describe("觉醒词条（结构测试行）", () => {
  let rules: RulesPackage;
  test.beforeAll(() => {
    rules = buildEquipPackage(databaseSha256, rows);
  });

  test("阶段是下划线标签，一次只展开一个阶段；材料、Ely、条数门槛各占一行，门槛写「100% / 50% / 3% / 0.1%」", async ({ page }) => {
    await mountForge(page, rules);
    await tab(page);
    const tabs = page.getByRole("tablist", { name: "觉醒阶段" }).getByRole("tab");
    await expect(tabs).toHaveText(["第 1 阶段", "第 2 阶段", "第 3 阶段"]);
    await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
    // 选中项蓝字、底部 2px 蓝线
    const underline = await tabs.nth(0).evaluate((node) => {
      const style = getComputedStyle(node);
      return { width: style.borderBottomWidth, color: style.borderBottomColor, ink: style.color };
    });
    expect(underline.width).toBe("2px");
    expect(underline.color).toBe(underline.ink);

    const step = page.locator(".awakening-step");
    await expect(step).toHaveCount(1); // 不再全部展开
    await expect(step.locator("[data-row]")).toHaveCount(3);
    await expect(step.locator('[data-row="materials"]')).toContainText("× 1");
    await expect(page.getByTestId("awakening-ely")).toHaveText("50,000,000");
    // 条数门槛写百分数，没有「1 条～4 条」小字
    await expect(step.locator('[data-row="thresholds"] dt')).toHaveText("条数门槛");
    await expect(page.getByTestId("awakening-thresholds")).toHaveText("100% / 50% / 3% / 0.1%");
    await expect(step.locator("[data-candidate]")).toHaveCount(3);
    // 候选表：词条｜范围（最小 ~ 最大）｜85% 参考；数值列不重复词条名
    await expect(step.locator(".awakening-pool thead th")).toHaveText(["词条", "范围（最小 ~ 最大）", "85% 参考"]);
    const firstCandidate = step.locator("[data-candidate]").first();
    await expect(firstCandidate.locator("th")).toHaveText("<词条甲>");
    await expect(firstCandidate.locator("td").first()).toHaveText("1 ~ 5");
    await expect(firstCandidate.locator("td").nth(1)).toHaveText("—");
    // 洗练试算：白底描边胶囊
    const entry = page.getByTestId("entry-awakening-sim");
    await expect(entry).toHaveText("洗练试算");
    const capsule = await entry.evaluate((node) => {
      const style = getComputedStyle(node);
      return { radius: style.borderRadius, background: style.backgroundColor, border: style.borderTopWidth };
    });
    expect(capsule.background).toBe("rgb(255, 255, 255)");
    expect(capsule.border).toBe("1px");
    expect(parseFloat(capsule.radius)).toBeGreaterThan(20);
    // 没有说明句、85 或几率
    const text = (await page.locator("#detail-panel").textContent()) ?? "";
    for (const word of ["几率", "不是角色觉醒", "配置原值", "全部展开", "1 条～"]) expect(text).not.toContain(word);

    // 切到第 2 阶段：材料与 Ely 各自保留，选择写进网址
    await tabs.nth(1).click();
    await expect(page.getByTestId("awakening-ely")).toHaveText("200,000,000");
    await expect(step.locator('[data-row="materials"]')).toContainText("× 2");
    expect(new URL(page.url()).searchParams.get("awaken-stage")).toBe("190");
  });

  test("洗练试算入口带着阶段进试算页；试算页没有「阶段」选择", async ({ page }) => {
    await mountForge(page, rules);
    await tab(page);
    await page.getByRole("tab", { name: "第 2 阶段" }).click();
    await page.getByTestId("entry-awakening-sim").click();
    await expect(sim(page)).toBeVisible();
    expect(new URL(page.url()).searchParams.get("sub")).toBe("sim");
    expect(new URL(page.url()).searchParams.get("awaken-stage")).toBe("190");
    await expect(sim(page).getByLabel("阶段")).toHaveCount(0);
    await expect(sim(page).locator(".sub-title")).toHaveText("第 2 阶段");
    // 只剩三节：指定词条、材料（含单价）、计算次数
    await expect(sim(page).getByRole("heading", { name: "指定词条" })).toBeVisible();
    await page.getByTestId("sub-back").click();
    await expect(page.getByTestId("entry-awakening-sim")).toBeVisible();
  });
});

test.describe("觉醒洗练试算（结构测试行）", () => {
  let rules: RulesPackage;
  test.beforeAll(() => {
    rules = buildEquipPackage(databaseSha256, rows);
  });

  test("按所选阶段计材料与 Ely；目标列表没有零权重词条；界面不写「推算，非官方」", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const transport = await mountForge(page, rules);
    await open(page, "&awaken-stage=190");

    const options = await sim(page).getByLabel("目标词条").locator("option").allTextContents();
    expect(options).toEqual(["<词条甲>", "<词条乙>"]);
    await sim(page).getByLabel("目标词条").selectOption({ label: "<词条乙>" });
    await sim(page).getByLabel("最低数值").fill("1");
    await single(page).click();

    const result = page.locator("[data-awakening-result]");
    await expect(result).toBeVisible();
    await expect(result.locator("[data-result-status]")).toHaveAttribute("data-result-status", "hit");
    const attempts = toNumber(await result.locator("[data-result-attempts]").textContent());
    expect(attempts).toBeGreaterThanOrEqual(1);
    // Ely 按第 2 阶段 2 亿 × 次数；材料 B 按 2 × 次数；不出现阶段 1 的材料
    expect(toNumber(await result.locator("[data-result-ely]").textContent())).toBe(attempts * 200_000_000);
    await expect(result.locator("[data-item-ref]")).toHaveCount(1);
    await expect(result.locator("[data-item-ref]")).toHaveAttribute("data-item-ref", String(MATERIAL_B));
    await expect(result.locator(".quantity")).toHaveText(`× ${(attempts * 2).toLocaleString("en-US")}`);
    // 没填单价：总值与人民币写「—」，不按 0 计
    await expect(result.locator("[data-result-total]")).toHaveText("—");
    await expect(page.getByTestId("sim-rmb")).toHaveText("—");
    await expect(result.locator(".awakening-draw")).toContainText("<词条乙>");
    const text = (await sim(page).textContent()) ?? "";
    for (const word of ["推算，非官方", "命中率", "<词条丙>", "不能给", "不给平均"]) expect(text).not.toContain(word);
    expect(transport.apiCalls).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("权重全零的池没有模拟按钮", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&awaken-stage=191");
    await expect(sim(page).locator("[data-cannot-simulate]")).toContainText("权重全为 0");
    await expect(page.getByRole("button", { name: /模拟|开始计算/ })).toHaveCount(0);
  });

  test("最低数值超过可抽上限时按钮禁用；在材料表里填单价后总值按次数折算（不存）", async ({ page }) => {
    await mountForge(page, rules);
    await open(page);
    const value = sim(page).getByLabel("最低数值");
    await sim(page).getByLabel("目标词条").selectOption({ label: "<词条乙>" });
    await expect(value).toHaveValue("3");
    await value.fill("4");
    await expect(single(page)).toBeDisabled();
    await expect(sim(page)).toContainText("超过可抽上限 3");
    await value.fill("abc");
    await expect(single(page)).toBeDisabled();
    await value.fill("1");
    await expect(single(page)).toBeEnabled();

    // 阶段 1：材料 A × 1；总值 = Ely + 单价 × 次数；设置里没有单价区块
    await expect(page.getByText("材料单价（Ely）")).toHaveCount(0);
    await sim(page).locator(`.sim-material-table input[data-material="${MATERIAL_A}"]`).fill("10");
    await single(page).click();
    const result = page.locator("[data-awakening-result]");
    const attempts = toNumber(await result.locator("[data-result-attempts]").textContent());
    const total = attempts * 50_000_000 + attempts * 10;
    await expect(result.locator("[data-result-total]")).toHaveText(
      `${total.toLocaleString("zh-CN", { maximumFractionDigits: 2 })} Ely`,
    );
    // 没填人民币比例：折合人民币写「—」
    await expect(page.getByTestId("sim-rmb")).toHaveText("—");
    await page.reload();
    await expect(sim(page).locator(`.sim-material-table input[data-material="${MATERIAL_A}"]`)).toHaveValue("");
  });

  test("多次计算：结果行「第 1 阶段 · 词条 · N 轮」，给出平均", async ({ page }) => {
    await mountForge(page, rules);
    await open(page);
    await sim(page).getByLabel("目标词条").selectOption({ label: "<词条乙>" });
    await sim(page).getByLabel("最低数值").fill("1");
    await sim(page).getByLabel("轮数", { exact: true }).selectOption("100");
    await sim(page).getByRole("button", { name: "开始计算" }).click();
    await expect(page.getByTestId("sim-status-counts")).toHaveText("第 1 阶段 · <词条乙> · 100 轮");
    const average = toNumber(await page.getByTestId("sim-average-attempts").textContent());
    expect(average).toBeGreaterThanOrEqual(1);
    await expect(page.locator('[data-row="attempts"]')).toContainText("洗练次数");
    await expect(page.getByTestId("sim-distribution")).toBeVisible();
    await expect(page.getByTestId("sim-status-counts")).not.toContainText("已停止");
  });

  test("手机窄屏：试算页不横向溢出，键盘可操作", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mountForge(page, rules);
    await open(page);
    await single(page).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-awakening-result]")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe("觉醒洗练试算：停止（慢池）", () => {
  test("第 1 阶段中途停止：已跑的轮次保留，结果写「已跑 N / 10,000 轮 · 已停止」", async ({ page }) => {
    await mountForge(page, buildEquipPackage(databaseSha256, slowRows));
    await open(page, "&awaken-stage=189");
    await sim(page).getByLabel("目标词条").selectOption({ label: "<慢词条1>" });
    await sim(page).getByRole("button", { name: "开始计算" }).click();
    const stop = sim(page).getByRole("button", { name: "停止" });
    await expect(stop).toBeVisible();
    await stop.click();
    const status = page.getByTestId("sim-status-counts");
    await expect(status).toContainText("已停止");
    await expect(status).toContainText("第 1 阶段 · <慢词条1>");
    await expect(status).toContainText("/ 10,000 轮");
    const ran = toNumber((await status.textContent())!.match(/已跑 ([\d,]+) \//)![1]!);
    expect(ran).toBeGreaterThanOrEqual(1);
    expect(ran).toBeLessThan(10_000);
    // 保留已跑轮次的统计与分布，按钮回到「开始计算」
    await expect(page.locator("[data-awakening-multi]")).toHaveAttribute("data-rounds", String(ran));
    await expect(page.getByTestId("sim-average-attempts")).toBeVisible();
    await expect(sim(page).getByRole("button", { name: "开始计算" })).toBeEnabled();
  });
});

// 验收截图：J59_SHOTS=<目录> npx playwright test tests/browser/awakening-sim.spec.ts -g 截图
test.describe("截图", () => {
  test.skip(!process.env.J59_SHOTS, "只在需要截图时运行");
  const dir = process.env.J59_SHOTS;
  for (const [label, size] of [["desktop", { width: 1280, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const) {
    test(label, async ({ page }) => {
      await page.setViewportSize(size);
      await mountForge(page, buildEquipPackage(databaseSha256, rows));
      await tab(page);
      await expect(page.getByTestId("entry-awakening-sim")).toBeVisible();
      await page.screenshot({ path: `${dir}/${label}-3-awakening.png`, fullPage: true });
      await open(page);
      await sim(page).getByLabel("目标词条").selectOption({ label: "<词条乙>" });
      await sim(page).getByLabel("最低数值").fill("1");
      await sim(page).getByLabel("轮数", { exact: true }).selectOption("100");
      await sim(page).getByRole("button", { name: "开始计算" }).click();
      await expect(page.getByTestId("sim-status-counts")).toBeVisible();
      await page.screenshot({ path: `${dir}/${label}-4-awakening-sim.png`, fullPage: true });
    });
  }
});
