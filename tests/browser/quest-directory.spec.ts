import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { QUESTS_PREFIX, buildQuestsPackage, slice } from "../fixtures/quests-v1/package";
import { cardsOf, leavesOf, stopsOf } from "../../src/quests/directory-model";
import { searchCategory } from "../../src/quests/quest-catalog";
import { levelBandText } from "../../src/quests/quest-display-model";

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
const card = (page: Page, path: string) => page.locator(`[id="quest-card-${path}"]`);
const countOf = async (locator: Locator) =>
  Number(/\d+/.exec((await locator.locator(".quest-count").first().textContent()) ?? "")![0]);

const mainLeaves = leavesOf(catalogOf("main"));
const mainCards = cardsOf(catalogOf("main"), 0);
const mainStops = stopsOf(catalogOf("main"));
const reward = questIndex.find((row) => row.name === "代勒族之弓（1）")!;
const rewardStop = mainStops.find((stop) => stop.questId === reward.id)!;
const aux = { chains, items };
const hitIds = (key: string, query: string) =>
  new Set(searchCategory(questIndex, category(key), query, aux).map((row) => row.id));
const membersOfCard = (path: string) =>
  mainLeaves.find((leaf) => leaf.path === path)!.members.map((m) => m.questId);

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
      // 目录行只写名称和编号，没有摘要
      await expect(page.locator(".quest-stop .quest-purpose"), key).toHaveCount(0);
      await expect(page.getByRole("switch", { name: "摘要" }), key).toHaveCount(0);
      // 主线计数行写「N 节 · M 条」
      if (key === "main") await expect(page.locator(".items-count"), key).toHaveText(/^[\d,]+ 节 · [\d,]+ 条$/);
    }
    for (const key of ["awakenPoint1", "awakenPoint2", "ultraPoint"]) {
      await open(page, `&qcat=${key}`);
      await expect(page.locator(".quest-point-card").first(), key).toBeVisible();
      await expect(search(page), key).toBeEnabled();
    }
    expect(state.apiCalls).toEqual([]);
    expect(state.errors).toEqual([]);
  });

  test("主线：章芯片 → 小节折叠卡，默认展开前两节；任务行只有名称和编号", async ({ page }) => {
    await mount(page);
    await open(page);
    const chapters = page.getByRole("group", { name: "章", exact: true });
    await expect(chapters.getByRole("button")).toHaveCount(catalogOf("main").groups.length);
    await expect(chapters.getByRole("button").first()).toHaveAttribute("aria-pressed", "true");
    // 小节是折叠卡，不是按钮行：每节一张卡，前两张展开
    await expect(page.locator(".quest-card")).toHaveCount(mainCards.length);
    await expect(card(page, "0.0")).toHaveAttribute("aria-expanded", "true");
    await expect(card(page, "0.1")).toHaveAttribute("aria-expanded", "true");
    await expect(card(page, "0.2")).toHaveAttribute("aria-expanded", "false");
    expect(await stopIds(stops(page))).toEqual([...membersOfCard("0.0"), ...membersOfCard("0.1")]);
    // 卡头：小节名＋条数
    await expect(card(page, "0.0")).toContainText("1.开启冒险之旅");
    expect(await countOf(page.locator(".quest-card").first())).toBe(membersOfCard("0.0").length);
    // 一行只有名称和编号
    const row = stopEl(page, "0.0", mainLeaves[0].members[0].questId);
    await expect(row.locator(".game-name")).toHaveText(nameOf(mainLeaves[0].members[0].questId));
    await expect(row.locator(".quest-stop-id")).toHaveText(String(mainLeaves[0].members[0].questId));
    await expect(row.locator("small")).toHaveCount(1);
    await expect(page.locator(".pager")).toHaveCount(0);
    // 说明句和断引用提示都不画
    for (const text of ["不分页", "阅读顺序", "没有对应任务", "目录里有"]) await expect(page.getByText(text)).toHaveCount(0);
  });

  test("验收：901000007 在第 1 章第 2 节第一行", async ({ page }) => {
    await mount(page);
    await open(page);
    await expect(card(page, "0.1")).toContainText("2.寻找爱丽丝");
    const first = page.locator('[data-section="0.1"] .quest-stop').first();
    await expect(first).toHaveAttribute("data-quest-id", "901000007");
    await expect(first.locator(".game-name")).toHaveText(nameOf(901000007));
  });

  test("折叠卡：点卡头展开／收起，状态写进网址；换章回到默认", async ({ page }) => {
    await mount(page);
    await open(page);
    await card(page, "0.3").click();
    await expect(card(page, "0.3")).toHaveAttribute("aria-expanded", "true");
    await expect(page).toHaveURL(/qopen=0\.0%2C0\.1%2C0\.3|qopen=0\.0,0\.1,0\.3/);
    expect(await stopIds(stops(page))).toEqual([
      ...membersOfCard("0.0"),
      ...membersOfCard("0.1"),
      ...membersOfCard("0.3"),
    ]);
    // 收起全部：网址写 -，不是回到默认
    for (const path of ["0.0", "0.1", "0.3"]) await card(page, path).click();
    await expect(page).toHaveURL(/qopen=-/);
    await expect(stops(page)).toHaveCount(0);
    for (const path of mainCards.map((c) => c.path)) await expect(card(page, path)).toHaveAttribute("aria-expanded", "false");
    // 刷新后保持
    await page.reload();
    await expect(card(page, "0.0")).toHaveAttribute("aria-expanded", "false");
    // 键盘：焦点在卡头按 Enter 展开
    await card(page, "0.2").focus();
    await page.keyboard.press("Enter");
    await expect(card(page, "0.2")).toHaveAttribute("aria-expanded", "true");
    expect(await stopIds(stops(page))).toEqual(membersOfCard("0.2"));
    // 换章：新章的前两节展开，旧的 qopen 不带过去
    await page.locator("#quest-group-1").click();
    await expect(page).toHaveURL(/qg=1/);
    await expect(page).not.toHaveURL(/qopen/);
    const second = cardsOf(catalogOf("main"), 1);
    await expect(card(page, second[0].path)).toHaveAttribute("aria-expanded", "true");
    expect(await stopIds(stops(page))).toEqual(second.slice(0, 2).flatMap((leaf) => leaf.members.map((m) => m.questId)));
    // 乱写的章回到第一章
    await open(page, "&qg=99&qs=zz&qopen=zz");
    await expect(card(page, "0.0")).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".quest-card")).toHaveCount(mainCards.length);
  });

  test("点任务行直接开详情；返回时折叠卡仍展开，焦点回到那一行", async ({ page }) => {
    await mount(page);
    await open(page, "&qopen=0.4");
    const target = membersOfCard("0.4")[0];
    const link = stopEl(page, "0.4", target);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`quest=${target}`));
    await expect(page.locator("#quest-detail-title")).toHaveText(nameOf(target));
    await page.goBack();
    await expect(page).not.toHaveURL(/quest=/);
    await expect(card(page, "0.4")).toHaveAttribute("aria-expanded", "true");
    await expect(link).toBeFocused();
    // 详情里的返回按钮同样回到这一行
    await link.click();
    await page.getByRole("button", { name: "关闭", exact: true }).click();
    await expect(card(page, "0.4")).toHaveAttribute("aria-expanded", "true");
    await expect(link).toBeFocused();
  });

  test("验收：主线搜「希丽斯之弓」命中以它为奖励的任务，按「章 › 小节」分组，计数等于行数；清空恢复原位置", async ({ page }) => {
    const state = await mount(page);
    // stand on a later chapter first
    await open(page, "&qg=1");
    await search(page).fill(REWARD);
    await expect(page).toHaveURL(/qq=/);
    await expect(stops(page)).toHaveCount(1);
    await expect(stops(page).first().locator(".game-name")).toHaveText("代勒族之弓（1）");
    // 搜索时隐藏章芯片和折叠卡，不分页
    await expect(page.getByRole("group", { name: "章", exact: true })).toHaveCount(0);
    await expect(page.locator(".quest-card")).toHaveCount(0);
    await expect(page.locator(".pager")).toHaveCount(0);
    const hits = page.locator(".quest-hits");
    await expect(hits).toHaveCount(1);
    // 分组标题：章名（灰色小字）、箭头、小节名（粗体）
    await expect(hits.locator(".quest-hits-group")).toHaveText("爱丽丝·里比埃尔");
    await expect(hits.locator(".quest-hits-section")).toHaveText("1.开启冒险之旅");
    await expect(hits.locator(".quest-hits-arrow")).toHaveCount(1);
    await expect(hits).toHaveAttribute("data-count", String(await hits.locator(".quest-stop").count()));
    await expect(page.locator(".items-count")).toHaveText("共 1 条");
    // clearing restores the position the browse was at
    await search(page).fill("");
    await expect(page).not.toHaveURL(/qq=/);
    await expect(page).toHaveURL(/qg=1/);
    await expect(page.locator("#quest-group-1")).toHaveAttribute("aria-pressed", "true");
    expect(state.apiCalls).toEqual([]);
    expect(state.errors).toEqual([]);
  });

  test("搜索显示全部命中、按「章 › 小节」分组、不分页；每组计数等于其下行数，合计等于标题", async ({ page }) => {
    await mount(page);
    for (const key of ["main", "side", "legend1", "activity"]) {
      const hits = hitIds(key, "的");
      await open(page, `&qcat=${key}`);
      await search(page).fill("的");
      await expect(page).toHaveURL(/qq=/);
      await expect(page.locator(".quest-hits").first()).toBeVisible();
      const shown = await page.evaluate(() =>
        [...document.querySelectorAll(".quest-hits")].map((group) => ({
          shown: Number(group.getAttribute("data-count")),
          rows: group.querySelectorAll(".quest-stop").length,
          title: group.getAttribute("aria-label") ?? "",
        })),
      );
      expect(shown.length).toBeGreaterThan(0);
      let rows = 0;
      for (const group of shown) {
        expect(group.shown, `${key} ${group.title}`).toBe(group.rows);
        rows += group.rows;
      }
      // 计数行单独一行：「共 N 条」，合计等于各组行数之和
      await expect(page.locator(".items-count")).toHaveText(`共 ${rows.toLocaleString("zh-CN")} 条`);
      expect(rows).toBeGreaterThanOrEqual(hits.size);
      await expect(page.locator(".pager")).toHaveCount(0);
      const listed = new Set(await stopIds(stops(page)));
      expect([...listed].sort((a, b) => a - b)).toEqual([...hits].sort((a, b) => a - b));
    }
  });

  test("搜索无命中说「没有匹配的任务」；键盘 Enter 提交，清空后回到目录", async ({ page }) => {
    await mount(page);
    await open(page, "&qcat=partner");
    await search(page).fill("绝对不会有的名字");
    await search(page).press("Enter");
    await expect(page.getByText("没有匹配的任务")).toBeVisible();
    await expect(stops(page)).toHaveCount(0);
    await expect(page.locator(".items-count")).toHaveText("共 0 条");
    await search(page).fill("");
    await expect(page).not.toHaveURL(/qq=/);
    await expect(stops(page).first()).toBeVisible();
  });

  test("搜到的任务点开详情，返回回到搜索结果", async ({ page }) => {
    await mount(page);
    await open(page);
    await search(page).fill(REWARD);
    await expect(stops(page)).toHaveCount(1);
    const searched = page.url();
    await stopEl(page, rewardStop.path, reward.id).click();
    await expect(page.locator("#quest-detail-title")).toHaveText("代勒族之弓（1）");
    await page.goBack();
    await expect(page).toHaveURL(searched);
    await expect(search(page)).toHaveValue(REWARD);
    await expect(stops(page)).toHaveCount(1);
    await expect(stopEl(page, rewardStop.path, reward.id)).toBeFocused();
  });

  test("换大类清掉章、折叠状态和搜索；目录里没有摘要开关", async ({ page }) => {
    await mount(page);
    await open(page, `&qg=1&qopen=1.0&qq=${encodeURIComponent("的")}`);
    await page.locator("#quest-cat-side").click();
    await expect(page).toHaveURL(/qcat=side/);
    await expect(page).not.toHaveURL(/qg=|qs=|qsel=|qq=|qopen=/);
    await expect(page.getByRole("switch", { name: "摘要" })).toHaveCount(0);
    await expect(stops(page).first()).toBeVisible();
  });

  test("支线：章行缺失的章标「章缺失」，不挂邻章名；不画 Wiki 标记", async ({ page }) => {
    await mount(page);
    await open(page, "&qcat=side");
    const missing = catalogOf("side").groups.findIndex((group) => group.label.state === "chapter_row_missing");
    const button = page.locator(`#quest-group-${missing}`);
    await expect(button).toContainText("章缺失");
    await expect(button).not.toContainText("NEVER");
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    const cards = cardsOf(catalogOf("side"), missing);
    expect(await stopIds(stops(page))).toEqual(cards.slice(0, 2).flatMap((leaf) => leaf.members.map((m) => m.questId)));
    // 传奇的大类名没有 Wiki 标记
    await page.locator("#quest-cat-legend1").click();
    await expect(page.locator("#quest-cat-legend1")).toHaveText("传奇1");
    await expect(page.locator(".wiki-mark")).toHaveCount(0);
  });

  test("一转／二转：只有一个分组，不画章芯片和折叠卡，任务直接列出，后续任务也在列表里", async ({ page }) => {
    await mount(page);
    await open(page, "&qcat=class2");
    const members = catalogOf("class2").groups[0].members;
    expect(await stopIds(stops(page))).toEqual(members.map((m) => m.questId));
    await expect(page.locator(".quest-chip")).toHaveCount(0);
    await expect(page.locator(".quest-card")).toHaveCount(0);
    await open(page, "&qcat=class1");
    await expect(stops(page)).toHaveCount(1);
  });

  test("觉醒（开启路线，标适用职业编号）、召唤兽激活、圣石、超能各按自己的分组", async ({ page }) => {
    await mount(page);
    await open(page, "&qcat=awaken");
    const route = catalogOf("awaken").groups[0];
    await expect(page.locator("#quest-group-0")).toContainText("开启路线 1");
    await expect(stops(page)).toHaveCount(route.members.length);
    await open(page, "&qcat=partner");
    await expect(page.locator("#quest-group-0")).toContainText(catalogOf("partner").groups[0].label.value!);
    await open(page, "&qcat=relic");
    await expect(page.locator("#quest-group-0")).toContainText(catalogOf("relic").groups[0].label.value!);
    await open(page, "&qcat=ultra");
    await expect(page.locator("#quest-group-0")).toContainText(catalogOf("ultra").groups[0].label.value!);
  });

  test("传奇1：职业芯片 → 章节折叠卡；同一任务在不同职业下各有一行", async ({ page }) => {
    await mount(page);
    await open(page, "&qcat=legend1");
    const catalog = catalogOf("legend1");
    await expect(page.getByRole("group", { name: "职业", exact: true }).getByRole("button")).toHaveCount(catalog.groups.length);
    await expect(page.locator(".quest-card")).toHaveCount(cardsOf(catalog, 0).length);
    // 断引用提示不画
    await expect(page.getByText("没有对应任务")).toHaveCount(0);
    // a quest that sits in several classes is a row under each of them
    const all = stopsOf(catalog);
    const shared = all.find((stop) => all.filter((o) => o.questId === stop.questId).length > 1)!;
    const copies = all.filter((stop) => stop.questId === shared.questId);
    await search(page).fill(String(shared.questId));
    await expect(stops(page)).toHaveCount(copies.length);
    await expect(page.locator(".items-count")).toHaveText(`共 ${copies.length} 条`);
    expect(new Set(await stops(page).evaluateAll((l) => l.map((e) => e.id))).size).toBe(copies.length);
  });

  test("活跃：种类芯片 → 等级段折叠卡 → 任务池，行上写活跃值与随机权重；另列宝箱", async ({ page }) => {
    const state = await mount(page);
    await open(page, "&qcat=activity");
    const catalog = catalogOf("activity");
    const kind = catalog.groups[0];
    await expect(page.getByRole("group", { name: "种类", exact: true }).getByRole("button")).toHaveCount(catalog.groups.length);
    await expect(page.locator("#quest-group-0")).toContainText(kind.label.value!);
    await expect(card(page, "0.0")).toContainText(levelBandText(kind.children[0].levelBand));
    // 原值（IsULV）只在资料里，不在卡头
    await expect(card(page, "0.0")).not.toContainText("IsULV");
    // 「超越」只写在 scale 为 transcend 的等级段上
    const transcend = kind.children.findIndex((child) => child.levelBand?.scale.value === "transcend");
    await expect(card(page, `0.${transcend}`)).toContainText(/^超越 Lv\d+–\d+/);
    await expect(card(page, "0.0")).not.toContainText("超越");
    // 默认只展开第一段（C33）；其余分类仍展开前两段
    await expect(card(page, "0.0")).toHaveAttribute("aria-expanded", "true");
    await expect(card(page, "0.1")).toHaveAttribute("aria-expanded", "false");
    const first = kind.children[0].members[0];
    const row = stopEl(page, "0.0", first.questId);
    await expect(row).toContainText(`活跃值 ${first.activity!.activityValueRaw}`);
    await expect(row).toContainText(`随机权重 ${first.activity!.randomWeightRaw}`);
    // 编号不带 #（和表头「编号」一列对应）；桌面有表头「任务｜活跃值｜随机权重｜编号」
    await expect(row.locator(".quest-stop-id")).toHaveText(String(first.questId));
    await expect(page.locator('[data-section="0.0"] .quest-stops-head span')).toHaveText(["任务", "活跃值", "随机权重", "编号"]);
    await expect(row).not.toContainText("%");
    // 表头与数据列对齐（C27）：表头有浅灰底、左缘与任务名一致，数值 15px 深色
    const head = page.locator('[data-section="0.0"] .quest-stops-head');
    const columns = await head.evaluate((el) => {
      const rowEl = document.querySelector(`[data-section="0.0"] .quest-stop-id`)!.closest(".quest-stop")!;
      const cells = [...el.children].map((cell) => cell.getBoundingClientRect().right);
      const cols = [...rowEl.querySelectorAll(".quest-activity-value, .quest-stop-id")].map((cell) => cell.getBoundingClientRect().right);
      return {
        background: getComputedStyle(el).backgroundColor,
        nameLeft: el.children[0].getBoundingClientRect().left - rowEl.querySelector(".game-name")!.getBoundingClientRect().left,
        rights: cells.slice(1).map((v, at) => Math.round(v - cols[at])),
        valueSize: getComputedStyle(rowEl.querySelector(".quest-activity-value b")!).fontSize,
      };
    });
    expect(columns.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(Math.abs(columns.nameLeft)).toBeLessThanOrEqual(1);
    expect(columns.rights.every((delta) => Math.abs(delta) <= 1)).toBe(true);
    expect(columns.valueSize).toBe("15px");
    // 第四个芯片「活跃度宝箱」：三个任务池页上没有宝箱
    const chip = page.locator("#quest-group-chests");
    await expect(chip).toContainText("活跃度宝箱");
    await expect(chip).toHaveText("活跃度宝箱");
    await expect(page.locator(".quest-chests")).toHaveCount(0);
    // 搜索只列任务，不带芯片和宝箱
    await search(page).fill(nameOf(first.questId));
    await expect(page.locator(".quest-hits").first()).toBeVisible();
    await expect(page.locator(".quest-chests, #quest-group-chests")).toHaveCount(0);
    await search(page).fill("");
    await expect(chip).toBeVisible();
    await open(page, "&qcat=main");
    await expect(page.locator("#quest-group-chests")).toHaveCount(0);
    expect(state.errors).toEqual([]);
  });

  test("活跃度宝箱：独立一屏，每个等级段一张折叠卡，卡内 50／100／150／200 四个宝箱写经验、Ely、G 点、道具", async ({ page }) => {
    const state = await mount(page);
    await open(page, "&qcat=activity");
    await page.locator("#quest-group-chests").click();
    await expect(page).toHaveURL(/qg=chests/);
    await expect(page.locator(".quest-directory")).toHaveAttribute("data-screen", "chests");
    // 任务池的行和卡片都不在这一屏
    await expect(page.locator(".quest-stop")).toHaveCount(0);
    const cards = page.locator(".quest-chests .quest-card");
    await expect(cards).toHaveCount(activeChests.length);
    // 与任务池同一套折叠规则：活跃下默认只展开第一张（C33）
    await expect(cards.nth(0)).toHaveAttribute("data-expanded", "true");
    await expect(cards.nth(1)).not.toHaveAttribute("data-expanded", "true");
    await expect(cards.nth(2)).not.toHaveAttribute("data-expanded", "true");
    for (const chest of activeChests.slice(0, 1)) {
      const chestCard = page.locator(`[data-chest="${chest.id}"]`);
      await expect(chestCard.locator(".quest-card-title")).toHaveText(levelBandText(chest.levelBand));
      const boxes = chestCard.locator(".quest-chest-box");
      await expect(boxes).toHaveCount(4);
      expect(await boxes.evaluateAll((list) => list.map((el) => (el as HTMLElement).dataset.threshold))).toEqual(["50", "100", "150", "200"]);
      for (const [at, box] of chest.boxes.entries()) {
        const view = boxes.nth(at);
        await expect(view.locator("dt")).toHaveText(["经验", "Ely", "G 点", "道具"]);
        const value = (label: string) => view.locator("div.quest-row", { has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) }).locator("dd");
        await expect(value("Ely")).toHaveText(box.ely === null ? "—" : box.ely.toLocaleString("en-US"));
        await expect(value("G 点")).toHaveText(box.familyPoints === null ? "—" : box.familyPoints.toLocaleString("en-US"));
        await expect(value("经验")).toHaveText(box.experience === null ? "—" : BigInt(box.experience).toLocaleString("en-US"));
        if (!box.items.length) await expect(value("道具")).toHaveText("—");
        else {
          // 一行一个道具；每个都是带图标的道具项
          await expect(value("道具").locator(".quest-piece")).toHaveCount(box.items.length);
          await expect(value("道具").locator(".quest-item")).toHaveCount(box.items.length);
        }
      }
    }
    // 桌面：四个宝箱平分卡宽，数值右对齐（C30）
    const widths = await page.locator(`[data-chest="${activeChests[0].id}"] .quest-chest-box`).evaluateAll((list) => list.map((el) => Math.round(el.getBoundingClientRect().width)));
    expect(widths).toHaveLength(4);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
    const ely = page.locator(`[data-chest="${activeChests[0].id}"] .quest-chest-box`).first().locator("div.quest-row", { has: page.locator("dt", { hasText: /^Ely$/ }) }).locator("dd");
    await expect(ely).toHaveCSS("text-align", "right");
    // 道具数量靠箱右缘（C29）：数量右缘与箱内容右缘一致，而不是紧跟名称
    const qty = await page.locator(`[data-chest="${activeChests[0].id}"] .quest-chest-box .quest-count`).first().evaluate((el) => {
      const box = el.closest(".quest-chest-box")!;
      const pad = parseFloat(getComputedStyle(box).paddingRight);
      return box.getBoundingClientRect().right - pad - el.getBoundingClientRect().right;
    });
    expect(Math.abs(qty)).toBeLessThanOrEqual(1);
    // 折叠第三张再展开：状态写进 qopen，刷新后保留
    await cards.nth(2).locator(".quest-card-trigger").click();
    await expect(cards.nth(2)).toHaveAttribute("data-expanded", "true");
    await expect(page).toHaveURL(/qopen=/);
    await page.reload();
    await expect(page.locator(".quest-chests .quest-card").nth(2)).toHaveAttribute("data-expanded", "true");
    // 回到任务池再回来，宝箱屏不改变任务池的选中
    await page.locator("#quest-group-0").click();
    await expect(page.locator(".quest-directory")).not.toHaveAttribute("data-screen", "chests");
    await expect(stops(page).first()).toBeVisible();
    expect(state.errors).toEqual([]);
  });

  test("点数任务：觉醒1／觉醒2／超能点数各列全部卡片（名称、说明、目标、奖励点数），不分页、没有详情页，按名称搜索", async ({ page }) => {
    await mount(page);
    await open(page, "&qcat=awakenPoint1");
    const own = pointMissions.filter((row) => row.category === category("awakenPoint1").id);
    // 一页看完：卡片数就是成员数，没有分页器
    await expect(page.locator(".quest-point-card")).toHaveCount(own.length);
    await expect(page.locator(".items-count")).toHaveText(`共 ${own.length} 条`);
    await expect(page.locator(".pager")).toHaveCount(0);
    const firstCard = page.locator(".quest-point-card").first();
    // 卡片外壳（C-N2）：无描边、20px 圆角、内边距 24
    await expect(firstCard).toHaveCSS("border-top-width", "0px");
    await expect(firstCard).toHaveCSS("border-top-left-radius", "20px");
    await expect(firstCard).toHaveCSS("padding-left", "24px");
    await expect(firstCard.locator("h3.game-name")).toHaveCSS("font-size", "17px");
    await expect(firstCard.locator("h3.game-name")).toHaveText(own[0].name);
    // 「奖励点数」在卡片右上，和名称同一行
    await expect(firstCard.locator(".quest-point-head .quest-point-reward")).toHaveText(`奖励点数 ${own[0].rewardPoints}`);
    // 说明不带「说明」标签；每个目标一行（击败／所需道具），没有「目标」标签
    const withGoal = own.find((row) => row.goals.length)!;
    const goalCard = page.locator(`#quest-point-${withGoal.id}`);
    await expect(goalCard.locator("dt", { hasText: /^(说明|目标|奖励点数)$/ })).toHaveCount(0);
    await expect(goalCard.locator("div.quest-row")).toHaveCount(withGoal.goals.length);
    await expect(goalCard.locator("dt")).toHaveText(withGoal.goals.map((goal) => (goal.kind === "kill" ? "击败" : "所需道具")));
    // 卡片没有详情页：除了道具链接，不含任何链接，旧的 qpoint 参数也不再打开任何东西
    await expect(page.locator(".quest-point-card a:not(.quest-item-link)")).toHaveCount(0);
    await expect(page.locator(".quest-stop")).toHaveCount(0);
    await page.goto(`/?area=quests&qcat=awakenPoint1&qpoint=${own[0].id}`);
    await expect(page.locator(".quest-point-card").first()).toBeVisible();
    await expect(page.locator("article.quest-detail")).toHaveCount(0);
    await search(page).fill(own[3].name);
    await expect(page.locator(`#quest-point-${own[3].id}`)).toBeVisible();
    await expect(page.locator(".items-count")).toHaveText(/^共 \d+ 条$/);
    await search(page).fill("绝对没有这样的点数任务");
    await expect(page.getByText("没有匹配的点数任务")).toBeVisible();
    for (const key of ["awakenPoint2", "ultraPoint"]) {
      await open(page, `&qcat=${key}`);
      const rows = pointMissions.filter((row) => row.category === category(key).id);
      await expect(page.locator(".quest-point-card"), key).toHaveCount(rows.length);
      await expect(page.locator(".pager"), key).toHaveCount(0);
    }
  });

  test("手机 390：章芯片和大类栏横向滑动；折叠卡、任务行不横向溢出，点按区域不小于 44px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const state = await mount(page);
    await open(page);
    const chips = page.locator(".quest-chips");
    await expect(chips).toBeVisible();
    await expect(card(page, "0.0")).toHaveAttribute("aria-expanded", "true");
    await card(page, "0.2").click();
    await expect(card(page, "0.2")).toHaveAttribute("aria-expanded", "true");
    expect(await stopIds(stops(page))).toEqual([...membersOfCard("0.0"), ...membersOfCard("0.1"), ...membersOfCard("0.2")]);
    // 键盘：行是链接，Enter 开详情
    await stops(page).first().focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#quest-detail-title")).toBeVisible();
    await page.goBack();
    await expect(stops(page).first()).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    for (const selector of [".quest-category", ".quest-chip", ".quest-card-trigger", ".quest-stop"])
      expect((await page.locator(selector).first().boundingBox())!.height, selector).toBeGreaterThanOrEqual(43);
    // 搜索结果同样不溢出
    await search(page).fill("的");
    await expect(page.locator(".quest-hits").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    // 传奇有很多职业芯片：芯片行在自己里面滑动，选中的那个滑进视野
    await open(page, "&qcat=legend1");
    const count = catalogOf("legend1").groups.length;
    const last = page.locator(`#quest-group-${count - 1}`);
    await last.focus();
    await page.keyboard.press("Enter");
    await expect(last).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => last.evaluate((el) => el.getBoundingClientRect().right <= innerWidth)).toBe(true);
    expect(state.errors).toEqual([]);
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
