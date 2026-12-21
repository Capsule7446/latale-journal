import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { auctionYesText } from "../../src/item-show/auction-text";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import type { Fixture } from "../fixture-package";
import { mountFixture } from "./data-fixture";
import { RULES_PREFIX, buildRulesPackage } from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import {
  buildDisplayPackage,
  displayRow,
} from "../fixtures/reading-rules-v1/display";

const fixture = readFixture();
const itemById = (id: number) =>
  fixture.document.items.find((item) => Number(item.id) === id)!;
const umbrella = itemById(84905009); // [觉醒]黯灭·雨伞：品质、要求、属性、三条特效
const medal = itemById(9020200); // 王者的奥丁勋章：名称色、一条原文缺失的特效
const axe = itemById(9776001); // 吴刚猛男斧头：无属性行，两条特效
const potion = itemById(1044408); // 消耗品：没有品质与属性
const databaseSha256 = fixture.manifest.databaseSha256;

/** Items root and rules root are deployment configuration; every response body stays the producer's. */
async function mount(page: Page, from: Fixture, rules?: RulesPackage) {
  const transport = await mountFixture(page, from);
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
        `<meta name="rules-data-root" content="${rules ? RULES_PREFIX : ""}">`,
      );
    await route.fulfill({ response, body: html });
  });
  if (rules)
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
const panel = (page: Page) => page.locator(".item-panel");
const lines = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((nodes) => nodes.map((n) => n.textContent?.trim()));
// The test reads the producer's rows to know what the page must show; it does not re-derive them.
const stat = (type: number, value: number) =>
  displayRow("equipmentStatFormats", type)!
    .template.replace(/%\+d/, (value >= 0 ? "+" : "") + value)
    .trim();

test("规则资料未接入：名称、类型、原说明照常，面板其余部分写「—」", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const transport = await mount(page, fixture);
  await page.goto(`/?item=${umbrella.id}`);
  await expect(panel(page).locator(".game-name")).toHaveText(umbrella.name);
  await expect(panel(page).locator("[data-rule-status=\"unconnected\"]")).toHaveText("—");
  await expect(panel(page)).not.toContainText("资料未接入");
  await expect(panel(page).locator('[data-description-status="success"]')).toHaveText(
    umbrella.description.value,
  );
  await expect(page.locator(".show-stat, .show-effect, .show-requirements, .show-states")).toHaveCount(0);
  await expect(page.locator(".set-panel")).toHaveCount(0);
  expect(transport.apiCalls).toEqual([]);
  expect(errors).toEqual([]);
});

