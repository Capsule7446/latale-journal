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
  // 生产者算好的 85% 参考：最小＋(最大−最小)×0.85，有小数进一位（journal#146）。
  reference85: min + Math.floor(((max - min) * 85 + 99) / 100),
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
        { ...candidate(3, 9, 0, 1, 3, "<词条丙>"), checkCode: 2, reference85: null },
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
    // 85% 参考：1 + ⌈4 × 0.85⌉ = 5；第三个候选契约为 null，写「—」
    await expect(firstCandidate.getByTestId("awakening-reference85")).toHaveText("5");
    await expect(step.locator("[data-candidate]").nth(1).getByTestId("awakening-reference85")).toHaveText("3");
    await expect(step.locator("[data-candidate]").nth(2).getByTestId("awakening-reference85")).toHaveText("—");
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
    // 只剩两节：指定词条、计算次数（材料与单价在结果里）
    await expect(sim(page).getByRole("heading", { name: "指定词条" })).toBeVisible();
    await expect(sim(page).getByRole("heading", { name: "计算次数" })).toBeVisible();
    await page.getByTestId("sub-back").click();
    await expect(page.getByTestId("entry-awakening-sim")).toBeVisible();
  });
});

test.describe("觉醒洗练试算（结构测试行）", () => {
  let rules: RulesPackage;
  test.beforeAll(() => {
    rules = buildEquipPackage(databaseSha256, rows);
  });
  const start = (page: Page) => sim(page).getByRole("button", { name: "开始计算" });
  const chips = (page: Page, count: number) => page.getByTestId("sim-rounds").getByRole("radio", { name: `${count} 次` });

  test("页面：标题「觉醒词条 · 洗练试算」、① 指定词条 ② 计算次数；最低数值默认留空；没有阶段选择与说明句", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&awaken-stage=190");
    await expect(sim(page).getByRole("heading", { name: "觉醒词条 · 洗练试算" })).toBeVisible();
    await expect(page.getByTestId("awakening-targets")).toContainText("指定词条");
    await expect(page.getByTestId("sim-rounds")).toContainText("计算次数");
    await expect(sim(page).getByLabel("阶段")).toHaveCount(0);
    // 词条下拉没有零权重词条；最低数值留空，占位写可抽范围（不默认取上限）
    await expect(page.getByTestId("awakening-attribute").locator("option")).toHaveText(["<词条甲>", "<词条乙>"]);
    await expect(page.getByTestId("awakening-min")).toHaveValue("");
    await expect(page.getByTestId("awakening-min")).toHaveAttribute("placeholder", "1～5");
    await expect(sim(page).getByRole("button", { name: "删除词条 1" })).toBeDisabled();
    await expect(chips(page, 100)).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("awakening-result")).toHaveCount(0);
    const text = (await sim(page).textContent()) ?? "";
    for (const word of ["推算，非官方", "命中率", "<词条丙>", "模拟一次", "种子", "历史", "人民币兑", "清空本机设置", "说明"]) {
      expect(text).not.toContain(word);
    }
  });

  test("添加词条／删除：已选的词条不再出现在别的行；加到没有可加时按钮禁用；选择写进网址", async ({ page }) => {
    await mountForge(page, rules);
    await open(page);
    const add = page.getByTestId("awakening-add");
    await expect(add).toBeEnabled();
    await add.click();
    const selects = page.getByTestId("awakening-attribute");
    await expect(selects).toHaveCount(2);
    await expect(selects.nth(0).locator("option")).toHaveText(["<词条甲>"]);
    await expect(selects.nth(1).locator("option")).toHaveText(["<词条乙>"]);
    await expect(add).toBeDisabled(); // 池里只有两个词条
    expect(new URL(page.url()).searchParams.get("awaken-targets")).toBe("1:7=;1:8=");
    await sim(page).getByRole("button", { name: "删除词条 1" }).click();
    await expect(selects).toHaveCount(1);
    await expect(selects.first()).toHaveValue("1:8");
    await expect(add).toBeEnabled();
    // 链接直接还原
    await open(page, "&awaken-targets=1%3A8%3D2");
    await expect(page.getByTestId("awakening-attribute")).toHaveValue("1:8");
    await expect(page.getByTestId("awakening-min")).toHaveValue("2");
  });

  test("开始计算：结果是平均/中位数/下限/上限/单次概率、次数分布、材料与 Ely；按所选阶段计材料与 Ely", async ({ page }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const transport = await mountForge(page, rules);
    await open(page, "&awaken-stage=190");
    await chips(page, 10).click();
    await start(page).click();
    const caption = page.getByTestId("sim-caption");
    await expect(caption).toHaveText("第 2 阶段 · <词条甲> · 10 轮", { timeout: 20_000 });
    const kpis = page.getByTestId("sim-kpis");
    await expect(kpis).toContainText("洗练次数");
    for (const label of ["平均", "中位数", "下限", "上限", "单次概率"]) await expect(kpis).toContainText(label);
    // 模型：第 1 条必出（甲或乙各一半），第 2 条 50%：单次洗练出现甲的概率 = 0.5×0.5 + 0.5 = 75%
    await expect(page.getByTestId("sim-single-chance")).toContainText("75%");
    await expect(page.getByTestId("sim-distribution")).toContainText("洗练次数");
    // 第 2 阶段：2 亿 Ely、材料 B × 2；每次洗练的用量是确定的
    const table = page.getByTestId("sim-material-table");
    await expect(table.locator("[data-item-ref]")).toHaveCount(1);
    await expect(table.locator("[data-item-ref]")).toHaveAttribute("data-item-ref", String(MATERIAL_B));
    const mean = Number((await page.getByTestId("sim-average-attempts").locator("strong").textContent())!.replace(/,/g, ""));
    expect(mean).toBeGreaterThanOrEqual(1);
    await expect(table.locator('[data-row="ely"]')).toBeVisible();
    // 没填单价：总值只含 Ely（未定价的材料不计入、不按 0 当作有价），表下注「未定价 1 种」；填了就把材料加进总值
    const totalMean = table.locator('[data-row="total"] td[data-label="平均"]');
    const elyMean = table.locator('[data-row="ely"] td[data-label="平均"]');
    await expect(table).toContainText("未定价 1 种");
    await expect(totalMean).not.toHaveText("—");
    await expect(totalMean).toHaveText((await elyMean.textContent())!);
    await table.locator(`input[data-material="${MATERIAL_B}"]`).fill("50000000");
    await expect(totalMean).not.toHaveText((await elyMean.textContent())!);
    await expect(table).not.toContainText("未定价");
    expect(transport.apiCalls).toEqual([]);
    expect(errors).toEqual([]);
    // 刷新后结果随会话恢复，单价不保存
    await page.reload();
    await expect(sim(page)).toBeVisible();
    await expect(page.getByTestId("sim-caption")).toHaveText("第 2 阶段 · <词条甲> · 10 轮");
    await expect(table.locator(`input[data-material="${MATERIAL_B}"]`)).toHaveValue("");
  });

  test("多个词条要在同一次洗练里同时出现；最低数值超过可抽上限或不是整数时不能计算", async ({ page }) => {
    await mountForge(page, rules);
    await open(page);
    await page.getByTestId("awakening-add").click();
    await chips(page, 10).click();
    await start(page).click();
    // 甲、乙必须同时出：只有第 1 条必出、第 2 条 50% → 单次 50%
    await expect(page.getByTestId("sim-single-chance")).toContainText("50%", { timeout: 20_000 });
    await expect(page.getByTestId("sim-caption")).toHaveText("第 1 阶段 · <词条甲>、<词条乙> · 10 轮");

    const value = page.getByTestId("awakening-min").nth(1); // 乙最多 3
    await value.fill("4");
    await expect(start(page)).toBeDisabled();
    await expect(sim(page)).toContainText("超过可抽上限 3");
    await expect(page.getByTestId("awakening-result")).toHaveCount(0); // 选择变了，旧结果不留
    await value.fill("abc");
    await expect(start(page)).toBeDisabled();
    await expect(sim(page)).toContainText("请填整数");
    await value.fill("1");
    await expect(start(page)).toBeEnabled();
  });

  test("权重全零的池不能计算", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&awaken-stage=191");
    await expect(sim(page).locator("[data-cannot-simulate]")).toContainText("权重全为 0");
    await expect(page.getByRole("button", { name: /模拟|开始计算/ })).toHaveCount(0);
  });

  test("手机窄屏：试算页不横向溢出，键盘可操作", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mountForge(page, rules);
    await open(page);
    await chips(page, 10).click();
    await start(page).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("sim-kpis")).toBeVisible({ timeout: 20_000 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe("觉醒洗练试算：边跑边更新与停止（慢池）", () => {
  test("跑的时候进度写「第 N 阶段 · 词条 · 已跑 / 总轮数 · 本轮 N 次」（不再另起一行重复阶段），KPI 与分布边跑边更新；停止后保留已跑的轮次", async ({ page }) => {
    await mountForge(page, buildEquipPackage(databaseSha256, slowRows));
    await open(page, "&awaken-stage=189");
    await sim(page).getByTestId("awakening-attribute").selectOption({ label: "<慢词条1>" });
    await sim(page).getByTestId("awakening-min").fill("2000");
    await sim(page).getByRole("button", { name: "开始计算" }).click();
    const progress = page.getByTestId("sim-progress-text");
    await expect(progress).toContainText(/第 1 阶段 · <慢词条1> · [\d,]+ \/ [\d,]+ 轮/);
    await expect(page.getByTestId("sim-caption")).toHaveCount(0);
    // design-fixes#153 B31：文字在上、进度条在下；文字是常规灰色 13px（原型 P3BFK）
    const bar = page.getByTestId("sim-progress").locator("progress");
    const [textBox, barBox] = [await progress.boundingBox(), await bar.boundingBox()];
    expect(textBox!.y + textBox!.height).toBeLessThanOrEqual(barBox!.y + 1);
    const look = await progress.evaluate((element) => {
      const style = getComputedStyle(element);
      return { weight: style.fontWeight, size: style.fontSize };
    });
    expect(look.weight).toBe("400");
    expect(look.size).toBe("13px");
    await expect(progress).toContainText("/ 100 轮 · 本轮", { timeout: 20_000 });
    // 还没跑完就已经有 KPI 与分布
    await expect(page.getByTestId("sim-kpis")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("sim-distribution")).toBeVisible();
    const stop = sim(page).getByRole("button", { name: "停止" });
    await expect(stop).toBeVisible();
    await stop.click();
    const caption = page.getByTestId("sim-caption");
    await expect(caption).toContainText("已停止");
    await expect(caption).toContainText("第 1 阶段 · <慢词条1>");
    await expect(caption).toContainText("/ 100 轮");
    const ran = toNumber((await caption.textContent())!.match(/已跑 ([\d,]+) \//)![1]!);
    expect(ran).toBeGreaterThanOrEqual(1);
    expect(ran).toBeLessThan(100);
    await expect(page.getByTestId("sim-kpis")).toBeVisible();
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
      await page.getByTestId("sim-rounds").getByRole("radio", { name: "100 次" }).click();
      await sim(page).getByRole("button", { name: "开始计算" }).click();
      await expect(page.getByTestId("sim-kpis")).toBeVisible({ timeout: 20_000 });
      await page.screenshot({ path: `${dir}/${label}-4-awakening-sim.png`, fullPage: true });
    });
  }
});
