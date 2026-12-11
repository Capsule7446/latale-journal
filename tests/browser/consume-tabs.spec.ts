import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import { RULES_PREFIX } from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { mountFixture } from "./data-fixture";
import { buildEquipPackage } from "./equip-rows";
import { CONSUME, LOCATOR, MATERIAL, SEED, VOUCHER, consumeRows } from "./consume-rows";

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

test.describe("消耗品栏与其他栏标签（结构测试行，见 consume-rows.ts）", () => {
  let rules: RulesPackage;
  test.beforeAll(() => {
    rules = buildEquipPackage(databaseSha256, consumeRows);
  });

  test("消耗 2/1：五个标签；使用效果四槽 100／50／33／25%，取消槽不列，没有查询 API 请求", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const transport = await mount(page, rules);
    await open(page, CONSUME);
    await expect(page.getByRole("tab", { name: "分解" })).toBeVisible();
    expect((await tabNames(page)).map((name) => name!.replace("（未接入）", ""))).toEqual([
      "展示",
      "使用效果",
      "用途",
      "分解",
    ]);

    await open(page, CONSUME, "effects");
    await expect(panel(page)).toHaveAttribute("data-tab", "effects");
    await expect(page.locator(".fact-list")).toContainText("30 秒");
    await expect(page.locator(".fact-list")).toContainText("24 小时");
    const rate = (effect: number) => page.locator(`tr[data-effect="${effect}"]`);
    await expect(rate(7001)).toContainText("100%");
    await expect(rate(7002)).toContainText("50%");
    await expect(rate(7003)).toContainText("33%");
    await expect(rate(7004)).toContainText("25%");
    // 概率只写百分比，不露出配置率原值；持续原值 1 写 —
    await expect(rate(7002)).not.toContainText("配置率原值");
    await expect(rate(7003).locator("td").first()).toHaveText("—");
    // 说明另写持续且与配置不一致：并列标出
    await expect(rate(7001).locator('[data-duration-conflict="true"]')).toContainText("说明另写 5 分");
    // 有 Buff 的槽只留编号，不造名称
    await expect(rate(7001).locator("[data-buff]")).toContainText("Buff #31");
    // 取消槽（类型 54）不列，表下也不写说明句
    await expect(rate(7005)).toHaveCount(0);
    await expect(panel(page)).not.toContainText("用于取消");
    expect(transport.apiCalls).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("称号书：配置成功率 100% 与说明里的 20% 并列", async ({ page }) => {
    await mount(page, rules);
    await open(page, CONSUME, "effects");
    const grant = page.locator('[data-testid="title-book"] tr[data-grant="1"]');
    await expect(grant).toHaveAttribute("data-comparison", "conflict");
    await expect(grant).toContainText("<称号占位>");
    await expect(grant.locator("td").nth(0)).toContainText("100%");
    await expect(grant.locator("td").nth(1)).toContainText("20%");
    await expect(grant).toContainText("书面与配置不一致");
  });

  test("用途：四组按固定顺序；任务无记录、超能探索读法待证、成品与所需数量照资料", async ({ page }) => {
    await mount(page, rules);
    await open(page, CONSUME, "uses");
    await expect(page.getByTestId("use-groups")).toBeVisible();
    const groups = await page
      .locator("#detail-panel .rule-section h3")
      .evaluateAll((titles) => titles.map((title) => title.textContent));
    expect(groups).toEqual(["任务提交", "兑换消耗", "制作与升级材料", "超能探索消耗"]);
    await expect(page.locator('[data-use-group="quest"]')).toContainText("无记录（quests #501）");
    const exchange = page.locator('[data-use-group="exchange"] .use-row');
    await expect(exchange).toContainText("兑换商品 #601");
    await expect(exchange).toContainText("所需 × 3");
    await expect(exchange.locator(".use-product a")).toHaveAttribute("href", /item=8000003/);
    const crafting = page.locator('[data-use-group="material"] .use-row');
    await expect(crafting).toContainText("<配方占位>");
    await expect(crafting).toContainText("所需 × 5");
    const indun = page.locator('[data-use-group="indun"] .use-row');
    await expect(indun).toContainText("难度 3");
    await expect(indun).toContainText("读法待证");
  });

  test("美容券 2/3：只有展示和获取方式；美容店两行，两张永久券都保留并标未证", async ({ page }) => {
    await mount(page, rules);
    await open(page, VOUCHER);
    expect(await tabNames(page)).toEqual(["展示", "获取方式"]);
    await open(page, VOUCHER, "sources");
    await expect(page.getByTestId("beauty-sources")).toBeVisible();
    const temporary = page.locator('tr[data-activation="temporary"]');
    const permanent = page.locator('tr[data-activation="permanent"]');
    await expect(temporary.locator("th")).toHaveText("暂时激活");
    await expect(temporary).toContainText("银色燕尾头_橙红色");
    await expect(temporary).toContainText("× 1");
    await expect(temporary).not.toContainText("读法待证");
    await expect(permanent.locator("th")).toHaveText("永久激活");
    await expect(permanent.locator("li")).toHaveCount(2);
    await expect(permanent).toContainText("铁心");
    await expect(permanent).toContainText("× 2");
    await expect(permanent).toContainText("未证");
  });

  test("其他栏 3/1：镶嵌（作材料时）规则合并一行，二选一，适用装备取规则表类型码", async ({ page }) => {
    await mount(page, rules);
    await open(page, MATERIAL);
    expect((await tabNames(page)).map((name) => name!.replace("（未接入）", ""))).toEqual([
      "展示",
      "镶嵌（作材料时）",
      "用途",
    ]);
    await open(page, MATERIAL, "enchant-material");
    await expect(page.getByTestId("enchant-material")).toBeVisible();
    const rows = page.locator(".enchant-material-table tbody tr");
    await expect(rows).toHaveCount(1);
    await expect(rows).toHaveAttribute("data-operations", "7820,7821");
    await expect(rows.locator("th")).toHaveText("追加");
    await expect(rows.locator('[data-either-of="true"]')).toContainText("× 1");
    await expect(rows.locator('[data-either-of="true"]')).toContainText("或");
    await expect(rows.locator('[data-either-of="true"]')).toContainText("× 2");
    await expect(rows).toContainText("二选一");
    await expect(rows).toContainText("无前置");
    await expect(rows).toContainText("3～6");
    await expect(rows).toContainText("2,500");
    await expect(rows).toContainText("95%");
    await expect(rows.locator("[data-option-types]")).toHaveAttribute("data-option-types", "4,11");
    await expect(rows).toContainText("装备类型码 4、11");
    // 铁心的说明没有「可使用的种类」一行：照实说明，不编造
    await expect(panel(page)).toContainText("没有「可使用的种类／可附加种类」一行");
  });

  test("其他栏用途：只列制造材料，镶嵌与任务提交不在这里；称号书在展示面板下方，目标缺失不造链接", async ({ page }) => {
    await mount(page, rules);
    await open(page, MATERIAL, "uses");
    await expect(page.getByTestId("use-groups")).toBeVisible();
    const groups = await page
      .locator("#detail-panel .rule-section h3")
      .evaluateAll((titles) => titles.map((title) => title.textContent));
    expect(groups).toEqual(["制造材料"]);
    await expect(page.locator('[data-use-group="material"] .use-row')).toHaveCount(1);
    await expect(page.locator("[data-use=enchantMaterial]")).toHaveCount(0);
    await expect(page.locator("[data-use=questSubmit]")).toHaveCount(0);

    await open(page, MATERIAL);
    const book = page.locator('.show-below [data-testid="title-book"]');
    await expect(book).toContainText("称号 #1012（目标缺失）");
    await expect(book).toContainText("0.1%");
    await expect(book).toContainText("说明未写");
    await expect(book.locator("a")).toHaveCount(0);
  });

  test("种子 100/0：展示与关卡；关卡编号原值，上限缺失写未收录", async ({ page }) => {
    await mount(page, rules);
    await open(page, SEED);
    expect(await tabNames(page)).toEqual(["展示", "关卡"]);
    await open(page, SEED, "stages");
    await expect(panel(page)).toContainText("出现在 2 个小关，属于 2 个大关");
    await expect(page.locator('tr[data-level="12"]')).toContainText("#3、#4");
    await expect(page.locator('tr[data-level="12"] td').nth(1)).toHaveText("20");
    await expect(page.locator('tr[data-level="13"] td').nth(1)).toHaveText("未收录");
  });

  test("没有记录的标签不出现，旧链接回到展示；没有查询 API 请求", async ({ page }) => {
    const transport = await mount(page, rules);
    await open(page, LOCATOR, "effects");
    expect(await tabNames(page)).toEqual(["展示"]);
    await expect(page.locator('[role="tab"][aria-selected="true"]')).toHaveText("展示");
    expect(transport.apiCalls).toEqual([]);
  });

  test("集合尚未导出：关卡写「未接入」且不可点；与无记录、读取失败分开", async ({ page }) => {
    const notExported = buildEquipPackage(databaseSha256, consumeRows, ["seedStages"]);
    await mount(page, notExported);
    await open(page, SEED);
    expect(await tabNames(page)).toEqual(["展示", "关卡"]);
    await expect(page.getByRole("tab", { name: "关卡" })).toBeDisabled();
    // 分享链接保留该标签并说明原因
    await open(page, SEED, "stages");
    await expect(page.locator('[role="tab"][aria-selected="true"]')).toHaveText("关卡");
    await expect(panel(page).locator("[data-rule-status=\"unconnected\"]")).toHaveText("—");
    await expect(panel(page)).not.toContainText("资料未接入");
    await expect(panel(page)).not.toContainText("无记录");
  });

  test("读取失败：关卡标签仍显示，面板给重试，不装成无记录", async ({ page }) => {
    await mount(page, rules);
    // Shards live under versions/<dataVersion>/<collection>/<page>.json; the later route wins.
    await page.route(`**${RULES_PREFIX}**/seedStages/*.json`, (route) =>
      route.fulfill({ status: 500, body: "Server error" }),
    );
    await open(page, SEED);
    expect(await tabNames(page)).toEqual(["展示", "关卡"]);
    await page.getByRole("tab", { name: "关卡" }).click();
    await expect(panel(page).getByText("资料读取失败")).toBeVisible();
    await expect(panel(page).getByRole("button", { name: "重试" })).toBeVisible();
    await expect(panel(page)).not.toContainText("无记录");
  });
});