test("装备面板：名称色｜[类型 - 种类]｜品质｜红字要求｜属性｜特效｜四状态｜原说明，不画心之力", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mount(page, fixture, buildDisplayPackage(databaseSha256));
  await page.goto(`/?item=${umbrella.id}`);
  const row = displayRow("itemDisplayPanels", 84905009)!;
  const economy = displayRow("itemEconomyDetails", 84905009)!;
  const name = panel(page).locator(".game-name");
  await expect(name).toHaveText(umbrella.name);
  await expect(name).toHaveCSS(
    "color",
    `rgb(${row.nameColor!.red}, ${row.nameColor!.green}, ${row.nameColor!.blue})`,
  );
  await expect(panel(page).locator(".show-type")).toHaveText(
    `[${umbrella.placement.typeLabel} - ${row.kindLabel}]`,
  );
  // The whole quality row is the client string of the tier; its colour is the tier's.
  await expect(panel(page).locator(".show-quality")).toHaveText(
    displayRow("panelStrings", 1)!.quality.find((tier) => tier.quality === row.quality)!.text!,
  );
  await expect(panel(page).locator(".show-quality")).toHaveCSS("color", "rgb(255, 0, 0)");
  // Requirement rows in slot order from the client templates (▲ = lower limit), then the info
  // rows (耐久度 range, 属性强化最高等级, 可封印次数). 已觉醒 and the time limit are never drawn.
  const className = displayRow("classes", 75)?.name ?? "—";
  expect(await lines(page, ".show-requirements li")).toEqual([
    `类型：${className}`,
    "限制级别：300 ▲",
    "所需超越2等级：SLv.0.01 ▲",
    "强化耐久度：200 ~ 250",
    "属性强化最高等级：22",
    "可封印次数: 2次",
  ]);
  // panelColors.requirement.met (180, 43, 69) = #b42b45; the info rows are black (rows.*).
  await expect(page.locator(".show-requirement").first()).toHaveCSS("color", "rgb(180, 43, 69)");
  await expect(page.locator(".show-info").first()).toHaveCSS("color", "rgb(0, 0, 0)");
  await expect(panel(page)).not.toContainText("已觉醒");
  expect(await lines(page, ".show-stats .show-stat")).toEqual(
    economy.attributes.map((a) => stat(a.type, a.value)),
  );
  // 千分比照写 ‰（普通怪物支配力 +145‰），不改成 %。
  expect(await lines(page, ".show-stats .show-stat")).toContain("普通怪物支配力 +145‰");
  // Effects: the client's own text, in slot order.
  expect(await lines(page, ".show-effects .show-effect")).toEqual(
    row.equipmentEffects.map((e) => displayRow("growthEffects", e.effectId)!.name),
  );
  // Two lines: 交易 | 破坏 | 存仓, then 拍卖; wording is panelStrings ("不能", not "不可").
  expect(await lines(page, '[data-state-line="permissions"] span')).toEqual([
    "不能交易",
    "可以破坏",
    "不能存仓",
  ]);
  expect(await lines(page, '[data-state-line="auction"] span')).toEqual(["不能拍卖"]);
  // Four states take their colour from panelColors.state: 破坏 allowed, 交易 / 存仓 / 拍卖 forbidden.
  const colors = displayRow("panelColors", 1)!.state;
  const rgb = (entry: typeof colors.allowed) =>
    entry.status === "unknown"
      ? "unknown"
      : `rgb(${entry.value.red}, ${entry.value.green}, ${entry.value.blue})`;
  const states = page.locator(".show-states span");
  await expect(states.nth(0)).toHaveCSS("color", rgb(colors.forbidden));
  await expect(states.nth(1)).toHaveCSS("color", rgb(colors.allowed));
  await expect(panel(page).locator('[data-description-status="success"]')).toHaveText(
    umbrella.description.value,
  );
  // 说明开头的换行不画出来：四状态后只空一行（B18）。
  expect(
    await panel(page).locator(".show-description").evaluate((element) => element.textContent),
  ).toBe(umbrella.description.value.trimStart());
  await expect(page.locator(".set-panel")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("心之力");
  expect(errors).toEqual([]);
});

test("面板版式：宽 204 居中、描边 2px、圆角 3、内边距 10/5/6、字 12px、行高 15px", async ({
  page,
}) => {
  await mount(page, fixture, buildDisplayPackage(databaseSha256));
  await page.goto(`/?item=${umbrella.id}`);
  const item = panel(page);
  await expect(item.locator(".game-name")).toBeVisible();
  await expect(item).toHaveCSS("width", "204px");
  await expect(item).toHaveCSS("border-top-width", "2px");
  await expect(item).toHaveCSS("border-top-color", "rgb(49, 85, 151)");
  await expect(item).toHaveCSS("border-top-left-radius", "3px");
  await expect(item).toHaveCSS("padding", "10px 5px 6px");
  await expect(item).toHaveCSS("font-size", "12px");
  await expect(item).toHaveCSS("line-height", "15px");
  await expect(item).toHaveCSS("background-color", "rgb(255, 255, 255)");
  // 名称、[类型 - 种类]、品质居中。
  for (const selector of [".game-name", ".show-type", ".show-quality"])
    await expect(item.locator(selector)).toHaveCSS("text-align", "center");
  // 居中：左右留白相等（面板在 .show-panels 里，不靠左）。
  const [box, host] = await Promise.all([item.boundingBox(), page.locator(".show-panels").boundingBox()]);
  expect(Math.abs(box!.x - host!.x - (host!.x + host!.width - box!.x - box!.width))).toBeLessThanOrEqual(1);
  // 没有属性缩进；游戏面板里不再有「分类状态」。
  await expect(page.locator(".show-stats li").first()).toHaveCSS("padding-left", "0px");
  await expect(page.locator(".show-stats li").first()).toHaveCSS("text-indent", "0px");
  await expect(page.locator(".item-show")).not.toContainText("分类状态");
});

test("深色主题：面板仍是白底，只有面板外变深", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("journal-theme", "dark"));
  await mount(page, fixture, buildDisplayPackage(databaseSha256));
  await page.goto(`/?item=${umbrella.id}`);
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(panel(page).locator(".game-name")).toBeVisible();
  await expect(panel(page)).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(panel(page).locator(".show-description")).toHaveCSS("color", "rgb(0, 0, 0)");
  await expect(page.locator("body")).not.toHaveCSS("background-color", "rgb(255, 255, 255)");
});

