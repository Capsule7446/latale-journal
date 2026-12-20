import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ItemRef, RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { databaseSha256, mountForge } from "./forge-mount";
import { BATTLE, buildEquipPackage } from "./equip-rows";

/**
 * 强化「试算」子页（`sub=sim`）：目标阶、各阶方案与成功率、材料单价、随机模拟。行是结构测试行
 * （见 equip-rows.ts：契约形状、数字取自验收样例，不是游戏资料）；BATTLE 的第 1 阶有「强化 9001」与
 * 「升阶 9005」两个方案，正好是玩家要选的分叉。
 */
const CHAIN = [40101901, 40101902, 40101903, 40101904, 40101905];
const ref = (id: number): ItemRef => ({ id, state: "resolved" });
const noLoss = {
  mainItem: { status: "unknown", value: null },
  materials: { status: "unknown", value: null },
  crystals: { status: "unknown", value: null },
} as const;


const open = async (page: Page, query = "") => {
  await page.goto(`/?item=${BATTLE}&tab=strengthen&sub=sim${query}`);
  await expect(page.locator("#detail-title")).toBeVisible();
  await expect(page.getByTestId("forge-sim-page")).toBeVisible();
};
const params = (page: Page) => new URL(page.url()).searchParams;
const start = (page: Page) => page.getByRole("button", { name: "开始计算" });
const target = (page: Page, group = "forge") => page.getByTestId(`${group}-target`);
const priceInputs = (page: Page) => page.locator(".sx-price input[data-material]");
const row = (page: Page, key: string) => page.locator(`[data-testid="sim-material-table"] tr[data-row="${key}"]`);
const chip = (page: Page, rounds: number) => page.getByRole("radio", { name: `${rounds} 次` });

