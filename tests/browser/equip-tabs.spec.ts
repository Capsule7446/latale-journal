import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import { RULES_PREFIX } from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { mountFixture } from "./data-fixture";
import { BATTLE, GEM, buildEquipPackage } from "./equip-rows";

const fixture = readFixture();
const databaseSha256 = fixture.manifest.databaseSha256;

async function mount(page: Page, rules: RulesPackage) {
  const transport = await mountFixture(page, fixture);
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    const html = (await response.text())
      .replace(
        /<meta\b[^>]*name="items-data-root"[^>]*>/,
        `<meta name="items-data-root" content="${DATA_PREFIX}">`,
      )
      .replace(
        /<meta\b[^>]*name="rules-data-root"[^>]*>/,
        `<meta name="rules-data-root" content="${RULES_PREFIX}">`,
      );
    await route.fulfill({ response, body: html });
  });
  await page.route(`**${RULES_PREFIX}**`, async (route) => {
    const bytes = rules.files.get(new URL(route.request().url()).pathname);
    await route.fulfill(
      bytes
        ? {
            status: 200,
            contentType: "application/json; charset=utf-8",
            body: bytes,
          }
        : { status: 404, body: "Missing static file" },
    );
  });
  return transport;
}

const open = async (page: Page, id: number, tab?: string) => {
  await page.goto(`/?item=${id}${tab ? `&tab=${tab}` : ""}`);
  await expect(page.locator("#detail-title")).toBeVisible();
};
const panel = (page: Page) => page.locator("#detail-panel");
// 标签随规则资料异步出现：先等网络静止再读，否则只读到「展示」。
const tabNames = async (page: Page) => {
  await page.waitForLoadState("networkidle");
  return page.getByRole("tab").evaluateAll((tabs) => tabs.map((tab) => tab.textContent));
};

