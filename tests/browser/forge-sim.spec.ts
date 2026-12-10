import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ItemRef, RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import { RULES_PREFIX } from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { mountFixture } from "./data-fixture";
import { BATTLE, buildEquipPackage } from "./equip-rows";

/**
 * 强化标签的目标阶、路线表与随机模拟。行是结构测试行（见 equip-rows.ts：契约形状、数字取自验收样例，
 * 不是游戏资料）；BATTLE 的第 1 阶有「强化 9001」与「升阶 9005」两个方案，正好是玩家要选的分叉。
 */
const fixture = readFixture();
const databaseSha256 = fixture.manifest.databaseSha256;
const CHAIN = [40101901, 40101902, 40101903, 40101904, 40101905];
const ref = (id: number): ItemRef => ({ id, state: "resolved" });

async function mount(page: Page, rules: RulesPackage) {
  const transport = await mountFixture(page, fixture);
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    const html = (await response.text())
      .replace(/<meta\b[^>]*name="items-data-root"[^>]*>/, `<meta name="items-data-root" content="${DATA_PREFIX}">`)
      .replace(/<meta\b[^>]*name="rules-data-root"[^>]*>/, `<meta name="rules-data-root" content="${RULES_PREFIX}">`);
    await route.fulfill({ response, body: html });
  });
  await page.route(`**${RULES_PREFIX}**`, async (route) => {
    const bytes = rules.files.get(new URL(route.request().url()).pathname);
    await route.fulfill(
      bytes
        ? { status: 200, contentType: "application/json; charset=utf-8", body: bytes }
        : { status: 404, body: "Missing static file" },
    );
  });
  return transport;
}

const open = async (page: Page, query = "") => {
  await page.goto(`/?item=${BATTLE}&tab=strengthen${query}`);
  await expect(page.locator("#detail-title")).toBeVisible();
  await expect(page.locator(".growth-stage").first()).toBeVisible();
};
const params = (page: Page) => new URL(page.url()).searchParams;
const simulate = (page: Page) => page.getByRole("button", { name: "模拟一次" });
const attempts = async (page: Page) =>
  Number((await page.getByTestId("sim-attempts").textContent())!.replaceAll(",", ""));

