import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { QUESTS_PREFIX, buildQuestsPackage, slice } from "../fixtures/quests-v1/package";
import { leavesOf, stopsOf } from "../../src/quests/directory-model";
import { searchCategory } from "../../src/quests/quest-catalog";

const { categories, catalogs, questIndex, items, chains, pointMissions, activeChests } =
  slice.collections;
const category = (key: string) => categories.find((row) => row.key === key)!;
const catalogOf = (key: string) => catalogs.find((row) => row.id === category(key).id)!;
const indexById = new Map(questIndex.map((row) => [row.id, row]));
const nameOf = (id: number) => indexById.get(id)!.name;
const REWARD = "希丽斯之弓";

async function mount(page: Page) {
  const state = { apiCalls: [] as string[], errors: [] as string[] };
  page.on("pageerror", (error) => state.errors.push(error.message));
  const pack = buildQuestsPackage();
  await page.route("**/*", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.resourceType() === "document") {
      const response = await route.fetch();
      const html = (await response.text()).replace(
        /<meta\b[^>]*name="quests-data-root"[^>]*>/,
        `<meta name="quests-data-root" content="${QUESTS_PREFIX}">`,
      );
      await route.fulfill({ response, body: html });
      return;
    }
    if (path.startsWith(QUESTS_PREFIX)) {
      const bytes = pack.files.get(path);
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

const open = async (page: Page, query = "") => {
  await page.goto(`/?area=quests${query}`);
  await expect(page.getByRole("navigation", { name: "任务大类" })).toBeVisible();
};
const search = (page: Page) => page.locator("#quest-search");
const stops = (page: Page) => page.locator(".quest-stop");
// 列表随任务包异步出现：先等第一行挂上再读（空列表最多等一小会儿）。
const stopIds = async (locator: Locator) => {
  await locator.first().waitFor({ state: "attached", timeout: 3000 }).catch(() => {});
  return locator.evaluateAll((list) => list.map((row) => Number((row as HTMLElement).dataset.questId)));
};
const stopEl = (page: Page, path: string, id: number) =>
  page.locator(`[id="quest-stop-${path}:${id}"]`);
const countOf = async (locator: Locator) =>
  Number(/\d+/.exec((await locator.locator(".quest-count").first().textContent()) ?? "")![0]);

const mainLeaves = leavesOf(catalogOf("main"));
const mainStops = stopsOf(catalogOf("main"));
const reward = questIndex.find((row) => row.name === "代勒族之弓（1）")!;
const rewardStop = mainStops.find((stop) => stop.questId === reward.id)!;
const aux = { chains, items };
const hitIds = (key: string, query: string) =>
  new Set(searchCategory(questIndex, category(key), query, aux).map((row) => row.id));

test.describe("任务目录型大类浏览（真实任务包测试子集，见 tests/fixtures/quests-v1）", () => {
  test("11 个目录型大类和 3 个点数大类都已接入，没有「尚未接入」，也没有零结果冒充", async ({ page }) => {
    const state = await mount(page);
    for (const key of ["main", "side", "class1", "class2", "awaken", "partner", "legend1", "legend2", "relic", "ultra", "activity"]) {
      await open(page, `&qcat=${key}`);
      await expect(stops(page).first(), key).toBeVisible();
      await expect(page.getByText("尚未接入"), key).toHaveCount(0);
      await expect(page.getByText("没有匹配的任务"), key).toHaveCount(0);
      await expect(search(page), key).toBeEnabled();
      await expect(page.locator(".quest-pager, .pager"), key).toHaveCount(0);
    }
    for (const key of ["awakenPoint1", "awakenPoint2", "ultraPoint"]) {
      await open(page, `&qcat=${key}`);
      await expect(page.locator(".quest-point").first(), key).toBeVisible();
      await expect(search(page), key).toBeEnabled();
    }
    expect(state.apiCalls).toEqual([]);
    expect(state.errors).toEqual([]);
  });

  test("主线：章 → 小节 → 任务，按资料包的阅读顺序；换章换小节，不分页", async ({ page }) => {
    await mount(page);
    await open(page);
    const chapters = page.getByRole("group", { name: "章", exact: true });
    const sections = page.getByRole("group", { name: "小节", exact: true });
    await expect(chapters.getByRole("button")).toHaveCount(catalogOf("main").groups.length);
    await expect(chapters.getByRole("button").first()).toHaveAttribute("aria-pressed", "true");
    await expect(sections.getByRole("button")).toHaveCount(catalogOf("main").groups[0].children.length);
    expect(await stopIds(stops(page))).toEqual(mainLeaves[0].members.map((m) => m.questId));
    await expect(page.locator(".quest-group-heading .quest-count")).toHaveText(`成员 ${mainLeaves[0].members.length}`);
    // next section of the same chapter
    await page.locator("#quest-leaf-0\\.1").click();
    await expect(page).toHaveURL(/qs=1/);
    expect(await stopIds(stops(page))).toEqual(mainLeaves[1].members.map((m) => m.questId));
    // next chapter opens its first section
    await page.locator("#quest-group-1").click();
    await expect(page).toHaveURL(/qg=1/);
    await expect(page).not.toHaveURL(/qs=/);
    const second = mainLeaves.find((leaf) => leaf.groupIndex === 1)!;
    expect(await stopIds(stops(page))).toEqual(second.members.map((m) => m.questId));
    await expect(page.locator(".pager")).toHaveCount(0);
    // a garbage position falls back to the first section, not an empty list
    await open(page, "&qg=99&qs=zz");
    expect(await stopIds(stops(page))).toEqual(mainLeaves[0].members.map((m) => m.questId));
  });

  test("验收：主线搜「希丽斯之弓」命中以它为奖励的任务，章计数等于分组命中行数；清空恢复原位置", async ({ page }) => {
    const state = await mount(page);
    // stand on a later chapter and section first
    await open(page, "&qg=1&qs=1");
    await search(page).fill(REWARD);
    await expect(page).toHaveURL(/qq=/);
    await expect(stops(page)).toHaveCount(1);
    await expect(stops(page).first().locator(".game-name")).toHaveText("代勒族之弓（1）");
    // no chapter / section pickers while searching
    await expect(page.getByRole("group", { name: "章", exact: true })).toHaveCount(0);
    await expect(page.locator(".pager")).toHaveCount(0);
    const group = page.locator(".quest-group");
    await expect(group).toHaveCount(1);
    expect(await countOf(group)).toBe(await group.locator(".quest-stop").count());
    await expect(group.locator(".quest-group-heading").first()).toContainText("爱丽丝·里比埃尔");
    await expect(group.locator(".quest-section-heading")).toContainText("1.开启冒险之旅");
    expect(await countOf(group.locator(".quest-section"))).toBe(1);
    await expect(page.getByRole("heading", { name: /主线/ })).toContainText("命中 1");
    // clearing restores the position the browse was at
    await page.getByRole("button", { name: "清空搜索" }).click();
    await expect(page).not.toHaveURL(/qq=/);
    await expect(page).toHaveURL(/qg=1/);
    await expect(page.locator("#quest-leaf-1\\.1")).toHaveAttribute("aria-pressed", "true");
    expect(await stopIds(stops(page))).toEqual(mainLeaves.find((l) => l.path === "1.1")!.members.map((m) => m.questId));
    expect(state.apiCalls).toEqual([]);
    expect(state.errors).toEqual([]);
  });

  test("搜索显示全部命中、按目录分组、不分页；每章每节计数等于其下行数，合计等于标题", async ({ page }) => {
    await mount(page);
    for (const key of ["main", "side", "legend1", "activity"]) {
      const hits = hitIds(key, "的");
      await open(page, `&qcat=${key}`);
      await search(page).fill("的");
      await expect(page).toHaveURL(/qq=/);
      await expect(page.locator(".quest-group").first()).toBeVisible();
      // one pass over the DOM: each group's / section's shown count against the rows under it
      const shownCounts = await page.evaluate(() => {
        const number = (el: Element | null) => Number(/\d+/.exec(el?.textContent ?? "")?.[0]);
        return [...document.querySelectorAll(".quest-group")].map((group) => ({
          shown: number(group.querySelector(".quest-group-heading .quest-count")),
          rows: group.querySelectorAll(".quest-stop").length,
          sections: [...group.querySelectorAll(".quest-section")].map((section) => ({
            shown: number(section.querySelector(".quest-section-heading .quest-count")),
            rows: section.querySelectorAll(".quest-stop").length,
          })),
        }));
      });
      expect(shownCounts.length).toBeGreaterThan(0);
      let rows = 0;
      for (const group of shownCounts) {
        expect(group.shown, `${key} group`).toBe(group.rows);
        for (const section of group.sections) expect(section.shown, `${key} section`).toBe(section.rows);
        expect(group.sections.reduce((sum, section) => sum + section.rows, 0)).toBe(group.rows);
        rows += group.rows;
      }
      await expect(
        page.getByRole("heading", { name: new RegExp(category(key).label) }).first(),
      ).toContainText(`命中 ${rows.toLocaleString("zh-CN")}`);
      expect(rows).toBeGreaterThanOrEqual(hits.size);
      await expect(page.locator(".pager")).toHaveCount(0);
      // no row of another category leaks in
      const shown = new Set(await stopIds(stops(page)));
      expect([...shown].sort((a, b) => a - b)).toEqual([...hits].sort((a, b) => a - b));
    }
  });

  test("搜索无命中说「没有匹配的任务」；搜索框清空按钮、键盘 Enter 提交", async ({ page }) => {
    await mount(page);
    await open(page, "&qcat=partner");
    await search(page).fill("绝对不会有的名字");
    await search(page).press("Enter");
    await expect(page.getByText("没有匹配的任务")).toBeVisible();
    await expect(stops(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /召唤兽激活/ })).toContainText("命中 0");
    await search(page).fill("");
    await expect(page).not.toHaveURL(/qq=/);
    await expect(stops(page).first()).toBeVisible();
  });

  test("上一项／下一项是阅读顺序：选中、前后移动、跨小节；不显示成前置；首末项停用", async ({ page }) => {
    await mount(page);
    await open(page);
    await expect(page.locator(".quest-reading")).toHaveCount(0);
    const [a, b, c] = mainStops;
    await stopEl(page, a.path, a.questId).click();
    await expect(page).toHaveURL(/qsel=/);
    const bar = page.getByRole("group", { name: "阅读位置" });
    await expect(bar).toContainText(nameOf(a.questId));
    await expect(bar).toContainText("按目录阅读顺序，不是任务前置");
    // the only place the bar says 前置 is the sentence that denies it
    await expect(bar.getByText(/前置/)).toHaveCount(1);
    await expect(page.locator("#quest-previous")).toBeDisabled();
    await page.locator("#quest-next").click();
    await expect(stopEl(page, b.path, b.questId)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#quest-previous")).toBeEnabled();
    await page.locator("#quest-next").click();
    await expect(stopEl(page, c.path, c.questId)).toHaveAttribute("aria-pressed", "true");
    await page.locator("#quest-previous").click();
    await expect(stopEl(page, b.path, b.questId)).toHaveAttribute("aria-pressed", "true");
    // the last quest of a section is followed by the first of the next one: the section follows
    const last = mainLeaves[0].members.at(-1)!;
    await stopEl(page, "0.0", last.questId).click();
    await page.locator("#quest-next").click();
    const firstOfNext = mainLeaves[1].members[0];
    await expect(page).toHaveURL(/qs=1/);
    await expect(stopEl(page, "0.1", firstOfNext.questId)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#quest-leaf-0\\.1")).toHaveAttribute("aria-pressed", "true");
    // the very last stop has no next
    const end = mainStops.at(-1)!;
    await open(page, `&qg=${end.groupIndex}&qs=${end.childIndex}&qsel=${encodeURIComponent(end.key)}`);
    await expect(page.locator("#quest-next")).toBeDisabled();
    await page.locator("#quest-clear-selection").click();
    await expect(page.locator(".quest-reading")).toHaveCount(0);
    await expect(page).not.toHaveURL(/qsel/);
  });

  test("验收：搜到的任务按「下一项」去不命中的项，清除搜索显示完整章节；后退恢复搜索与选中", async ({ page }) => {
    await mount(page);
    await open(page);
    await search(page).fill(REWARD);
    await expect(stops(page)).toHaveCount(1);
    await stopEl(page, rewardStop.path, reward.id).click();
    const searched = page.url();
    expect(searched).toMatch(/qq=/);
    const next = mainStops[mainStops.indexOf(rewardStop) + 1];
    expect(hitIds("main", REWARD).has(next.questId)).toBe(false);
    await page.locator("#quest-next").click();
    // search cleared, the whole section shows, the target is the selected row
    await expect(page).not.toHaveURL(/qq=/);
    await expect(search(page)).toHaveValue("");
    expect(await stopIds(stops(page))).toEqual(mainLeaves.find((l) => l.path === next.path)!.members.map((m) => m.questId));
    await expect(stopEl(page, next.path, next.questId)).toHaveAttribute("aria-pressed", "true");
    // Back: the search, the group and the selected hit come back
    await page.goBack();
    await expect(page).toHaveURL(searched);
    await expect(search(page)).toHaveValue(REWARD);
    await expect(stops(page)).toHaveCount(1);
    await expect(stopEl(page, rewardStop.path, reward.id)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".quest-reading")).toContainText("代勒族之弓（1）");
    // and Forward goes to the jump again
    await page.goForward();
    await expect(page).not.toHaveURL(/qq=/);
    await expect(stopEl(page, next.path, next.questId)).toHaveAttribute("aria-pressed", "true");
  });

  test("下一项仍命中时搜索保留，不新增历史记录", async ({ page }) => {
    await mount(page);
    const hits = hitIds("main", "的");
    const pair = mainStops.find((stop, at) => hits.has(stop.questId) && mainStops[at + 1] && hits.has(mainStops[at + 1].questId))!;
    const follower = mainStops[mainStops.indexOf(pair) + 1];
    await open(page);
    await search(page).fill("的");
    await expect(page).toHaveURL(/qq=/);
    await stopEl(page, pair.path, pair.questId).click();
    const before = await page.evaluate(() => history.length);
    await page.locator("#quest-next").click();
    await expect(stopEl(page, follower.path, follower.questId)).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/qq=/);
    await expect(search(page)).toHaveValue("的");
    expect(await page.evaluate(() => history.length)).toBe(before);
  });

  test("点任务选中是一条历史记录：后退恢复未选中、滚动与焦点", async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 500 });
    await mount(page);
    const long = catalogOf("side");
    const leaf = leavesOf(long).reduce((best, entry) => (entry.members.length > best.members.length ? entry : best));
    await open(page, `&qcat=side&qg=${leaf.groupIndex}&qs=${leaf.childIndex}`);
    const target = leaf.members.at(-3)!;
    const element = stopEl(page, leaf.path, target.questId);
    await element.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 40));
    const scrolled = await page.evaluate(() => window.scrollY);
    expect(scrolled).toBeGreaterThan(300);
    await element.click();
    await expect(page).toHaveURL(/qsel=/);
    await page.goBack();
    await expect(page).not.toHaveURL(/qsel=/);
    await expect(page.locator(".quest-reading")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrolled - 60);
    await expect(element).toBeFocused();
    await page.goForward();
    await expect(page.locator(".quest-reading")).toBeVisible();
  });

  test("刷新带 qsel 的地址：恢复选中；位置不存在的 qsel 被忽略", async ({ page }) => {
    await mount(page);
    const stop = mainStops[20];
    await open(page, `&qg=${stop.groupIndex}&qs=${stop.childIndex}&qsel=${encodeURIComponent(stop.key)}`);
    await expect(stopEl(page, stop.path, stop.questId)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".quest-reading")).toContainText(nameOf(stop.questId));
    await open(page, "&qsel=9.9:1");
    await expect(page.locator(".quest-reading")).toHaveCount(0);
    await open(page, "&qsel=nonsense");
    await expect(page.locator(".quest-reading")).toHaveCount(0);
    await expect(stops(page).first()).toBeVisible();
  });

  test("换大类清掉目录位置、选中和搜索；原目的摘要开关在目录里也有效", async ({ page }) => {
    await mount(page);
    const stop = mainStops[20];
    await open(page, `&qg=${stop.groupIndex}&qs=${stop.childIndex}&qsel=${encodeURIComponent(stop.key)}&qq=${encodeURIComponent("的")}`);
    await page.locator("#quest-cat-side").click();
    await expect(page).toHaveURL(/qcat=side/);
    await expect(page).not.toHaveURL(/qg=|qs=|qsel=|qq=/);
    await expect(page.locator(".quest-reading")).toHaveCount(0);
    const withPurpose = (await stops(page).evaluateAll((list) => list.filter((row) => row.querySelector(".quest-purpose")).length));
    expect(withPurpose).toBeGreaterThan(0);
    await page.getByLabel("显示原目的摘要").uncheck();
    await expect(page.locator(".quest-stop .quest-purpose")).toHaveCount(0);
    await page.getByLabel("显示原目的摘要").check();
    await expect(page.locator(".quest-stop .quest-purpose").first()).toBeVisible();
  });

  test("支线：章行缺失的章标「章缺失」，不挂邻章名；Wiki 定名的大类带标记", async ({ page }) => {
    await mount(page);
    await open(page, "&qcat=side");
    const missing = catalogOf("side").groups.findIndex((group) => group.label.state === "chapter_row_missing");
    const button = page.locator(`#quest-group-${missing}`);
    await expect(button).toContainText("章缺失");
    await button.click();
    const leaf = leavesOf(catalogOf("side")).find((entry) => entry.groupIndex === missing)!;
    expect(await stopIds(stops(page))).toEqual(leaf.members.map((m) => m.questId));
    await expect(page.locator(".quest-group-heading").first()).toContainText("章缺失");
    await expect(page.locator(".quest-group-heading").first()).not.toContainText("NEVER");
    // 传奇 is Wiki-named: the tab and the result heading say so
    await page.locator("#quest-cat-legend1").click();
    await expect(page.locator("#quest-cat-legend1")).toContainText("（Wiki 定名）");
  });

  test("一转／二转：任务链顺序，直接后续标出且仍在列表里", async ({ page }) => {
    await mount(page);
    await open(page, "&qcat=class2");
    const members = catalogOf("class2").groups[0].members;
    expect(await stopIds(stops(page))).toEqual(members.map((m) => m.questId));
    await expect(page.locator(".quest-group-heading").first()).toContainText("任务链顺序");
    await expect(stops(page).filter({ hasText: "直接后续" })).toHaveCount(members.filter((m) => m.role === "followUp").length);
    await expect(page.getByRole("group", { name: "任务链" })).toHaveCount(0);
    await open(page, "&qcat=class1");
    await expect(stops(page)).toHaveCount(1);
  });

  test("觉醒（开启路线，标适用职业编号）、召唤兽激活、圣石、超能各按自己的分组", async ({ page }) => {
    await mount(page);
    await open(page, "&qcat=awaken");
    const route = catalogOf("awaken").groups[0];
    await expect(page.locator(".quest-group-heading").first()).toContainText("开启路线 1");
    await expect(page.locator(".quest-group-heading").first()).toContainText(`适用职业编号（${route.classIds.length}）`);
    await expect(stops(page)).toHaveCount(route.members.length);
    await open(page, "&qcat=partner");
    await expect(page.locator(".quest-group-heading").first()).toContainText(catalogOf("partner").groups[0].label.value!);
    await open(page, "&qcat=relic");
    await expect(page.locator(".quest-group-heading").first()).toContainText(catalogOf("relic").groups[0].label.value!);
    await open(page, "&qcat=ultra");
    await expect(page.locator(".quest-group-heading").first()).toContainText(catalogOf("ultra").groups[0].label.value!);
  });

  test("传奇1：职业 → 章节 → 任务；同一任务在不同职业下各有一行", async ({ page }) => {
    await mount(page);
    await open(page, "&qcat=legend1");
    const catalog = catalogOf("legend1");
    await expect(page.getByRole("group", { name: "职业", exact: true }).getByRole("button")).toHaveCount(catalog.groups.length);
    await expect(page.getByRole("group", { name: "章节", exact: true }).getByRole("button")).toHaveCount(catalog.groups[0].children.length);
    await expect(page.locator("#quest-group-0")).toContainText(`职业 #${catalog.groups[0].classIds.join("、")}`);
    await expect(page.getByText("目录里有 7 个编号在资料包里没有对应任务")).toBeVisible();
    // a quest that sits in several classes is a row under each of them
    const all = stopsOf(catalog);
    const shared = all.find((stop) => all.filter((o) => o.questId === stop.questId).length > 1)!;
    const copies = all.filter((stop) => stop.questId === shared.questId);
    await search(page).fill(String(shared.questId));
    await expect(stops(page)).toHaveCount(copies.length);
    await expect(page.getByRole("heading", { name: /传奇1/ }).first()).toContainText(`命中 ${copies.length}`);
    // distinct rows, distinct ids
    expect(new Set(await stops(page).evaluateAll((l) => l.map((e) => e.id))).size).toBe(copies.length);
  });

  test("活跃：先分种类（Wiki 定名）→ 等级段 → 固定任务池，显示活跃值与权重原值；另列宝箱", async ({ page }) => {
    const state = await mount(page);
    await open(page, "&qcat=activity");
    const catalog = catalogOf("activity");
    const kind = catalog.groups[0];
    await expect(page.getByRole("group", { name: "等级段", exact: true }).getByRole("button")).toHaveCount(kind.children.length);
    await expect(page.getByRole("group", { name: "等级段", exact: true }).getByRole("button").first()).toContainText(
      `等级 ${kind.children[0].levelBand!.minLv}–${kind.children[0].levelBand!.maxLv}`,
    );
    await expect(page.locator(".quest-group-heading").first()).toContainText(kind.label.value!);
    await expect(page.locator(".quest-group-heading .wiki-mark").first()).toBeAttached();
    const first = kind.children[0].members[0];
    const row = stopEl(page, "0.0", first.questId);
    await expect(row).toContainText(`活跃标题：${first.activity!.title}`);
    await expect(row).toContainText(`活跃值 ${first.activity!.activityValueRaw}`);
    await expect(row).toContainText(`随机权重（原值） ${first.activity!.randomWeightRaw}`);
    await expect(row).not.toContainText("%");
    // chests: every level band × 50/100/150/200
    const chests = page.getByRole("region", { name: "活跃宝箱" });
    await expect(chests.locator(".quest-chest")).toHaveCount(activeChests.length);
    await expect(chests.locator("[data-threshold]")).toHaveCount(activeChests.length * 4);
    const firstBox = activeChests[0].boxes[0];
    await expect(chests.locator(".quest-chest").first().locator('[data-threshold="50"]')).toContainText(`经验 ${firstBox.experience}`);
    await expect(chests.locator(".quest-chest").first().locator('[data-threshold="50"]')).toContainText(`家族点数 ${firstBox.familyPoints}`);
    // chests belong to the browse view; a search shows only quests
    await search(page).fill(nameOf(first.questId));
    await expect(page.locator(".quest-group").first()).toBeVisible();
    await expect(chests).toHaveCount(0);
    // other categories never show chests
    await open(page, "&qcat=main");
    await expect(page.getByRole("region", { name: "活跃宝箱" })).toHaveCount(0);
    expect(state.errors).toEqual([]);
  });

  test("点数任务：觉醒1／觉醒2／超能点数列出奖励点数，按名称搜索，分页，与普通任务分开", async ({ page }) => {
    await mount(page);
    await open(page, "&qcat=awakenPoint1");
    const own = pointMissions.filter((row) => row.category === category("awakenPoint1").id);
    await expect(page.locator(".quest-point")).toHaveCount(10);
    await expect(page.getByRole("heading", { name: /觉醒1/ })).toContainText(`成员 ${own.length}`);
    await expect(page.locator(".pager")).toContainText(`1–10 / ${own.length}`);
    const firstRow = page.locator(".quest-point").first();
    await expect(firstRow.locator(".game-name")).toHaveText(own[0].name);
    await expect(firstRow.locator(".quest-points")).toHaveText(`奖励点数 ${own[0].rewardPoints}`);
    await expect(firstRow).toContainText("所需道具");
    await expect(page.locator(".quest-stop")).toHaveCount(0);
    await search(page).fill(own[3].name);
    await expect(page.locator(`#quest-point-${own[3].id}`)).toBeVisible();
    await expect(page.getByRole("heading", { name: /觉醒1/ })).toContainText("命中");
    await search(page).fill("绝对没有这样的点数任务");
    await expect(page.getByText("没有匹配的点数任务")).toBeVisible();
    await open(page, "&qcat=ultraPoint");
    const ultra = pointMissions.filter((row) => row.category === category("ultraPoint").id);
    await expect(page.locator(".pager")).toContainText(`1–10 / ${ultra.length}`);
    await page.getByLabel("任务每页条数").selectOption("40");
    await expect(page.locator(".quest-point")).toHaveCount(40);
  });

  test("手机窄屏：只露当前章／小节，展开选中即收起；不横向溢出；键盘可选任务与前后移动", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const state = await mount(page);
    await open(page);
    const toggle = page.locator(".quest-picker-toggle").nth(1);
    const sections = page.getByRole("group", { name: "小节", exact: true });
    await expect(toggle).toBeVisible();
    await expect(toggle).toContainText("小节：");
    await expect(sections).toBeHidden();
    await toggle.click();
    await expect(sections).toBeVisible();
    await page.locator("#quest-leaf-0\\.1").click();
    await expect(sections).toBeHidden();
    await expect(toggle).toContainText(nameOfLeaf("0.1"));
    expect(await stopIds(stops(page))).toEqual(mainLeaves[1].members.map((m) => m.questId));
    // keyboard: reach a row, select it with Enter, step with the buttons
    await stops(page).first().focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".quest-reading")).toBeVisible();
    await page.locator("#quest-next").focus();
    await page.keyboard.press("Enter");
    await expect(stops(page).nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#quest-next")).toBeFocused();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    // every control is at least 44px tall
    for (const selector of [".quest-picker-toggle", "#quest-previous", "#quest-next", ".quest-stop"])
      expect((await page.locator(selector).first().boundingBox())!.height, selector).toBeGreaterThanOrEqual(43);
    // long searches stay inside the screen too
    await search(page).fill("的");
    await expect(page.locator(".quest-group").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(state.errors).toEqual([]);
  });

  test("桌面：小节按钮全部可见并可用键盘切换", async ({ page }) => {
    await mount(page);
    await open(page);
    await expect(page.locator(".quest-picker-toggle").first()).toBeHidden();
    await page.locator("#quest-leaf-0\\.2").focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/qs=2/);
    expect(await stopIds(stops(page))).toEqual(mainLeaves[2].members.map((m) => m.questId));
  });

  test("目录资料读取失败不显示成空目录", async ({ page }) => {
    await mount(page);
    await page.route(`**${QUESTS_PREFIX}versions/*/catalogs/0.json`, (route) => route.fulfill({ status: 500, body: "boom" }));
    await open(page);
    await expect(page.getByRole("alert").filter({ hasText: "任务目录加载失败" })).toBeVisible();
    await expect(page.getByText("没有匹配的任务")).toHaveCount(0);
    await expect(stops(page)).toHaveCount(0);
  });
});

function nameOfLeaf(path: string) {
  const leaf = mainLeaves.find((entry) => entry.path === path)!;
  return leaf.node.label.state === "text" ? leaf.node.label.value : "";
}