test("名称颜色：资料有色用资料色，没有就跟品质色；任何道具都没有「分类状态」", async ({ page }) => {
  await mount(page, fixture, buildDisplayPackage(databaseSha256));
  const quality = displayRow("panelColors", 1)!.quality;
  const tierColor = (tier: number) => {
    const color = quality.find((entry) => entry.quality === tier)!.color;
    if (color.status === "unknown") throw new Error("tier colour not exported");
    return `rgb(${color.value.red}, ${color.value.green}, ${color.value.blue})`;
  };
  for (const [id, expected] of [
    [84905009, "rgb(158, 126, 138)"], // _NameColor = 1
    [162300006, tierColor(4)], // 无 _NameColor：品质 4（史诗）的色
    [1044408, "rgb(0, 0, 0)"], // 品质 1（普通）本身是黑
  ] as const) {
    await page.goto(`/?item=${id}`);
    await expect(panel(page).locator(".game-name")).toHaveCSS("color", expected);
    await expect(page.locator(".item-show")).not.toContainText("分类状态");
  }
});

test("特效原文缺失写「—」，不写成空；名称色取自资料", async ({ page }) => {
  await mount(page, fixture, buildDisplayPackage(databaseSha256));
  await page.goto(`/?item=${medal.id}`);
  const row = displayRow("itemDisplayPanels", 9020200)!;
  await expect(panel(page).locator(".game-name")).toHaveCSS(
    "color",
    `rgb(${row.nameColor!.red}, ${row.nameColor!.green}, ${row.nameColor!.blue})`,
  );
  const effectId = row.equipmentEffects[0].effectId;
  expect(displayRow("growthEffects", effectId)!.name).toBeNull();
  await expect(page.locator(`[data-effect-id="${effectId}"]`)).toHaveText("—");
  await expect(page.locator(`[data-effect-id="${effectId}"] [data-rule-status="missing-text"]`)).toBeVisible();
});

test("非装备栏：没有属性与特效行；品质每件都有（J#53），四状态与原说明照常", async ({ page }) => {
  await mount(page, fixture, buildDisplayPackage(databaseSha256));
  await page.goto(`/?item=${potion.id}`);
  await expect(panel(page).locator(".game-name")).toHaveText(potion.name);
  await expect(page.locator(".show-stats, .show-effects, .show-form-switch")).toHaveCount(0);
  await expect(page.locator(".item-show")).not.toContainText("强化形态切换");
  const row = displayRow("itemDisplayPanels", 1044408)!;
  await expect(page.locator(".show-quality")).toHaveText(
    displayRow("panelStrings", 1)!.quality.find((tier) => tier.quality === row.quality)!.text!,
  );
  await expect(page.locator(".show-states")).toBeVisible();
  // 它唯一的要求行（1／2004）游戏会画但名称表没文字（noText）：不画，不留一行「—」。
  expect(row.requirements.rows.map((entry) => entry.label.status)).toEqual(["noText"]);
  await expect(page.locator(".show-requirements")).toHaveCount(0);
  await expect(panel(page).locator('[data-description-status="success"]')).toHaveText(
    potion.description.value,
  );
  await expect(panel(page).locator('[data-rule-status="absent"]')).toHaveCount(0);
});

