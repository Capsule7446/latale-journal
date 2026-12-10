import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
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

test("规则资料未接入：名称、类型、原说明照常，面板其余部分写资料未接入", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const transport = await mount(page, fixture);
  await page.goto(`/?item=${umbrella.id}`);
  await expect(panel(page).locator(".game-name")).toHaveText(umbrella.name);
  await expect(panel(page).getByText("展示面板资料未接入")).toBeVisible();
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
  // Requirements are red lines; the class name comes from the package when it has one.
  const className = displayRow("classes", 75)?.name ?? "职业 75";
  expect(await lines(page, ".show-requirements li")).toEqual([
    `职业：${className}`,
    "等级：300",
    "超越Ⅱ：0.01",
  ]);
  // panelColors.requirement.met (180, 43, 69) = #b42b45
  await expect(page.locator(".show-requirements")).toHaveCSS("color", "rgb(180, 43, 69)");
  expect(await lines(page, ".show-stats .show-stat")).toEqual(
    economy.attributes.map((a) => stat(a.type, a.value)),
  );
  // 千分比照写 ‰（普通怪物支配力 +145‰），不改成 %。
  expect(await lines(page, ".show-stats .show-stat")).toContain("普通怪物支配力 +145‰");
  // Effects: the client's own text, in slot order.
  expect(await lines(page, ".show-effects .show-effect")).toEqual(
    row.equipmentEffects.map((e) => displayRow("growthEffects", e.effectId)!.name),
  );
  expect(await lines(page, ".show-states span")).toEqual([
    "不可交易",
    "不可存仓",
    "可以破坏",
    "不能拍卖",
  ]);
  // Four states take their colour from panelColors.state: 破坏 allowed, 交易 / 存仓 / 拍卖 forbidden.
  const colors = displayRow("panelColors", 1)!.state;
  const rgb = (entry: typeof colors.allowed) =>
    entry.status === "unknown"
      ? "unknown"
      : `rgb(${entry.value.red}, ${entry.value.green}, ${entry.value.blue})`;
  const states = page.locator(".show-states span");
  await expect(states.nth(0)).toHaveCSS("color", rgb(colors.forbidden));
  await expect(states.nth(2)).toHaveCSS("color", rgb(colors.allowed));
  await expect(panel(page).locator('[data-description-status="success"]')).toHaveText(
    umbrella.description.value,
  );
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

test("特效原文缺失单独说明，不写成空；名称色取自资料", async ({ page }) => {
  await mount(page, fixture, buildDisplayPackage(databaseSha256));
  await page.goto(`/?item=${medal.id}`);
  const row = displayRow("itemDisplayPanels", 9020200)!;
  await expect(panel(page).locator(".game-name")).toHaveCSS(
    "color",
    `rgb(${row.nameColor!.red}, ${row.nameColor!.green}, ${row.nameColor!.blue})`,
  );
  const effectId = row.equipmentEffects[0].effectId;
  expect(displayRow("growthEffects", effectId)!.name).toBeNull();
  await expect(page.locator(`[data-effect-id="${effectId}"]`)).toHaveText(
    `效果 ${effectId}：原文缺失`,
  );
  await expect(page.locator(`[data-effect-id="${effectId}"] [data-rule-status="missing-text"]`)).toBeVisible();
});

test("非装备栏：没有属性与特效行；品质每件都有（J#53），四状态与原说明照常", async ({ page }) => {
  await mount(page, fixture, buildDisplayPackage(databaseSha256));
  await page.goto(`/?item=${potion.id}`);
  await expect(panel(page).locator(".game-name")).toHaveText(potion.name);
  await expect(page.locator(".show-stats, .show-effects, .show-form-switch")).toHaveCount(0);
  const row = displayRow("itemDisplayPanels", 1044408)!;
  await expect(page.locator(".show-quality")).toHaveText(
    displayRow("panelStrings", 1)!.quality.find((tier) => tier.quality === row.quality)!.text!,
  );
  await expect(page.locator(".show-states")).toBeVisible();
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
  await expect(note).toHaveText("展示面板无记录");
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