test.describe("强化标签：目标阶路线与随机模拟（结构测试行）", () => {
  let rules: RulesPackage;
  test.beforeAll(() => {
    rules = buildEquipPackage(databaseSha256);
  });

  test("分叉要玩家选：没选前不出目标阶也不出模拟；选强化方案后列 4 阶、目标 +4 才出按钮", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const transport = await mount(page, rules);
    await open(page);

    // 第 1 阶：强化 9001 与升阶 9005 并列，没有默认选择
    const stage1 = page.locator('[data-stage="1"]');
    await expect(stage1.locator("tbody tr")).toHaveCount(2);
    await expect(stage1.locator('input[type="radio"]:checked')).toHaveCount(0);
    await expect(page.getByTestId("forge-chain-end")).toContainText("选一个才能继续");
    await expect(page.locator("#forge-target option")).toHaveCount(1); // 只有「选择目标阶」
    await expect(simulate(page)).toHaveCount(0);

    await stage1.locator('tr[data-recipe="9001"] input[type="radio"]').check();
    expect(params(page).get("forge-plan")).toBe("9001");
    await expect(page.locator(".growth-stage")).toHaveCount(4);
    await expect(page.getByTestId("forge-stage-count")).toHaveText("共 4 阶");
    const labels = await page.locator("#forge-target option").allTextContents();
    expect(labels.slice(1).map((text) => text.split(" · ").slice(0, 2).join(" · "))).toEqual([
      "+1 · 共 4 阶",
      "+2 · 共 4 阶",
      "+3 · 共 4 阶",
      "+4 · 共 4 阶",
    ]);
    await expect(simulate(page)).toHaveCount(0); // 选了路线但没选目标阶

    await page.locator("#forge-target").selectOption("4");
    expect(params(page).get("forge-target")).toBe("4");
    await expect(simulate(page)).toBeVisible();
    // 配置率不当成服内概率；普通强化没有 Ely 资料，不写 0
    await expect(page.getByTestId("forge-sim")).toContainText("配置");
    await expect(page.getByTestId("sim-result")).toHaveCount(0);

    // 模拟：成功进下一阶，到 +4 停；每次结果可以不同
    const seen = new Set<number>();
    for (let run = 0; run < 12 && seen.size < 2; run += 1) {
      await simulate(page).click();
      await expect(page.getByTestId("sim-result")).toHaveAttribute("data-status", "completed");
      const total = await attempts(page);
      const ok = Number((await page.getByTestId("sim-successes").textContent())!);
      const failed = Number((await page.getByTestId("sim-failures").textContent())!);
      expect(total).toBe(ok + failed);
      expect(ok).toBeGreaterThanOrEqual(4);
      seen.add(total);
    }
    expect(seen.size).toBeGreaterThan(1);
    await expect(page.getByTestId("sim-ely")).toContainText("资料未接入");
    // 材料：每阶另投主件×1（各阶主件不同）＋ 同一材料×10；没填单价写未定价，不给合计
    await expect(page.getByTestId("sim-materials")).toContainText("未定价");
    await expect(page.getByTestId("sim-total")).toContainText("未定价");
    await expect(page.getByTestId("sim-total")).not.toContainText("0 Ely");

    expect(transport.apiCalls).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("刷新和前进后退还原目标阶与所选方案；换道具清掉它们", async ({ page }) => {
    await mount(page, rules);
    await open(page, "&forge-plan=9001&forge-target=2");
    await expect(page.locator("#forge-target")).toHaveValue("2");
    await expect(page.locator('tr[data-recipe="9001"] input[type="radio"]')).toBeChecked();
    await expect(simulate(page)).toBeVisible();

    await page.reload();
    await expect(page.locator("#forge-target")).toHaveValue("2");

    // 点成品跳到下一件：新道具不带旧方案；后退回来恢复
    await page.locator('[data-stage="1"] tr[data-recipe="9001"] a[data-item-ref]').first().click();
    await expect(page).toHaveURL(/item=40101901/);
    expect(params(page).get("forge-plan")).toBeNull();
    expect(params(page).get("forge-target")).toBeNull();
    await page.goBack();
    await expect(page.locator("#detail-title")).toHaveText("吴刚猛男斧头");
    await expect(page.locator("#forge-target")).toHaveValue("2");
    await expect(page.locator('tr[data-recipe="9001"] input[type="radio"]')).toBeChecked();
    await page.goForward();
    await expect(page).toHaveURL(/item=40101901/);
    expect(params(page).get("forge-plan")).toBeNull();

    // 目标阶超出路线（链接过期）时当作没选
    await open(page, "&forge-plan=9001&forge-target=9");
    await expect(page.locator("#forge-target")).toHaveValue("");
    await expect(simulate(page)).toHaveCount(0);
  });

  test("跨升阶：选升阶方案，成品标升阶、部位改变标疑似配置错误，目标 +1 可模拟", async ({ page }) => {
    await mount(page, rules);
    await open(page, "&forge-plan=9005&forge-target=1");
    const row = page.locator('tr[data-recipe="9005"]');
    await expect(row).toContainText("升阶");
    await expect(row).toContainText("疑似配置错误：部位改变");
    await expect(page.locator(".growth-stage")).toHaveCount(1);
    await simulate(page).click();
    // 配置 100%：一次成功
    await expect(page.getByTestId("sim-attempts")).toHaveText("1");
    await expect(page.getByTestId("sim-failures")).toHaveText("0");
  });

  test("没配失败结果的阶：默认留在本阶，可改成从头再来，都标未证；选择写进 URL", async ({ page }) => {
    await mount(page, rules);
    await open(page, "&forge-plan=9001&forge-target=2");
    const fail = page.locator(".sim-fail");
    await expect(fail).toContainText("第 1 阶没配失败结果");
    await expect(fail).toContainText("未证，按你选的算");
    await expect(fail.getByLabel("留在本阶")).toBeChecked();
    await expect(page.locator('[data-stage="1"] tr[data-recipe="9001"] .failure-list')).toContainText("留在本阶");
    await fail.getByLabel("主件消失、从头再来").check();
    expect(params(page).get("forge-fail")).toBe("restart");
    await expect(page.locator('[data-stage="1"] tr[data-recipe="9001"] .failure-list')).toContainText("主件消失、从头再来");
    await expect(fail).toContainText("不计入用量");
    await simulate(page).click();
    await expect(page.getByTestId("sim-result")).toBeVisible();
    // 改选后旧结果作废
    await fail.getByLabel("留在本阶").check();
    await expect(page.getByTestId("sim-result")).toHaveCount(0);
    expect(params(page).get("forge-fail")).toBeNull();
  });

  test("填齐材料单价后给折算总值，填人民币比例后折成元；清空回到未定价", async ({ page }) => {
    await mount(page, rules);
    await open(page, "&forge-plan=9001&forge-target=1");
    await simulate(page).click();
    await expect(page.getByTestId("sim-total")).toContainText("未定价");

    await page.locator(".sim-settings-details > summary").click();
    const prices = page.locator(".sim-settings .price-row input");
    expect(await prices.count()).toBeGreaterThan(0);
    for (const input of await prices.all()) await input.fill("100");
    await expect(page.getByTestId("sim-total")).not.toContainText("未定价");
    await expect(page.getByTestId("sim-total")).toContainText("只含材料，不含 Ely");
    await expect(page.getByTestId("sim-total")).toContainText("未填人民币比例");
    await page.getByLabel("1 元人民币 =").fill("10");
    await expect(page.getByTestId("sim-total")).toContainText("¥");
    // 填 0 也是明确的单价，不是未定价
    await prices.first().fill("0");
    await expect(page.getByTestId("sim-total")).not.toContainText("未定价");
    await prices.first().fill("");
    await expect(page.getByTestId("sim-total")).toContainText("未定价");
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
          failure: { hintCode: 6, hint: null, result: null, extra: null, losses: { mainItem: { status: "unknown", value: null }, materials: { status: "unknown", value: null }, crystals: { status: "unknown", value: null } } },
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
      successRateBonusSources: [
        {
          id: 1,
          source: { kind: "title", sourceId: 720 },
          appliesTo: "both",
          addedPercent: "5",
          evidence: "verified",
          statedText: null,
          exclusion: { state: "none", text: null },
          exclusiveGroup: { status: "unknown", value: null },
          appliesToEvidence: "verified",
        },
      ],
    });
    await mount(page, ranged);
    await open(page, "&forge-target=1");
    await expect(page.locator('[data-probability="open"]')).toHaveText("30～60%");
    const rate = page.locator("#forge-rate-9301");
    await expect(rate).toHaveValue("30"); // 默认取下限
    await rate.fill("45");
    await expect(rate).toHaveValue("45");
    // 勾选加成：合计显示，并说明超过 100% 按 100% 算
    await page.locator(".sim-settings-details > summary").click();
    await page.getByLabel(/称号 720/).check();
    await expect(page.locator(".bonus-total")).toContainText("+5%");
    await expect(page.getByTestId("forge-sim")).toContainText("成功率加成 +5%");
    await simulate(page).click();
    await expect(page.getByTestId("sim-result")).toBeVisible();
  });

  test("12974 类（区间倒置）所在路线不出模拟按钮，之前的阶仍可模拟；原值照列", async ({ page }) => {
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
          failure: { hintCode: 6, hint: null, result: null, extra: null, losses: { mainItem: { status: "unknown", value: null }, materials: { status: "unknown", value: null }, crystals: { status: "unknown", value: null } } },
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
          failure: { hintCode: 6, hint: null, result: null, extra: null, losses: { mainItem: { status: "unknown", value: null }, materials: { status: "unknown", value: null }, crystals: { status: "unknown", value: null } } },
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
    await mount(page, inverted);
    await open(page, "&forge-target=2");
    await expect(page.locator('[data-stage="2"] [data-probability="invalid"]')).toContainText("区间异常");
    await expect(page.locator('[data-stage="2"] [data-probability="invalid"]')).toContainText("45～40");
    await expect(page.locator('[data-stage="2"]')).not.toContainText("40～45");
    await expect(page.getByTestId("sim-blocked")).toContainText("第 2 阶");
    await expect(simulate(page)).toHaveCount(0);
    // 目标 +1 不经过倒置的阶
    await page.locator("#forge-target").selectOption("1");
    await expect(simulate(page)).toBeVisible();
  });

  test("奈落燃练单独分组：3 阶 80/40/20%，Ely 来自燃练表，失败后果由玩家选，不与普通强化相连", async ({ page }) => {
    const abyss = (id: number, main: number, result: number, percent: number, fee: string) => ({
      id,
      mainItem: ref(main),
      result: ref(result),
      materials: [{ slot: 1, item: ref(180190130), count: 2, }],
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
    await mount(page, refining);
    await open(page, "&forge-plan=9001&refine-target=3");
    // 两组分开：普通强化 4 阶；燃练 3 阶，路线不混
    await expect(page.getByTestId("forge-stage-count")).toHaveText("共 4 阶");
    await expect(page.getByTestId("refine-stage-count")).toHaveText("共 3 阶");
    const probabilities = await page.locator('table[data-kind="refine"] [data-probability]').allTextContents();
    expect(probabilities).toEqual(["80%", "40%", "20%"]);
    await expect(page.locator('table[data-kind="refine"] [data-ely]').first()).toHaveText("200,000");
    await expect(page.locator('table[data-kind="refine"]').first()).toContainText("原文未导出");
    // 普通强化的 Ely 不替燃练补，也不借燃练的
    await expect(page.locator('table[data-kind="forge"]').first()).toContainText("资料未接入");

    const sim = page.getByTestId("refine-sim");
    await expect(sim).toContainText("第 1、2、3 阶没配失败结果");
    await expect(sim).toContainText("成功率加成对燃练没有证实");
    await sim.getByRole("button", { name: "模拟一次" }).click();
    const ely = Number((await sim.getByTestId("sim-ely").textContent())!.replaceAll(",", ""));
    expect(ely).toBeGreaterThanOrEqual(600000);
    expect(ely % 200000).toBe(0);
    await sim.getByLabel("主件消失、从头再来").check();
    expect(params(page).get("refine-fail")).toBe("restart");
    expect(params(page).get("forge-fail")).toBeNull();
  });

  test("手机窄屏与键盘：不横向撑破页面，选方案、选目标阶、模拟一次都能用键盘完成", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mount(page, rules);
    await open(page, "&forge-plan=9001");
    await page.locator("#forge-target").focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    expect(params(page).get("forge-target")).toBe("2");
    const button = simulate(page);
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("sim-result")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