test.describe("强化试算：路线、成功率、计算次数与结果（原型 e3SF1；结构测试行）", () => {
  let rules: RulesPackage;
  test.beforeAll(() => {
    rules = buildEquipPackage(databaseSha256);
  });

  test("分叉要玩家选：没选前没有目标阶也不能计算；选强化方案后目标默认最高阶，起点可改", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const transport = await mountForge(page, rules);
    await open(page);

    // 第 1 阶有「强化」「升阶」两个方案，没选前不替玩家挑
    await expect(page.getByTestId("forge-plan-1")).toHaveValue("");
    await expect(target(page)).toBeDisabled();
    await expect(start(page)).toBeDisabled();
    await expect(page.getByTestId("forge-stage-count")).toContainText("以上");

    await page.getByTestId("forge-plan-1").selectOption("9001");
    expect(params(page).get("forge-plan")).toBe("9001");
    // 目标默认最高阶（第 4 阶），可选 1～4；起点是路线上的 4 个主件
    await expect(target(page)).toHaveValue("4");
    await expect(target(page).locator("option")).toHaveCount(4);
    await expect(page.getByTestId("forge-start").locator("option")).toHaveCount(4);
    await expect(start(page)).toBeEnabled();

    await page.getByTestId("forge-start").selectOption("1");
    expect(params(page).get("forge-start")).toBe("1");
    await expect(target(page).locator("option")).toHaveCount(3);
    await target(page).selectOption("2");
    expect(params(page).get("forge-target")).toBe("2");
    await page.getByTestId("forge-start").selectOption("0");
    expect(params(page).get("forge-start")).toBeNull();

    expect(transport.apiCalls.filter((url) => !url.includes("/data/icons-v1/"))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("开始计算：结果依次是逐阶规则、总尝试次数 KPI、平均每次、条形图、分布图、材料表；没有说明句", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001&forge-target=2");
    await expect(chip(page, 100)).toHaveAttribute("aria-checked", "true");
    await chip(page, 10).click();
    await start(page).click();
    const result = page.getByTestId("forge-sim");
    await expect(result).toContainText("10 轮", { timeout: 20_000 });
    for (const label of ["平均", "中位数", "下限", "上限", "理论平均"]) await expect(page.getByTestId("sim-kpis")).toContainText(label);
    await expect(page.getByTestId("sim-theory-attempts")).not.toHaveText(/^—/);
    for (const label of ["成功", "失败", "降级"]) await expect(page.getByTestId("sim-averages")).toContainText(label);
    await expect(page.locator('[data-testid="sim-stage-bars"] li')).toHaveCount(2);
    await expect(page.getByTestId("sim-distribution")).toBeVisible();
    await expect(page.getByTestId("sim-material-table")).toContainText("单价（Ely）");
    await expect(page.getByTestId("sim-rules")).toContainText("逐阶规则");
    // 不放说明句、不写「资料未接入」「未收录」「无记录」
    for (const text of ["只存在此浏览器", "折算总值未给", "横轴改为", "资料未接入", "未收录", "无记录", "人民币兑 Ely", "清空本机设置", "历史记录", "种子"]) {
      await expect(page.getByTestId("forge-sim-page")).not.toContainText(text);
    }
    // 换目标阶：旧结果作废
    await target(page).selectOption("1");
    await expect(page.getByTestId("forge-sim")).toHaveCount(0);
  });

  test("停止后保留已跑的轮次：结果写「已停止 · 已跑 N / M 轮」", async ({ page }) => {
    // 三个 1% 的阶、第 2、3 阶失败后回到起点（资料里配了失败结果）：每轮都要跑到次数上限，1 万轮跑不完，才有机会在中途按停止
    const onePercent = (id: number, main: number, result: number, back: number | null = null) => ({
      id,
      mainItem: ref(main),
      mainQualityCheck: 1,
      result: ref(result),
      materials: [{ slot: 1, item: ref(180190113), count: 1, quality: 0 }],
      conditions: [],
      probability: {
        openCode: 1,
        minRaw: 1,
        maxRaw: 1,
        modifierRaw: 0,
        state: "open" as const,
        configuredRangePercent: { min: 1, max: 1 },
      },
      failure: { hintCode: 6, hint: null, result: back === null ? null : ref(back), extra: null, losses: noLoss },
      requirements: { characterLevel: { status: "none" as const, value: null }, transcend: { status: "none" as const, stage: null, value: null } },
    });
    const only = (id: number, recipeId: number) => ({
      id,
      routes: [{ slot: 1, recipeId, kind: "strengthen" as const, partChange: "same" as const }],
      refiningRecipeIds: [],
      specialUpgrades: [],
    });
    const slow = buildEquipPackage(databaseSha256, {
      forgeRecipes: [
        onePercent(9501, BATTLE, CHAIN[0]),
        onePercent(9502, CHAIN[0], CHAIN[1], BATTLE),
        onePercent(9503, CHAIN[1], CHAIN[2], BATTLE),
      ],
      itemGrowthLinks: [only(BATTLE, 9501), only(CHAIN[0], 9502), only(CHAIN[1], 9503)],
    });
    await mountForge(page, slow);
    await open(page, "&forge-target=3");
    await page.getByLabel("自定次数（1～1000）").fill("1000");
    await start(page).click();
    await expect(page.getByTestId("sim-progress-text")).toContainText(/已跑 [1-9]/, { timeout: 30_000 });
    await page.getByRole("button", { name: "停止" }).click();
    const line = page.getByTestId("forge-sim");
    await expect(line).toContainText("已停止 · 已跑", { timeout: 30_000 });
    await expect(line).toContainText("/ 1,000 轮");
    // 可以再算一次
    await expect(start(page)).toBeEnabled();
  });

  test("刷新和前进后退还原起点、目标与所选方案；换道具清掉它们", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001&forge-target=3&forge-start=1");
    await expect(target(page)).toHaveValue("3");
    await expect(page.getByTestId("forge-start")).toHaveValue("1");
    await page.reload();
    await expect(target(page)).toHaveValue("3");
    await expect(page.getByTestId("forge-start")).toHaveValue("1");
    await expect(page.getByTestId("forge-plan-1")).toHaveValue("9001");

    // 计算后点材料链接跳到别的道具：新道具不带旧方案和子页；后退回来恢复
    await chip(page, 10).click();
    await start(page).click();
    await expect(page.getByTestId("forge-sim")).toContainText("10 轮", { timeout: 20_000 });
    await page.getByTestId("sim-material-table").locator("a[data-item-ref]").first().click();
    expect(params(page).get("forge-plan")).toBeNull();
    expect(params(page).get("sub")).toBeNull();
    await page.goBack();
    await expect(target(page)).toHaveValue("3");
    await expect(page.getByTestId("forge-start")).toHaveValue("1");
  });

  test("目标阶超出路线（链接过期）：按最高阶算；返回回到强化主页", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001&forge-target=9");
    await expect(target(page)).toHaveValue("4");
    await expect(start(page)).toBeEnabled();

    await page.getByTestId("sub-back").click();
    await expect(page.getByTestId("forge-sim-page")).toHaveCount(0);
    await expect(page.locator(".recipe-card")).toHaveCount(1);
    expect(params(page).get("sub")).toBeNull();
  });

  test("每阶都是 100%：照样计算，每轮尝试次数就是阶数", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9005&forge-target=1");
    await chip(page, 10).click();
    await start(page).click();
    await expect(page.getByTestId("sim-mean")).toHaveText(/^1平均$/, { timeout: 20_000 });
  });

  test("没配失败结果的阶：不画失败后单选，一律留在本阶；旧链接里的 forge-fail 被忽略", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001&forge-target=2&forge-fail=restart");
    const route = page.getByTestId("forge-route");
    await expect(route).not.toContainText("失败后");
    await expect(route.getByRole("radio")).toHaveCount(0);
    await chip(page, 10).click();
    await start(page).click();
    await expect(page.getByTestId("sim-kpis")).toBeVisible({ timeout: 20_000 });
  });

  test("计算次数：10／100／300 或自定 1～1000；超出范围不能开始", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001&forge-target=1");
    const custom = page.getByLabel("自定次数（1～1000）");
    await expect(custom).toHaveValue("100");
    await chip(page, 300).click();
    await expect(custom).toHaveValue("300");
    await custom.fill("1001");
    await expect(start(page)).toBeDisabled();
    await custom.fill("0");
    await expect(start(page)).toBeDisabled();
    await custom.fill("25");
    await expect(start(page)).toBeEnabled();
    for (const rounds of [10, 100, 300]) await expect(chip(page, rounds)).toHaveAttribute("aria-checked", "false");
    await start(page).click();
    await expect(page.getByTestId("forge-sim")).toContainText("25 轮", { timeout: 20_000 });
  });

  test("单价当场填、刷新不留：填齐给总值；填 0 也是明确的单价；清空回到「—」", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001&forge-target=1");
    await chip(page, 10).click();
    await start(page).click();
    await expect(page.getByTestId("sim-material-table")).toBeVisible({ timeout: 20_000 });
    await expect(row(page, "total").locator("td").last()).toHaveText("—");

    const prices = priceInputs(page);
    expect(await prices.count()).toBeGreaterThan(0);
    for (const input of await prices.all()) await input.fill("100");
    await expect(row(page, "total").locator("td").last()).not.toHaveText("—");
    // 填 0 也是明确的单价；清掉一项回到未定价
    await prices.first().fill("0");
    await expect(row(page, "total").locator("td").last()).not.toHaveText("—");
    // 清掉一项回到未定价：总值只含其余已定价的材料，表下注「未定价 1 种」
    await prices.first().fill("");
    await expect(page.getByTestId("sim-material-table")).toContainText("未定价 1 种");
    await expect(row(page, "total").locator("td").last()).not.toHaveText("—");
    // 全部清空：没有可加的项，总值回到「—」
    for (const input of await prices.all()) await input.fill("");
    await expect(row(page, "total").locator("td").last()).toHaveText("—");

    // 不保存：刷新后全空
    await prices.first().fill("5");
    await page.reload();
    await expect(page.getByTestId("forge-sim-page")).toBeVisible();
    await chip(page, 10).click();
    await start(page).click();
    await expect(page.getByTestId("sim-material-table")).toBeVisible({ timeout: 20_000 });
    for (const input of await priceInputs(page).all()) await expect(input).toHaveValue("");
  });

  test("成功率：称号、妙药、神药按名称下拉，外交按等级分段，其他 % 计入合计；不露出内部编号", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001&forge-target=1");
    const diplomacy = page.getByTestId("bonus-diplomacy");
    await expect(diplomacy.getByRole("radio", { name: "Lv1" })).toHaveAttribute("aria-checked", "true");
    await diplomacy.getByRole("radio", { name: "Lv3" }).click();
    await expect(diplomacy.getByRole("radio", { name: "Lv3" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("bonus-total")).toContainText("+0%"); // 外交加成资料未证，不计入
    await page.getByLabel("其他（%）").fill("5");
    await expect(page.getByTestId("bonus-total")).toContainText("+5%");
    const card = page.getByTestId("forge-rate");
    await expect(card).not.toContainText(/道具 \d{6,}|称号 \d+/);
    for (const group of ["title", "enchantTonic", "enchantElixir"]) await expect(page.getByTestId(`bonus-${group}`)).toBeVisible();
    await expect(card).not.toContainText("人品爆发");
  });

  test("成功率有区间时由玩家在区间内取值，计入后能计算", async ({ page }) => {
    const ranged = buildEquipPackage(databaseSha256, {
      forgeRecipes: [
        {
          id: 9301,
          mainItem: ref(BATTLE),
          mainQualityCheck: 1,
          requirements: { characterLevel: { status: "none", value: null }, transcend: { status: "none", stage: null, value: null } },
          result: ref(CHAIN[0]),
          materials: [{ slot: 1, item: ref(180190113), count: 10, quality: 0 }],
          conditions: [],
          probability: {
            openCode: 1,
            minRaw: 30,
            maxRaw: 60,
            modifierRaw: 0,
            state: "open",
            configuredRangePercent: { min: 30, max: 60 },
          },
          failure: { hintCode: 6, hint: null, result: null, extra: null, losses: noLoss },
        },
      ],
      itemGrowthLinks: [
        {
          id: BATTLE,
          routes: [{ slot: 1, recipeId: 9301, kind: "strengthen", partChange: "same" }],
          refiningRecipeIds: [],
          specialUpgrades: [],
        },
      ],
    });
    await mountForge(page, ranged);
    await open(page, "&forge-target=1");
    const rate = page.getByLabel("第 1 阶取值（30～60%）");
    await expect(rate).toHaveValue("30"); // 默认取下限
    await rate.fill("45");
    await expect(rate).toHaveValue("45");
    expect(params(page).get("forge-rate")).toBe("9301:45");
    await page.getByLabel("其他（%）").fill("5");
    await expect(page.getByTestId("bonus-total")).toContainText("+5%");
    await chip(page, 10).click();
    await start(page).click();
    await expect(page.getByTestId("sim-kpis")).toBeVisible({ timeout: 20_000 });
  });

  test("12974 类（区间倒置）所在路线不能计算，之前的阶仍可计算；原值不进界面", async ({ page }) => {
    const inverted = buildEquipPackage(databaseSha256, {
      forgeRecipes: [
        {
          id: 9401,
          mainItem: ref(BATTLE),
          mainQualityCheck: 1,
          requirements: { characterLevel: { status: "none", value: null }, transcend: { status: "none", stage: null, value: null } },
          result: ref(CHAIN[0]),
          materials: [],
          conditions: [],
          probability: {
            openCode: 1,
            minRaw: 60,
            maxRaw: 60,
            modifierRaw: 0,
            state: "open",
            configuredRangePercent: { min: 60, max: 60 },
          },
          failure: { hintCode: 6, hint: null, result: null, extra: null, losses: noLoss },
        },
        {
          id: 9402,
          mainItem: ref(CHAIN[0]),
          mainQualityCheck: 1,
          requirements: { characterLevel: { status: "none", value: null }, transcend: { status: "none", stage: null, value: null } },
          result: ref(CHAIN[1]),
          materials: [],
          conditions: [],
          probability: {
            openCode: 1,
            minRaw: 45,
            maxRaw: 40,
            modifierRaw: 0,
            state: "invalid",
            configuredRangePercent: null,
          },
          failure: { hintCode: 6, hint: null, result: null, extra: null, losses: noLoss },
        },
      ],
      itemGrowthLinks: [
        {
          id: BATTLE,
          routes: [{ slot: 1, recipeId: 9401, kind: "strengthen", partChange: "same" }],
          refiningRecipeIds: [],
          specialUpgrades: [],
        },
        {
          id: CHAIN[0],
          routes: [{ slot: 1, recipeId: 9402, kind: "strengthen", partChange: "same" }],
          refiningRecipeIds: [],
          specialUpgrades: [],
        },
      ],
    });
    await mountForge(page, inverted);
    await open(page, "&forge-target=2");
    await expect(page.getByTestId("sim-blocked")).toContainText("第 2 阶");
    await expect(page.getByTestId("sim-blocked")).not.toContainText("45");
    await expect(start(page)).toBeDisabled();
    // 目标 +1 不经过倒置的阶
    await target(page).selectOption("1");
    await expect(start(page)).toBeEnabled();
  });

  test("奈落燃练单独分组：3 阶 80/40/20%，Ely 来自燃练表，没配失败结果的阶留在本阶，不与普通强化相连", async ({ page }) => {
    const abyss = (id: number, main: number, result: number, percent: number, fee: string) => ({
      id,
      mainItem: ref(main),
      result: ref(result),
      materials: [{ slot: 1, item: ref(180190130), count: 2 }],
      feeEly: fee,
      basePercent: percent,
      crystalCheck: 0,
      failureHintCode: 5,
    });
    const link = (
      id: number,
      routes: RuleRows["itemGrowthLinks"]["routes"],
      refiningRecipeIds: number[],
    ): RuleRows["itemGrowthLinks"] => ({ id, routes, refiningRecipeIds, specialUpgrades: [] });
    const route = (recipeId: number) => ({ slot: 1, recipeId, kind: "strengthen" as const, partChange: "same" as const });
    const refining = buildEquipPackage(databaseSha256, {
      abyssRefiningRecipes: [
        abyss(7201, BATTLE, CHAIN[0], 80, "200000"),
        abyss(7202, CHAIN[0], CHAIN[1], 40, "200000"),
        abyss(7203, CHAIN[1], CHAIN[2], 20, "200000"),
      ],
      itemGrowthLinks: [
        link(BATTLE, [route(9001)], [7201]),
        link(CHAIN[0], [route(9002)], [7202]),
        link(CHAIN[1], [route(9003)], [7203]),
        link(CHAIN[2], [route(9004)], []),
      ],
    });
    await mountForge(page, refining);
    await open(page, "&forge-plan=9001&refine-target=3");
    const refine = page.getByTestId("refine-group");
    await expect(refine.getByTestId("refine-target")).toHaveValue("3");
    await expect(refine.getByTestId("refine-route")).not.toContainText("失败后");
    await refine.getByRole("radio", { name: "10 次" }).click();
    await refine.getByRole("button", { name: "开始计算" }).click();
    await expect(refine.getByTestId("sim-kpis")).toBeVisible({ timeout: 20_000 });
    // 每次 20 万 Ely，至少三次：平均超过 60 万
    await expect(refine.locator('tr[data-row="ely"]')).toContainText("万");
    // 普通强化的分组仍在、没有 Ely 行
    await expect(page.getByTestId("forge-group")).toHaveCount(1);
    await expect(page.getByTestId("forge-group").locator('tr[data-row="ely"]')).toHaveCount(0);
  });

  test("手机 390 宽与键盘：不横向撑破页面，选方案、选目标阶、开始计算都能用键盘完成", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001");
    await target(page).focus();
    await page.keyboard.press("ArrowUp");
    expect(params(page).get("forge-target")).toBe("3");
    await chip(page, 10).click();
    const button = start(page);
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("sim-kpis")).toBeVisible({ timeout: 20_000 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    // design-fixes#153 B-R1：页面没有横向滚动条不等于没溢出（详情卡会把右侧裁掉）。
    // 试算页里每个卡片、结果区的右缘都不能超出 390 视口。
    const widest = await page.evaluate(() =>
      Math.max(...[...document.querySelectorAll(".sx-page, .sx-page .sx-card, .sx-page .sx-results, .sx-page .sx-block")].map((element) => element.getBoundingClientRect().right)),
    );
    expect(widest).toBeLessThanOrEqual(390);
  });
});
