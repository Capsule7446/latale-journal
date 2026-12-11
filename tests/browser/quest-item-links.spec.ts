import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import type { RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";
import { DATA_PREFIX, invalidPackage, readFixture } from "../fixture-package";
import type { Fixture } from "../fixture-package";
import { RULES_PREFIX } from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import {
  QUESTS_PREFIX,
  buildQuestsPackage,
  slice as questSlice,
} from "../fixtures/quests-v1/package";
import type { QuestsPackage } from "../fixtures/quests-v1/package";
import { mountFixture } from "./data-fixture";
import { QUEST_ITEM, buildQuestPetPackage, quest as ruleQuest } from "./quest-pet-rows";

/**
 * 道具「关联任务」⇄ 任务详情互跳（latale-journal#6）。
 *
 * 关系全部来自真实资料：任务包是资料程序导出的真实子集（tests/fixtures/quests-v1），道具侧的
 * itemQuestLinks 行由同一任务包的 itemLinks 机械改排（槽位序号、奖励档行号取任务自己的奖励行编号）。
 * 道具包是真实的 16 条测试子集；要让任务里的道具有详情可开，另按任务包的道具字典（真实编号与名称）
 * 复制一条任务栏道具的版面补进去 —— 只改编号与名称，属于结构测试，不是游戏资料。
 */
const collections = questSlice.collections;
const questById = new Map(collections.quests.map((quest) => [quest.id, quest]));
const itemName = (id: number) => collections.items.find((item) => item.id === id)!.name;

const SOUL = 13000035; // 苏生药剂：任务包里 60 条关系的真实道具（子集里 3 条）
const soulLinks = collections.itemLinks.find((row) => row.id === SOUL)!.links;
const SOUL_QUESTS = soulLinks.map((link) => link.questId);
// 子集里这三个任务各给一份苏生药剂：两个在主线，一个在支线。
const [SUPPLY_QUEST, MAIN_QUEST, MAIN_QUEST_2] = [89400010, 901000017, 901000019];

// 有领取所得、目标、提交消耗、奖励四种道具关系的真实任务（一个奖励行里的道具故意不补进道具包）。
const ROLE_QUEST = 205500;
const ROLE_ITEMS = { acquire: 190700001, goal: 190701001, consume: 190700001, reward: 190702001 };

const fixture = readFixture();
const databaseSha256 = fixture.manifest.databaseSha256;

function withItems(base: Fixture, ids: number[]): Fixture {
  const template = base.document.items.find((item) => item.id === String(QUEST_ITEM))!;
  const files = invalidPackage(base, (document, manifest) => {
    for (const id of ids)
      document.items.push({ ...structuredClone(template), id: String(id), name: itemName(id) });
    document.items.sort((a, b) => Number(a.id) - Number(b.id));
    manifest.coverage.count = document.items.length;
    manifest.coverage.selection = document.items.map((item) => item.id);
  });
  return { ...base, files };
}
const items = withItems(fixture, [SOUL, ROLE_ITEMS.acquire, ROLE_ITEMS.goal]);

/** itemLinks（任务包）→ itemQuestLinks（规则包）：只改排，奖励档取该档的奖励行编号。 */
function tabRow(itemId: number): RuleRows["itemQuestLinks"] {
  const links = collections.itemLinks.find((row) => row.id === itemId)!.links;
  return {
    id: itemId,
    ownerQuestRaw: null,
    links: links.map((link, at) => ({
      slot: at + 1,
      questId: link.questId,
      role: link.role,
      count: link.count,
      rewardTierId:
        link.role === "reward"
          ? questById.get(link.questId)!.rewards.tiers.find((tier) => tier.rank === link.rank)!
              .rewardId
          : null,
      // 契约 R3：rank＝奖励档次序，与任务包 itemLinks 的 rank 同义（只有 reward 带）。
      rank: link.rank,
    })),
  };
}

const NO_QUEST = 777000001; // 任务包里没有的任务编号
function rulesFor(rows: RuleRows["itemQuestLinks"][]): RulesPackage {
  const ids = new Set(rows.flatMap((row) => row.links.map((link) => link.questId)));
  return buildQuestPetPackage(databaseSha256, {
    itemQuestLinks: rows,
    quests: [...ids].map((id) =>
      ruleQuest(id, questById.get(id)?.name ?? `<缺失任务${id}>`),
    ),
  });
}

async function mount(
  page: Page,
  { rules, quests }: { rules: RulesPackage; quests: QuestsPackage | null },
) {
  const transport = await mountFixture(page, items);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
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
      )
      .replace(
        /<meta\b[^>]*name="quests-data-root"[^>]*>/,
        `<meta name="quests-data-root" content="${quests ? QUESTS_PREFIX : ""}">`,
      );
    await route.fulfill({ response, body: html });
  });
  for (const [prefix, files] of [
    [RULES_PREFIX, rules.files],
    [QUESTS_PREFIX, quests?.files],
  ] as const) {
    await page.route(`**${prefix}**`, async (route) => {
      const bytes = files?.get(new URL(route.request().url()).pathname);
      await route.fulfill(
        bytes
          ? { status: 200, contentType: "application/json; charset=utf-8", body: bytes }
          : { status: 404, body: "Missing static file" },
      );
    });
  }
  return { ...transport, errors };
}