test("套装并排：套名｜(2)～(5)套装｜紫字全套装属性；(4)套装 技能冷却时间减少 +40‰", async ({
  page,
}) => {
  // 51000644 is not an item of the small items fixture, so this test keys 51000644's real
  // itemEconomyDetails row (set 2004 and its attributes) to the fixture axe. Structure only;
  // every value is the producer's.
  const source = displayRow("itemEconomyDetails", 51000644)!;
  await mount(
    page,
    fixture,
    buildDisplayPackage(databaseSha256, (rows) => {
      rows.itemEconomyDetails.push({ ...structuredClone(source), id: 9776001 });
    }),
  );
  await page.goto(`/?item=${axe.id}`);
  const set = displayRow("equipmentSetRules", 2004)!;
  const setPanel = page.locator(".set-panel");
  await expect(setPanel.locator(".set-name")).toHaveText(set.name!);
  // Side by side: the set panel sits to the right of the item panel.
  const [itemBox, setBox] = await Promise.all([
    panel(page).boundingBox(),
    setPanel.boundingBox(),
  ]);
  expect(setBox!.x).toBeGreaterThan(itemBox!.x + itemBox!.width - 1);
  expect(await lines(page, ".set-panel .show-set-pieces")).toEqual([
    "(2)套装",
    "(3)套装",
    "(4)套装",
    "(5)套装",
  ]);
  await expect(
    setPanel.locator('[data-pieces="4"]'),
  ).toContainText("技能冷却时间减少 +40‰");
  await expect(setPanel.locator('[data-pieces="2"]')).toContainText(
    stat(set.partial[0].code, set.partial[0].value),
  );
  const title = setPanel.locator(".show-set-full-title");
  await expect(title).toHaveText("全套装属性");
  // 原型顺序（B19）：套名、全套装属性、再是 (2)～(5) 件档位。
  const [fullBox, tiersBox] = await Promise.all([
    setPanel.locator(".show-set-full").boundingBox(),
    setPanel.locator(".show-set-tiers").boundingBox(),
  ]);
  expect(fullBox!.y + fullBox!.height).toBeLessThanOrEqual(tiersBox!.y);
  // B-R4-2：紫字下一行紧挨着第一条效果，满套效果到 (2)套装 之间只空一行 15 px（原型 p1STYC→H5u9Ts）。
  const [titleBox, firstLineBox, lastLineBox] = await Promise.all([
    title.boundingBox(),
    setPanel.locator(".show-set-full .show-lines > li").first().boundingBox(),
    setPanel.locator(".show-set-full .show-lines > li").last().boundingBox(),
  ]);
  expect(Math.abs(firstLineBox!.y - (titleBox!.y + titleBox!.height))).toBeLessThan(0.5);
  expect(Math.abs(tiersBox!.y - (lastLineBox!.y + lastLineBox!.height) - 15)).toBeLessThan(0.5);
  // panelColors.set.header (154, 65, 176)
  await expect(title).toHaveCSS("color", "rgb(154, 65, 176)");
  // 51000644 的名称色 255,204,100 来自资料；套装面板与道具面板同宽。
  await expect(setPanel).toHaveCSS("width", "204px");
  await expect(panel(page)).toHaveCSS("width", "204px");
  const effect = set.full.find((entry) => entry.type === 2)!;
  await expect(setPanel.locator(".show-set-full")).toContainText(
    displayRow("growthEffects", effect.code)!.name!,
  );
  // Tiers are separate lines, never added together.
  expect(await lines(page, ".set-panel .show-set-full .show-stat")).toEqual(
    set.full.filter((entry) => entry.type === 1).map((entry) => stat(entry.code, entry.value)),
  );
});

test("51000644 的展示行（含套装）：名称色 255,204,100 来自资料", async ({ page }) => {
  // 51000644 is not in the small items fixture: its real panel and economy rows are keyed to the
  // fixture axe. Structure only; every value is the producer's.
  const panelRow = displayRow("itemDisplayPanels", 51000644)!;
  const economy = displayRow("itemEconomyDetails", 51000644)!;
  await mount(
    page,
    fixture,
    buildDisplayPackage(databaseSha256, (rows) => {
      const at = rows.itemDisplayPanels.findIndex((row) => row.id === 9776001);
      rows.itemDisplayPanels.splice(at, 1, { ...structuredClone(panelRow), id: 9776001 });
      rows.itemEconomyDetails.push({ ...structuredClone(economy), id: 9776001 });
    }),
  );
  await page.goto(`/?item=${axe.id}`);
  await expect(panel(page).locator(".game-name")).toHaveCSS("color", "rgb(255, 204, 100)");
  await expect(page.locator(".set-panel")).toBeVisible();
  await expect(page.locator(".item-show")).not.toContainText("分类状态");
});

// 22224061 and 180190104 are not in the small items fixture: their real panel rows are keyed to
// the fixture axe (structure only; every value is the producer's).
type DisplayRows = Parameters<NonNullable<Parameters<typeof buildDisplayPackage>[1]>>[0];
const asAxe = (id: number) => (rows: DisplayRows) => {
  const at = rows.itemDisplayPanels.findIndex((row) => row.id === 9776001);
  rows.itemDisplayPanels.splice(at, 1, {
    ...structuredClone(displayRow("itemDisplayPanels", id)!),
    id: 9776001,
  });
};
const permissions = '[data-state-line="permissions"] span';
const auctionLine = '[data-state-line="auction"] span';

