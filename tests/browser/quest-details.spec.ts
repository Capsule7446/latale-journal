import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { QUESTS_PREFIX, buildQuestsPackage, slice } from "../fixtures/quests-v1/package";
import type { QuestsPackage } from "../fixtures/quests-v1/package";
import {
  basicSection,
  chainLayers,
  conditionsSection,
  consumptionSection,
  dungeonsSection,
  goalsSection,
  levelBandText,
  rewardTiers,
  submissionSection,
} from "../../src/quests/quest-display-model";
import type { Lookup } from "../../src/quests/quest-display-model";
import { leavesOf, nodeName, stopsOf } from "../../src/quests/directory-model";

const { categories, quests, questIndex, items, chains, catalogs } = slice.collections;
const category = (key: string) => categories.find((row) => row.key === key)!;
const questById = new Map(quests.map((quest) => [quest.id, quest]));
const name = (id: number) => questById.get(id)!.name;
const lookup: Lookup = {
  questName: (id) => questIndex.find((row) => row.id === id)?.name,
  itemName: (id) => items.find((item) => item.id === id)?.name,
};

async function mount(page: Page, pack: QuestsPackage | null) {
  const state = { apiCalls: [] as string[], errors: [] as string[] };
  page.on("pageerror", (error) => state.errors.push(error.message));
  await page.route("**/*", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.resourceType() === "document") {
      const response = await route.fetch();
      const html = (await response.text()).replace(
        /<meta\b[^>]*name="quests-data-root"[^>]*>/,
        `<meta name="quests-data-root" content="${pack ? QUESTS_PREFIX : ""}">`,
      );
      await route.fulfill({ response, body: html });
      return;
    }
    if (path.startsWith(QUESTS_PREFIX)) {
      const bytes = pack?.files.get(path);
      await route.fulfill(
        bytes
          ? { status: 200, contentType: "application/json; charset=utf-8", body: bytes }
          : { status: 404, body: "Missing static file" },
      );
      return;
    }
    if (["fetch", "xhr"].includes(request.resourceType())) {
      state.apiCalls.push(request.url());
      await route.abort();
      return;
    }
    await route.fallback();
  });
  return state;
}

const pack = buildQuestsPackage();
const detail = (page: Page) => page.locator("article.quest-detail");
const title = (page: Page) => page.locator("#quest-detail-title");
const openQuest = async (page: Page, id: number, query = "") => {
  await page.goto(`/?area=quests&quest=${id}${query}`);
  await expect(detail(page)).toHaveAttribute("data-quest-id", String(id));
};
/** 已在应用里时换一个任务：pushState 加 popstate，与浏览器前进后退走同一条路，不重新加载整页。 */
const switchQuest = async (page: Page, id: number) => {
  await page.evaluate((href) => {
    history.pushState(null, "", href);
    dispatchEvent(new PopStateEvent("popstate"));
  }, `/?area=quests&quest=${id}`);
  await expect(detail(page)).toHaveAttribute("data-quest-id", String(id));
};
const sectionKeys = (page: Page) =>
  detail(page).locator("section[data-section]").evaluateAll((list) =>
    list.map((section) => (section as HTMLElement).dataset.section as string),
  );
const section = (page: Page, key: string) => page.locator(`section[data-section="${key}"]`);
const params = (page: Page) => new URL(page.url()).searchParams;

/** Section keys the model says this quest has, in the page's fixed order. */
function expectedKeys(id: number) {
  const quest = questById.get(id)!;
  const keys = [
    basicSection(quest)?.key,
    conditionsSection(quest, lookup)?.key,
    goalsSection(quest, lookup)?.key,
    consumptionSection(quest, lookup)?.key,
    dungeonsSection(quest)?.key,
    submissionSection(quest)?.key,
  ].filter((key): key is NonNullable<typeof key> => !!key);
  if (rewardTiers(quest, lookup).length) keys.push("rewards");
  if (quest.successors.length) keys.push("successors");
  if (quest.chainId !== null) keys.push("chain");
  return keys;
}

const ORDER = ["basic", "conditions", "goals", "consumption", "dungeons", "submission", "rewards", "successors", "chain"];