const soulRules = () => rulesFor([tabRow(SOUL)]);
const pack = buildQuestsPackage();

const openItem = async (page: Page, id: number) => {
  await page.goto(`/?item=${id}&tab=quests`);
  await expect(page.locator("#detail-panel")).toHaveAttribute("data-tab", "quests");
  await expect(page.locator("[data-quest-link]").first()).toBeVisible();
};
const tabRowOf = (page: Page, questId: number) =>
  page.locator(`[data-quest-link="${questId}"]`);
const questTitle = (page: Page) => page.locator("#quest-detail-title");

test.describe("道具 → 任务", () => {
  test("苏生药剂：标签里的每个任务都有链接，打开任务详情，奖励数量与档位同标签一致", async ({ page }) => {
    const state = await mount(page, { rules: soulRules(), quests: pack });
    await openItem(page, SOUL);
    const expected = tabRow(SOUL).links;
    await expect(page.locator("[data-quest-link]")).toHaveCount(expected.length);
    await expect(page.locator("a[data-quest-open]")).toHaveCount(expected.length);

    for (const link of expected) {
      await openItem(page, SOUL);
      const row = tabRowOf(page, link.questId);
      await expect(row).toContainText(`× ${link.count}`);
      await expect(row.locator("[data-reward-tier]")).toHaveAttribute(
        "data-reward-tier",
        String(link.rewardTierId),
      );
      await row.locator("a[data-quest-open]").click();

      const quest = questById.get(link.questId)!;
      await expect(questTitle(page)).toHaveText(quest.name);
      // 同一档、同一件、同一数量
      const tier = page.locator(`.quest-tier[data-reward-id="${link.rewardTierId}"]`);
      await expect(tier).toHaveCount(1);
      await expect(tier.locator(`.quest-item[data-item-id="${SOUL}"]`)).toContainText(
        `×${link.count}`,
      );
    }
    expect(state.apiCalls).toEqual([]);
    expect(state.errors).toEqual([]);
  });

  test("打开所属大类中表序最前的一个；任务只属于一个大类时就是那一个", async ({ page }) => {
    const both = <T extends { id: number; categories: number[] }>(row: T): T =>
      row.id === SUPPLY_QUEST ? { ...row, categories: [2, 18] } : row;
    const edited = buildQuestsPackage({
      rows: {
        quests: collections.quests.map((row) => both(row)),
        questIndex: collections.questIndex.map((row) => both(row)),
      },
    });
    await mount(page, { rules: soulRules(), quests: edited });
    await openItem(page, SOUL);
    await tabRowOf(page, SUPPLY_QUEST).locator("a[data-quest-open]").click();
    await expect(page).toHaveURL(new RegExp(`qcat=side&quest=${SUPPLY_QUEST}`));
    await expect(page.locator(".quest-detail-header .quest-tag")).toHaveText([/支线/, /普通/]);

    await page.goBack();
    await tabRowOf(page, MAIN_QUEST).locator("a[data-quest-open]").click();
    await expect(page).toHaveURL(new RegExp(`qcat=main&quest=${MAIN_QUEST}`));
  });

  test("返回回到原道具与原标签；前进后退、键盘与「返回道具」按钮一致", async ({ page }) => {
    await mount(page, { rules: soulRules(), quests: pack });
    await openItem(page, SOUL);
    const itemUrl = page.url();
    const link = tabRowOf(page, MAIN_QUEST).locator("a[data-quest-open]");

    // 键盘：焦点到链接，Enter 打开
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(questTitle(page)).toHaveText(questById.get(MAIN_QUEST)!.name);
    const questUrl = page.url();
    expect(questUrl).toContain("area=quests");
    expect(questUrl).not.toContain("item=");
    // 桌面没有「返回道具」顶栏，用右上角「×」（同样等于浏览器后退）
    const back = page.getByRole("button", { name: "关闭", exact: true });
    await expect(page.locator("#quest-back")).toBeHidden();

    // 按钮 = 浏览器后退：回到同一件道具的同一标签，来源行还在
    await back.click();
    await expect(page).toHaveURL(itemUrl);
    await expect(page.locator("#detail-title")).toHaveText("苏生药剂");
    await expect(page.locator("#detail-panel")).toHaveAttribute("data-tab", "quests");
    await expect(tabRowOf(page, MAIN_QUEST)).toBeVisible();

    // 前进再后退
    await page.goForward();
    await expect(questTitle(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "关闭", exact: true })).toBeVisible();
    await page.goBack();
    await expect(page.locator("#detail-panel")).toHaveAttribute("data-tab", "quests");
  });

  test("有关系但目标缺失时不生成链接：任务包没有该任务、任务资料未接入", async ({ page }) => {
    const missing = tabRow(SOUL);
    missing.links.push({
      slot: missing.links.length + 1,
      questId: NO_QUEST,
      role: "goal",
      count: 2,
      rewardTierId: null,
      rank: null,
    });
    await mount(page, { rules: rulesFor([missing]), quests: pack });
    await openItem(page, SOUL);
    const row = tabRowOf(page, NO_QUEST);
    await expect(row).toContainText(`<缺失任务${NO_QUEST}>`);
    await expect(row).toContainText("× 2");
    await expect(row.locator("a")).toHaveCount(0);
    // 有记录的任务照常有链接
    await expect(page.locator("a[data-quest-open]")).toHaveCount(soulLinks.length);
  });

  test("任务资料未接入时标签照常显示，不生成任何链接", async ({ page }) => {
    await mount(page, { rules: soulRules(), quests: null });
    await openItem(page, SOUL);
    await expect(page.locator("[data-quest-link]")).toHaveCount(soulLinks.length);
    await expect(page.locator("a[data-quest-open]")).toHaveCount(0);
  });

  test("手机窄屏：从道具点任务、返回回到道具标签", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await mount(page, { rules: soulRules(), quests: pack });
    await openItem(page, SOUL);
    await tabRowOf(page, MAIN_QUEST_2).locator("a[data-quest-open]").click();
    await expect(questTitle(page)).toHaveText(questById.get(MAIN_QUEST_2)!.name);
    await expect(page.locator("#quest-back")).toHaveText("返回道具");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator("#quest-back").click();
    await expect(page.locator("#detail-panel")).toHaveAttribute("data-tab", "quests");
    await expect(tabRowOf(page, MAIN_QUEST_2)).toBeVisible();
  });
});