test("22224061：限制级别写「40 ▲ ~ 60 ▼」，品质：普通，四状态两行", async ({ page }) => {
  await mount(page, fixture, buildDisplayPackage(databaseSha256, asAxe(22224061)));
  await page.goto(`/?item=${axe.id}`);
  await expect(panel(page).locator(".show-quality")).toHaveText("品质：普通");
  expect(await lines(page, ".show-requirements li")).toEqual(["限制级别：40 ▲ ~ 60 ▼"]);
  expect(await lines(page, permissions)).toEqual(["不能交易", "可以破坏", "不能存仓"]);
  expect(await lines(page, auctionLine)).toEqual(["不能拍卖"]);
});

test("180190104：品质：普通，拍卖分类：综合（只写大类，不写小类）", async ({ page }) => {
  await mount(page, fixture, buildDisplayPackage(databaseSha256, asAxe(180190104)));
  await page.goto(`/?item=${axe.id}`);
  await expect(panel(page).locator(".show-quality")).toHaveText("品质：普通");
  expect(await lines(page, permissions)).toEqual(["可以交易", "可以破坏", "可以存仓"]);
  const auction = page.locator(auctionLine);
  await expect(auction).toHaveText("拍卖分类：综合");
  await expect(auction).not.toContainText("制造材料");
  // 允许的状态取 panelColors.state.allowed。
  await expect(auction).toHaveCSS("color", "rgb(255, 130, 130)");
});

test("162300006：耐久度没有范围整行不画，属性强化最高等级照写，不画封印与已觉醒", async ({ page }) => {
  await mount(page, fixture, buildDisplayPackage(databaseSha256));
  await page.goto(`/?item=162300006`);
  await expect(panel(page).locator(".game-name")).toBeVisible();
  await expect(panel(page).locator(".show-quality")).toHaveText("品质：史诗");
  expect(await lines(page, ".show-info")).toEqual(["属性强化最高等级：6"]);
  await expect(panel(page)).not.toContainText("可封印次数");
  await expect(panel(page)).not.toContainText("已觉醒");
});

test("unknown 的字段不画该行；读不出的品质写「—」", async ({ page }) => {
  await mount(
    page,
    fixture,
    buildDisplayPackage(databaseSha256, (rows) => {
      const row = rows.itemDisplayPanels.find((entry) => entry.id === 84905009)!;
      row.durability = { row: "unknown", range: { status: "unknown", value: null } };
      row.maxEnchantLevel = { status: "unknown", value: null };
      row.sealBaseCount = { status: "unknown", value: null };
      row.statuses = { trade: "unknown", breakdown: "unknown", storage: "unknown", auction: "unknown" };
      row.quality = null;
      row.qualityLabel = null;
    }),
  );
  await page.goto(`/?item=${umbrella.id}`);
  await expect(panel(page).locator(".show-quality")).toHaveText("—");
  await expect(page.locator(".show-info")).toHaveCount(0);
  await expect(page.locator("[data-state-line]")).toHaveCount(0);
});

test("无记录、读取失败、未接入互相区分", async ({ page }) => {
  // 无记录: the verified package simply has no panel row for this item.
  await mount(
    page,
    fixture,
    buildDisplayPackage(databaseSha256, (rows) => {
      rows.itemDisplayPanels = rows.itemDisplayPanels.filter((row) => row.id !== Number(axe.id));
    }),
  );
  await page.goto(`/?item=${axe.id}`);
  const note = panel(page).locator("[data-rule-status]").first();
  await expect(note).toHaveText("—");
  await expect(note).toHaveAttribute("data-rule-status", "absent");
  await expect(panel(page).locator('[data-description-status="success"]')).toBeVisible();
});

test("来自另一版本的规则包读取失败并可重试，不装成无记录", async ({ page }) => {
  await mount(page, fixture, buildRulesPackage());
  await page.goto(`/?item=${umbrella.id}`);
  const note = panel(page).locator("[data-rule-status]").first();
  await expect(note).toHaveAttribute("data-rule-status", "error");
  await expect(note.getByRole("button", { name: "重试" })).toBeVisible();
  await expect(panel(page).locator(".game-name")).toHaveText(umbrella.name);
});

