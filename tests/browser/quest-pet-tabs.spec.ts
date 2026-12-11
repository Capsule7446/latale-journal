import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { DATA_PREFIX, invalidPackage, readFixture } from "../fixture-package";
import type { Fixture } from "../fixture-package";
import { RULES_PREFIX } from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { mountFixture } from "./data-fixture";
import {
  CARD_ITEM,
  EVENT_ITEM,
  EXCHANGE_ITEM,
  PET_ITEM,
  QUEST_ITEM,
  SPIRIT_ITEM,
  buildQuestPetPackage,
} from "./quest-pet-rows";

const fixture = readFixture();
const databaseSha256 = fixture.manifest.databaseSha256;

/**
 * The items fixture has no 兑换物 (4/6) and no 灵宠 (8/1). This copy re-types two of its items (placement only,
 * everything else unchanged) so those two tab sets can be opened. A structural test, not game data.
 */
const retyped: Fixture = {
  ...fixture,
  files: invalidPackage(fixture, (document) => {
    const retype = (
      id: string,
      nativeType: string,
      bag: string,
      typeLabel: string,
    ) => {
      const item = document.items.find((entry) => entry.id === id)!;
      const [major, minor] = nativeType.split("/");
      item.placement = {
        ...item.placement,
        nativeType,
        bag,
        typeKey: `native:${major}:${minor}`,
        typeLabel,
      } as typeof item.placement;
    };
    retype(String(EXCHANGE_ITEM), "4/6", "quests", "兑换物");
    retype(String(SPIRIT_ITEM), "8/1", "pets", "灵宠");
  }),
};

