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
    // 套名 → 件数｜效果 → 成员（2026-12-11 用户裁定，原型 Wk578）
    const [nameY, membersY, tableY] = await Promise.all([
      page.getByTestId("set-name").boundingBox(),
      page.locator(".set-members").boundingBox(),
      page.locator(".set-table").boundingBox(),
    ]);
    expect(nameY!.y).toBeLessThan(tableY!.y);
    expect(tableY!.y).toBeLessThan(membersY!.y);
    await expect(panel(page)).not.toContainText("不相加");
    await expect(panel(page)).not.toContainText("个位置");
    const pieces = await page
      .locator(".set-table tbody tr")
      .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.pieces));
    expect(pieces).toEqual(["2", "3", "4", "5", "full"]);
    // ‰ 照写；类型 2 取效果原名
    await expect(page.locator('tr[data-pieces="4"]')).toContainText("+40‰");
    await expect(page.locator('tr[data-pieces="5"]')).toContainText("<套装效果占位>");
    await expect(page.locator('tr[data-pieces="full"]')).toContainText("全套装属性 · ");
    // 成员：蓝字链接无下划线（两列网格）
    await expect(page.locator(".set-members a").first()).toHaveCSS("text-decoration-line", "none");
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
    // 每个词条一组：词条名跨档，不带 %+d 之类的模板占位符；档与初始范围来自镶嵌词条定义
    await expect(page.locator(".affix-lines .affix-name")).toHaveText(["<词条占位>", "<词条乙>"]);
    for (const head of ["词条", "档", "初始范围（最小 ~ 最大）", "85% 参考", "档内占比", "刷出"])
      await expect(page.getByRole("columnheader", { name: head, exact: true })).toBeVisible();
    const first = page.locator('.affix-lines tbody[data-slot="1"] tr');
    await expect(first).toHaveCount(2);
    await expect(first.nth(0).locator(".affix-tier")).toHaveText("Lv1");
    await expect(first.nth(0).locator(".affix-range")).toHaveText("1 ~ 2");
    await expect(first.nth(1).locator(".affix-tier")).toHaveText("Lv2");
    // 逐档三值（J#128）：85% 参考取整数、占比两位小数；刷出读法未证，契约为 null，写「—」
    await expect(first.nth(0).locator(".affix-ref")).toHaveText("2");
    await expect(first.nth(0).locator(".affix-share")).toHaveText("36.90%");
    await expect(first.nth(0).locator(".affix-spawn")).toHaveText("—");
    // 没有值的写「—」，不写说明，也不写 0
    await expect(first.nth(1).locator(".affix-ref")).toHaveText("—");
    await expect(first.nth(1).locator(".affix-share")).toHaveText("33.21%");
    await expect(first.nth(1).locator(".affix-spawn")).toHaveText("—");
    // B-R4-4 桌面（原型 BQyZM）：表头 13/600 灰；数值 15；85% 参考、刷出灰（cZrkS、zxSvq），词条、范围、占比 #191c21（r7Jcn、jNyt7、jGPLf）
    const head = page.getByRole("columnheader", { name: "85% 参考", exact: true });
    await expect(head).toHaveCSS("font-size", "13px");
    await expect(head).toHaveCSS("font-weight", "600");
    await expect(head).toHaveCSS("color", "rgb(82, 87, 96)");
    for (const cell of ["affix-range", "affix-ref", "affix-share", "affix-spawn"])
      await expect(first.nth(0).locator(`.${cell}`)).toHaveCSS("font-size", "15px");
    await expect(first.nth(0).locator(".affix-name")).toHaveCSS("font-size", "15px");
    for (const cell of ["affix-ref", "affix-spawn"])
      await expect(first.nth(0).locator(`.${cell}`)).toHaveCSS("color", "rgb(82, 87, 96)");
    for (const cell of ["affix-name", "affix-range", "affix-share"])
      await expect(first.nth(0).locator(`.${cell}`)).toHaveCSS("color", "rgb(25, 28, 33)");
    // 单元格内边距 [8,10]，最后一列「刷出」[8,16,8,10]；表头行 37.94（原型 JVTCD／vvoHS、wmo1Y／WX3Bo）
    await expect(head).toHaveCSS("padding", "8px 10px");
    await expect(page.getByRole("columnheader", { name: "刷出", exact: true })).toHaveCSS("padding", "8px 16px 8px 10px");
    for (const cell of ["affix-name", "affix-tier", "affix-range", "affix-ref", "affix-share"])
      await expect(first.nth(0).locator(`.${cell}`)).toHaveCSS("padding", "8px 10px");
    await expect(first.nth(0).locator(".affix-spawn")).toHaveCSS("padding", "8px 16px 8px 10px");
    const headRow = await page.locator(".affix-lines thead tr").first().boundingBox();
    expect(Math.abs(headRow!.height - 37.94)).toBeLessThan(0.5);
    // 档读不到：档写「—」，范围用词条自己的（％ 写成 %）
    const second = page.locator('.affix-lines tbody[data-slot="2"] tr');
    await expect(second.locator(".affix-tier")).toHaveText("—");
    await expect(second.locator(".affix-range")).toHaveText("100% ~ 400%");
    await expect(panel(page)).not.toContainText("%+d");
    // 候选池折叠；展开才读取词条
    await page.locator(".pool summary").click();
    await expect(page.locator(".pool-options")).toContainText("<奈落词条甲>");
    await expect(page.locator(".pool-options")).toContainText("6 ~ 9");

    await open(page, GEM, "candidates");
    await expect(page.getByRole("columnheader", { name: "锤子打出" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "重洗卷轴洗练范围" })).toBeVisible();
    const cells = page.locator(".affix-lines tbody td");
    await expect(cells.nth(1)).toHaveText("183 ~ 1,222");
    await expect(cells.nth(2)).toHaveText("300 ~ 2,000");
    await expect(cells.nth(3)).toContainText("1,745");
    await expect(cells.nth(3)).toHaveAttribute("data-reference85", "1745");
    // 界面是模板：不写「不是几率」之类的说明句
    await expect(panel(page)).not.toContainText("不是几率");
  });

  test("普通候选词条手机卡片：「占比 36.90%」13 #191c21，下一行「85% 参考 · 刷出」12 灰（B-R4-4，原型 RVdl7／IxnKR）", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mount(page, rules);
    await open(page, BATTLE, "candidates");
    const tier = page.locator('.affix-lines tbody[data-slot="1"] tr').first();
    const share = tier.locator(".affix-share");
    await expect(share).toHaveText("36.90%"); // 「占比 」是 ::before
    await expect(share).toHaveCSS("font-size", "13px");
    await expect(share).toHaveCSS("color", "rgb(25, 28, 33)");
    expect(await share.evaluate((el) => getComputedStyle(el, "::before").color)).toBe("rgb(25, 28, 33)");
    await expect(tier.locator(".affix-range")).toHaveCSS("color", "rgb(25, 28, 33)"); // rq71i「2 ~ 3」
    for (const cell of ["affix-ref", "affix-spawn"]) {
      await expect(tier.locator(`.${cell}`)).toHaveCSS("font-size", "12px");
      await expect(tier.locator(`.${cell}`)).toHaveCSS("color", "rgb(82, 87, 96)");
    }
    // 卡片 yGfVV：内边距 [12,14]、圆角 14；「力量」在 y=12（v7wUj4），档位行在 y=44，范围 x=47（rq71i），「85% 参考」行 x=39.2（N1L8pT）
    const card = page.locator('.affix-lines tbody[data-slot="1"]');
    await expect(card).toHaveCSS("padding", "12px 14px");
    await expect(card).toHaveCSS("border-radius", "14px");
    const [cardBox, nameBox, rangeBox, refBox] = await Promise.all([
      card.boundingBox(),
      card.locator(".affix-name").boundingBox(),
      tier.locator(".affix-range").boundingBox(),
      tier.locator(".affix-ref").boundingBox(),
    ]);
    expect(Math.abs(nameBox!.y - cardBox!.y - 12)).toBeLessThan(0.5);
    expect(Math.abs(rangeBox!.y - cardBox!.y - 44)).toBeLessThan(1);
    expect(Math.abs(rangeBox!.x - cardBox!.x - 14 - 47)).toBeLessThan(1);
    expect(Math.abs(refBox!.x - cardBox!.x - 14 - 39.2)).toBeLessThan(0.5);
  });

  test("使用效果：时间读法、授予技能、效果概率写百分比、说明持续冲突并列、取消槽不列", async ({ page }) => {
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
    await expect(effect).not.toContainText("配置率原值");
    await expect(page.locator(".use-effects thead")).toContainText("概率");
    await expect(effect.locator('[data-duration-conflict="true"]')).toContainText("说明另写 30 秒");
    // 类型 54 的取消槽不列，表下不写说明句
    await expect(page.locator('tr[data-effect="2"]')).toHaveCount(0);
    await expect(panel(page)).not.toContainText("用于取消");
    // 没有使用后锁住的组：同组道具整块不画；表里没有说明句
    await expect(page.getByTestId("cooldown-group")).toHaveCount(0);
    await expect(panel(page)).not.toContainText("概率是效果槽");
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
    // 入口在标题行里（描边胶囊、带箭头），标题 20px，配方块无边框
    await expect(card.locator(".recipe-card-head").getByTestId("entry-stages")).toContainText("各级详情");
    await expect(card.locator(".recipe-card-head").getByTestId("entry-sim").locator("svg")).toHaveCount(1);
    expect(await card.locator(".recipe-title").evaluate((node) => getComputedStyle(node).fontSize)).toBe("20px");
    expect(await card.locator(".recipe-block").evaluate((node) => getComputedStyle(node).borderTopWidth)).toBe("0px");
    // 材料链接：蓝字 600，无下划线，没有「›」
    const link = card.locator(".recipe-materials a[data-item-ref]").first();
    const style = await link.evaluate((node) => {
      const css = getComputedStyle(node);
      return { weight: css.fontWeight, line: css.textDecorationLine, icons: node.querySelectorAll("svg").length };
    });
    expect(style).toEqual({ weight: "600", line: "none", icons: 0 });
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
    await expect(page.getByTestId("forge-plan-1")).toHaveValue("9001");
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
    await expect(card.locator(".recipe-block a").first()).toHaveAttribute("href", /item=/);
    // 标题「主件 → 成品」＋灰色「升阶」标记，「试算 →」在标题行里
    await expect(card.locator(".recipe-title")).toContainText("→");
    await expect(card.locator(".recipe-title .recipe-kind-mark")).toHaveText("升阶");
    await expect(card.locator(".recipe-card-head").getByTestId("entry-sim")).toBeVisible();
    await expect(page.getByTestId("entry-stages")).toHaveCount(0); // 升阶没有各级详情
    await page.getByTestId("entry-sim").click();
    await expect(page).toHaveURL(/forge-plan=9005/);
    await expect(page.getByTestId("forge-plan-1")).toHaveValue("9005");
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

  test("获取方式：组头是折叠按钮（标题｜N 项｜箭头），键盘可折叠展开；每类先列 3 条；行有图标；没有说明句和证据标签", async ({ page }) => {
    await mount(page, rules);
    await open(page, BATTLE, "sources");
    await expect(page.locator('[data-how="strengthen"] .source-row')).toHaveCount(1);
    await expect(page.locator('[data-how="strengthen"] .recipe-block')).toHaveCount(1);
    await expect(page.locator('[data-how="openBox"] .source-row')).toHaveCount(3);
    await page.getByRole("button", { name: /开包等 1 条/ }).click();
    await expect(page.locator('[data-how="openBox"] .source-row')).toHaveCount(4);
    // 顺序：强化 → 开包 → 商城；组头写「N 项」
    expect(await page.locator(".source-group-title").allTextContents()).toEqual(["由上一阶强化", "开包", "商城", "活动 NPC 兑换"]);
    expect(await page.locator(".source-group-count").allTextContents()).toEqual(["1 项", "4 项", "1 项", "1 项"]);
    // 活动 NPC 兑换默认收起，其余组展开（B49）
    await expect(page.locator('[data-group="eventExchange"] .source-group-trigger')).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator('[data-group="openBox"] .source-group-trigger')).toHaveAttribute("aria-expanded", "true");
    // 开包行：「开启」后接带图标的礼包链接
    const open0 = page.locator('[data-how="openBox"] .source-row').first();
    await expect(open0).toContainText("开启");
    await expect(open0.locator(".material-row .material-icon")).toHaveCount(1);
    // 「[图标] 开启 礼包名」：图标在「开启」前
    const order = await open0.locator(".material-row").evaluate((row) =>
      [...row.children].map((node) => (node.classList.contains("material-icon") || node.querySelector(".material-icon") ? "icon" : node.classList.contains("material-verb") ? "verb" : "name")),
    );
    expect(order.slice(0, 2)).toEqual(["icon", "verb"]);
    // 组头的「N 项」紧跟标题，不在最右
    const title = await page.locator(".source-group-title").first().boundingBox();
    const count = await page.locator(".source-group-count").first().boundingBox();
    expect(count!.x - (title!.x + title!.width)).toBeLessThan(24);
    await expect(open0.locator("a[data-item-ref]")).toHaveCount(1);
    // 组头 44 高；Enter 折叠、空格展开
    const trigger = page.locator('[data-group="openBox"] .source-group-trigger');
    expect((await trigger.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator('[data-how="openBox"]')).toBeHidden();
    await page.keyboard.press("Space");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator('[data-how="openBox"]')).toBeVisible();
    for (const word of ["待证", "读法", "只列得到", "不表示"]) await expect(panel(page)).not.toContainText(word);
  });

  test("开包行带数量：名称与「× N」同一行；桌面数量在 350 成列，手机在行尾（B-R4-3，原型 a3BmK／YmSLl）", async ({ page }) => {
    const counted = buildEquipPackage(databaseSha256, {
      itemSources: [
        {
          id: BATTLE,
          entries: [
            { slot: 1, how: "openBox", source: "openBoxContents", sourceId: 40101901, count: 90, evidence: "verified" },
          ],
        },
      ],
    });
    await mount(page, counted);
    for (const size of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size);
      await open(page, BATTLE, "sources");
      const row = page.locator('[data-how="openBox"] .source-row').first();
      await expect(row.locator(".quantity")).toHaveText("× 90");
      const [rowBox, nameBox, countBox] = await Promise.all([
        row.boundingBox(),
        row.locator("a[data-item-ref]").boundingBox(),
        row.locator(".quantity").boundingBox(),
      ]);
      // 同一行：数量与名称垂直中线对齐，不另起一行
      expect(Math.abs(countBox!.y + countBox!.height / 2 - (nameBox!.y + nameBox!.height / 2))).toBeLessThan(2);
      if (size.width > 760) expect(Math.abs(countBox!.x - rowBox!.x - 350)).toBeLessThan(1);
      else expect(Math.abs(countBox!.x + countBox!.width - (rowBox!.x + rowBox!.width))).toBeLessThan(1);
      // 行高 44（YmSLl／a3BmK）；「开启」16/400、「× N」15/600 都是 #191c21（OecSb、wXNSx、HNbSh）
      expect(Math.abs(rowBox!.height - 44)).toBeLessThan(0.5);
      const verb = row.locator(".material-verb");
      await expect(verb).toHaveCSS("font-size", "16px");
      await expect(verb).toHaveCSS("font-weight", "400");
      await expect(verb).toHaveCSS("color", "rgb(25, 28, 33)");
      await expect(row.locator(".quantity")).toHaveCSS("font-size", "15px");
      await expect(row.locator(".quantity")).toHaveCSS("font-weight", "600");
      await expect(row.locator(".quantity")).toHaveCSS("color", "rgb(25, 28, 33)");
    }
  });

  test("材料：用材料行写「主件 → 成品」，数量跟在后面；主件不算材料；没有说明句和证据标签", async ({ page }) => {
    await mount(page, rules);
    await open(page, BATTLE);
    await page.getByRole("tab", { name: "材料" }).click();
    const rows = page.locator('[data-use="upgradeMaterial"] .source-row');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("× 3");
    await expect(rows.first().locator(".material-row")).not.toHaveCount(0);
    for (const word of ["未证", "待证", "配置原值", "不是"]) await expect(panel(page)).not.toContainText(word);
  });

  test("分解：每槽一行（材料行 + 概率原值）；品质档下划线标签；没有说明句；刷新保留品质档", async ({ page }) => {
    await mount(page, rules);
    await open(page, BATTLE, "breakdown");
    const rows = page.locator(".breakdown-table tbody tr");
    await expect(rows).toHaveCount(3);
    await expect(rows.first().locator(".material-row")).toHaveCount(1);
    await expect(rows.first().locator(".quantity")).toHaveText("× 10");
    await expect(page.getByTestId("breakdown-probability").first()).toHaveText("100");
    for (const word of ["未导出", "必得", "配置原值", "待证"]) await expect(panel(page)).not.toContainText(word);

    await page.getByRole("tab", { name: "品质 2" }).click();
    await expect(rows).toHaveCount(1);
    await expect(page.getByTestId("breakdown-probability")).toHaveText("0");
    expect(new URL(page.url()).searchParams.get("breakdown-quality")).toBe("2");
    await page.reload();
    await expect(page.locator(".breakdown-table tbody tr")).toHaveCount(1);
    await expect(page.getByRole("tab", { name: "分解" })).toHaveAttribute("aria-selected", "true");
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
    await expect(panel(page)).not.toContainText("开启顺序");
    await expect(page.locator(".gem-members a").nth(1)).toHaveAttribute("href", /item=40101901/);
  });

  test("缺套装规则：效果部分写「—」，不写说明句；成员照常显示", async ({ page }) => {
    const partial = buildEquipPackage(databaseSha256, {}, ["equipmentSetRules"]);
    await mount(page, partial);
    await open(page, BATTLE, "set");
    await expect(panel(page).locator("[data-rule-status=\"absent\"]").first()).toHaveText("—");
    await expect(panel(page)).not.toContainText("没有记录");
    await expect(page.locator(".set-members li")).toHaveCount(3);
  });
});

// 验收截图：J60_SHOTS=<目录> npx playwright test tests/browser/equip-tabs.spec.ts -g 截图
test.describe("截图", () => {
  test.skip(!process.env.J60_SHOTS, "只在需要截图时运行");
  const dir = process.env.J60_SHOTS;
  for (const [label, size] of [["desktop", { width: 1280, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const) {
    test(label, async ({ page }) => {
      await page.setViewportSize(size);
      await mount(page, buildEquipPackage(databaseSha256));
      await open(page, BATTLE, "sources");
      await expect(page.locator(".source-group")).not.toHaveCount(0);
      await page.screenshot({ path: `${dir}/${label}-1-sources.png`, fullPage: true });
      await open(page, BATTLE, "set");
      await expect(page.getByTestId("set-name")).toBeVisible();
      await page.screenshot({ path: `${dir}/${label}-2-set.png`, fullPage: true });
    });
  }
});