test.describe("任务详情（真实任务包测试子集）", () => {
  test("分区顺序固定，没有资料的分区整块不出现，不显示「-」或「无限制」", async ({ page }) => {
    const state = await mount(page, pack);
    // a spread over every quest category of the subset, including ones with and without chains
    const sample = quests.filter((_, at) => at % 37 === 0).slice(0, 40);
    expect(sample).toHaveLength(40);
    const seen = new Set<string>();
    for (const [at, quest] of sample.entries()) {
      await (at === 0 ? openQuest(page, quest.id) : switchQuest(page, quest.id));
      // 分区、全文、各值和标题来自同一次渲染，一次读出，省去逐项往返。
      const { keys, text, values, heading } = await detail(page).evaluate((article) => ({
        keys: [...article.querySelectorAll<HTMLElement>("section[data-section]")].map((node) => node.dataset.section!),
        text: (article as HTMLElement).innerText,
        values: [...article.querySelectorAll<HTMLElement>("dd")].map((node) => node.innerText),
        heading: (document.querySelector("#quest-detail-title") as HTMLElement).innerText,
      }));
      expect(keys, `quest ${quest.id}`).toEqual(expectedKeys(quest.id));
      expect(keys).toEqual([...keys].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)));
      keys.forEach((key) => seen.add(key));
      expect(text).not.toContain("无限制");
      // an empty value is never drawn as a dash
      expect(values).not.toContain("-");
      expect(heading).toBe(quest.name);
    }
    expect([...seen].length).toBeGreaterThanOrEqual(6);
    expect(state.apiCalls).toEqual([]);
    expect(state.errors).toEqual([]);
  });

  test("不可解的条件行隐藏：等级（原值下限 999）不显示，有范围的写「N 以上」，不带 Lv", async ({ page }) => {
    await mount(page, pack);
    const withheld = quests.find((quest) => quest.conditions.level.state === "withheld" && quest.categories.includes(category("normal").id))!;
    await openQuest(page, withheld.id);
    await expect(detail(page).locator("dt", { hasText: /^等级$/ })).toHaveCount(0);
    const ranged = quests.find(
      (quest) =>
        quest.conditions.level.state === "range" &&
        quest.conditions.level.max === null &&
        quest.categories.includes(category("normal").id),
    )!;
    await openQuest(page, ranged.id);
    const level = ranged.conditions.level.state === "range" ? ranged.conditions.level.min : 0;
    await expect(detail(page).locator("div.quest-row", { has: page.locator("dt", { hasText: /^等级$/ }) }).locator("dd")).toHaveText(`${level} 以上`);
  });

  test("详情内容按原型：前置任务带编号、击败目标不重复、奖励分区叫「分档奖励」、道具竖排、上一项/下一项用 ‹ ›", async ({ page }) => {
    await mount(page, pack);
    // 前置任务：名称后面带编号（C17）
    const withPre = quests.find(
      (quest) => quest.conditions.prerequisites.length > 0 && quest.categories.includes(category("normal").id),
    )!;
    await openQuest(page, withPre.id, "&qcat=normal");
    const pre = detail(page).locator("div.quest-row", { has: page.locator("dt", { hasText: /^前置任务$/ }) });
    for (const item of withPre.conditions.prerequisites)
      await expect(pre).toContainText(`#${item.questId}`);
    // 完成目标：标签「击败」，值只写「名 ×数量」（C22）
    const killer = quests.find((quest) => quest.goals.items.some((goal) => goal.kind === "kill"))!;
    await openQuest(page, killer.id);
    const kill = killer.goals.items.find((goal) => goal.kind === "kill")!;
    const killRow = section(page, "goals").locator("div.quest-row", { has: page.locator("dt", { hasText: /^击败$/ }) }).first();
    await expect(killRow.locator("dd")).toHaveText(`${kill.mobName} ×${kill.count}`);
    // 奖励道具竖排：每个道具一行（C20）
    const rewarded = quests.find(
      (quest) =>
        quest.rewards.state === "configured" &&
        quest.rewards.tiers.length === 1 &&
        quest.rewards.tiers[0].state === "resolved" &&
        quest.rewards.tiers[0].items.length >= 2,
    );
    if (rewarded) {
      await openQuest(page, rewarded.id);
      const heading = page.getByRole("heading", { name: "分档奖励", level: 3 });
      await expect(heading).toBeVisible();
      const tops = await section(page, "rewards").locator(".quest-piece").evaluateAll((list) => list.map((el) => Math.round(el.getBoundingClientRect().top)));
      expect(new Set(tops).size).toBe(tops.length);
    }
    // 上一项、下一项：‹ › 箭头，「上一项」灰色小字（C26）
    const catalog = catalogs.find((row) => row.id === category("activity").id)!;
    const stops = stopsOf(catalog);
    const pair = stops.find((stop, at) => at > 0 && stops[at - 1].path === stop.path)!;
    await openQuest(page, pair.questId, `&qcat=activity&qg=${pair.groupIndex}&qs=${pair.childIndex}&qsel=${encodeURIComponent(pair.key)}`);
    const previous = page.locator(".quest-neighbor-previous a");
    await expect(previous).toContainText("上一项");
    await expect(previous.locator("svg.lucide-chevron-left")).toHaveCount(1);
    await expect(previous.locator("small")).toHaveCSS("color", "rgb(82, 87, 96)");
  });

  test("手机详情行：标签放左列、值放右列，同一行；道具数量右对齐（C15）", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mount(page, pack);
    const rich = quests.find(
      (quest) => quest.rewards.state === "configured" && quest.rewards.tiers.some((tier) => tier.state === "resolved" && tier.items.length > 0),
    )!;
    await openQuest(page, rich.id);
    const row = section(page, "rewards").locator("div.quest-row", { has: page.locator("dt", { hasText: /^道具$/ }) });
    const geometry = await row.evaluate((el) => {
      const dt = el.querySelector("dt")!.getBoundingClientRect();
      const dd = el.querySelector("dd")!.getBoundingClientRect();
      const count = el.querySelector(".quest-count")!.getBoundingClientRect();
      return { dtTop: dt.top, ddTop: dd.top, dtRight: dt.right, ddLeft: dd.left, ddRight: dd.right, countRight: count.right };
    });
    expect(geometry.ddLeft).toBeGreaterThanOrEqual(geometry.dtRight);
    expect(Math.abs(geometry.ddTop - geometry.dtTop)).toBeLessThan(10);
    expect(Math.abs(geometry.countRight - geometry.ddRight)).toBeLessThan(2);
  });

  test("整组不可解连标题一起隐藏：没有目标、没有奖励配置的任务", async ({ page }) => {
    await mount(page, pack);
    const lacking = {
      完成目标: quests.find((quest) => quest.goals.completeness === "unconfigured")!,
      分档奖励: quests.find((quest) => quest.rewards.state === "unconfigured")!,
      提交消耗: quests.find((quest) => quest.consumption.length === 0)!,
      相关副本: quests.find((quest) => quest.dungeons.length === 0)!,
    };
    for (const [heading, quest] of Object.entries(lacking)) {
      await openQuest(page, quest.id);
      await expect(page.getByRole("heading", { name: heading, level: 3 }), `${heading} #${quest.id}`).toHaveCount(0);
      await expect(detail(page)).not.toContainText("没有奖励");
      await expect(detail(page)).not.toContainText("无相关副本");
    }
    // …while a quest that does have them shows the title with its rows
    const rich = quests.find((quest) => quest.goals.items.length > 0 && quest.rewards.state === "configured")!;
    await openQuest(page, rich.id);
    await expect(page.getByRole("heading", { name: "完成目标", level: 3 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "分档奖励", level: 3 })).toBeVisible();
  });

  test("部分目标：已解析的照常显示，不写任何解析说明", async ({ page }) => {
    await mount(page, pack);
    const partial = quests.find((quest) => quest.goals.completeness === "partial" && quest.goals.items.length > 0)!;
    await openQuest(page, partial.id);
    await expect(section(page, "goals").locator("div.quest-row")).toHaveCount(partial.goals.items.length);
    await expect(section(page, "goals")).not.toContainText("部分目标暂无法完整解析");
  });

  test("多档奖励：每档一块、标题「第 N 档」，没有奖励行号和说明，各档不相加；单档不写档标题", async ({ page }) => {
    await mount(page, pack);
    // 101100 有两档（验收样例）
    const multi = questById.get(101100)!;
    expect(multi.rewards.state === "configured" && multi.rewards.tiers.length).toBe(2);
    await openQuest(page, multi.id);
    const tiers = section(page, "rewards").locator("section.quest-tier");
    await expect(tiers).toHaveCount(2);
    for (let at = 0; at < 2; at++) {
      await expect(tiers.nth(at).locator("h4")).toHaveText(`第 ${multi.rewards.tiers[at].rank} 档`);
      await expect(tiers.nth(at)).toHaveAttribute("data-reward-id", String(multi.rewards.tiers[at].rewardId));
    }
    await expect(section(page, "rewards")).not.toContainText("奖励行");
    await expect(section(page, "rewards")).not.toContainText("不相加");
    await expect(section(page, "rewards").locator("details")).toHaveCount(0);
    // 每档只写自己的数字：经验、Ely 带千分位，各档之和不出现
    const resolved = multi.rewards.tiers.flatMap((tier) => (tier.state === "resolved" ? [tier] : []));
    for (const tier of resolved) {
      const index = multi.rewards.tiers.indexOf(tier);
      if (tier.experience !== null)
        await expect(tiers.nth(index)).toContainText(Number(tier.experience).toLocaleString("en-US"));
      if (tier.ely !== null) await expect(tiers.nth(index)).toContainText(tier.ely.toLocaleString("en-US"));
    }
    const sum = resolved.reduce((total, tier) => total + (tier.ely ?? 0), 0);
    if (resolved.length > 1 && sum !== 0 && !resolved.some((tier) => tier.ely === sum))
      await expect(section(page, "rewards")).not.toContainText(sum.toLocaleString("en-US"));

    // 单档：只写奖励行，没有「第 1 档」标题
    const single = quests.find((quest) => quest.rewards.state === "configured" && quest.rewards.tiers.length === 1 && quest.rewards.tiers[0].state === "resolved")!;
    await openQuest(page, single.id);
    await expect(section(page, "rewards").locator(".quest-tier")).toHaveCount(1);
    await expect(section(page, "rewards").locator("h4")).toHaveCount(0);
    await expect(section(page, "rewards")).not.toContainText("第 1 档");
  });

  test("经验和 Ely 带千分位，其余数字保持原样", async ({ page }) => {
    await mount(page, pack);
    const big = quests.find(
      (quest) =>
        quest.rewards.state === "configured" &&
        quest.rewards.tiers.length === 1 &&
        quest.rewards.tiers.some((tier) => tier.state === "resolved" && (tier.ely ?? 0) >= 1000),
    )!;
    const tier = big.rewards.tiers.find((row) => row.state === "resolved" && (row.ely ?? 0) >= 1000)!;
    if (tier.state !== "resolved") throw new Error("unreachable");
    await openQuest(page, big.id);
    const ely = section(page, "rewards").locator("div.quest-row", { has: page.locator("dt", { hasText: /^Ely$/ }) });
    await expect(ely.locator("dd")).toHaveText(tier.ely!.toLocaleString("en-US"));
    await expect(ely.locator("dd")).toContainText(",");
  });

  test("活跃任务：详情一行写种类、等级段、活跃值、随机权重，另有短标题；上一项／下一项只在进入的等级段内走，同一任务从不同等级段进入各有各的值", async ({ page }) => {
    await mount(page, pack);
    const catalog = catalogs.find((row) => row.id === category("activity").id)!;
    const leaves = leavesOf(catalog);
    const stops = stopsOf(catalog);
    const placeUrl = (stop: (typeof stops)[number]) =>
      `&qcat=activity&qg=${stop.groupIndex}&qs=${stop.childIndex}&qsel=${encodeURIComponent(stop.key)}`;
    const value = (label: string) =>
      detail(page).locator("div.quest-row", { has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) }).locator("dd");
    const bandOf = (stop: (typeof stops)[number]) => leaves.find((leaf) => leaf.path === stop.path)!.node.levelBand!;
    // 「活跃：<种类> · Lv60–80 · 活跃值 200 · 随机权重 20」（C28）
    const line = (stop: (typeof stops)[number]) =>
      [
        nodeName(catalog.groups[stop.groupIndex], stop.groupIndex + 1).text,
        levelBandText(bandOf(stop)),
        `活跃值 ${stop.member.activity!.activityValueRaw}`,
        `随机权重 ${stop.member.activity!.randomWeightRaw}`,
      ].join(" · ");

    // 等级段第一项没有上一项（前面还有别的等级段也一样）
    const first = stops.find((stop) => stop.questId === 24710002)!;
    await openQuest(page, first.questId, placeUrl(first));
    await expect(value("活跃")).toHaveText(line(first));
    await expect(value("活跃短标题")).toHaveText(first.member.activity!.title);
    await expect(detail(page)).not.toContainText(/%|概率/);
    await expect(page.locator(".quest-neighbor-previous")).toHaveCount(0);
    await expect(page.locator(".quest-neighbor-next a")).toHaveCount(1);
    await expect(section(page, "goals")).toHaveCount(0);
    await expect(section(page, "rewards")).toHaveCount(0);
    // the 活跃 category is among the header tags
    await expect(detail(page).locator(".quest-tag", { hasText: "活跃" })).toBeVisible();

    // 24710123 在两个等级段里：活跃值 200 和 70，上一项／下一项各走各的
    const copies = stops.filter((stop) => stop.questId === 24710123);
    expect(copies.map((stop) => stop.member.activity!.activityValueRaw).sort()).toEqual([200, 70]);
    const seen: string[] = [];
    for (const copy of copies) {
      await openQuest(page, copy.questId, placeUrl(copy));
      await expect(value("活跃")).toHaveText(line(copy));
      const band = stops.filter((stop) => stop.path === copy.path);
      const at = band.findIndex((stop) => stop.key === copy.key);
      await expect(page.locator(".quest-neighbor-previous a")).toHaveCount(at > 0 ? 1 : 0);
      await expect(page.locator(".quest-neighbor-next a")).toHaveCount(at < band.length - 1 ? 1 : 0);
      if (at > 0) await expect(page.locator(".quest-neighbor-previous a")).toHaveAttribute("data-quest-id", String(band[at - 1].questId));
      if (at < band.length - 1) await expect(page.locator(".quest-neighbor-next a")).toHaveAttribute("data-quest-id", String(band[at + 1].questId));
      seen.push(await value("活跃").innerText());
    }
    expect(new Set(seen).size).toBe(2);

    // 一步走到下一项后详情跟着换成那一项自己的活跃值
    const wide = stops.filter((stop) => stop.path === first.path);
    await openQuest(page, wide[0].questId, placeUrl(wide[0]));
    await page.locator(".quest-neighbor-next a").click();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(wide[1].questId));
    await expect(value("活跃")).toHaveText(line(wide[1]));
    await expect(page.locator(".quest-neighbor-previous a")).toHaveAttribute("data-quest-id", String(wide[0].questId));
  });

  test("头部：编号、名称、所属大类标签（1–3 个），不带 Wiki 标记，没有说明句", async ({ page }) => {
    await mount(page, pack);
    const quest = quests.find((candidate) => candidate.categories.includes(category("normal").id))!;
    await openQuest(page, quest.id, "&qcat=normal");
    const header = detail(page).locator("header.quest-detail-header");
    // 顺序：编号、名称、标签
    await expect(header.locator("> *")).toHaveText([`#${quest.id}`, quest.name, new RegExp("")]);
    const tags = header.locator(".quest-tag");
    expect(await tags.count()).toBe(quest.categories.length);
    expect(quest.categories.length).toBeGreaterThanOrEqual(1);
    expect(quest.categories.length).toBeLessThanOrEqual(3);
    await expect(tags.first()).toContainText("普通");
    await expect(header).not.toContainText("Wiki");
    await expect(header).not.toContainText("所属大类");
    // 标签只是标签：不是链接
    await expect(header.locator("a")).toHaveCount(0);
  });

  test("弹出卡：桌面 720 宽盖在列表上，列表保持原样；手机是整页；Esc 和点遮罩都返回", async ({ page }) => {
    await mount(page, pack);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/?area=quests&qcat=normal&qsize=24");
    const first = Number(await page.locator(".quest-result").first().getAttribute("data-quest-id"));
    const listUrl = page.url();
    await page.locator(`#quest-link-${first}`).click();
    const card = page.locator(".quest-modal");
    await expect(card).toBeVisible();
    expect((await card.boundingBox())!.width).toBe(720);
    // 列表还在下面（没有被卸载）
    await expect(page.locator(`#quest-link-${first}`)).toBeAttached();
    // 桌面：右上角圆形「×」，没有「返回」（手机才有顶栏返回）
    await expect(page.getByRole("button", { name: "关闭", exact: true })).toBeVisible();
    await expect(page.locator("#quest-back")).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await expect(page).toHaveURL(listUrl);
    await expect(page.locator(`#quest-link-${first}`)).toBeFocused();
    // 点遮罩（卡片外）也是返回
    await page.locator(`#quest-link-${first}`).click();
    await expect(card).toBeVisible();
    await page.mouse.click(8, 8);
    await expect(card).toHaveCount(0);
    await expect(page).toHaveURL(listUrl);
    // 手机：整页（C14）——没有全屏遮罩，顶栏和页脚保留，左上是文字「‹ 返回」
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(`#quest-link-${first}`).click();
    await expect(page.locator(".quest-page")).toBeVisible();
    await expect(page.locator(".quest-modal-overlay")).toHaveCount(0);
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toBeAttached();
    const back = page.locator("#quest-back");
    await expect(back).toHaveText("返回");
    const at = (await back.boundingBox())!;
    expect(at.x).toBeLessThan(40);
    expect(at.y).toBeLessThan(120);
    // 返回键回到列表，原 URL
    await back.click();
    await expect(page.locator(".quest-page")).toHaveCount(0);
    await expect(page).toHaveURL(listUrl);
    await expect(page.locator(`#quest-link-${first}`)).toBeVisible();
  });

  test("从列表进详情，返回恢复原大类、搜索、页码与滚动，前进后退走浏览器历史", async ({ page }) => {
    await mount(page, pack);
    await page.goto("/?area=quests&qcat=normal&qsize=24");
    await page.locator("#quest-search").fill("的");
    await expect(page).toHaveURL(/qq=/);
    await page.getByRole("navigation", { name: "任务分页" }).getByRole("button", { name: "下一页" }).click();
    await expect(page).toHaveURL(/qpage=2/);
    const ids = await page.locator(".quest-result").evaluateAll((list) => list.map((row) => Number((row as HTMLElement).dataset.questId)));
    await page.evaluate(() => window.scrollTo(0, 200));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    const before = await page.evaluate(() => window.scrollY);
    const listUrl = page.url();
    const target = ids[3];
    await page.locator(`#quest-link-${target}`).click();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(target));
    expect(params(page).get("qcat")).toBe("normal");
    await expect(title(page)).toBeFocused();
    // the list stays under the card: same scroll, nothing re-rendered
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 40);
    // the in-page button goes back through history, so the list comes back as it was
    await page.getByRole("button", { name: "关闭", exact: true }).click();
    await expect(page).toHaveURL(listUrl);
    await expect(page.locator("#quest-search")).toHaveValue("的");
    expect(await page.locator(".quest-result").evaluateAll((list) => list.map((row) => Number((row as HTMLElement).dataset.questId)))).toEqual(ids);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 40);
    await expect(page.locator(`#quest-link-${target}`)).toBeFocused();
    // forward re-opens the detail, back returns again
    await page.goForward();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(target));
    await page.goBack();
    await expect(page).toHaveURL(listUrl);
  });

  test("直接后续：点后继，再返回仍在原大类与原任务", async ({ page }) => {
    await mount(page, pack);
    const normal = category("normal").id;
    const start = quests.find(
      (quest) =>
        quest.categories.includes(normal) &&
        quest.successors.some((next) => next.state === "resolved" && questById.get(next.questId)?.categories.includes(normal)),
    )!;
    const next = start.successors.find((link) => link.state === "resolved" && questById.get(link.questId)?.categories.includes(normal))!;
    await openQuest(page, start.id, "&qcat=normal");
    const link = section(page, "successors").locator(`li[data-quest-id="${next.questId}"] a`);
    await expect(link).toHaveText(name(next.questId));
    await link.click();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(next.questId));
    expect(params(page).get("qcat")).toBe("normal");
    await expect(title(page)).toHaveText(name(next.questId));
    await page.goBack();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(start.id));
    expect(params(page).get("qcat")).toBe("normal");
    await expect(title(page)).toHaveText(start.name);
    await page.goForward();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(next.questId));
  });

  test("详情字号与手机任务链节点（C-N1、C24）：标签 14、值 15；手机节点编号在名称下一行", async ({ page }) => {
    await mount(page, pack);
    const fork = chains.find((chain) => chain.nodes.length > 100)!;
    const current = fork.edges[40].to;
    await openQuest(page, current);
    const row = detail(page).locator("div.quest-row").first();
    await expect(row.locator("dt")).toHaveCSS("font-size", "14px");
    await expect(row.locator("dd")).toHaveCSS("font-size", "15px");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: `查看任务链（${fork.nodes.length} 项）` }).click();
    const here = page.locator('.quest-chain-node[aria-current="step"]');
    await expect(here).toBeVisible();
    const lines = await here.evaluate((el) => {
      const name = el.firstElementChild!.getBoundingClientRect();
      const id = el.querySelector("small")!.getBoundingClientRect();
      return { idBelow: id.top >= name.bottom - 1, idLeft: id.left - name.left };
    });
    expect(lines.idBelow).toBe(true);
    expect(Math.abs(lines.idLeft)).toBeLessThanOrEqual(1);
  });

  test("任务链：「查看任务链（N 项）」默认收起，展开按层竖排，当前节点深底白字，分叉与合流保留成边", async ({ page }) => {
    await mount(page, pack);
    const fork = chains.find((chain) => chain.nodes.length > 100)!;
    const current = fork.edges[40].to;
    await openQuest(page, current);
    const toggle = page.getByRole("button", { name: `查看任务链（${fork.nodes.length} 项）` });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#quest-chain-panel")).toHaveCount(0);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(params(page).get("qchain")).toBe("1");
    const nodes = page.locator(".quest-chain-node");
    await expect(nodes).toHaveCount(fork.nodes.length);
    const here = page.locator('.quest-chain-node[aria-current="step"]');
    await expect(here).toHaveCount(1);
    await expect(here).toHaveAttribute("data-quest-id", String(current));
    await expect(here).toBeInViewport();
    // 当前节点深底白字，其余节点不是
    const colours = async (locator: ReturnType<Page["locator"]>) =>
      locator.evaluate((el) => {
        const style = getComputedStyle(el);
        return { background: style.backgroundColor, color: style.color };
      });
    const dark = await colours(here);
    const other = await colours(nodes.filter({ hasNot: page.locator('[aria-current="step"]') }).first());
    expect(dark.background).not.toBe(dark.color);
    expect(dark.background).not.toBe(other.background);
    // the current node is not a link to itself; the others are
    await expect(here.locator("a")).toHaveCount(0);
    await expect(nodes.locator("a")).toHaveCount(fork.nodes.length - 1);
    // 层竖排：每层一行，层按顺序从上到下
    const layerTops = await page.locator(".quest-chain-layer").evaluateAll((list) => list.map((el) => el.getBoundingClientRect().top));
    expect(layerTops).toEqual([...layerTops].sort((a, b) => a - b));
    // forks keep every branch as an edge: data-to lists them all
    const out = new Map<number, number[]>();
    for (const edge of fork.edges) out.set(edge.from, [...(out.get(edge.from) ?? []), edge.to]);
    const [forkId, branches] = [...out].find(([, list]) => list.length > 1)!;
    await expect(page.locator(`.quest-chain-node[data-quest-id="${forkId}"]`)).toHaveAttribute("data-to", branches.join(","));
    // 每条边都画了；跨层（跳过中间层）的边走右侧，数量与模型一致
    const layers = chainLayers(fork, current, lookup);
    const layerOf = new Map(layers.flatMap((layer) => layer.nodes.map((node) => [node.id, layer.layer] as const)));
    const skipping = fork.edges.filter((edge) => layerOf.get(edge.to)! - layerOf.get(edge.from)! > 1).length;
    await expect(page.locator("path.quest-chain-edge")).toHaveCount(fork.edges.length);
    await expect(page.locator('path.quest-chain-edge[data-skip="true"]')).toHaveCount(skipping);
    // 「任务链」小标题；「查看任务链」是胶囊按钮，箭头在文字右边（C24、C25）
    await expect(page.locator("#quest-chain-panel").getByRole("heading", { name: "任务链", level: 3 })).toBeVisible();
    const pill = await toggle.evaluate((el) => ({
      radius: parseFloat(getComputedStyle(el).borderTopLeftRadius),
      height: el.getBoundingClientRect().height,
      iconAfterText: el.lastElementChild?.tagName.toLowerCase() === "svg",
    }));
    expect(pill.radius).toBeGreaterThanOrEqual(pill.height / 2 - 1);
    expect(pill.iconAfterText).toBe(true);
    // 单节点层的节点桌面 320 宽（原型 odfPK；并排分支各占一格），名称靠左、编号靠右
    const widest = await page.locator('.quest-chain-layer > ul[data-count="1"] > li').evaluateAll((list) => Math.max(...list.map((el) => el.getBoundingClientRect().width)));
    expect(widest).toBeLessThanOrEqual(322);
    const sides = await here.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const name = el.firstElementChild!.getBoundingClientRect();
      const id = el.querySelector("small")!.getBoundingClientRect();
      return { nameLeft: name.left - box.left, idRight: box.right - id.right };
    });
    expect(sides.nameLeft).toBeLessThan(24);
    expect(sides.idRight).toBeLessThan(24);
    // 跨层边从起点节点右侧引出、连到目标节点右侧
    if (skipping > 0) {
      const edge = fork.edges.find((e) => layerOf.get(e.to)! - layerOf.get(e.from)! > 1)!;
      const geometry = await page.evaluate(
        ({ from, to }) => {
          const base = document.querySelector(".quest-chain-graph")!.getBoundingClientRect();
          const right = (id: number) =>
            document.querySelector(`.quest-chain-node[data-quest-id="${id}"]`)!.getBoundingClientRect().right - base.left;
          const d = document.querySelector(`path[data-edge="${from}-${to}"]`)!.getAttribute("d")!;
          const numbers = d.match(/-?d+(.d+)?/g)!.map(Number);
          return { startX: numbers[0], endX: numbers[numbers.length - 1], fromRight: right(from), toRight: right(to) };
        },
        { from: edge.from, to: edge.to },
      );
      expect(Math.abs(geometry.startX - geometry.fromRight)).toBeLessThan(2);
      expect(Math.abs(geometry.endX - geometry.toRight)).toBeLessThan(2);
    }
    // a merge lists all of its predecessors
    const merging = chains.find((chain) => {
      const into = new Map<number, number>();
      for (const edge of chain.edges) into.set(edge.to, (into.get(edge.to) ?? 0) + 1);
      return [...into.values()].some((count) => count > 1);
    })!;
    const into = new Map<number, number[]>();
    for (const edge of merging.edges) into.set(edge.to, [...(into.get(edge.to) ?? []), edge.from]);
    const [mergeId, parents] = [...into].find(([, list]) => list.length > 1)!;
    await openQuest(page, mergeId, "&qchain=1");
    const mergeNode = page.locator(`.quest-chain-node[data-quest-id="${mergeId}"]`);
    await expect(mergeNode).toHaveAttribute("data-from", parents.join(","));
    await expect(mergeNode).toHaveCount(1);
    // 不再写「链首／合流／分叉」等说明字
    await expect(page.locator("#quest-chain-panel")).not.toContainText(/合流自|分叉到|链首|（当前）/);
  });

  test("任务链里点节点，浏览器返回回到原任务，链保持展开", async ({ page }) => {
    await mount(page, pack);
    const chain = chains.find((candidate) => candidate.nodes.length > 100)!;
    const start = chain.edges[10].from;
    const next = chain.edges.find((edge) => edge.from === start)!.to;
    await openQuest(page, start, "&qchain=1");
    await page.locator(`.quest-chain-node[data-quest-id="${next}"] a`).click();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(next));
    await expect(page.locator('.quest-chain-node[aria-current="step"]')).toHaveAttribute("data-quest-id", String(next));
    await page.goBack();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(start));
    await expect(page.locator('.quest-chain-node[aria-current="step"]')).toHaveAttribute("data-quest-id", String(start));
    await expect(page.getByRole("button", { name: /查看任务链/ })).toHaveAttribute("aria-expanded", "true");
    // the reader's scroll position (inside the card) comes back with the earlier quest, not a jump to the top
    const card = page.locator(".quest-dialog");
    await card.evaluate((el) => el.scrollTo(0, 700));
    await expect.poll(() => card.evaluate((el) => el.scrollTop)).toBeGreaterThan(600);
    const scrolled = await card.evaluate((el) => el.scrollTop);
    await page.locator(`.quest-chain-node[data-quest-id="${next}"] a`).evaluate((link) => (link as HTMLElement).click());
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(next));
    await page.goBack();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(start));
    await expect.poll(() => card.evaluate((el) => el.scrollTop)).toBeGreaterThan(scrolled - 60);
    // collapsing is a state change, not a navigation away
    await page.getByRole("button", { name: /查看任务链/ }).click();
    await expect(page.locator("#quest-chain-panel")).toHaveCount(0);
    expect(params(page).has("qchain")).toBe(false);
  });

  test("任务链里刚滚完就点节点（同一帧内），返回后滚动位置仍回来", async ({ page }) => {
    await mount(page, pack);
    const chain = chains.find((candidate) => candidate.nodes.length > 100)!;
    const start = chain.edges[10].from;
    const next = chain.edges.find((edge) => edge.from === start)!.to;
    await openQuest(page, start, "&qchain=1");
    const card = page.locator(".quest-dialog");
    // 滚动和点击发生在同一个任务里：浏览器还没来得及派发 scroll 事件，历史记录里的滚动位置只能在点击时现取。
    const scrolled = await page.evaluate((id) => {
      const el = document.querySelector<HTMLElement>(".quest-dialog")!;
      el.scrollTo(0, 700);
      const top = el.scrollTop;
      document.querySelector<HTMLElement>(`.quest-chain-node[data-quest-id="${id}"] a`)!.click();
      return top;
    }, next);
    expect(scrolled).toBeGreaterThan(600);
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(next));
    await page.goBack();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(start));
    await expect.poll(() => card.evaluate((el) => el.scrollTop)).toBeGreaterThan(scrolled - 60);
  });

  test("目录型大类：上一项／下一项来自 #4 目录模型的阅读顺序，不是前置", async ({ page }) => {
    await mount(page, pack);
    const stops = stopsOf(catalogs.find((row) => row.id === category("main").id)!);
    const middle = stops[5];
    await openQuest(page, middle.questId, "&qcat=main");
    const nav = page.getByRole("navigation", { name: "上一项与下一项" });
    await expect(nav.locator(".quest-neighbor-previous a")).toContainText(name(stops[4].questId));
    await expect(nav.locator(".quest-neighbor-next a")).toContainText(name(stops[6].questId));
    await expect(nav).not.toContainText("不等于前置关系");
    // 底部：上一项／下一项在所有分区之后
    const last = await sectionKeys(page);
    expect(last.length).toBeGreaterThan(0);
    const navTop = (await nav.boundingBox())!.y;
    const lastTop = (await section(page, last[last.length - 1]).boundingBox())!.y;
    expect(navTop).toBeGreaterThan(lastTop);
    await nav.locator(".quest-neighbor-next a").click();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(stops[6].questId));
    expect(params(page).get("qcat")).toBe("main");
    // the position is the directory's own (qg / qs / qsel), so the directory opens right there
    expect(params(page).get("qsel")).toBe(stops[6].key);
    expect(params(page).get("qg")).toBe(String(stops[6].groupIndex));
    await page.goBack();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(middle.questId));
    // the very first quest has no 上一项
    await openQuest(page, stops[0].questId, "&qcat=main");
    await expect(page.locator(".quest-neighbor-previous")).toHaveCount(0);
    await expect(page.locator(".quest-neighbor-next")).toHaveCount(1);
    // paged-list categories have no reading order
    const everyday = questIndex.find((row) => row.categories.includes(category("everyday").id))!;
    await openQuest(page, everyday.id, "&qcat=everyday");
    await expect(page.locator(".quest-neighbors")).toHaveCount(0);
  });

  test("传奇里被多个职业共用的任务：用 qsel 位置区分，上一项／下一项跟着所在职业走", async ({ page }) => {
    await mount(page, pack);
    const stops = stopsOf(catalogs.find((row) => row.id === category("legend1").id)!);
    const shared = stops.find((stop, at) => {
      const other = stops.findIndex((candidate) => candidate.questId === stop.questId);
      return other !== at && at > 0 && other > 0 && stops[other - 1].questId !== stops[at - 1].questId && !!questById.get(stop.questId) && !!questById.get(stops[at - 1].questId) && !!questById.get(stops[other - 1].questId);
    })!;
    const second = stops.indexOf(shared);
    const first = stops.findIndex((stop) => stop.questId === shared.questId);
    expect(first).toBeLessThan(second);
    await openQuest(page, shared.questId, `&qcat=legend1&qsel=${encodeURIComponent(shared.key)}`);
    await expect(page.locator(".quest-neighbor-previous a")).toContainText(name(stops[second - 1].questId));
    // without a position the first occurrence decides
    await openQuest(page, shared.questId, "&qcat=legend1");
    await expect(page.locator(".quest-neighbor-previous a")).toContainText(name(stops[first - 1].questId));
  });

  test("从目录进详情：点任务行直接开详情 → 上一项／下一项 → 返回仍在目录的原位置", async ({ page }) => {
    await mount(page, pack);
    const stops = stopsOf(catalogs.find((row) => row.id === category("main").id)!);
    await page.goto("/?area=quests&qcat=main");
    const target = stops[3];
    const directoryUrl = page.url();
    await page.locator(`[id="quest-stop-${target.key}"]`).click();
    await expect(page).toHaveURL(/qsel=/);
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(target.questId));
    await expect(page.locator(".quest-neighbor-previous a")).toContainText(name(stops[2].questId));
    await page.locator(".quest-neighbor-next a").click();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(stops[4].questId));
    await page.goBack();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(target.questId));
    // the in-page button goes back to the directory the reader came from
    await page.getByRole("button", { name: "关闭", exact: true }).click();
    await expect(page).toHaveURL(directoryUrl);
    await expect(page.locator(`[id="quest-stop-${target.key}"]`)).toBeFocused();
  });

  test("验收样例（C19）：远程提交标记写原值；NPC 行写「名(#编号) 地图(x,y)」，没有摆放只写名与编号，没有 NPC 编号不画行", async ({ page }) => {
    await mount(page, pack);
    const row = (label: string) =>
      section(page, "submission").locator("div.quest-row", { has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) });
    const line = (npc: { name: string | null; id: number; positions: { mapName: string | null; x: number; y: number }[] }) => {
      const head = `${npc.name ?? "—"}(#${npc.id})`;
      // 同场景同坐标的重复摆放只写一次（C-R4-4）
      const places = [...new Set(npc.positions.map((at) => `${at.mapName ?? "—"}(${at.x},${at.y})`))];
      return places.length ? `${head} ${places.join("、")}` : head;
    };
    // 901000007：远程提交标记 1、没有提交 NPC（不画 NPC 行）、有上一项和下一项
    await openQuest(page, 901000007, "&qcat=main");
    await expect(row("远程提交标记").locator("dd")).toHaveText("1");
    await expect(row("提交 NPC")).toHaveCount(0);
    await expect(section(page, "submission").locator("dt", { hasText: "提交坐标" })).toHaveCount(0);
    await expect(section(page, "submission")).not.toContainText("配置原值");
    await expect(page.locator(".quest-neighbor-previous a")).toHaveCount(1);
    await expect(page.locator(".quest-neighbor-next a")).toHaveCount(1);
    // 提交 NPC 有摆放：一行写完，不再有单独的坐标行；地图名与坐标来自资料包
    const placed = quests.find((quest) => quest.submission.npc.state === "resolved" && quest.submission.npc.positions.some((at) => at.mapName !== null) && quest.categories.includes(category("normal").id))!;
    const placedNpc = placed.submission.npc as Extract<typeof placed.submission.npc, { state: "resolved" }>;
    await openQuest(page, placed.id, "&qcat=normal");
    await expect(row("提交 NPC").locator("dd")).toHaveText(line(placedNpc));
    await expect(section(page, "submission").locator("dt", { hasText: "提交坐标" })).toHaveCount(0);
    // 24710002：NPC 在资料里，没有摆放 → 只写名与编号，不写坐标
    await openQuest(page, 24710002, "&qcat=activity");
    const bare = quests.find((quest) => quest.id === 24710002)!.submission.npc as Extract<typeof placed.submission.npc, { state: "resolved" }>;
    expect(bare.positions).toEqual([]);
    await expect(row("提交 NPC").locator("dd")).toHaveText(line(bare));
    await expect(row("提交 NPC").locator("dd")).not.toContainText("(" + "0,");
    // 领取 NPC：每个候选一格，一格写完；没有「领取坐标」行
    const giver = quests.find((quest) => quest.giver.candidates.some((npc) => npc.positions.length > 0) && quest.categories.includes(category("normal").id))!;
    await openQuest(page, giver.id, "&qcat=normal");
    await expect(section(page, "conditions").locator("dt", { hasText: "领取坐标" })).toHaveCount(0);
    const giverRow = section(page, "conditions").locator("div.quest-row", { has: page.locator("dt", { hasText: /^领取 NPC$/ }) });
    await expect(giverRow.locator(".quest-piece")).toHaveText(giver.giver.candidates.map((npc) => line({ name: npc.name, id: npc.npcId, positions: npc.positions })));
  });

  test("直接后续只写名称和编号，不写来源；底部上一项／下一项没有上一项时左边留空", async ({ page }) => {
    await mount(page, pack);
    const withNext = quests.find((quest) => quest.successors.length > 0)!;
    await openQuest(page, withNext.id);
    for (const item of await section(page, "successors").locator("li").all()) {
      await expect(item).not.toContainText(/前置关系|显式后续|来源/);
      await expect(item).toContainText(/#\d+/);
    }
    const stops = stopsOf(catalogs.find((row) => row.id === category("main").id)!);
    await openQuest(page, stops[0].questId, "&qcat=main");
    const next = page.locator(".quest-neighbor-next");
    await expect(page.locator(".quest-neighbor-previous")).toHaveCount(0);
    // 只有下一项时它仍在右列（左边是空的）
    const box = (await next.boundingBox())!;
    const nav = (await page.locator(".quest-neighbors ul").boundingBox())!;
    expect(box.x).toBeGreaterThan(nav.x + nav.width / 2 - 2);
  });

  test("资料包里没有的任务：说明不在资料包，不说已删除，也不当成空页", async ({ page }) => {
    await mount(page, pack);
    await page.goto("/?area=quests&quest=999999999");
    await expect(page.getByText("这个资料包里没有此任务")).toBeVisible();
    await expect(page.getByText("编号 #999999999 不在当前资料包的任务里。")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("不表示");
    await expect(detail(page)).toHaveCount(0);
    await page.getByRole("button", { name: "关闭", exact: true }).click();
    await expect(page).not.toHaveURL(/quest=/);
  });

  test("深链：地址里的大类不属于该任务时，打开表序最前的所属大类", async ({ page }) => {
    await mount(page, pack);
    const quest = quests.find((candidate) => candidate.categories.includes(category("normal").id))!;
    await openQuest(page, quest.id, "&qcat=main");
    await expect(detail(page).locator(".quest-tag").first()).toContainText("普通");
    await page.reload();
    await expect(title(page)).toHaveText(quest.name);
  });

  test("离开任务区时清掉详情参数", async ({ page }) => {
    await mount(page, pack);
    const quest = quests.find((candidate) => candidate.chainId !== null && candidate.categories.includes(category("normal").id))!;
    await openQuest(page, quest.id, "&qchain=1&qg=0&qsel=0:1");
    // 弹出卡盖住外壳（外壳此时是 inert）：先返回，再换功能
    expect(await page.locator("#shell-nav-items").evaluate((el) => !!el.closest("[inert]"))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.locator(".quest-modal")).toHaveCount(0);
    expect(params(page).has("quest")).toBe(false);
    await page.locator("#shell-nav-items").click();
    await expect(page.getByRole("heading", { name: "道具图鉴" })).toBeVisible();
    expect(params(page).get("area")).toBe("items");
    for (const key of ["quest", "qchain", "qcat", "qg", "qsel"]) expect(params(page).has(key), key).toBe(false);
    await page.goBack();
    expect(params(page).get("area")).toBe("quests");
    expect(params(page).has("quest")).toBe(false);
    await page.goBack();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(quest.id));
  });

  test("资料损坏、未接入：详情不显示成空页", async ({ page }) => {
    await mount(page, null);
    await page.goto("/?area=quests&quest=101100");
    await expect(page.locator("#data-status")).toHaveText("—");
    await expect(detail(page)).toHaveCount(0);
    const broken = buildQuestsPackage();
    const shardPath = `${broken.base}quests/0.json`;
    const shard = Buffer.from(broken.files.get(shardPath)!);
    shard[shard.length - 3] ^= 1;
    broken.files.set(shardPath, shard);
    const second = await page.context().newPage();
    await mount(second, broken);
    const first = quests[0].id;
    await second.goto(`/?area=quests&quest=${first}`);
    await expect(second.getByRole("alert").filter({ hasText: "任务资料加载失败" })).toBeVisible();
    await expect(second.getByRole("button", { name: "重试" }).first()).toBeVisible();
    await expect(second.locator("article.quest-detail")).toHaveCount(0);
    await expect(second.getByText("这个资料包里没有此任务")).toHaveCount(0);
  });

  test("手机窄屏：详情不横向溢出，键盘可展开任务链并回到列表", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mount(page, pack);
    const chain = chains.find((candidate) => candidate.nodes.length > 100)!;
    const id = chain.edges[60].to;
    await openQuest(page, id);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    const toggle = page.getByRole("button", { name: /查看任务链/ });
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator('.quest-chain-node[aria-current="step"]')).toBeInViewport();
    expect(await overflow()).toBeLessThanOrEqual(0);
    // touch targets are at least 44px tall
    for (const locator of [toggle, page.locator("#quest-back")]) {
      const box = (await locator.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(43.5);
    }
    // tab order reaches a chain link, and Enter follows it
    const link = page.locator(".quest-chain-node a").first();
    await link.focus();
    await expect(link).toBeFocused();
    const target = Number(await link.getAttribute("data-quest-id"));
    await page.keyboard.press("Enter");
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(target));
    await page.goBack();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(id));
    // neighbours and rewards stay inside the screen as well
    const main = catalogs.find((row) => row.id === category("main").id)!;
    const sample = main.groups[0].children[0].members[2].questId;
    await openQuest(page, sample, "&qcat=main");
    await expect(page.locator(".quest-neighbors")).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
  });
});
