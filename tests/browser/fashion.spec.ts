import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { filterEntries, toEntries } from "../../src/fashion/categories";
import type { FashionKind } from "../../src/fashion/categories";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import { RULES_PREFIX } from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { buildFashionPackage, fashion } from "../fixtures/reading-rules-v1/fashion";
import { mountFixture } from "./data-fixture";

// Real producer rows (11.2.1.1 export, wiki-data#61) behind the real item fixture.
const fixture = readFixture();
const rows = fashion.collections;
const total = (kind: FashionKind) => toEntries(kind, rows).length;
const num = (value: number) => value.toLocaleString("zh-CN");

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
        ? { status: 200, contentType: "application/json; charset=utf-8", body: bytes }
        : { status: 404, body: "Missing static file" },
    );
  });
  return transport;
}

const heading = (page: Page) => page.locator("p.items-count");
const dialog = (page: Page) => page.getByRole("dialog");
const search = (page: Page) => page.getByRole("textbox", { name: "搜索名称" });
const cardIds = (page: Page) =>
  page.locator(".fashion-card").evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-entry-id")));

test.describe("装扮六类", () => {
  let rules: RulesPackage;
  let errors: string[];
  test.beforeAll(() => {
    rules = buildFashionPackage(fixture.manifest.databaseSha256);
  });
  test.beforeEach(({ page }) => {
    errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
  });
  test.afterEach(() => expect(errors).toEqual([]));

  test("入口：首页六张卡的条数、全部功能、装扮导航，查询 API 不可达也不请求", async ({ page }) => {
    const transport = await mount(page, rules);
    const requested: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes(RULES_PREFIX)) requested.push(new URL(request.url()).pathname);
    });
    await page.goto("/");
    for (const [id, label, kind] of [
      ["damage", "伤害数字", "damage"],
      ["card", "个人名片", "card"],
      ["mount", "坐骑", "mount"],
      ["motion", "动作美化", "motion"],
      ["weaponSkin", "武器皮肤", "weaponSkin"],
      ["footEffect", "脚底特效", "footEffect"],
    ] as const) {
      await expect(page.locator(`#home-card-${id}`)).toContainText(label);
      await expect(page.locator(`#home-card-${id}`)).toContainText(`${num(total(kind))} 款`);
    }
    // 默认款不计：伤害数字 127、动作美化 263、武器皮肤 1,655、脚底特效 20。
    await expect(page.locator("#home-card-damage")).toContainText("127 款");
    await expect(page.locator("#home-card-motion")).toContainText("263 款");
    await expect(page.locator("#home-card-weaponSkin")).toContainText("1,655 款");
    await expect(page.locator("#home-card-footEffect")).toContainText("20 款");
    // 条数读清单的 listedCounts：首页读过清单，但没有请求任何装扮资料分片（J#95）。
    expect(requested.some((path) => path.endsWith("manifest.json"))).toBe(true);
    for (const name of [
      "decorations",
      "nameCardAppearances",
      "mountAppearances",
      "motionDecorations",
      "weaponAppearances",
      "weaponSkinGroups",
    ])
      expect(requested.filter((path) => path.includes(`/${name}/`)), name).toEqual([]);
    await page.locator("#home-card-damage").click();
    await expect(page).toHaveURL(/\?area=damage$/);
    await page.locator("#shell-nav-all").click();
    await expect(page.locator("#shell-menu-damage")).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "伤害数字", level: 1 })).toBeVisible();
    await expect(page.locator(".fashion-nav a")).toHaveText([
      "美容",
      "伤害数字",
      "个人名片",
      "坐骑",
      "动作美化",
      "武器皮肤",
      "脚底特效",
    ]);
    await expect(page.locator("#fashion-nav-damage")).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#data-status")).toHaveText(`已接入 127 款 · ${fixture.manifest.gameVersion}`);
    await expect(heading(page)).toHaveText("共 127 款");
    // 导航切到下一类：地址变、当前项变、上一类的参数清掉。
    await search(page).fill("黑月");
    await page.locator("#fashion-nav-card").click();
    await expect(page).toHaveURL(/\?area=card$/);
    await expect(page.locator("#fashion-nav-card")).toHaveAttribute("aria-current", "page");
    expect(await page.locator("body").innerText()).not.toMatch(/资料未接入/);
    expect(transport.apiCalls).toEqual([]);
  });

  test("伤害数字与脚底特效：只按名字搜；卡片只有图和名称", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=damage");
    // 筛选没有单选组（分页条的「每页」除外）
    const filterGroups = page.getByRole("radiogroup").filter({ hasNotText: "每页" });
    await expect(filterGroups).toHaveCount(0);
    await expect(page.getByRole("toolbar")).toHaveCount(0);
    await expect(page.locator(".fashion-card-caption")).toHaveCount(0);
    await search(page).fill("黑月公主");
    await expect(heading(page)).toHaveText("共 1 款");
    await expect(page.locator(".fashion-card")).toHaveText(["黑月公主"]);
    await search(page).fill("没有这个名字");
    await expect(page.getByText("没有匹配的款")).toBeVisible();
    await page.goto("/?area=footEffect");
    await expect(heading(page)).toHaveText("共 20 款");
    await expect(page.locator(".fashion-card").first()).toBeVisible();
    await expect(filterGroups).toHaveCount(0);
  });

  test("伤害数字·黑月公主：展示、获取方式（激活块＋兑换写全：NPC｜地图｜坐标｜材料）", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=damage");
    await search(page).fill("黑月公主");
    await page.locator("#fashion-link-100090").click();
    await expect(page).toHaveURL(/entry=100090/);
    const box = dialog(page);
    await expect(box.locator(".fashion-kicker")).toHaveText("伤害数字 #100090");
    await expect(box.getByRole("heading", { name: "黑月公主" })).toBeVisible();
    await expect(box.getByRole("tab")).toHaveText(["展示", "获取方式"]);
    const panel = box.locator(".fashion-show .game-panel");
    await expect(panel).toContainText("永久激活时尚值：19");
    await expect(panel).toContainText("焕新值：200");
    // 黑月公主没有说明原文：不画说明行。
    await expect(panel.locator(".fashion-show-desc")).toHaveCount(0);

    await box.getByRole("tab", { name: "获取方式" }).click();
    await expect(page).toHaveURL(/dtab=obtain/);
    // 激活道具是单独一块，不画成表：小标题「激活」，下面一行「图标、道具链接、×1」，没有表头。
    await expect(box.getByRole("heading", { name: "激活" })).toBeVisible();
    await expect(box.getByTestId("fashion-activate")).toHaveCount(1);
    await expect(box.getByTestId("fashion-activate")).toContainText("×1");
    await expect(box.getByTestId("fashion-activate").locator(".fashion-item-icon")).toBeVisible();
    await expect(box.getByTestId("fashion-acquire")).toHaveCount(0);
    const exchange = box.getByTestId("fashion-exchange");
    await expect(box.getByRole("heading", { name: "兑换" })).toBeVisible();
    await expect(exchange.locator("thead th")).toHaveText(["NPC", "地图", "坐标", "材料"]);
    const row = exchange.locator("tbody tr");
    await expect(row).toHaveCount(1);
    await expect(row.locator("td")).toHaveText(["小豪", "艾丽娅斯城市", "(4500, 1391)", /×150$/]);
    await expect(row.locator("td").last().locator(".fashion-item-icon")).toBeVisible();
    // 这一款没有副本来源：副本整节不画。
    await expect(box.getByRole("heading", { name: "副本" })).toHaveCount(0);
    expect(await page.locator("body").innerText()).not.toMatch(/资料未接入|推算|未证/);
  });

  test("伤害数字·莱菲卡：副本一节（副本名｜方式｜概率写「—」），没有兑换就不画兑换", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=damage&entry=100105&dtab=obtain");
    const box = dialog(page);
    await expect(box.getByRole("heading", { name: "副本" })).toBeVisible();
    const dungeon = box.getByTestId("fashion-dungeon");
    await expect(dungeon.locator("thead th")).toHaveText(["副本", "方式", "概率"]);
    await expect(dungeon.locator("tbody tr")).toHaveCount(2);
    await expect(dungeon.locator("tbody tr").first().locator("td")).toHaveText([
      "摩克沙（ULv.4600++）",
      "—",
      "—",
    ]);
    await expect(box.getByRole("heading", { name: "兑换" })).toHaveCount(0);
    await expect(box.getByTestId("fashion-exchange")).toHaveCount(0);
  });

  test("个人名片：子类单选必选、品质多选、没有名字搜索；卡片「品质 · 概率」", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=card");
    await expect(page.getByRole("textbox")).toHaveCount(0);
    const subs = page.getByRole("radiogroup", { name: "子类" });
    const quality = page.getByRole("toolbar", { name: "品质" });
    await expect(subs.getByRole("radio")).toHaveText(["名片背景", "名片装饰", "动态名片", "聊天泡泡"]);
    await expect(subs.getByRole("radio", { name: "名片背景" })).toBeChecked();
    await expect(quality.getByRole("button")).toHaveText(["基本", "闪耀"]);
    const background = filterEntries("card", toEntries("card", rows), { sub: 1, q: "", levels: [], group: "" });
    await expect(heading(page)).toHaveText(`共 ${num(background.length)} 款`);
    // 卡片没有名称，第三行是「品质 · 概率」；基本款只写品质。
    await expect(page.locator(".fashion-card-name")).toHaveCount(0);
    await expect(page.locator(".fashion-card-caption").first()).toHaveText("基本");
    await quality.getByRole("button", { name: "闪耀" }).click();
    await expect(page).toHaveURL(/lv=2/);
    await expect(page.locator("#fashion-link-1 .fashion-card-caption")).toHaveText("闪耀 · 0.28%");
    await subs.getByRole("radio", { name: "聊天泡泡" }).click();
    await expect(page).toHaveURL(/sub=4/);
    await expect(page).not.toHaveURL(/lv=/);
    await subs.getByRole("radio", { name: "名片背景" }).click();
    await expect(page).not.toHaveURL(/sub=/);
  });

  test("个人名片·闪耀 #1：展示（时尚值 50、重复保存「—」）、获取方式带概率和每张券的焕新值", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=card&entry=1");
    const box = dialog(page);
    await expect(box.locator(".fashion-kicker")).toHaveText("个人名片 #1");
    await expect(box.getByRole("heading", { name: "名片背景" })).toBeVisible();
    await expect(box.locator(".fashion-tags li")).toHaveText(["闪耀 · 0.28%"]);
    const show = box.locator(".fashion-show");
    await expect(show.locator(".game-panel")).toContainText("永久激活时尚值：50");
    await expect(show.locator(".fashion-show-outside")).toContainText("重复保存时尚值");
    await expect(show.locator(".fashion-show-outside dd")).toHaveText("—");
    // 名片没有名称、说明，焕新值按券计，不在展示里。
    await expect(show.locator(".game-name")).toHaveCount(0);
    await expect(show).not.toContainText("焕新值");
    await box.getByRole("tab", { name: "获取方式" }).click();
    const table = box.getByTestId("fashion-acquire");
    await expect(table.locator("thead th")).toHaveText(["方式", "道具", "数量", "概率", "焕新值"]);
    await expect(table.locator("td.fashion-col-method")).toHaveText([
      "永久激活",
      "永久激活",
      "暂时激活",
      "暂时激活",
      "暂时激活",
    ]);
    await expect(table.locator("td.fashion-col-chance")).toHaveText(["", "", "0.28%", "0.28%", "0.28%"]);
    // 按券计的焕新值：有行的写数值，查不到的写「—」。
    const renewalIds = new Set(rows.fashionRenewalItems.map((row) => row.id));
    const expectedRenewal = [191114777, 291114777, 522220149, 522220049, 511110049].map((id) => {
      const row = rows.fashionRenewalItems.find((r) => r.id === id);
      return renewalIds.has(id) ? String(row!.renewal) : "—";
    });
    await expect(table.locator("td.fashion-col-renewal")).toHaveText(expectedRenewal);
    // 原型 f8nAtL：列宽只算文字（方式 64、数量 40、概率 64、焕新值 48），行高 48，方式和概率不折行（D-R1）。
    const widths = await table.locator("tbody tr").first().evaluate((tr) =>
      [...tr.children].map((cell) => parseFloat(getComputedStyle(cell).width)),
    );
    expect(widths[0]).toBe(64);
    expect(widths[2]).toBe(40);
    expect(widths[3]).toBe(64);
    expect(widths[4]).toBe(48);
    const rowHeights = await table.locator("tbody tr").evaluateAll((trs) =>
      trs.map((tr) => tr.getBoundingClientRect().height),
    );
    for (const height of rowHeights) expect(height).toBeLessThan(52);
    // 名片按券计，没有兑换和副本来源两节。
    await expect(box.getByRole("heading", { name: /兑换|副本/ })).toHaveCount(0);
  });

  test("坐骑：名字搜索＋品质多选；蝙蝠 #50001 展示说明原文、时尚值 5、焕新值 100", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=mount");
    await expect(page.getByRole("radiogroup")).toHaveCount(0);
    const quality = page.getByRole("toolbar", { name: "品质" });
    await expect(quality.getByRole("button")).toHaveText(["普通", "稀有", "闪耀"]);
    await expect(heading(page)).toHaveText("共 137 款");
    await quality.getByRole("button", { name: "闪耀" }).click();
    await expect(heading(page)).toHaveText("共 61 款");
    await quality.getByRole("button", { name: "普通" }).click();
    await expect(heading(page)).toHaveText("共 78 款");
    await expect(page).toHaveURL(/lv=1(%2C|,)3/);
    await quality.getByRole("button", { name: "闪耀" }).click();
    await quality.getByRole("button", { name: "普通" }).click();
    await search(page).fill("蝙蝠");
    await expect(page.locator("#fashion-link-50001")).toContainText("蝙蝠");
    await expect(page.locator("#fashion-link-50001 .fashion-card-caption")).toHaveText("普通");
    await page.locator("#fashion-link-50001").click();
    const box = dialog(page);
    await expect(box.locator(".fashion-kicker")).toHaveText("坐骑 #50001");
    await expect(box.locator(".fashion-tags li")).toHaveText(["普通"]);
    const show = box.locator(".fashion-show .game-panel");
    await expect(show.locator(".fashion-show-desc")).toContainText("※可前往商城或官网页面商城购买获得※");
    await expect(show).toContainText("永久激活时尚值：5");
    await expect(show).toContainText("焕新值：100");
  });

  test("动作美化：有名字搜索（占位「搜索名称」）；子类只有「坐下」且默认选中；品质普通／稀有／闪耀；基础不列", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=motion");
    const subs = page.getByRole("radiogroup", { name: "子类" });
    await expect(subs.getByRole("radio")).toHaveText(["坐下"]);
    await expect(subs.getByRole("radio", { name: "坐下" })).toBeChecked();
    await subs.getByRole("radio", { name: "坐下" }).click();
    await expect(subs.getByRole("radio", { name: "坐下" })).toBeChecked();
    await expect(search(page)).toHaveAttribute("placeholder", "搜索名称");
    const quality = page.getByRole("toolbar", { name: "品质" });
    await expect(quality.getByRole("button")).toHaveText(["普通", "稀有", "闪耀"]);
    await expect(heading(page)).toHaveText("共 263 款");
    await quality.getByRole("button", { name: "普通" }).click();
    await expect(heading(page)).toHaveText("共 11 款");
    await expect(page.locator("#fashion-link-100000")).toHaveCount(0);
    await expect(page.locator(".fashion-card-caption").first()).toHaveText("普通");
    await page.locator(".fashion-card").first().click();
    await expect(dialog(page).locator(".fashion-kicker")).toContainText("动作美化 #");
    await expect(dialog(page).locator(".fashion-show .game-panel")).toContainText(/焕新值：\d/);
  });

  test("武器皮肤：武器类型下拉（全部＋41 组）、品质多选、名字搜索叠加；卡片「武器类型 · 品质」", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=weaponSkin");
    await expect(heading(page)).toHaveText("共 1,655 款");
    const quality = page.getByRole("toolbar", { name: "品质" });
    await expect(quality.getByRole("button")).toHaveText(["普通", "副本", "特殊", "闪耀"]);
    const select = page.getByRole("button", { name: /武器类型/ });
    await expect(select).toContainText("全部");
    await select.click();
    const options = page.getByRole("listbox").getByRole("option");
    await expect(options).toHaveCount(42);
    await expect(options.first()).toHaveText("全部");
    await expect(options.nth(1)).toHaveText("双手剑");
    await options.filter({ hasText: /^短剑$/ }).click();
    await expect(page).toHaveURL(/wt=102/);
    const shortSwords = filterEntries("weaponSkin", toEntries("weaponSkin", rows), {
      sub: 0,
      q: "",
      levels: [],
      group: "102",
    });
    await expect(heading(page)).toHaveText(`共 ${num(shortSwords.length)} 款`);
    await quality.getByRole("button", { name: "特殊" }).click();
    await search(page).fill("马力欧");
    await expect(page.locator("#fashion-link-102040")).toBeVisible();
    await expect(page.locator("#fashion-link-102040 .fashion-card-caption")).toHaveText("短剑 · 特殊");
    await page.locator("#fashion-link-102040").click();
    const box = dialog(page);
    await expect(box.locator(".fashion-kicker")).toHaveText("武器皮肤 #102040");
    await expect(box.locator(".fashion-tags li")).toHaveText(["短剑", "特殊"]);
    const show = box.locator(".fashion-show .game-panel");
    await expect(show).toContainText("永久激活时尚值：51");
    await expect(show).toContainText("焕新值：500");
    await box.getByRole("tab", { name: "获取方式" }).click();
    // 激活、活动道具各一块：小标题加一行「图标、链接、×数量」；活动道具没有数量。
    await expect(box.getByRole("heading", { name: /^(激活|活动道具)$/ })).toHaveText(["激活", "活动道具"]);
    const blocks = box.getByTestId("fashion-activate");
    await expect(blocks).toHaveCount(2);
    await expect(blocks.first()).toContainText("×1");
    await expect(blocks.last()).not.toContainText("×");
    await expect(box.getByTestId("fashion-acquire")).toHaveCount(0);
    // 本款有两件道具可被兑换：兑换表多一列「获得」。
    await expect(box.getByTestId("fashion-exchange").locator("thead th")).toHaveText([
      "获得",
      "NPC",
      "地图",
      "坐标",
      "材料",
    ]);
    // 回到「全部」类型：清掉 wt。
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /武器类型/ }).click();
    await page.getByRole("listbox").getByRole("option", { name: "全部" }).click();
    await expect(page).not.toHaveURL(/wt=/);
  });

  test("网址还原：刷新后搜索、子类、品质、类型和页码都在；不认识的值被忽略", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=weaponSkin&wt=102&lv=2,3&fsize=24&fpage=2");
    await expect(page.getByRole("button", { name: /武器类型/ })).toContainText("短剑");
    await expect(page.getByRole("toolbar", { name: "品质" }).getByRole("button", { name: "特殊" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // 第 2 页只在款数超过一页时存在，否则退回最后一页（同道具图鉴）。
    const matched = filterEntries("weaponSkin", toEntries("weaponSkin", rows), {
      sub: 0,
      q: "",
      levels: ["2", "3"],
      group: "102",
    }).length;
    await expect(page.locator(".fashion-card")).toHaveCount(matched > 24 ? Math.min(24, matched - 24) : matched);
    await page.goto("/?area=mount&lv=1,9&wt=102&sub=4&q=%E8%9D%99");
    await expect(page.getByRole("toolbar", { name: "品质" }).getByRole("button", { name: "普通" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: /武器类型/ })).toHaveCount(0);
    await expect(heading(page)).toHaveText(/^共 \d+ 款$/);
  });

  test("弹窗的道具链接到道具详情，后退回到弹窗，再后退回到列表", async ({ page }) => {
    // 道具资料夹具是子集、不含这些激活道具：把马力欧短剑的激活道具指到夹具里有的道具，只改这一个测试的资料包。
    const target = fixture.document.items[0]!;
    const linked = buildFashionPackage(fixture.manifest.databaseSha256, (edit) => {
      edit.weaponAppearances.find((row) => row.id === 102040)!.activationItem = {
        id: Number(target.id),
        state: "resolved",
      };
    });
    await mount(page, linked);
    await page.goto("/?area=weaponSkin&entry=102040&dtab=obtain");
    const link = dialog(page).getByRole("link", { name: target.name });
    await expect(link).toHaveAttribute("href", `/?item=${target.id}`);
    // 夹具里查不到名字的道具只写编号，不猜名称、不链接。
    await expect(dialog(page).getByText(/^道具 #/).first()).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(`/?item=${target.id}`);
    await page.goBack();
    await expect(page).toHaveURL(/area=weaponSkin&entry=102040&dtab=obtain/);
    await expect(dialog(page)).toBeVisible();
  });

  test("键盘与历史：回车打开、Esc 关闭并回到那一格；后退关弹窗；没有的编号写「—」并可关闭", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=mount");
    await expect(heading(page)).toHaveText("共 137 款");
    const firstId = (await cardIds(page))[0]!;
    await page.locator(`#fashion-link-${firstId}`).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`entry=${firstId}`));
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).not.toHaveURL(/entry=/);
    await expect(page.locator(`#fashion-link-${firstId}`)).toBeFocused();
    await page.locator(`#fashion-link-${firstId}`).click();
    await page.goBack();
    await expect(dialog(page)).toHaveCount(0);
    await page.goto("/?area=mount&entry=999999999");
    await expect(dialog(page).locator(".fashion-tab-panel")).toHaveText("—");
    expect(await page.locator("body").innerText()).not.toContain("未收录");
    await dialog(page).getByRole("button", { name: "关闭" }).click();
    await expect(dialog(page)).toHaveCount(0);
  });

  test("手机 390 宽：弹窗是底部弹层；兑换改竖排「标签｜值」；页面不横向溢出", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mount(page, rules);
    await page.goto("/?area=damage");
    await expect(heading(page)).toHaveText("共 127 款");
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await search(page).fill("黑月公主");
    await page.locator("#fashion-link-100090").click();
    const box = page.locator(".fashion-modal");
    await expect(box).toBeVisible();
    const rect = await box.boundingBox();
    expect(rect!.x).toBe(0);
    expect(Math.round(rect!.width)).toBe(390);
    expect(Math.round(rect!.y + rect!.height)).toBe(844);
    await dialog(page).getByRole("tab", { name: "获取方式" }).click();
    await expect(dialog(page).locator("th.fashion-col-method")).toBeHidden();
    const exchange = dialog(page).getByTestId("fashion-exchange");
    await expect(exchange.locator("thead")).toBeHidden();
    await expect(exchange.locator("tbody td")).toHaveCount(4);
    const labels = await exchange
      .locator("tbody td")
      .evaluateAll((cells) => cells.map((cell) => getComputedStyle(cell, "::before").content));
    expect(labels).toEqual(['"NPC"', '"地图"', '"坐标"', '"材料"']);
    expect(await box.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await page.keyboard.press("Escape");
    await expect(search(page)).toHaveValue("黑月公主");
  });

  // 原型 ogwzA：名片、坐骑不滚；动作美化、武器皮肤滚到 160；脚底特效滚到底、右端不渐隐。
  // 字宽随环境字体变，这里只验规则：当前项整个落在渐隐区外（渐隐 32，只在还能往那边滑的一端）。
  test("手机 390 宽：装扮导航打开时当前项露全，不落在两端渐隐区里", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mount(page, rules);
    for (const area of ["card", "mount", "motion", "weaponSkin", "footEffect"]) {
      await page.goto(`/?area=${area}`);
      await expect(page.locator(`#fashion-nav-${area}`)).toHaveAttribute("aria-current", "page");
      const nav = await page.locator(".fashion-nav").evaluate((node) => {
        const current = node.querySelector<HTMLElement>('[aria-current="page"]')!;
        return {
          scroll: node.scrollLeft,
          max: node.scrollWidth - node.clientWidth,
          width: node.clientWidth,
          fadeL: node.hasAttribute("data-fade-l"),
          fadeR: node.hasAttribute("data-fade-r"),
          left: current.offsetLeft - node.scrollLeft,
          right: current.offsetLeft + current.offsetWidth - node.scrollLeft,
        };
      });
      expect(nav.max, area).toBeGreaterThan(0);
      expect(nav.left, area).toBeGreaterThanOrEqual(nav.fadeL ? 32 : 0);
      expect(nav.right, area).toBeLessThanOrEqual(nav.width - (nav.fadeR ? 32 : 0));
      if (area === "card") expect(nav.scroll, area).toBe(0);
      if (area === "footEffect") {
        expect(nav.scroll, area).toBe(nav.max);
        expect(nav.fadeR, area).toBe(false);
      }
    }
  });
});