test.describe("装备栏标签（结构测试行，见 equip-rows.ts）", () => {
  let rules: RulesPackage;
  test.beforeAll(() => {
    rules = buildEquipPackage(databaseSha256);
  });

  test("战斗物品：有记录的十个标签都出现，没有错误也没有查询 API 请求", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const transport = await mount(page, rules);
    await open(page, BATTLE);
    await expect(page.getByRole("tab", { name: "材料" })).toBeVisible();
    expect(await tabNames(page)).toEqual([
      "展示",
      "套装",
      "普通候选词条",
      "镶嵌",
      "使用效果",
      "觉醒词条",
      "获取方式",
      "强化",
      "升阶",
      "分解",
      "材料",
    ]);
    expect(transport.apiCalls).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("套装：(2)～(5) 按 k+1 件，满套单独一行，效果类型 2 显示效果原名，当前件高亮", async ({ page }) => {
    await mount(page, rules);
    await open(page, BATTLE, "set");
    await expect(panel(page)).toHaveAttribute("data-tab", "set");
    await expect(page.getByTestId("set-name")).toHaveText("<套装名占位>");
    const pieces = await page
      .locator(".set-table tbody tr")
      .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.pieces));
    expect(pieces).toEqual(["2", "3", "4", "5", "full"]);
    // ‰ 照写；类型 2 取效果原名
    await expect(page.locator('tr[data-pieces="4"]')).toContainText("+40‰");
    await expect(page.locator('tr[data-pieces="5"]')).toContainText("<套装效果占位>");
    await expect(page.locator('tr[data-pieces="full"]')).toContainText("全套装属性");
    await expect(page.locator('tr[data-pieces="full"]')).toContainText("+100‰");
    // 当前件高亮；成员可跳转；非公开成员不暴露编号
    await expect(page.locator('.set-members li[aria-current="true"]')).toContainText("吴刚猛男斧头");
    await expect(page.locator(".set-members a").nth(1)).toHaveAttribute("href", /item=40101901/);
    await expect(page.locator(".set-members li").nth(2)).toContainText("非公开道具");
    await expect(page.locator(".set-members li").nth(2)).not.toContainText("#");
  });

  test("普通候选词条：范围、85% 参考值与候选池（宝石有锤子／重洗卷轴列）", async ({ page }) => {
    await mount(page, rules);
    await open(page, BATTLE, "candidates");
    await expect(page.locator(".affix-lines th[scope=row]")).toHaveText("<词条占位>");
    await expect(page.locator(".affix-lines tbody td").first()).toHaveText("100～400");
    // 没有 85% 证据的件不出该列
    await expect(page.getByRole("columnheader", { name: "85% 参考值" })).toHaveCount(0);
    // 候选池折叠；展开才读取词条
    await page.locator(".pool summary").click();
    await expect(page.locator(".pool-options")).toContainText("<奈落词条甲>");
    await expect(page.locator(".pool-options")).toContainText("6～9");

    await open(page, GEM, "candidates");
    await expect(page.getByRole("columnheader", { name: "锤子打出" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "重洗卷轴洗练范围" })).toBeVisible();
    const cells = page.locator(".affix-lines tbody td");
    await expect(cells.nth(1)).toHaveText("183～1222");
    await expect(cells.nth(2)).toHaveText("300～2000");
    await expect(cells.nth(3)).toContainText("1,745");
    await expect(cells.nth(3)).toHaveAttribute("data-reference85", "1745");
    await expect(panel(page)).toContainText("不是几率");
  });

  test("镶嵌：次数、二选一方案、不凭类型并入未证系列、拼图重置禁用优先", async ({ page }) => {
    await mount(page, rules);
    await open(page, BATTLE, "enchant");
    await expect(page.getByTestId("enchantable-count")).toHaveText("未知");
    await expect(page.getByTestId("base-seal-count")).toHaveText("2");
    // 规则 782：已证系列、类型相同；Lv.2、区间、95%、2,500 Ely，两个材料槽是二选一
    const row = page.locator('tr[data-operation="782"]');
    await page.locator(".enchant-group summary").first().click();
    await expect(row).toContainText("Lv.2");
    await expect(row).toContainText("3～6");
    await expect(row).toContainText("95%");
    await expect(row).toContainText("2,500");
    await expect(row.locator("[data-scheme]")).toHaveCount(2);
    await expect(row.locator('[data-scheme="1"]')).toContainText("方案一");
    await expect(row.locator('[data-scheme="2"]')).toContainText("方案二");
    await expect(row).toContainText("二选一");
    // 783 类型相同但不在已证系列：不列
    await expect(page.locator('tr[data-operation="783"]')).toHaveCount(0);
    // 四组总在；783 不在已证系列，洗练组没有规则行，只写待证（不写成「没有」）
    await expect(panel(page).getByRole("heading", { name: "洗练（类型 4）" })).toBeVisible();
    await expect(panel(page)).toContainText("本件是否适用未证");
    // 拼图重置：原说明禁用优先，不出费用档
    await expect(page.locator('[data-eligibility="disabledByText"]')).toContainText("原说明明确禁用重置");
    await expect(page.locator("[data-fee-band]")).toHaveCount(0);
  });

  test("镶嵌模拟：规则 782 二选一只扣所选方案；Lv.0→1 区间成功率默认取下限", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const transport = await mount(page, rules);
    await open(page, BATTLE, "enchant");
    const form = page.getByRole("form", { name: "镶嵌模拟" });
    await expect(form).toBeVisible();
    // 起点含 Lv.0 · 未镶嵌；默认 Lv.0→1，规则 781 的区间 5～95 默认取下限 5%
    await expect(form.getByLabel("初始等级").locator("option")).toHaveText(["Lv.0 · 未镶嵌", "Lv.1"]);
    await expect(page.locator('tr[data-stage="1"]')).toContainText("5%");
    await expect(page.locator('tr[data-stage="1"]')).toContainText("区间 5～95%");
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
    await expect(page.locator('tr[data-stage="2"]')).toContainText("× 1");

    // 方案二：只扣第二槽（一次尝试，成败都扣，所以用量是确定的）
    await scheme.getByLabel("方案二").check();
    await expect(page.locator('tr[data-stage="2"]')).toContainText("× 2");
    await form.getByRole("button", { name: "模拟一次" }).click();
    const result = page.getByTestId("enchant-sim-result");
    await expect(result).toContainText("按配置率模拟，不是服内概率");
    await expect(result.locator('[data-material="180190130"]')).toContainText("2");
    await expect(result.locator('[data-material="180190113"]')).toHaveCount(0);
    await expect(page.getByTestId("sim-attempts")).toHaveText("1");
    await expect(page.getByTestId("sim-ely")).toHaveText("2,500");
    await expect(page.getByTestId("sim-total")).toContainText("含未定价材料");

    // 方案一：只扣第一槽
    await scheme.getByLabel("方案一").check();
    await expect(result).toHaveCount(0); // 改设置后旧结果清掉，不留过期结论
    await form.getByRole("button", { name: "模拟一次" }).click();
    await expect(result.locator('[data-material="180190113"]')).toContainText("1");
    await expect(result.locator('[data-material="180190130"]')).toHaveCount(0);

    // 洗练开关置灰，写资料未接入；失败后果默认装备损坏并标未证
    await expect(form.getByLabel(/洗练到目标数值/)).toBeDisabled();
    await expect(form).toContainText("资料未接入");
    await expect(form.getByLabel(/装备损坏，本次结束/)).toBeChecked();
    await expect(form).toContainText("未证，黑月做法");
    expect(errors).toEqual([]);
    expect(transport.apiCalls).toEqual([]);
  });

  test("镶嵌模拟：单价、加成、多轮统计；键盘提交；窄屏不横向溢出", async ({ page }) => {
    await mount(page, rules);
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page, BATTLE, "enchant");
    const form = page.getByRole("form", { name: "镶嵌模拟" });
    await form.getByLabel("初始等级").selectOption("1");
    await form.getByLabel("初始数值（可不填）").fill("10");
    await form.getByLabel("目标数值（可不填）").fill("13");

    // 设置：勾选加成、填单价
    await page.locator(".sim-settings-details summary").click();
    await page.getByRole("checkbox", { name: /称号 720/ }).check();
    await expect(page.getByTestId("sim-bonus")).toContainText("+5%");
    await page.locator(".price-row").filter({ hasText: "180190113" }).locator("input").fill("100");
    await form.getByLabel("轮数", { exact: true }).selectOption("1000");

    // 键盘：焦点在按钮上按 Enter 提交
    await form.getByRole("button", { name: "模拟多次" }).focus();
    await page.keyboard.press("Enter");
    const result = page.getByTestId("enchant-sim-result");
    await expect(result).toHaveAttribute("data-rounds", "1000");
    await expect(page.getByTestId("sim-status-counts")).toContainText("共 1,000 轮");
    await expect(result.locator('[data-row="attempts"]')).toBeVisible();
    // 95% + 5% 加成 = 100%：每轮 1 次必成功、全部完成；数值 10 + 3 = 13 必达标
    await expect(page.getByTestId("sim-status-counts")).toContainText("完成 1,000、装备损坏 0");
    await expect(page.getByTestId("sim-target")).toContainText("1,000 ／ 1,000");
    // 材料二（方案一默认是 180190113）已定价；总值按 Ely + 单价给出
    await expect(result.locator('[data-row="total"]')).toContainText("2,600");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("镶嵌：原文拒绝的装备只显示限制，不出规则和重置", async ({ page }) => {
    const rejected = buildEquipPackage(databaseSha256, {
      itemEnchantEligibility: [
        {
          id: BATTLE,
          optionType: 99,
          rejection: { state: "rejectedByText", text: "<原文占位>" },
        },
      ],
    });
    await mount(page, rejected);
    await open(page, BATTLE, "enchant");
    await expect(panel(page)).toContainText("原文拒绝镶嵌");
    await expect(panel(page)).toContainText("<原文占位>");
    await expect(page.locator("[data-operation]")).toHaveCount(0);
    await expect(page.locator("[data-eligibility]")).toHaveCount(0);
    // 没有模拟表单，也没有模拟按钮
    await expect(page.getByRole("form", { name: "镶嵌模拟" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /模拟(一次|多次)/ })).toHaveCount(0);
  });

  test("使用效果：时间读法、授予技能、效果概率为配置率原值、说明持续冲突并列、取消槽不列", async ({ page }) => {
    await mount(page, rules);
    await open(page, BATTLE, "effects");
    await expect(page.locator(".fact-list")).toContainText("2 分 0.5 秒");
    await expect(page.locator(".fact-list")).toContainText("720 小时");
    await expect(page.locator(".granted-skills")).toContainText("<技能占位>");
    await expect(page.locator(".granted-skills")).toContainText("Lv.10");
    const effect = page.locator('tr[data-effect="1"]');
    await expect(effect).toContainText("<效果占位>");
    await expect(effect).toContainText("1 分");
    await expect(effect).toContainText("50%");
    await expect(effect).toContainText("配置率原值 5000");
    await expect(effect.locator('[data-duration-conflict="true"]')).toContainText("说明另写 30 秒");
    // 类型 54 的取消槽不列，表下写一句（标推断）
    await expect(page.locator('tr[data-effect="2"]')).toHaveCount(0);
    await expect(panel(page)).toContainText("用于取消");
  });

  test("觉醒词条：按阶段展开、同池各自保留材料与 Ely、不显示 85% 或几率数字", async ({ page }) => {
    await mount(page, rules);
    await open(page, BATTLE, "awakening");
    const steps = page.locator(".awakening-step");
    await expect(steps).toHaveCount(2);
    await expect(steps.nth(0)).toContainText("第 1 阶段");
    await expect(steps.nth(0)).toContainText("50,000,000");
    await expect(steps.nth(1)).toContainText("200,000,000");
    // 两阶段共用池 36081，候选各自完整展开（负值保留）
    for (const index of [0, 1]) {
      await expect(steps.nth(index).locator("[data-candidate]")).toHaveCount(1);
      await expect(steps.nth(index)).toContainText("-5～10");
      await expect(steps.nth(index)).toContainText("条数门槛（配置原值）");
    }
    const text = (await panel(page).textContent()) ?? "";
    expect(text).not.toContain("85");
    expect(text).not.toContain("命中率");
    await expect(page.getByRole("button", { name: /模拟/ })).toHaveCount(0);
  });

  test("强化：每条强化配方一张配方块，标题是目标道具；主件与材料分行，空项写「—」；下面有各级详情与试算入口", async ({ page }) => {
    await mount(page, rules);
    await open(page, BATTLE, "strengthen");
    // 本件的强化配方只有 9001（9005 是升阶，在升阶标签）
    const card = page.locator(".recipe-card");
    await expect(card).toHaveCount(1);
    await expect(card).toHaveAttribute("data-recipe", "9001");
    await expect(card.locator(".recipe-title")).not.toBeEmpty();
    await expect(card.locator("[data-probability]")).toHaveText("60%");
    // 主件一件与材料十个分行，不合并
    await expect(card.locator(".recipe-main .material-row")).toHaveCount(1);
    await expect(card.locator(".recipe-materials .material-row")).toHaveCount(2);
    await expect(card.locator(".recipe-materials")).toContainText("× 10");
    // 角色等级、超越等级：资料未接入前写「—」，不写说明文字
    await expect(card.getByTestId("recipe-character-level")).toHaveText("—");
    await expect(card.getByTestId("recipe-transcend-level")).toHaveText("—");
    // 没有配失败结果的配方不出「失败后」一行
    await expect(card.locator(".recipe-failure")).toHaveCount(0);
    await expect(panel(page)).not.toContainText("资料未接入");
    await expect(page.getByTestId("entry-stages")).toBeVisible();
    await expect(page.getByTestId("entry-sim")).toBeVisible();
    // 各级详情、试算是子页，不再在主页里
    await expect(page.locator(".sim-stage-table")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /模拟/ })).toHaveCount(0);
  });

  test("强化 → 试算：入口写进网址，先替玩家选好强化方案；返回回到主页", async ({ page }) => {
    await mount(page, rules);
    await open(page, BATTLE, "strengthen");
    await page.getByTestId("entry-sim").click();
    await expect(page).toHaveURL(/sub=sim/);
    await expect(page).toHaveURL(/forge-plan=9001/);
    await expect(page.getByTestId("forge-sim-page")).toBeVisible();
    await expect(page.locator('.sim-option[data-recipe="9001"] input[type="radio"]')).toBeChecked();
    await page.getByTestId("sub-back").click();
    await expect(page.locator(".recipe-card")).toHaveCount(1);
    expect(new URL(page.url()).searchParams.get("sub")).toBeNull();
  });

  test("升阶：配方块只列升阶配方，没有各级详情，特效升级只给配置原值", async ({ page }) => {
    await mount(page, rules);
    await open(page, BATTLE, "advance");
    const card = page.locator('.recipe-card[data-recipe="9005"]');
    await expect(card).toHaveAttribute("data-kind", "advance");
    await expect(card.locator("[data-probability]")).toHaveText("100%");
    await expect(card.getByTestId("recipe-transcend-level")).toHaveText("—");
    await expect(page.locator('.recipe-card[data-recipe="9001"]')).toHaveCount(0);
    await expect(card.locator("a").first()).toHaveAttribute("href", /item=/);
    await expect(page.getByTestId("entry-stages")).toHaveCount(0); // 升阶没有各级详情
    await page.getByTestId("entry-sim").click();
    await expect(page).toHaveURL(/forge-plan=9005/);
    await expect(page.locator('.sim-option[data-recipe="9005"] input[type="radio"]')).toBeChecked();
    await page.getByTestId("sub-back").click();
    // 两张来源表分开列出，各自一张表；概率只给配置原值，不合并、不取大、不相加。
    const tables = page.locator(".special-upgrades");
    await expect(tables).toHaveCount(2);
    await expect(tables.nth(0)).toHaveAttribute("data-source-table", "UPGRADE");
    await expect(tables.nth(0).locator(".special-upgrade-probability")).toHaveText("5000");
    await expect(tables.nth(1)).toHaveAttribute("data-source-table", "EFFECTITEMUPGRADE");
    await expect(tables.nth(1).locator(".special-upgrade-probability")).toHaveText("10000");
    await expect(page.locator(".special-upgrades").first()).not.toContainText("50%");
    await expect(page.locator(".special-upgrades").first()).not.toContainText("15000");
  });

  test("获取方式：每类先列 3 条，其余「等 N 条」展开；读法待证标明", async ({ page }) => {
    await mount(page, rules);
    await open(page, BATTLE, "sources");
    await expect(page.locator('[data-how="strengthen"] .source-row')).toHaveCount(1);
    await expect(page.locator('[data-how="openBox"] .source-row')).toHaveCount(3);
    await page.getByRole("button", { name: /开包等 1 条/ }).click();
    await expect(page.locator('[data-how="openBox"] .source-row')).toHaveCount(4);
    await expect(page.locator('[data-how="mallShop"]')).toContainText("读法待证");
    // 顺序：强化 → 开包 → 商城
    const order = await page
      .locator(".source-groups .rule-section h3")
      .allTextContents();
    expect(order).toEqual(["由上一阶强化", "开包", "商城"]);
  });

  test("材料：本件作主件的不算材料，只列作材料的一条", async ({ page }) => {
    await mount(page, rules);
    await open(page, BATTLE, "materials");
    await expect(page.locator('[data-use="upgradeMaterial"] .source-row')).toHaveCount(1);
    await expect(page.locator('[data-use="upgradeMaterial"]')).toContainText("本件 3 个");
  });

  test("分解：品质 1 三个独立槽各自保留原值，切换品质写进 URL，费用未导出不写免费", async ({ page }) => {
    await mount(page, rules);
    await open(page, BATTLE, "breakdown");
    const rows = page.locator(".breakdown-table tbody tr");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0).locator("td").last()).toHaveText("100");
    await expect(rows.nth(2).locator("td").last()).toHaveText("100");
    await expect(panel(page)).not.toContainText("必得");
    await expect(panel(page)).toContainText("未导出");
    await page.getByRole("tab", { name: "品质 2" }).click();
    expect(new URL(page.url()).searchParams.get("breakdown-quality")).toBe("2");
    await expect(page.locator(".breakdown-table tbody tr")).toHaveCount(1);
    // 概率原值 0 保留为 0，不隐藏该槽
    await expect(page.locator(".breakdown-table tbody td").last()).toHaveText("0");
    await page.reload();
    await expect(page.getByRole("tab", { name: "品质 2" })).toHaveAttribute("aria-selected", "true");
  });

  test("宝石：装备位置高亮本孔与关联孔位，不写开启顺序，同孔位其他宝石可跳转", async ({ page }) => {
    await mount(page, rules);
    await open(page, GEM);
    expect(await tabNames(page)).toEqual(["展示", "普通候选词条", "装备位置"]);
    await page.getByRole("tab", { name: "装备位置" }).click();
    await expect(page.locator(".gem-window li")).toHaveCount(13);
    await expect(page.locator('.gem-window li[data-own="true"]')).toHaveAttribute("data-slot", "3");
    const linked = await page
      .locator('.gem-window li[data-linked="true"]')
      .evaluateAll((cells) => cells.map((cell) => (cell as HTMLElement).dataset.slot));
    expect(linked).toEqual(["4", "5"]);
    await expect(panel(page)).toContainText("开启顺序资料未证");
    await expect(page.locator(".gem-members a").nth(1)).toHaveAttribute("href", /item=40101901/);
  });

  test("无记录与未接入分开：缺套装规则时该部分写无记录，成员照常显示", async ({ page }) => {
    const partial = buildEquipPackage(databaseSha256, {}, ["equipmentSetRules"]);
    await mount(page, partial);
    await open(page, BATTLE, "set");
    await expect(panel(page)).toContainText("没有记录；这不表示游戏里没有");
    await expect(page.locator(".set-members li")).toHaveCount(3);
  });
});
