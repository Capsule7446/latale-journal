import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { BATTLE, buildEquipPackage, equipRows } from "./equip-rows";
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
    // B-R4-5：「基础封印次数 2」14/400、行高 1.6、灰 #525760（原型 nDoFi／UffYY）
    for (const part of [page.locator(".enchant-counts dt"), page.getByTestId("base-seal-count")]) {
      await expect(part).toHaveCSS("font-size", "14px");
      await expect(part).toHaveCSS("font-weight", "400");
      await expect(part).toHaveCSS("line-height", "22.4px");
      await expect(part).toHaveCSS("color", "rgb(82, 87, 96)");
    }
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

  test("试算页：标题「词条 · 试算」、右上角非洗练|洗练、四个编号卡片；补石置灰写 —；没有说明句与证据等级", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, SIM);
    const sim = page.getByTestId("enchant-sim-page");
    await expect(sim.getByRole("heading", { name: "<镶嵌词条占位> · 试算" })).toBeVisible();
    const mode = page.getByTestId("sim-mode");
    await expect(mode.getByRole("radio", { name: "非洗练" })).toBeChecked();
    await expect(mode.getByRole("radio", { name: "洗练", exact: true })).toBeDisabled();
    for (const [id, title] of [
      ["enchant-levels", "词条与等级"],
      ["enchant-rate", "成功率"],
      ["enchant-failure", "失败后果与 RP"],
      ["sim-rounds", "计算次数"],
    ] as const) {
      await expect(page.getByTestId(id)).toContainText(title);
    }
    // 默认：起点 Lv.0、目标最高级、耐久度 250、人品爆发 20%、失败后果为道具损坏、计算次数 100
    await expect(page.getByTestId("enchant-start")).toHaveValue("0");
    await expect(page.getByTestId("enchant-target")).toHaveValue("2");
    await expect(page.getByTestId("enchant-durability")).toHaveValue("250");
    await expect(page.getByTestId("enchant-burst")).toHaveValue("20");
    await expect(page.getByRole("radio", { name: /道具损坏/ })).toBeChecked();
    await expect(page.getByTestId("sim-rounds").getByRole("radio", { name: "100 次" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("switch", { name: "用镶嵌晶石补到 100%" })).toBeDisabled();
    for (const word of ["未证", "黑月", "不是服内概率", "资料未接入", "按配置率", "方案一", "方案二", "人民币兑", "清空本机设置", "历史"]) {
      await expect(sim).not.toContainText(word);
    }
    // 外交只显示玛丽
    await expect(page.getByTestId("bonus-diplomacy")).toContainText("Lv2");
    await expect(sim).toContainText("外交 · 玛丽");
    await expect(sim).not.toContainText("巴尔特");
    // 没算之前没有结果区
    await expect(page.getByTestId("enchant-sim-result")).toHaveCount(0);
  });

  test("试算：逐级规则、耐久度决定成功率、无视耐久度取上限；二选一的材料只取一个槽；日志与总值", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const transport = await mountForge(page, rules);
    await open(page, SIM);
    await page.getByTestId("sim-rounds").getByRole("radio", { name: "10 次" }).click();
    await page.getByRole("button", { name: "开始计算" }).click();
    const result = page.getByTestId("enchant-sim-result");
    await expect(page.getByTestId("sim-kpis")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("sim-caption")).toContainText("非洗练 · 普通 · <镶嵌词条占位> · Lv.0 → Lv.2 · 10 轮");
    // Lv.0→1 配置区间 5～95%（耐久度 250 时取上限）；Lv.1→2 固定 95%
    await result.getByTestId("sim-rules").locator("summary").click();
    await expect(result.locator('tr[data-stage="1"]')).toContainText("5～95%");
    await expect(result.locator('tr[data-stage="2"]')).toContainText("95%");
    await expect(result.locator('tr[data-stage="2"]')).toContainText("2,500");
    // 二选一的槽只取一个（界面不再让人选方案）
    await expect(result.locator('tr[data-stage="2"] .material-row')).toHaveCount(1);
    await expect(page.getByTestId("sim-averages")).toContainText("95%");
    // 耐久度压到 50：第 1 级成功率 50%，每级成功率写区间
    await page.getByTestId("enchant-durability").fill("50");
    expect(params(page).get("enchant-dur")).toBe("50");
    await expect(page.getByTestId("enchant-sim-result")).toHaveCount(0); // 设置变了，旧结果不留
    await page.getByRole("button", { name: "开始计算" }).click();
    await expect(page.getByTestId("sim-averages")).toContainText("50～95%", { timeout: 20_000 });
    // 无视耐久度：回到上限
    await page.locator("label.sx-toggle", { hasText: "无视耐久度" }).click();
    expect(params(page).get("enchant-ign")).toBe("1");
    await page.getByRole("button", { name: "开始计算" }).click();
    await expect(page.getByTestId("sim-averages")).toContainText("95%", { timeout: 20_000 });
    await expect(page.getByTestId("sim-averages")).not.toContainText("50～95%");
    // 结果各行：总值未定价写 —；日志默认收起，展开有 Lv.0 → Lv.1 一行
    const table = page.getByTestId("sim-material-table");
    await expect(table.locator('[data-row="ely"]')).toBeVisible();
    await expect(table.locator('[data-row="total"]')).toContainText("—");
    const log = page.getByTestId("sim-log");
    await expect(log).not.toHaveAttribute("open", "");
    await log.locator("summary").click();
    await expect(log.locator("li").first()).toContainText("Lv.0 → Lv.1");
    expect(errors).toEqual([]);
    expect(transport.apiCalls).toEqual([]);
  });

  test("试算：三种失败后果；成功率 100% 时每轮一次直达；其他加成计入", async ({ page }) => {
    await mountForge(page, rules);
    await open(page, `${SIM}&enchant-start=1&enchant-sval=10`);
    const failure = page.getByTestId("enchant-failure");
    await expect(failure.getByRole("radio")).toHaveCount(3);
    await expect(failure.getByRole("radio", { name: "道具损坏，从 Lv1 重来" })).toBeChecked();
    await failure.getByRole("radio", { name: "只扣材料与 Ely" }).check();
    expect(params(page).get("enchant-fail")).toBe("stay");
    await failure.getByRole("radio", { name: "降 1 级" }).check();
    expect(params(page).get("enchant-fail")).toBe("down");
    await failure.getByRole("radio", { name: /道具损坏/ }).check();
    expect(params(page).get("enchant-fail")).toBeNull();

    // 95% + 其他 5% = 100%：每轮一次必成功
    await page.getByLabel("其他（%）").fill("5");
    await expect(page.getByTestId("bonus-total")).toContainText("+5%");
    await page.getByTestId("enchant-burst").fill("0");
    await page.getByTestId("sim-rounds").getByRole("radio", { name: "10 次" }).click();
    await page.getByRole("button", { name: "开始计算" }).click();
    await expect(page.getByTestId("sim-direct")).toContainText("100%", { timeout: 20_000 });
    await expect(page.getByTestId("sim-averages")).toContainText("1 次");
    await expect(page.getByTestId("sim-averages")).toContainText("0 次");
  });

  test("试算：材料表当场填单价（不存）算总值；手机宽度不横向溢出；刷新后单价清空、选择还在", async ({ page }) => {
    await mountForge(page, rules);
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, `${SIM}&enchant-start=1&enchant-sval=10`);
    await page.getByLabel("其他（%）").fill("5");
    await page.getByTestId("enchant-burst").fill("0");
    await page.getByTestId("sim-rounds").getByRole("radio", { name: "10 次" }).click();
    await page.getByRole("button", { name: "开始计算" }).click();
    const table = page.getByTestId("sim-material-table");
    await expect(table).toBeVisible({ timeout: 20_000 });
    await page.locator('[data-testid="sim-material-table"] input[data-material="180190113"]').fill("100");
    // 100% 成功：每轮 1 个材料 × 100 + 2,500 Ely = 2,600
    await expect(table.locator('[data-row="total"]')).toContainText("2,600");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await page.reload();
    await expect(page.getByTestId("enchant-levels")).toBeVisible();
    expect(params(page).get("enchant-start")).toBe("1");
    await page.getByRole("button", { name: "开始计算" }).click();
    await expect(page.locator('[data-testid="sim-material-table"] input[data-material="180190113"]')).toHaveValue("", {
      timeout: 20_000,
    });
  });

  test("没有超级规则的装备：没有「普通｜超级」分段", async ({ page }) => {
    await mountForge(page, rules);
    await open(page);
    await expect(page.getByTestId("enchant-rows")).toBeVisible();
    await expect(page.getByTestId("enchant-kind")).toHaveCount(0);
    await expect(page.getByTestId("enchant-super")).toHaveCount(0);
  });

  test.describe("超级（_EnchantType=2）：右上角分段，只列原值，不进试算", () => {
    const withSuper = (sha: string) =>
      buildEquipPackage(sha, {
        enchantOperations: [
          ...equipRows.enchantOperations!,
          {
            id: 9100,
            label: "1. <超级规则占位> 增加",
            type: 2,
            action: "unverified",
            prerequisite: { optionType: 11, optionClass: 1, group: 0, level: 0, groupCheck: 0 },
            changeGroupCode: 0,
            materials: [],
            ely: 0,
            probabilityRange: { min: 10, max: 60 },
            failureCode: 0,
            failureText: null,
            resultOptionId: 5900,
            resultState: "resolved",
            probability: { basis: "unverified", modifierRaw: 0, shape: "fixed" },
            durabilityCost: { status: "unknown", value: null },
          },
          {
            // 别的装备类型的超级规则：本件不列。
            id: 9101,
            label: "<别型超级规则>",
            type: 2,
            action: "unverified",
            prerequisite: { optionType: 12, optionClass: 1, group: 0, level: 0, groupCheck: 0 },
            changeGroupCode: 0,
            materials: [],
            ely: 0,
            probabilityRange: { min: 1, max: 2 },
            failureCode: 0,
            failureText: null,
            resultOptionId: 5900,
            resultState: "resolved",
            probability: { basis: "unverified", modifierRaw: 0, shape: "fixed" },
            durabilityCost: { status: "unknown", value: null },
          },
        ],
        enchantOptions: [
          ...equipRows.enchantOptions!,
          {
            id: 5900,
            nameTemplate: "<超级词条占位> +%d",
            rangeTemplate: "%d～%d",
            group: 200,
            level: 3,
            initialRange: { min: 2, max: 4 },
            operationRange: { min: 5, max: 9 },
            enchantLimit: 10,
          },
        ],
      });

    test("切到「超级」只列规则原值；切回「普通」恢复；没有试算入口，也没有解释文字", async ({ page }) => {
      const transport = await mountForge(page, withSuper(databaseSha256));
      await open(page);
      const kind = page.getByTestId("enchant-kind");
      await expect(kind.getByRole("radio")).toHaveText(["普通", "超级"]);
      await expect(kind.getByRole("radio", { name: "普通" })).toBeChecked();
      await expect(page.getByTestId("enchant-rows")).toBeVisible();
      await expect(page.getByTestId("base-seal-count")).toHaveText("2");

      await kind.getByRole("radio", { name: "超级" }).click();
      await expect(kind.getByRole("radio", { name: "超级" })).toBeChecked();
      await expect(page.getByTestId("enchant-rows")).toHaveCount(0);
      const list = page.getByTestId("enchant-super");
      await expect(list.locator("li")).toHaveCount(1); // 别的装备类型的规则不列
      const row = list.locator('li[data-operation="9100"]');
      await expect(row.locator(".enchant-name")).toHaveText("<超级规则占位> 增加"); // B-R4-1：不带「1.」序号
      await expect(row.locator('[data-cell="level"]')).toHaveText("Lv.3");
      await expect(row.locator('[data-cell="initial"]')).toHaveText("2～4");
      await expect(row.locator('[data-cell="operation"]')).toHaveText("5～9");
      await expect(row.locator('[data-cell="rate"]')).toHaveText("10～60%");
      await expect(list.getByRole("link")).toHaveCount(0); // 不进试算
      await expect(panel(page)).not.toContainText("试算");
      await expect(page.getByTestId("base-seal-count")).toHaveText("2");
      // 不给「超级」写含义：没有说明句、没有证据等级
      for (const word of ["未证", "待证", "含义", "推测", "疑似"]) await expect(panel(page)).not.toContainText(word);

      await kind.getByRole("radio", { name: "普通" }).click();
      await expect(page.getByTestId("enchant-rows").locator("li")).toHaveCount(1);
      await expect(page.getByTestId("enchant-super")).toHaveCount(0);
      expect(transport.apiCalls).toEqual([]);
    });

    test("手机 390：分段与超级列表不横向溢出", async ({ page }) => {
      await mountForge(page, withSuper(databaseSha256));
      await page.setViewportSize({ width: 390, height: 844 });
      await open(page);
      // B-R4-5：手机同样 14（原型 UffYY）
      await expect(page.locator(".enchant-counts dt")).toHaveCSS("font-size", "14px");
      await page.getByTestId("enchant-kind").getByRole("radio", { name: "超级" }).click();
      await expect(page.getByTestId("enchant-super")).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    });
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
    await expect(page.getByTestId("enchant-sim-page")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /开始计算/ })).toHaveCount(0);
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
      await page.getByTestId("sim-rounds").getByRole("radio", { name: "10 次" }).click();
      await page.getByRole("button", { name: "开始计算" }).click();
      await expect(page.getByTestId("sim-kpis")).toBeVisible({ timeout: 20_000 });
      await page.getByTestId("sim-log").locator("summary").click();
      await page.screenshot({ path: `${dir}/${label}-2-enchant-sim.png`, fullPage: true });
    });
  }
});