test("资料包读取失败：显示错误并可重试，不当作没有款", async ({ page }) => {
  const rules = buildFashionPackage(fixture.manifest.databaseSha256);
  await mount(page, rules);
  let fail = true;
  await page.route(`**${RULES_PREFIX}**`, async (route) => {
    if (fail && route.request().url().includes("/mountAppearances/")) {
      await route.fulfill({ status: 503, body: "Unavailable" });
      return;
    }
    await route.fallback();
  });
  await page.goto("/?area=mount");
  await expect(page.getByText("资料加载失败").first()).toBeVisible();
  await expect(page.locator("p.items-count")).toHaveText("共 — 款");
  fail = false;
  await page.getByRole("button", { name: "重试" }).click();
  await expect(page.locator("p.items-count")).toHaveText("共 137 款");
});

test("没有这一类资料（集合为空）：页面写「—」，首页卡片读清单的真实 0 款，不写资料未接入", async ({ page }) => {
  const rules = buildFashionPackage(fixture.manifest.databaseSha256, (edit) => {
    edit.mountAppearances.length = 0;
  });
  await mount(page, rules);
  await page.goto("/");
  await expect(page.locator("#home-card-mount")).toContainText("0 款");
  await expect(page.locator("#home-card-damage")).toContainText("127 款");
  await page.goto("/?area=mount");
  await expect(page.locator("#data-status")).toHaveText("—");
  await expect(page.locator("p.items-count")).toHaveText("共 — 款");
  expect(await page.locator("body").innerText()).not.toMatch(/资料未接入|共 0 款/);
});