async function mount(page: Page, rules: RulesPackage, items: Fixture = fixture) {
  const transport = await mountFixture(page, items);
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
        ? { status: 200, contentType: "application/json; charset=utf-8", body: bytes }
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

test.describe("任务栏标签（结构测试行，见 quest-pet-rows.ts）", () => {
  let rules: RulesPackage;
  test.beforeAll(() => {
    rules = buildQuestPetPackage(databaseSha256);
  });

  test("任务 4/1：只有有记录的标签出现，没有错误也没有查询 API 请求", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const transport = await mount(page, rules);
    await open(page, QUEST_ITEM);
    await expect(page.getByRole("tab", { name: "关联任务" })).toBeVisible();
    expect(await tabNames(page)).toEqual(["展示", "关联任务"]);
    expect(transport.apiCalls).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("关联任务：四组按顺序，持有要求单列，奖励档不相加，数量缺失不写成 0", async ({ page }) => {
    await mount(page, rules);
    await open(page, QUEST_ITEM, "quests");
    await expect(panel(page)).toHaveAttribute("data-tab", "quests");
    await expect(page.locator(".quest-links .rule-section h3")).toHaveText([
      "所属任务",
      "接任务时得到",
      "任务目标",
      "交任务时扣除",
      "完成奖励",
      "持有要求",
    ]);
    await expect(page.locator("[data-owner-quest]")).toContainText("任务编号原值 5");
    await expect(page.locator('ul[data-role="acquireOnAccept"]')).toContainText("<任务100>");
    await expect(page.locator('ul[data-role="goal"]')).toContainText("× 3");
    // 奖励两档各一行；数量缺失写「数量未记录」
    const rewards = page.locator('ul[data-role="reward"] .source-row');
    await expect(rewards).toHaveCount(2);
    await expect(rewards.nth(0)).toContainText("奖励档 #7");
    await expect(rewards.nth(1)).toContainText("数量未记录");
    await expect(rewards.nth(1)).not.toContainText("× 0");
    await expect(panel(page)).not.toContainText("不相加");
    // 持有要求：任务无名称时保留编号，不并入四组
    const hold = page.locator('ul[data-role="holdRequirement"]');
    await expect(hold).toContainText("任务 #105");
    await expect(hold).not.toContainText("名称未收录");
    await expect(page.locator('ul[data-role="consume"]')).not.toContainText("#105");
  });

  test("关联任务：同一件的任务超过 10 条先列 10 条，其余「等 N 个任务」展开", async ({ page }) => {
    await mount(page, rules);
    await open(page, EVENT_ITEM, "quests");
    await expect(page.locator('ul[data-role="reward"] .source-row')).toHaveCount(10);
    await page.getByRole("button", { name: /完成奖励等 2 个任务/ }).click();
    await expect(page.locator('ul[data-role="reward"] .source-row')).toHaveCount(12);
  });

  test("没有 itemQuestLinks 导出时：标签显示未接入且不可点，不写成无记录", async ({ page }) => {
    const empty = buildQuestPetPackage(databaseSha256, {}, ["itemQuestLinks"]);
    await mount(page, empty);
    await open(page, QUEST_ITEM);
    await expect(page.getByRole("tab", { name: "关联任务" })).toBeDisabled();
    // 共享链接直达：保留该标签并说明原因
    await open(page, QUEST_ITEM, "quests");
    await expect(panel(page).locator("[data-rule-status=\"unconnected\"]")).toHaveText("—");
    await expect(panel(page)).not.toContainText("资料未接入");
    await expect(panel(page)).not.toContainText("没有记录");
  });

  test("已导出但本件没有记录：标签不出现（有资料才出现），与未接入分开", async ({ page }) => {
    await mount(page, rules);
    // 1833017 与 EVENT_ITEM 同为活动道具，但任务关系集合里没有它的行
    await open(page, 1833017);
    expect(await tabNames(page)).toEqual(["展示"]);
    // 共享链接直达无记录的标签：回到展示，不出现未接入的说法
    await open(page, 1833017, "quests");
    await expect(panel(page)).toHaveAttribute("data-tab", "display");
    await expect(page.getByText("资料未接入", { exact: true })).toHaveCount(0);
  });

  test("开包内容：另需钥匙、超过 6 种折叠、只给 Ely 的结果照列，不显示机率", async ({ page }) => {
    await mount(page, rules);
    await open(page, EVENT_ITEM, "openbox");
    await expect(page.locator(".box-keys")).toContainText("<道具8000003>");
    await expect(page.locator(".box-results .source-row")).toHaveCount(6);
    await page.getByRole("button", { name: /结果等 2 种/ }).click();
    await expect(page.locator(".box-results .source-row")).toHaveCount(8);
    await expect(page.locator('[data-box-result="8"]')).toContainText("5,000 Ely");
    await expect(page.locator('[data-box-result="1"]')).toContainText("× 1");
    await expect(panel(page)).toContainText("8 种结果");
    await expect(panel(page)).not.toContainText("机率原值未证");
    const text = (await panel(page).textContent()) ?? "";
    expect(text).not.toMatch(/\d+(\.\d+)?%/);
  });

  test("图鉴：怪物、收录率（配置率）、收录加成、图鉴套装；无套装与缺名称分开写", async ({ page }) => {
    await mount(page, rules);
    await open(page, CARD_ITEM);
    expect(await tabNames(page)).toEqual(["展示", "图鉴"]);
    await page.getByRole("tab", { name: "图鉴" }).click();
    const first = page.locator('tr[data-card-slot="1"]');
    await expect(first).toContainText("<怪物甲>");
    await expect(first.locator("[data-registration]")).toHaveText("35%");
    await expect(first).toContainText("<属性甲> +30");
    await expect(first).toContainText("<图鉴套装甲>");
    await expect(first).toContainText("集齐 5 张");
    await expect(first).toContainText("<属性乙> +40‰");
    const second = page.locator('tr[data-card-slot="2"]');
    await expect(second).toContainText("怪物 #5002");
    await expect(second).not.toContainText("名称未收录");
    await expect(second).toContainText("不属于图鉴套装");
    await expect(panel(page)).not.toContainText("不是掉卡率");
  });

  test("兑换物 4/6：只有展示与兑换成；兑换成一对一、数量未证（null 不写 × 1）、可跳转", async ({ page }) => {
    await mount(page, rules, retyped);
    await open(page, EXCHANGE_ITEM);
    expect(await tabNames(page)).toEqual(["展示", "兑换成"]);
    await page.getByRole("tab", { name: "兑换成" }).click();
    const result = page.getByTestId("exchange-result");
    await expect(result).toContainText("<道具9776001>");
    // 兑换数量没有来源（null）：不写成 × 1，不写说明。
    await expect(result).not.toContainText("×");
    await expect(result).not.toContainText("数量未证");
    await expect(result.locator("a")).toHaveAttribute("href", /item=9776001/);
  });
});

test.describe("宠物栏标签（结构测试行，见 quest-pet-rows.ts）", () => {
  let rules: RulesPackage;
  test.beforeAll(() => {
    rules = buildQuestPetPackage(databaseSha256);
  });

  test("宠物装备 5/1：潜力、宠物图鉴、配合的阵容出现，获取方式无记录不出现", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const transport = await mount(page, rules);
    await open(page, PET_ITEM);
    await expect(page.getByRole("tab", { name: "配合的阵容" })).toBeVisible();
    expect(await tabNames(page)).toEqual(["展示", "潜力", "宠物图鉴", "配合的阵容"]);
    expect(transport.apiCalls).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("展示面板下方：技能、战宠段（两个等级上限都显示）、成长形态", async ({ page }) => {
    await mount(page, rules);
    await open(page, PET_ITEM);
    await expect(page.getByTestId("pet-skills")).toContainText("<宠物技能甲>");
    await expect(page.getByTestId("pet-skills")).toContainText("<宠物技能甲原文>");
    // 技能 4002 在技能表里没有记录：保留编号，不写成没有技能
    await expect(page.locator('[data-skill-id="4002"]')).toContainText("技能 #4002：—");
    const battle = page.getByTestId("battle-pet");
    await expect(battle).toContainText("等级上限（资料表）");
    await expect(battle.locator('[data-level-cap="60"]')).toBeVisible();
    await expect(battle).toContainText("等级上限（说明所写）");
    await expect(battle.locator('[data-level-cap="50"]')).toBeVisible();
    await expect(battle).toContainText("类型 2（原值）");
    await expect(page.getByTestId("growth-forms")).toContainText("Lv.1 → 形态 #11");
    await expect(page.getByTestId("growth-forms")).toContainText("Lv.50 → 形态 #12");
  });

  test("潜力：材料数量 0 保留为「数量 0（原值）」；两组折叠；每级一行；不写机率", async ({ page }) => {
    await mount(page, rules);
    await open(page, PET_ITEM, "potential");
    await expect(page.locator('[data-count="3"]')).toContainText("× 3");
    const zero = page.locator('[data-zero-count="true"]');
    await expect(zero).toHaveText(/数量 0（原值）/);
    await expect(panel(page)).not.toContainText("不当作免费");
    const groups = page.locator(".potential-group");
    await expect(groups).toHaveCount(2);
    expect(
      await groups.evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.mode)),
    ).toEqual(["normal", "aliceArrow"]);
    // 默认折叠
    await expect(groups.nth(0)).not.toHaveAttribute("open", "");
    await groups.nth(0).locator("summary").click();
    const levelOne = page.locator('.potential-group[data-mode="normal"] tr[data-level="1"]');
    await expect(levelOne).toContainText("<属性甲> +3～6");
    await expect(levelOne).toContainText("<属性乙> +1～2‰");
    // 最小等于最大只写一个数
    await expect(
      page.locator('.potential-group[data-mode="normal"] tr[data-level="2"]'),
    ).toContainText("<属性乙> +5‰");
    await expect(panel(page)).not.toContainText("不是已有潜能");
    expect((await panel(page).textContent()) ?? "").not.toMatch(/\d+(\.\d+)?%/);
  });

  test("宠物图鉴：图鉴名、收录加成（数值＋特效原文）、开启所需；缺名称保留编号", async ({ page }) => {
    await mount(page, rules);
    await open(page, PET_ITEM, "petcodex");
    const first = page.locator('[data-codex="301"]');
    await expect(first).toContainText("<图鉴甲>");
    await expect(first).toContainText("<属性甲> +7");
    await expect(first).toContainText("<特效甲>");
    await expect(first).toContainText("<特效甲原文>");
    await expect(first).toContainText("<道具84905009>");
    await expect(first).toContainText("× 2");
    const second = page.locator('[data-codex="302"]');
    await expect(second).toContainText("图鉴 #302");
    await expect(second).not.toContainText("未收录");
    await expect(second).not.toContainText("无加成记录");
    await expect(second).not.toContainText("无开启条件记录");
  });

  test("配合的阵容：方案按来源与编号去重，每页 3 条可选 3／5／10，不列阵容成员", async ({ page }) => {
    await mount(page, rules);
    await open(page, PET_ITEM, "formations");
    // 7 条链接里方案 88 出现两次，只列一次：共 6 个方案
    await expect(page.getByTestId("pet-formations").locator("[data-formation]")).toHaveCount(3);
    await expect(page.locator('[data-formation="88"]')).toHaveCount(1);
    await expect(page.locator('[data-formation="88"]')).toContainText("方案 88");
    await expect(page.locator('[data-formation="88"]')).toContainText("<特效甲原文>");
    await expect(page.locator('[data-formation="89"]')).toContainText("+89");
    await expect(panel(page)).toContainText("6 个方案");
    // 分页写进地址；换每页条数
    await page.getByLabel("详情每页条数").selectOption("10");
    await expect(page.getByTestId("pet-formations").locator("[data-formation]")).toHaveCount(6);
    expect(new URL(page.url()).searchParams.get("formations-size")).toBe("10");
    await page.getByLabel("详情每页条数").selectOption("5");
    await expect(page.getByTestId("pet-formations").locator("[data-formation]")).toHaveCount(5);
    await page.getByRole("button", { name: "详情下一页" }).click();
    await expect(page.getByTestId("pet-formations").locator("[data-formation]")).toHaveCount(1);
    // 不列六宠配队与已激活
    const text = (await panel(page).textContent()) ?? "";
    expect(text).not.toContain("已激活");
    expect(text).not.toContain("推荐");
  });

  test("灵宠 8/1：只有展示、转生两个标签；展示下方成长形态、初始灵力、期限、口粮", async ({ page }) => {
    await mount(page, rules, retyped);
    await open(page, SPIRIT_ITEM);
    await expect(page.getByRole("tab", { name: "转生" })).toBeVisible();
    expect(await tabNames(page)).toEqual(["展示", "转生"]);
    await expect(page.getByTestId("growth-forms")).toContainText("Lv.100 → 形态 #33");
    await expect(page.getByTestId("spirit-initial")).toHaveText("1,500");
    await expect(page.getByTestId("spirit-validity")).toContainText("720 小时");
    await expect(page.getByTestId("spirit-foods")).toContainText("每次有效喂食 +1 灵力");
    await expect(page.getByTestId("spirit-foods")).toContainText("每次有效喂食 +3 灵力");
    // 灵宠没有宠物装备的段落
    await expect(page.getByTestId("pet-skills")).toHaveCount(0);
    await expect(page.getByTestId("battle-pet")).toHaveCount(0);
  });

  test("转生：条件与可能结果，本件所在结果高亮；非公开结果不暴露编号；不写机率", async ({ page }) => {
    await mount(page, rules, retyped);
    await open(page, SPIRIT_ITEM, "rebirth");
    const card = page.locator('[data-rebirth="700"]');
    await expect(card).toContainText("Lv.50");
    await expect(card).toContainText("<道具751601>");
    await expect(card).toContainText("<道具8000003>");
    const own = card.locator('tr[aria-current="true"]');
    await expect(own).toHaveCount(1);
    await expect(own).toHaveAttribute("data-tier", "2");
    await expect(own.locator("th")).toHaveText("500");
    await expect(card.locator('tr[data-tier="3"]')).toContainText("非公开道具");
    await expect(card.locator('tr[data-tier="3"]')).not.toContainText("#");
    await expect(panel(page)).not.toContainText("没有导出");
    expect((await panel(page).textContent()) ?? "").not.toMatch(/\d+(\.\d+)?%/);
  });

  test("集合为空但该标签不要求已导出：该标签按无记录不出现，其余标签不受影响", async ({ page }) => {
    const partial = buildQuestPetPackage(databaseSha256, {}, ["petPotentials"]);
    await mount(page, partial);
    await open(page, PET_ITEM);
    expect(await tabNames(page)).toEqual(["展示", "宠物图鉴", "配合的阵容"]);
  });
});
