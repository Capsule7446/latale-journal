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
const single = (page: Page) => page.getByRole("button", { name: "模拟一次" });
const many = (page: Page) => page.getByRole("button", { name: "开始计算" });
const attempts = async (page: Page) =>
  Number((await page.getByTestId("sim-attempts").textContent())!.replaceAll(",", ""));
const priceInputs = (page: Page) => page.locator(".sim-material-table input[data-material]");
const totalValue = (page: Page) => page.getByTestId("sim-total").locator("dd").first();

test.describe("强化试算：目标阶、路线与随机模拟（结构测试行）", () => {
  let rules: RulesPackage;
  test.beforeAll(() => {
    rules = buildEquipPackage(databaseSha256);
  });

  test("分叉要玩家选：没选前只有第 1 阶、没有目标阶也没有模拟；选强化方案后列 4 阶，目标 +4 才出按钮", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const transport = await mountForge(page, rules);
    await open(page);

    const stage1 = page.locator('.sim-stage-table tr[data-stage="1"]');
    await expect(page.locator(".sim-stage-table tbody tr")).toHaveCount(1);
    await expect(stage1.locator(".sim-option")).toHaveCount(2);
    await expect(stage1.locator('input[type="radio"]:checked')).toHaveCount(0);
    await expect(page.getByTestId("forge-stage-count")).toContainText("以上");
    await expect(page.locator("#forge-target option")).toHaveCount(1); // 只有「—」
    await expect(single(page)).toHaveCount(0);

    await stage1.locator('.sim-option[data-recipe="9001"] input[type="radio"]').check();
    expect(params(page).get("forge-plan")).toBe("9001");
    await expect(page.locator(".sim-stage-table tbody tr")).toHaveCount(4);
    await expect(page.getByTestId("forge-stage-count")).toHaveText("共 4 阶");
    const labels = await page.locator("#forge-target option").allTextContents();
    expect(labels.slice(1).map((text) => text.split(" · ")[0])).toEqual(["+1", "+2", "+3", "+4"]);
    await expect(single(page)).toHaveCount(0); // 选了路线但没选目标阶

    await page.locator("#forge-target").selectOption("4");
    expect(params(page).get("forge-target")).toBe("4");
    await expect(single(page)).toBeVisible();
    await expect(many(page)).toBeVisible();
    // 成功率列：60/100…按各阶所选方案；理论平均列出现
    const rates = await page.locator('.sim-stage-table [data-probability]').allTextContents();
    expect(rates).toEqual(["60%", "100%", "50%", "40%", "35%"]);
    await expect(page.getByTestId("sim-theory-attempts")).toContainText("次");
    await expect(page.getByTestId("sim-result")).toHaveCount(0);

    // 模拟一次：成功进下一阶，到 +4 停；每次结果可以不同
    const seen = new Set<number>();
    for (let run = 0; run < 12 && seen.size < 2; run += 1) {
      await single(page).click();
      await expect(page.getByTestId("sim-result")).toHaveAttribute("data-status", "completed");
      const total = await attempts(page);
      const ok = Number((await page.getByTestId("sim-successes").textContent())!);
      const failed = Number((await page.getByTestId("sim-failures").textContent())!);
      expect(total).toBe(ok + failed);
      expect(ok).toBeGreaterThanOrEqual(4);
      seen.add(total);
    }
    expect(seen.size).toBeGreaterThan(1);
    // 普通强化没有 Ely 资料：写「—」，不写 0、不写「资料未接入」
    await expect(page.getByTestId("sim-ely")).toHaveText("—");
    await expect(page.getByTestId("sim-result")).not.toContainText("资料未接入");
    await expect(page.getByTestId("sim-materials")).toBeVisible();
    // 没填单价：折算总值写「—」
    await expect(totalValue(page)).toHaveText("—");

    expect(transport.apiCalls).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("开始计算：多轮结果带种子；换一次结果仍在，改选方案后作废", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001&forge-target=2");
    await page.getByRole("combobox", { name: "轮数" }).selectOption("100");
    await many(page).click();
    await expect(page.getByTestId("forge-sim")).toContainText("共 100 轮", { timeout: 20_000 });
    await expect(page.getByTestId("forge-sim")).toContainText("种子");
    await page.locator("#forge-target").selectOption("3");
    await expect(page.getByTestId("forge-sim")).not.toContainText("共 100 轮");
  });

  test("停止后保留已跑的轮次：结果写「已停止 · 已跑 N / M 轮」", async ({ page }) => {
    // 三个 1% 的阶、失败后从头再来：每轮都要跑到次数上限，1 万轮跑不完，才有机会在中途按停止
    const onePercent = (id: number, main: number, result: number) => ({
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
      failure: { hintCode: 6, hint: null, result: null, extra: null, losses: noLoss },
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
        onePercent(9502, CHAIN[0], CHAIN[1]),
        onePercent(9503, CHAIN[1], CHAIN[2]),
      ],
      itemGrowthLinks: [only(BATTLE, 9501), only(CHAIN[0], 9502), only(CHAIN[1], 9503)],
    });
    await mountForge(page, slow);
    await open(page, "&forge-target=3&forge-fail=restart");
    await many(page).click();
    await expect(page.getByTestId("sim-progress-text")).toContainText(/已完成 [1-9]/, { timeout: 30_000 });
    await page.getByRole("button", { name: "停止" }).click();
    const line = page.getByTestId("forge-sim");
    await expect(line).toContainText("已停止 · 已跑", { timeout: 30_000 });
    await expect(line).toContainText("/ 10,000 轮");
    await expect(page.getByTestId("sim-cancelled")).toHaveCount(0);
    // 可以再算一次
    await expect(many(page)).toBeEnabled();
  });

  test("刷新和前进后退还原目标阶与所选方案；换道具清掉它们", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001&forge-target=2");
    await expect(page.locator("#forge-target")).toHaveValue("2");
    await expect(page.locator('.sim-option[data-recipe="9001"] input[type="radio"]')).toBeChecked();
    await expect(single(page)).toBeVisible();

    await page.reload();
    await expect(page.locator("#forge-target")).toHaveValue("2");

    // 点成品跳到下一件：新道具不带旧方案和子页；后退回来恢复
    await page.locator('tr[data-stage="1"] .sim-option[data-recipe="9001"] a[data-item-ref]').first().click();
    await expect(page).toHaveURL(/item=40101901/);
    expect(params(page).get("forge-plan")).toBeNull();
    expect(params(page).get("forge-target")).toBeNull();
    expect(params(page).get("sub")).toBeNull();
    await page.goBack();
    await expect(page.locator("#detail-title")).toHaveText("吴刚猛男斧头");
    await expect(page.locator("#forge-target")).toHaveValue("2");
    await expect(page.locator('.sim-option[data-recipe="9001"] input[type="radio"]')).toBeChecked();
    await page.goForward();
    await expect(page).toHaveURL(/item=40101901/);
    expect(params(page).get("forge-plan")).toBeNull();
  });

  test("目标阶超出路线（链接过期）：提示范围，不出模拟；返回回到强化主页", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001&forge-target=9");
    await expect(page.getByTestId("sim-target-error")).toContainText("1～4");
    await expect(page.locator("#forge-target")).toHaveValue("");
    await expect(single(page)).toHaveCount(0);

    await page.getByTestId("sub-back").click();
    await expect(page.getByTestId("forge-sim-page")).toHaveCount(0);
    await expect(page.locator(".recipe-card")).toHaveCount(1);
    expect(params(page).get("sub")).toBeNull();
  });

  test("每阶都是 100%：不用计算，只列材料数量，没有按钮", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9005&forge-target=1");
    await expect(page.getByTestId("sim-certain")).toBeVisible();
    await expect(page.locator(".sim-material-table thead")).toContainText("数量");
    await expect(single(page)).toHaveCount(0);
    await expect(many(page)).toHaveCount(0);
    await expect(priceInputs(page)).toHaveCount(0);
  });

  test("没配失败结果的阶：默认留在本阶，可改成从头再来；选择写进 URL，改选后旧结果作废", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001&forge-target=2");
    const fail = page.locator(".sim-fail");
    await expect(fail).toContainText("第 1 阶失败后");
    await expect(fail.getByLabel("留在本阶")).toBeChecked();
    await fail.getByLabel("主件消失、从头再来").check();
    expect(params(page).get("forge-fail")).toBe("restart");
    await single(page).click();
    await expect(page.getByTestId("sim-result")).toBeVisible();
    await fail.getByLabel("留在本阶").check();
    await expect(page.getByTestId("sim-result")).toHaveCount(0);
    expect(params(page).get("forge-fail")).toBeNull();
  });

  test("单价当场填、刷新不留：填齐给折算总值，填人民币比例后折成元；清空回到「—」", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001&forge-target=1");
    await single(page).click();
    await expect(totalValue(page)).toHaveText("—");

    const prices = priceInputs(page);
    expect(await prices.count()).toBeGreaterThan(0);
    for (const input of await prices.all()) await input.fill("100");
    await expect(totalValue(page)).toContainText("Ely");
    await expect(page.getByTestId("sim-total")).not.toContainText("¥");
    await page.getByLabel("1 元人民币 =").fill("10");
    await expect(page.getByTestId("sim-total")).toContainText("¥");
    // 填 0 也是明确的单价
    await prices.first().fill("0");
    await expect(totalValue(page)).toContainText("Ely");
    await prices.first().fill("");
    await expect(totalValue(page)).toHaveText("—");

    // 不保存：刷新后全空
    await prices.first().fill("5");
    await page.reload();
    await expect(page.getByTestId("forge-sim-page")).toBeVisible();
    for (const input of await priceInputs(page).all()) await expect(input).toHaveValue("");
  });

  test("未证加成（外交·巴尔特、人品爆发、补石）置灰写「—」，不计入合计", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001&forge-target=1");
    // 外交一行带设置里的等级（默认 Lv1），只有巴尔特；人品爆发、补石是置灰的勾选项
    await expect(page.getByTestId("sim-diplomacy")).toHaveText(/外交 · 巴尔特 Lv1\s*—/);
    await expect(page.getByTestId("sim-diplomacy")).not.toContainText("玛丽");
    const unproven = page.getByTestId("bonus-unproven");
    await expect(unproven).toContainText("人品爆发 · —");
    await expect(unproven).toContainText("补石 · —");
    for (const box of await unproven.getByRole("checkbox").all()) await expect(box).toBeDisabled();
  });

  test("成功率有区间时由玩家在区间内取值；成功率加成走共用设置", async ({ page }) => {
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
    await expect(page.locator('.sim-stage-table [data-probability="open"]')).toHaveText("30～60%");
    const rate = page.getByLabel("取值（30～60%）");
    await expect(rate).toHaveValue("30"); // 默认取下限
    await rate.fill("45");
    await expect(rate).toHaveValue("45");
    await page.getByLabel(/称号 720/).check();
    await expect(page.locator(".bonus-total")).toContainText("+5%");
    await single(page).click();
    await expect(page.getByTestId("sim-result")).toBeVisible();
  });

  test("12974 类（区间倒置）所在路线不出模拟按钮，之前的阶仍可模拟；原值不进界面", async ({ page }) => {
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
    const stage2 = page.locator('.sim-stage-table tr[data-stage="2"]');
    await expect(stage2.locator("[data-probability]")).toHaveText("—");
    await expect(stage2).not.toContainText("45");
    await expect(stage2).not.toContainText("40～45");
    await expect(page.getByTestId("sim-blocked")).toContainText("第 2 阶");
    await expect(single(page)).toHaveCount(0);
    // 目标 +1 不经过倒置的阶
    await page.locator("#forge-target").selectOption("1");
    await expect(single(page)).toBeVisible();
  });

  test("奈落燃练单独分组：3 阶 80/40/20%，Ely 来自燃练表，失败后果由玩家选，不与普通强化相连", async ({ page }) => {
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
    // 两组分开：普通强化 4 阶；燃练 3 阶，路线不混
    await expect(page.getByTestId("forge-stage-count")).toHaveText("共 4 阶");
    await expect(page.getByTestId("refine-stage-count")).toHaveText("共 3 阶");
    const refine = page.getByTestId("refine-group");
    expect(await refine.locator("[data-probability]").allTextContents()).toEqual(["80%", "40%", "20%"]);

    await expect(refine.locator(".sim-fail")).toContainText("第 1、2、3 阶失败后");
    await refine.getByRole("button", { name: "模拟一次" }).click();
    const ely = Number((await refine.getByTestId("sim-ely").textContent())!.replaceAll(",", ""));
    expect(ely).toBeGreaterThanOrEqual(600000);
    expect(ely % 200000).toBe(0);
    await refine.getByLabel("主件消失、从头再来").check();
    expect(params(page).get("refine-fail")).toBe("restart");
    expect(params(page).get("forge-fail")).toBeNull();
    // 燃练没有证实的加成：不替它加
    await expect(page.getByTestId("forge-group")).toHaveCount(1);
  });

  test("手机 390 宽与键盘：不横向撑破页面，选方案、选目标阶、模拟一次都能用键盘完成", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mountForge(page, rules);
    await open(page, "&forge-plan=9001");
    await page.locator("#forge-target").focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    expect(params(page).get("forge-target")).toBe("2");
    const button = single(page);
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("sim-result")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
