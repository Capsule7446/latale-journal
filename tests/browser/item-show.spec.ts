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
  await expect(panel(page).locator(".show-quality")).toHaveText(row.qualityLabel!);
  // Requirements are red lines; the class name comes from the package when it has one.
  const className = displayRow("classes", 75)?.name ?? "职业 75";
  expect(await lines(page, ".show-requirements li")).toEqual([
    `职业：${className}`,
    "等级：300",
    "超越Ⅱ：0.01",
  ]);
  await expect(page.locator(".show-requirements")).toHaveCSS("color", "rgb(255, 107, 107)");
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
  await expect(panel(page).locator('[data-description-status="success"]')).toHaveText(
    umbrella.description.value,
  );
  await expect(page.locator(".set-panel")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("心之力");
  expect(errors).toEqual([]);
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

test("非装备栏：没有品质与属性行，四状态与原说明照常", async ({ page }) => {
  await mount(page, fixture, buildDisplayPackage(databaseSha256));
  await page.goto(`/?item=${potion.id}`);
  await expect(panel(page).locator(".game-name")).toHaveText(potion.name);
  await expect(page.locator(".show-quality, .show-stats, .show-effects, .show-form-switch")).toHaveCount(0);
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
  await expect(title).toHaveCSS("color", "rgb(197, 140, 255)");
  const effect = set.full.find((entry) => entry.type === 2)!;
  await expect(setPanel.locator(".show-set-full")).toContainText(
    displayRow("growthEffects", effect.code)!.name!,
  );
  // Tiers are separate lines, never added together.
  expect(await lines(page, ".set-panel .show-set-full .show-stat")).toEqual(
    set.full.filter((entry) => entry.type === 1).map((entry) => stat(entry.code, entry.value)),
  );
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
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
});
