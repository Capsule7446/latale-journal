import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { BATTLE, buildEquipPackage } from "./equip-rows";
import { databaseSha256, mountForge } from "./forge-mount";

/**
 * 镶嵌主页（每个属性一行）与镶嵌试算子页（J#59，评审第六、八、九节）。
 * 行是结构测试行（见 equip-rows.ts）：属性组 100，Lv1 初始 1～2、Lv2 每次累加 3～6，
 * 规则 781（Lv0→1，5～95%）、782（Lv1→2，95%，2,500 Ely，两个材料槽二选一）。
 */
const open = async (page: Page, query = "") => {
  await page.goto(`/?item=${BATTLE}&tab=enchant${query}`);
  await expect(page.locator("#detail-title")).toBeVisible();
};
const panel = (page: Page) => page.locator("#detail-panel");
const params = (page: Page) => new URL(page.url()).searchParams;
const SIM = "&sub=sim&enchant-group=100";

test.describe("镶嵌（结构测试行）", () => {
  let rules: RulesPackage;
  test.beforeAll(() => {
    rules = buildEquipPackage(databaseSha256);
  });

  test("主页：只留基础封印次数；每个属性一行（名称、十根竖柱、满级累计、成功率、试算 →）；没有拼图重置", async ({ page }) => {
    const transport = await mountForge(page, rules);
    await open(page);
    await expect(page.getByTestId("base-seal-count")).toHaveText("2");
    // 没有「可镶嵌次数」，也没有按类型折叠的规则表
    await expect(panel(page)).not.toContainText("可镶嵌次数");
    await expect(page.getByTestId("enchantable-count")).toHaveCount(0);
    await expect(page.locator(".enchant-group")).toHaveCount(0);
    await expect(page.locator("[data-operation]")).toHaveCount(0);
    for (const word of ["类型 4", "待证", "含义未证", "资料未接入"]) await expect(panel(page)).not.toContainText(word);

    const rows = page.getByTestId("enchant-rows").locator("li");
    await expect(rows).toHaveCount(1);
    const row = rows.first();
    await expect(row.locator(".enchant-name")).toHaveText("<镶嵌词条占位>");
    // 满级累计：Lv1 初始 1～2 + Lv2 累加 3～6 = 4～8；成功率：各级配置区间的最低～最高
    await expect(row.getByTestId("enchant-total")).toHaveText("4～8");
    await expect(row.getByTestId("enchant-rate")).toHaveText("5～95%");
    await expect(row.locator(".enchant-bar")).toHaveAttribute("data-levels", "2");
    // 表头：「Lv.1～10 各级增量」「成功率」；Lv.1～10 十根竖柱（没有的级是空格）
    await expect(page.locator(".enchant-head")).toContainText("Lv.1～10 各级增量");
    await expect(page.locator(".enchant-head")).toContainText("成功率");
    await expect(row.locator(".enchant-bar i")).toHaveCount(10);
    // 行末「试算 →」胶囊是唯一的链接，整行不是可点的卡片
    await expect(row.getByRole("link")).toHaveCount(1);
    await expect(row.getByTestId("enchant-row-100")).toContainText("试算");
    // 原型没有拼图重置
    await expect(panel(page)).not.toContainText("拼图重置");
    await expect(page.locator("[data-eligibility]")).toHaveCount(0);
    expect(transport.apiCalls).toEqual([]);
  });

  test("点「试算 →」进试算：网址带子页与词条组；返回回到主页并可前进", async ({ page }) => {
    await mountForge(page, rules);
    await open(page);
    await page.getByTestId("enchant-row-100").click();
    await expect(page.getByTestId("enchant-sim-page")).toBeVisible();
    expect(params(page).get("sub")).toBe("sim");
    expect(params(page).get("enchant-group")).toBe("100");
    await expect(page.getByTestId("base-seal-count")).toHaveCount(0);
    await page.getByTestId("sub-back").click();
    await expect(page.getByTestId("enchant-rows")).toBeVisible();
    expect(params(page).get("sub")).toBeNull();
    await page.goForward();
    await expect(page.getByTestId("enchant-sim-page")).toBeVisible();
    // 分享链接直接打开试算
    await open(page, SIM);
    await expect(page.getByTestId("enchant-sim-page")).toBeVisible();
  });

  test("试算：右上角「非洗练／洗练」，洗练置灰；补石置灰写「—」；失败后果不写证据等级", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, SIM);
    const mode = page.getByTestId("sim-mode");
    await expect(mode.getByRole("radio", { name: "非洗练" })).toBeChecked();
    await expect(mode.getByRole("radio", { name: "洗练", exact: true })).toBeDisabled();
    await expect(page.getByTestId("stone-fill").getByRole("checkbox")).toBeDisabled();
    await expect(page.getByTestId("stone-fill")).toContainText("—");
    const form = page.getByRole("form", { name: "镶嵌试算" });
    await expect(form.getByLabel(/装备损坏，本次结束/)).toBeChecked();
    for (const word of ["未证", "黑月", "不是服内概率", "资料未接入", "按配置率"]) {
      await expect(page.getByTestId("enchant-sim-page")).not.toContainText(word);
    }
    // 外交只显示玛丽
    await expect(page.getByTestId("sim-diplomacy")).toContainText("外交 · 玛丽");
    await expect(page.getByTestId("sim-diplomacy")).not.toContainText("巴尔特");
  });

  test("试算：规则 782 二选一只扣所选方案；理论平均；操作日志默认收起；折合人民币未定价写「—」", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const transport = await mountForge(page, rules);
    await open(page, SIM);
    const form = page.getByRole("form", { name: "镶嵌试算" });
    // 起点含 Lv.0 · 未镶嵌；默认 Lv.0→1，规则 781 的区间 5～95 默认取下限 5%
    await expect(form.getByLabel("初始等级").locator("option")).toHaveText(["Lv.0 · 未镶嵌", "Lv.1"]);
    await expect(page.locator('tr[data-stage="1"]')).toContainText("5%");
    await expect(page.locator('tr[data-stage="1"]')).toContainText("5～95%");
    await expect(page.getByTestId("scheme-choice")).toHaveCount(0);
    await form.getByLabel("成功率取值").selectOption("max");
    await expect(page.locator('tr[data-stage="1"]')).toContainText("95%");
    await form.getByLabel("成功率取值").selectOption("min");

    // Lv.1 → Lv.2（规则 782）：二选一，2,500 Ely、95%
    await form.getByLabel("初始等级").selectOption("1");
    await expect(form.getByLabel("目标等级").locator("option")).toHaveText(["Lv.2"]);
    const scheme = page.getByTestId("scheme-choice");
    await expect(scheme).toContainText("方案一");
    await expect(scheme).toContainText("方案二");
    await expect(page.locator('tr[data-stage="2"]')).toContainText("95%");
    await expect(page.locator('tr[data-stage="2"]')).toContainText("2,500");
    await expect(page.locator('tr[data-stage="2"] .quantity')).toHaveText("× 1");

    // 失败后果默认装备损坏：没有「走到终点」的平均，写「—」；改成留在原级重试后 = 1 / 0.95
    await expect(page.getByTestId("sim-theory-attempts")).toHaveText("—");
    await form.getByLabel(/失败不损失，留在原级重试/).check();
    await expect(page.getByTestId("sim-theory-attempts")).toHaveText("1.05 次");
    await form.getByLabel(/装备损坏，本次结束/).check();

    // 方案二：只扣第二槽（一次尝试，成败都扣，所以用量是确定的）
    await scheme.getByLabel("方案二").check();
    await expect(page.locator('tr[data-stage="2"] .quantity')).toHaveText("× 2");
    await form.getByRole("button", { name: "模拟一次" }).click();
    const result = page.getByTestId("enchant-sim-result");
    await expect(page.getByTestId("sim-attempts")).toHaveText("1");
    await expect(page.getByTestId("sim-ely")).toHaveText("2,500");
    const materials = page.getByTestId("sim-materials");
    await expect(materials.locator(".material-row")).toHaveCount(1);
    await expect(materials.locator('[data-item-ref="180190130"]')).toHaveCount(1);
    await expect(materials.locator(".quantity")).toHaveText("× 2");
    await expect(page.getByTestId("sim-total")).toHaveText("—");
    await expect(page.getByTestId("sim-rmb")).toHaveText("—");
    // 操作日志：收起，展开有 Lv.1 → Lv.2 一行
    const log = page.getByTestId("sim-log");
    await expect(log).not.toHaveAttribute("open", "");
    await log.locator("summary").click();
    await expect(log.locator("li")).toHaveCount(1);
    await expect(log.locator("li")).toContainText("Lv.1 → Lv.2 · 操作 1 次");

    // 方案一：只扣第一槽；改设置后旧结果清掉，不留过期结论
    await scheme.getByLabel("方案一").check();
    await expect(result).toHaveCount(0);
    await form.getByRole("button", { name: "模拟一次" }).click();
    await expect(page.getByTestId("sim-materials").locator('[data-item-ref="180190113"]')).toHaveCount(1);
    await expect(page.getByTestId("sim-materials").locator('[data-item-ref="180190130"]')).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(transport.apiCalls).toEqual([]);
  });

  test("试算：材料表当场填单价（不存）、加成、多轮统计；开始计算；键盘提交；窄屏不横向溢出", async ({ page }) => {
    await mountForge(page, rules);
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page, SIM);
    const form = page.getByRole("form", { name: "镶嵌试算" });
    await form.getByLabel("初始等级").selectOption("1");
    await form.getByLabel("初始数值").fill("10");
    await form.getByLabel("目标数值").fill("13");

    // 设置：勾选加成；单价在材料表里填，设置里没有单价区块
    await page.getByRole("checkbox", { name: /称号 720/ }).check();
    await expect(page.getByTestId("sim-bonus")).toContainText("+5%");
    await expect(page.getByText("材料单价（Ely）")).toHaveCount(0);
    await page.locator('.sim-material-table input[data-material="180190113"]').fill("100");
    await form.getByLabel("轮数", { exact: true }).selectOption("1000");

    // 键盘：焦点在按钮上按 Enter 提交
    await form.getByRole("button", { name: "开始计算" }).focus();
    await page.keyboard.press("Enter");
    const result = page.getByTestId("enchant-sim-result");
    await expect(result).toHaveAttribute("data-rounds", "1000");
    await expect(page.getByTestId("sim-status-counts")).toContainText("共 1,000 轮");
    await expect(result.locator('[data-row="attempts"]')).toBeVisible();
    // 95% + 5% 加成 = 100%：每轮 1 次必成功、全部完成；数值 10 + 3 = 13 必达标
    await expect(page.getByTestId("sim-status-counts")).toContainText("完成 1,000、装备损坏 0");
    await expect(page.getByTestId("sim-target")).toContainText("1,000 ／ 1,000");
    // 材料（方案一默认是 180190113）已定价；总值按 Ely + 单价给出
    await expect(result.locator('[data-row="total"]')).toContainText("2,600");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // 单价不保存：刷新后材料表里是空的
    await page.reload();
    await expect(form.getByLabel("初始等级")).toBeVisible();
    await expect(page.locator('.sim-material-table input[data-material="180190113"]')).toHaveValue("");
  });

  test("原文拒绝的装备只显示限制，不出属性行和拼图重置", async ({ page }) => {
    const rejected = buildEquipPackage(databaseSha256, {
      itemEnchantEligibility: [
        { id: BATTLE, optionType: 99, rejection: { state: "rejectedByText", text: "<原文占位>" } },
      ],
    });
    await mountForge(page, rejected);
    await open(page);
    await expect(panel(page)).toContainText("<原文占位>");
    await expect(page.getByTestId("enchant-rows")).toHaveCount(0);
    await expect(page.locator("[data-eligibility]")).toHaveCount(0);
    await expect(page.getByRole("form", { name: "镶嵌试算" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /模拟(一次|多次)|开始计算/ })).toHaveCount(0);
  });
});

// 验收截图：J59_SHOTS=<目录> npx playwright test tests/browser/enchant-details.spec.ts -g 截图
test.describe("截图", () => {
  test.skip(!process.env.J59_SHOTS, "只在需要截图时运行");
  const dir = process.env.J59_SHOTS;
  for (const [label, size] of [["desktop", { width: 1280, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const) {
    test(label, async ({ page }) => {
      await page.setViewportSize(size);
      await mountForge(page, buildEquipPackage(databaseSha256));
      await open(page);
      await expect(page.getByTestId("enchant-rows")).toBeVisible();
      await page.screenshot({ path: `${dir}/${label}-1-enchant.png`, fullPage: true });
      await open(page, SIM);
      await page.getByRole("form", { name: "镶嵌试算" }).getByLabel("初始等级").selectOption("1");
      await page.getByRole("button", { name: "模拟一次" }).click();
      await expect(page.getByTestId("enchant-sim-result")).toBeVisible();
      await page.getByTestId("sim-log").locator("summary").click();
      await page.screenshot({ path: `${dir}/${label}-2-enchant-sim.png`, fullPage: true });
    });
  }
});