// 验收截图：FASHION_SHOTS=<目录> npx playwright test tests/browser/fashion.spec.ts -g 截图
test.describe("截图", () => {
  test.skip(!process.env.FASHION_SHOTS, "只在需要截图时运行");
  for (const [label, viewport] of [
    ["desktop-1280", { width: 1280, height: 900 }],
    ["mobile-390", { width: 390, height: 844 }],
  ] as const) {
    test(label, async ({ page }) => {
      const out = process.env.FASHION_SHOTS;
      await page.setViewportSize(viewport);
      await mount(page, buildFashionPackage(fixture.manifest.databaseSha256));
      const shot = (name: string) => page.screenshot({ path: `${out}/${label}-${name}.png` });
      await page.goto("/");
      await expect(page.locator("#home-card-damage")).toContainText("127 款");
      await shot("home");
      // 伤害数字：列表、展示、获取方式（兑换）、获取方式（副本）。
      await page.goto("/?area=damage");
      await expect(page.locator(".fashion-card").first()).toBeVisible();
      await shot("damage-list");
      await search(page).fill("黑月公主");
      await page.locator("#fashion-link-100090").click();
      await expect(dialog(page)).toBeVisible();
      await shot("damage-dialog-show");
      await dialog(page).getByRole("tab", { name: "获取方式" }).click();
      await expect(page.getByTestId("fashion-exchange")).toBeVisible();
      await shot("damage-dialog-exchange");
      await page.goto("/?area=damage&entry=100105&dtab=obtain");
      await expect(page.getByTestId("fashion-dungeon")).toBeVisible();
      await shot("damage-dialog-dungeon");
      // 个人名片、坐骑、动作美化、武器皮肤、脚底特效。
      await page.goto("/?area=card");
      await expect(page.locator(".fashion-card").first()).toBeVisible();
      await shot("card-list");
      await page.goto("/?area=card&entry=1&dtab=obtain");
      await expect(dialog(page)).toBeVisible();
      await shot("card-dialog-obtain");
      await page.goto("/?area=mount");
      await expect(page.locator(".fashion-card").first()).toBeVisible();
      await shot("mount-list");
      await page.goto("/?area=mount&entry=50001");
      await expect(dialog(page)).toBeVisible();
      await shot("mount-dialog-show");
      await page.goto("/?area=motion");
      await expect(page.locator(".fashion-card").first()).toBeVisible();
      await shot("motion-list");
      await page.goto("/?area=weaponSkin&wt=102&lv=2");
      await expect(page.locator(".fashion-card").first()).toBeVisible();
      await shot("weaponSkin-list");
      await page.getByRole("button", { name: /武器类型/ }).click();
      await expect(page.getByRole("listbox").getByRole("option").first()).toBeVisible();
      await shot("weaponSkin-select");
      await page.keyboard.press("Escape");
      await page.goto("/?area=weaponSkin&entry=102040&dtab=obtain");
      await expect(dialog(page)).toBeVisible();
      await shot("weaponSkin-dialog-obtain");
      await page.goto("/?area=footEffect");
      await expect(page.locator(".fashion-card").first()).toBeVisible();
      await shot("footEffect-list");
    });
  }
});
