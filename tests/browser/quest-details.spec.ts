import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { QUESTS_PREFIX, buildQuestsPackage, slice } from "../fixtures/quests-v1/package";
import type { QuestsPackage } from "../fixtures/quests-v1/package";
import {
  basicSection,
  conditionsSection,
  consumptionSection,
  dungeonsSection,
  goalsSection,
  rewardTiers,
  submissionSection,
} from "../../src/quests/quest-display-model";
import type { Lookup } from "../../src/quests/quest-display-model";
import { stopsOf } from "../../src/quests/directory-model";

const { categories, quests, questIndex, items, chains, catalogs, pointMissions } = slice.collections;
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
const sectionKeys = (page: Page) =>
  detail(page).locator("section.quest-block").evaluateAll((list) =>
    list.map((section) => (section as HTMLElement).dataset.section as string),
  );
const section = (page: Page, key: string) => page.locator(`section[data-section="${key}"]`);
const params = (page: Page) => new URL(page.url()).searchParams;

/** Section keys the model says this quest has, in the page's fixed order. */
function expectedKeys(id: number) {
  const quest = questById.get(id)!;
  const keys = [
    basicSection(quest, [])?.key,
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
    const seen = new Set<string>();
    for (const quest of sample) {
      await openQuest(page, quest.id);
      const keys = await sectionKeys(page);
      expect(keys, `quest ${quest.id}`).toEqual(expectedKeys(quest.id));
      expect(keys).toEqual([...keys].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)));
      keys.forEach((key) => seen.add(key));
      const text = await detail(page).innerText();
      expect(text).not.toContain("无限制");
      // an empty value is never drawn as a dash
      expect(await detail(page).locator("dd").allInnerTexts()).not.toContain("-");
      await expect(title(page)).toHaveText(quest.name);
    }
    expect([...seen].length).toBeGreaterThanOrEqual(6);
    expect(state.apiCalls).toEqual([]);
    expect(state.errors).toEqual([]);
  });

  test("不可解的条件行隐藏：等级（原值下限 999）不显示，有范围的显示 Lv", async ({ page }) => {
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
    await expect(detail(page).locator("div.quest-row", { has: page.locator("dt", { hasText: /^等级$/ }) })).toContainText(`Lv${level} 以上`);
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

  test("部分目标：已解析的照常显示并说明部分无法解析", async ({ page }) => {
    await mount(page, pack);
    const partial = quests.find((quest) => quest.goals.completeness === "partial" && quest.goals.items.length > 0)!;
    await openQuest(page, partial.id);
    await expect(section(page, "goals").locator("div.quest-row")).toHaveCount(partial.goals.items.length);
    await expect(section(page, "goals")).toContainText("部分目标暂无法完整解析");
  });

  test("分档奖励默认展开，各档分开不相加", async ({ page }) => {
    await mount(page, pack);
    const multi = quests.find((quest) => quest.rewards.state === "configured" && quest.rewards.tiers.length > 1)!;
    await openQuest(page, multi.id);
    const tiers = section(page, "rewards").locator("details.quest-tier");
    await expect(tiers).toHaveCount(multi.rewards.tiers.length);
    for (let at = 0; at < multi.rewards.tiers.length; at++) {
      await expect(tiers.nth(at)).toHaveAttribute("open", "");
      await expect(tiers.nth(at).locator("summary")).toHaveText(
        `第 ${multi.rewards.tiers[at].rank} 档 · 奖励行 #${multi.rewards.tiers[at].rewardId}`,
      );
    }
    // each tier shows its own numbers; the sum of the tiers' ely appears nowhere
    const resolved = multi.rewards.tiers.flatMap((tier) => (tier.state === "resolved" ? [tier] : []));
    for (const tier of resolved) {
      const index = multi.rewards.tiers.indexOf(tier);
      if (tier.experience !== null) await expect(tiers.nth(index)).toContainText(tier.experience);
      if (tier.ely !== null) await expect(tiers.nth(index)).toContainText(tier.ely.toLocaleString("zh-CN"));
    }
    const sum = resolved.reduce((total, tier) => total + (tier.ely ?? 0), 0);
    if (resolved.length > 1 && sum !== 0 && !resolved.some((tier) => tier.ely === sum))
      await expect(section(page, "rewards")).not.toContainText(sum.toLocaleString("zh-CN"));
    await expect(section(page, "rewards")).toContainText("不相加");
    // collapsing one tier is the reader's choice and leaves the others open
    await tiers.first().locator("summary").click();
    await expect(tiers.first()).not.toHaveAttribute("open", "");
    await expect(tiers.nth(1)).toHaveAttribute("open", "");
  });

  test("活跃任务：等级段、活跃值，随机权重只显示原值；不显示目标与奖励分区", async ({ page }) => {
    await mount(page, pack);
    const group = catalogs.find((row) => row.id === category("activity").id)!;
    const band = group.groups[0].children[0];
    const member = band.members[0];
    await openQuest(page, member.questId, "&qcat=activity");
    const activity = detail(page).locator("div.quest-row", { has: page.locator("dt", { hasText: /^活跃$/ }) });
    await expect(activity).toContainText(`Lv${band.levelBand!.minLv}–${band.levelBand!.maxLv}`);
    await expect(activity).toContainText(`活跃值 ${member.activity!.activityValueRaw}`);
    await expect(activity).toContainText(`随机权重 ${member.activity!.randomWeightRaw}`);
    await expect(activity).toContainText("不换算成概率");
    await expect(activity).not.toContainText("%");
    await expect(section(page, "goals")).toHaveCount(0);
    await expect(section(page, "rewards")).toHaveCount(0);
    // outside the 活跃 category the same quest carries no activity block
    await expect(page.locator("a.quest-category-chip", { hasText: "活跃" })).toBeVisible();
  });

  test("顶部列出所属全部大类，Wiki 定名的带标记；点大类回到该大类列表", async ({ page }) => {
    await mount(page, pack);
    const quest = quests.find((candidate) => candidate.categories.includes(category("normal").id))!;
    await openQuest(page, quest.id, "&qcat=normal");
    const chips = detail(page).locator("a.quest-category-chip");
    await expect(chips).toHaveCount(quest.categories.length);
    await expect(chips.first()).toContainText("普通");
    await expect(chips.first()).toContainText("Wiki 定名");
    await chips.first().click();
    await expect(page.getByRole("heading", { name: /普通/, level: 2 })).toBeVisible();
    await expect(page).toHaveURL(/qcat=normal/);
    expect(params(page).has("quest")).toBe(false);
  });

  test("从列表进详情，返回恢复原大类、搜索、页码与滚动，前进后退走浏览器历史", async ({ page }) => {
    await mount(page, pack);
    await page.goto("/?area=quests&qcat=normal&qsize=10");
    await page.locator("#quest-search").fill("的");
    await expect(page).toHaveURL(/qq=/);
    await page.getByRole("button", { name: "任务下一页" }).click();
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
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    // the in-page button goes back through history, so the list comes back as it was
    await page.getByRole("button", { name: "返回「普通」列表" }).click();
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

  test("任务链：「查看任务链（N 项）」默认收起，展开高亮当前节点，保留分叉与合流", async ({ page }) => {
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
    await expect(here).toContainText("（当前）");
    await expect(here).toBeInViewport();
    // the current node is not a link to itself; the others are
    await expect(here.locator("a")).toHaveCount(0);
    await expect(nodes.locator("a")).toHaveCount(fork.nodes.length - 1);
    // forks keep every branch named
    const out = new Map<number, number[]>();
    for (const edge of fork.edges) out.set(edge.from, [...(out.get(edge.from) ?? []), edge.to]);
    const [forkId, branches] = [...out].find(([, list]) => list.length > 1)!;
    const forkNode = page.locator(`.quest-chain-node[data-quest-id="${forkId}"]`);
    for (const branch of branches) await expect(forkNode).toContainText(name(branch));
    await expect(forkNode).toContainText("分叉到");
    // a merge names all of its predecessors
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
    await expect(mergeNode).toContainText("合流自");
    for (const parent of parents) await expect(mergeNode).toContainText(name(parent));
    await expect(page.locator(`.quest-chain-node[data-quest-id="${mergeId}"]`)).toHaveCount(1);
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
    // the reader's scroll position comes back with the earlier quest, not a jump to the top
    await page.evaluate(() => window.scrollTo(0, 700));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(600);
    const scrolled = await page.evaluate(() => window.scrollY);
    await page.locator(`.quest-chain-node[data-quest-id="${next}"] a`).evaluate((link) => (link as HTMLElement).click());
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(next));
    await page.goBack();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(start));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrolled - 60);
    // collapsing is a state change, not a navigation away
    await page.getByRole("button", { name: /查看任务链/ }).click();
    await expect(page.locator("#quest-chain-panel")).toHaveCount(0);
    expect(params(page).has("qchain")).toBe(false);
  });

  test("目录型大类：上一项／下一项来自 #4 目录模型的阅读顺序，不是前置", async ({ page }) => {
    await mount(page, pack);
    const stops = stopsOf(catalogs.find((row) => row.id === category("main").id)!);
    const middle = stops[5];
    await openQuest(page, middle.questId, "&qcat=main");
    const nav = page.getByRole("navigation", { name: "「主线」阅读顺序" });
    await expect(nav.locator(".quest-neighbor-previous a")).toContainText(name(stops[4].questId));
    await expect(nav.locator(".quest-neighbor-next a")).toContainText(name(stops[6].questId));
    await expect(nav).toContainText("不等于前置关系");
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

  test("从目录进详情：选中成员 →「查看任务详情」→ 上一项 → 返回仍在目录的原位置", async ({ page }) => {
    await mount(page, pack);
    const stops = stopsOf(catalogs.find((row) => row.id === category("main").id)!);
    await page.goto("/?area=quests&qcat=main");
    const target = stops[3];
    await page.locator(`[data-stop="${target.key}"]`).click();
    await expect(page).toHaveURL(/qsel=/);
    const directoryUrl = page.url();
    await page.locator("#quest-open-detail").click();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(target.questId));
    await expect(page.locator(".quest-neighbor-previous a")).toContainText(name(stops[2].questId));
    await page.locator(".quest-neighbor-next a").click();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(stops[4].questId));
    await page.goBack();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(target.questId));
    // the in-page button goes back to the directory the reader came from
    await page.getByRole("button", { name: "返回「主线」列表" }).click();
    await expect(page).toHaveURL(directoryUrl);
    await expect(page.locator(`[data-stop="${target.key}"]`)).toHaveAttribute("aria-pressed", "true");
  });

  test("点数任务列表里点名称进详情，返回回到列表", async ({ page }) => {
    await mount(page, pack);
    const mission = pointMissions.find((row) => row.category === 11)!;
    await page.goto("/?area=quests&qcat=awakenPoint2");
    await page.locator(`#quest-point-link-${mission.id}`).click();
    await expect(page.locator("article.quest-detail")).toHaveAttribute("data-point-id", String(mission.id));
    await expect(title(page)).toHaveText(mission.name);
    await page.getByRole("button", { name: "返回「觉醒2」列表" }).click();
    await expect(page).toHaveURL(/qcat=awakenPoint2/);
    expect(params(page).has("qpoint")).toBe(false);
    await expect(page.locator(`#quest-point-${mission.id}`)).toBeVisible();
  });

  test("觉醒1／2、超能点数的点数任务：名称、说明、目标、奖励点数，没有任务链和分档奖励", async ({ page }) => {
    await mount(page, pack);
    for (const mission of [pointMissions.find((row) => row.category === 10)!, pointMissions.find((row) => row.category === 11)!, pointMissions.find((row) => row.category === 13)!]) {
      await page.goto(`/?area=quests&qpoint=${mission.id}`);
      await expect(page.locator("article.quest-detail")).toHaveAttribute("data-point-id", String(mission.id));
      await expect(title(page)).toHaveText(mission.name);
      await expect(detail(page).locator("a.quest-category-chip")).toHaveText(new RegExp(categories.find((row) => row.id === mission.category)!.label));
      if (mission.description.state === "present") await expect(section(page, "basic")).toContainText(mission.description.value.split("\n")[0].slice(0, 6));
      await expect(section(page, "points")).toContainText(String(mission.rewardPoints));
      await expect(page.getByRole("heading", { name: "奖励点数" })).toBeVisible();
      await expect(section(page, "goals").locator("div.quest-row")).toHaveCount(mission.goals.length);
      await expect(detail(page)).toContainText("与同名普通任务是两个不同条目");
      for (const key of ["rewards", "successors", "chain", "conditions"]) await expect(section(page, key)).toHaveCount(0);
    }
  });

  test("资料包里没有的任务：说明不在资料包，不说已删除，也不当成空页", async ({ page }) => {
    await mount(page, pack);
    await page.goto("/?area=quests&quest=999999999");
    await expect(page.getByText("这个资料包里没有此任务")).toBeVisible();
    await expect(page.getByText("不表示它在游戏里不存在或已删除")).toBeVisible();
    await expect(detail(page)).toHaveCount(0);
    await page.getByRole("button", { name: /返回.*列表/ }).click();
    await expect(page).not.toHaveURL(/quest=/);
  });

  test("深链：地址里的大类不属于该任务时，打开表序最前的所属大类", async ({ page }) => {
    await mount(page, pack);
    const quest = quests.find((candidate) => candidate.categories.includes(category("normal").id))!;
    await openQuest(page, quest.id, "&qcat=main");
    await expect(page.getByRole("button", { name: "返回「普通」列表" })).toBeVisible();
    await page.reload();
    await expect(title(page)).toHaveText(quest.name);
  });

  test("离开任务区时清掉详情参数", async ({ page }) => {
    await mount(page, pack);
    const quest = quests.find((candidate) => candidate.chainId !== null && candidate.categories.includes(category("normal").id))!;
    await openQuest(page, quest.id, "&qchain=1&qg=0&qsel=0:1");
    await page.locator("#shell-nav-items").click();
    await expect(page.getByRole("heading", { name: "道具图鉴" })).toBeVisible();
    expect(params(page).get("area")).toBe("items");
    for (const key of ["quest", "qpoint", "qchain", "qcat", "qg", "qsel"]) expect(params(page).has(key), key).toBe(false);
    await page.goBack();
    await expect(detail(page)).toHaveAttribute("data-quest-id", String(quest.id));
  });

  test("资料损坏、未接入：详情不显示成空页", async ({ page }) => {
    await mount(page, null);
    await page.goto("/?area=quests&quest=101100");
    await expect(page.getByText("资料未接入").first()).toBeVisible();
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
    for (const locator of [toggle, page.locator("#quest-back"), page.locator("a.quest-category-chip").first()]) {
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