test("窄屏：面板与套装面板上下排列，不横向溢出", async ({ page }) => {
  const source = displayRow("itemEconomyDetails", 51000644)!;
  await page.setViewportSize({ width: 390, height: 844 });
  await mount(
    page,
    fixture,
    buildDisplayPackage(databaseSha256, (rows) => {
      rows.itemEconomyDetails.push({ ...structuredClone(source), id: 9776001 });
    }),
  );
  await page.goto(`/?item=${axe.id}`);
  await expect(page.locator(".set-panel .set-name")).toBeVisible();
  const [itemBox, setBox] = await Promise.all([
    panel(page).boundingBox(),
    page.locator(".set-panel").boundingBox(),
  ]);
  expect(setBox!.y).toBeGreaterThanOrEqual(itemBox!.y + itemBox!.height - 1);
  // 手机也是 204，不撑满；上下两块都居中（与外框左右留白相等）。
  expect(itemBox!.width).toBe(204);
  expect(setBox!.width).toBe(204);
  expect(Math.abs(itemBox!.x - setBox!.x)).toBeLessThanOrEqual(1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
});

test("头部交易状态行：交易、存仓、拍卖三项取道具包，能写 ✓、不能写 ×，缺值写「—」", async ({ page }) => {
  await mount(page, fixture);
  const wording = {
    trade: { yes: "可交易", no: "不可交易", unknown: "交易 —" },
    storage: { yes: "可存仓", no: "不可存仓", unknown: "存仓 —" },
    // 可拍卖：写「拍卖分类：大类 > 小类」（见下面按道具计算的期望值）
    auction: { yes: "", no: "不能拍卖", unknown: "拍卖 —" },
  } as const;
  for (const item of [umbrella, potion]) {
    await page.goto(`/?item=${item.id}`);
    const chips = page.locator(".trade-status .trade-status-chip");
    await expect(chips).toHaveCount(3);
    const expected = (["trade", "storage", "auction"] as const).map((key) =>
      key === "auction" && item.states.auction === "yes"
        ? auctionYesText(item.auctionCategory)
        : wording[key][item.states[key]],
    );
    expect((await chips.allTextContents()).map((text) => text.trim())).toEqual(expected);
    // 状态行在名称下面、标签条上面
    const [heading, status, tabs] = await Promise.all([
      page.locator("#detail-title").boundingBox(),
      page.locator(".trade-status").boundingBox(),
      page.getByRole("tablist", { name: "道具详情标签" }).boundingBox(),
    ]);
    expect(heading!.y).toBeLessThan(status!.y);
    expect(status!.y).toBeLessThan(tabs!.y);
  }
});

test("没有属性的道具：不画属性行，也不写「属性无记录」；没有强化系列资料不画形态切换", async ({ page }) => {
  await mount(page, fixture, buildDisplayPackage(databaseSha256, (rows) => {
    rows.itemEconomyDetails = rows.itemEconomyDetails.filter((row) => row.id !== Number(umbrella.id));
  }));
  await page.goto(`/?item=${umbrella.id}`);
  await expect(panel(page).locator(".game-name")).toHaveText(umbrella.name);
  await expect(page.locator(".show-stats")).toHaveCount(0);
  await expect(page.locator(".item-show")).not.toContainText(/属性无记录|无记录|资料未接入|强化形态切换/);
});

test("详情头部：名称 35／600，编号、名称、路径紧挨（原型 s3l7Yl）；手机 25", async ({ page }) => {
  await mount(page, fixture);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/?item=${umbrella.id}`);
  const title = page.locator("#detail-title");
  await expect(title).toHaveText(umbrella.name);
  const metrics = () =>
    page.evaluate(() => {
      const h2 = document.querySelector("#detail-title")!;
      const path = document.querySelector(".detail-heading .category-path")!;
      const style = getComputedStyle(h2);
      return {
        size: style.fontSize,
        weight: style.fontWeight,
        gap: path.getBoundingClientRect().top - h2.getBoundingClientRect().bottom,
      };
    });
  const desktop = await metrics();
  expect(desktop.size).toBe("35px");
  expect(desktop.weight).toBe("600");
  expect(desktop.gap).toBeLessThanOrEqual(5);
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await metrics()).size).toBe("25px");
});

test("时装没有耐久度范围资料：展示面板不画「强化耐久度」行", async ({ page }) => {
  await mount(
    page,
    fixture,
    buildDisplayPackage(databaseSha256, (rows) => {
      for (const row of rows.itemDisplayPanels) {
        if (Number(row.id) === Number(umbrella.id))
          row.durability = { row: "drawn", range: { status: "noRange", value: null } };
      }
    }),
  );
  await page.goto(`/?item=${umbrella.id}`);
  await expect(panel(page).locator(".game-name")).toHaveText(umbrella.name);
  await expect(page.locator('.show-info[data-info="durability"]')).toHaveCount(0);
  await expect(page.locator(".item-show")).not.toContainText("强化耐久度");
});