const roleRules = () =>
  rulesFor([tabRow(SOUL)]); // 道具侧不是本组测试的重点

const itemLink = (page: Page, id: number): Locator =>
  page.locator(`a[data-item-open="${id}"]`);
const openQuest = async (page: Page, id = ROLE_QUEST) => {
  await page.goto(`/?area=quests&qcat=normal&quest=${id}`);
  await expect(questTitle(page)).toBeVisible();
  await expect(page.locator(".quest-block").first()).toBeVisible();
};

test.describe("任务 → 道具", () => {
  test("领取所得、目标、提交消耗里的道具链接到道具详情；道具包没有的道具只留文字", async ({ page }) => {
    const state = await mount(page, { rules: roleRules(), quests: pack });
    await openQuest(page);
    // 道具资料读到之后才有链接
    await expect(itemLink(page, ROLE_ITEMS.acquire).first()).toBeVisible();
    for (const [section, id] of [
      ["conditions", ROLE_ITEMS.acquire],
      ["goals", ROLE_ITEMS.goal],
      ["consumption", ROLE_ITEMS.consume],
    ] as const) {
      await expect(
        page.locator(`[data-section="${section}"] a[data-item-open="${id}"]`).first(),
        `${section} → ${id}`,
      ).toBeVisible();
    }
    // 奖励道具 190702001 不在道具包里：有名称、没有链接
    const reward = page.locator(
      `[data-section="rewards"] .quest-item[data-item-id="${ROLE_ITEMS.reward}"]`,
    );
    await expect(reward).toContainText(itemName(ROLE_ITEMS.reward));
    await expect(reward.locator("a")).toHaveCount(0);
    expect(state.errors).toEqual([]);
  });

  test("点道具打开详情，返回回到原任务", async ({ page }) => {
    await mount(page, { rules: roleRules(), quests: pack });
    await openQuest(page);
    const questUrl = page.url();
    await itemLink(page, ROLE_ITEMS.goal).first().click();
    await expect(page.locator("#detail-title")).toHaveText(itemName(ROLE_ITEMS.goal));
    expect(page.url()).toContain(`item=${ROLE_ITEMS.goal}`);
    expect(page.url()).not.toContain("quest=");
    // 桌面没有顶栏「返回任务」，用右上角「×」；手机的「返回任务」另在窄屏用例里看
    const back = page.getByRole("button", { name: "关闭", exact: true });
    await expect(back).toBeVisible();
    await back.click();
    await expect(page).toHaveURL(questUrl);
    await expect(questTitle(page)).toHaveText(questById.get(ROLE_QUEST)!.name);
  });

  test("返回恢复原滚动位置（手机窄屏整页，链接在卡片下方）", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 560 });
    await mount(page, { rules: roleRules(), quests: pack });
    await openQuest(page);
    // 详情卡自己滚动（下面的列表被锁住）
    const card = page.locator(".quest-dialog");
    const link = itemLink(page, ROLE_ITEMS.consume).last();
    await expect(link).toBeVisible();
    await link.scrollIntoViewIfNeeded();
    await card.evaluate((el) => el.scrollBy(0, 80));
    await expect.poll(() => card.evaluate((el) => el.scrollTop)).toBeGreaterThan(150);
    const before = await card.evaluate((el) => el.scrollTop);
    await link.click();
    await expect(page.locator("#detail-title")).toHaveText(itemName(ROLE_ITEMS.consume));
    // 手机整页：顶栏左上「‹ 返回任务」，没有圆形「×」
    await expect(page.locator(".back-button")).toContainText("返回任务");
    await expect(page.getByRole("button", { name: "关闭", exact: true })).toBeHidden();
    await page.goBack();
    await expect(questTitle(page)).toBeVisible();
    await expect
      .poll(() => page.locator(".quest-dialog").evaluate((el) => el.scrollTop), { timeout: 5000 })
      .toBeGreaterThan(before - 60);
  });

  test("键盘：焦点到道具链接，Enter 打开；浏览器后退回任务", async ({ page }) => {
    await mount(page, { rules: roleRules(), quests: pack });
    await openQuest(page);
    const link = itemLink(page, ROLE_ITEMS.acquire).first();
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#detail-title")).toHaveText(itemName(ROLE_ITEMS.acquire));
    await page.goBack();
    await expect(questTitle(page)).toBeVisible();
    await page.goForward();
    await expect(page.locator("#detail-title")).toBeVisible();
    await expect(page.getByRole("button", { name: "关闭", exact: true })).toBeVisible();
  });

  test("道具资料未接入时任务详情照常显示，道具不生成链接", async ({ page }) => {
    await mount(page, { rules: roleRules(), quests: pack });
    await page.route(`**${DATA_PREFIX}**`, (route) => route.fulfill({ status: 404, body: "" }));
    await openQuest(page);
    await expect(page.locator(".quest-item").first()).toBeVisible();
    await expect(page.locator("a[data-item-open]")).toHaveCount(0);
  });
});
