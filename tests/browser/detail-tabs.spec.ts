import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import type { Fixture } from "../fixture-package";
import { mountFixture } from "./data-fixture";
import {
  RULES_PREFIX,
  buildRulesPackage,
  slice,
} from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";

const fixture = readFixture();
const byType = (nativeType: string, from = fixture) =>
  from.document.items.find((item) => item.placement.nativeType === nativeType)!;
const battle = byType("1/1");
const gem = byType("1/4");
const housing = byType("6/0");
const pet = byType("5/1");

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
          ? {
              status: 200,
              contentType: "application/json; charset=utf-8",
              body: bytes,
            }
          : { status: 404, body: "Missing static file" },
      );
    });
  return transport;
}
// 标签随规则资料异步出现：先等网络静止再读，否则只读到「展示」。
const tabNames = async (page: Page) => {
  await page.waitForLoadState("networkidle");
  return page.getByRole("tab").evaluateAll((tabs) => tabs.map((tab) => tab.textContent));
};
const selected = (page: Page) =>
  page.locator('[role="tab"][aria-selected="true"]');

test("rules not connected: all 11 battle tabs listed, only 展示 usable and open by default", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const transport = await mount(page, fixture);
  await page.goto(`/?item=${battle.id}`);
  await expect(page.locator("#detail-title")).toHaveText(battle.name);
  expect(await tabNames(page)).toEqual([
    "展示",
    "套装",
    "普通候选词条",
    "镶嵌",
    "使用效果",
    "觉醒词条",
    "获取方式",
    "强化",
    "升阶",
    "分解",
    "材料",
  ]);
  await expect(selected(page)).toHaveText("展示");
  await expect(page.getByRole("tab", { name: "强化" })).toBeDisabled();
  await expect(page.locator('[data-description-status="success"]')).toHaveText(
    battle.description.value,
  );
  // No tab in the URL for the default tab.
  expect(new URL(page.url()).searchParams.has("tab")).toBe(false);
  // A shared link to a not-connected tab keeps that tab and says why.
  await page.goto(`/?item=${battle.id}&tab=awakening`);
  await expect(selected(page)).toHaveText("觉醒词条");
  await expect(page.locator("#detail-panel [data-rule-status=\"unconnected\"]")).toHaveText("—");
  await expect(page.locator("#detail-panel")).not.toContainText("资料未接入");
  expect(transport.apiCalls).toEqual([]);
  expect(errors).toEqual([]);
});

test("gem ends with 装备位置; pet equipment has its own five; types outside search still open", async ({
  page,
}) => {
  await mount(page, fixture);
  await page.goto(`/?item=${gem.id}`);
  await expect(page.locator("#detail-title")).toHaveText(gem.name);
  const gemTabs = (await tabNames(page)).map((name) => name!.replace("（未接入）", ""));
  expect(gemTabs.at(-1)).toBe("装备位置");
  expect(gemTabs).toEqual([
    "展示",
    "普通候选词条",
    "镶嵌",
    "觉醒词条",
    "获取方式",
    "强化",
    "升阶",
    "分解",
    "材料",
    "装备位置",
  ]);
  await page.goto(`/?item=${pet.id}`);
  await expect(page.locator("#detail-title")).toHaveText(pet.name);
  expect(
    (await tabNames(page)).map((name) => name!.replace("（未接入）", "")),
  ).toEqual(["展示", "潜力", "宠物图鉴", "获取方式", "配合的阵容"]);
  // Housing shell is excluded from search (not in the list) but its detail link works.
  expect(housing.search.scope).toBe("excluded");
  await page.goto(`/?item=${housing.id}`);
  await expect(page.locator("#detail-title")).toHaveText(housing.name);
  expect(
    (await tabNames(page)).map((name) => name!.replace("（未接入）", "")),
  ).toEqual(["展示", "获取方式", "用途"]);
});

test("a type that is not proven shows only 展示", async ({ page }) => {
  const other = readFixture("items-v1-b");
  const missing = other.document.items.find(
    (item) => item.placement.status === "missing",
  )!;
  await mount(page, other);
  await page.goto(`/?item=${missing.id}&tab=sources`);
  await expect(page.locator("#detail-title")).toHaveText(missing.name);
  expect(await tabNames(page)).toEqual(["展示"]);
  await expect(selected(page)).toHaveText("展示");
  await expect(page.getByText("道具类型未辨识")).toHaveCount(0);
});

test("rules connected: only tabs with a record appear; the tab lives in the URL and survives reload and history", async ({
  page,
}) => {
  const manifest = fixture.manifest;
  const sources = [
    {
      id: Number(battle.id),
      entries: [
        {
          slot: 1,
          how: "strengthen",
          source: "forgeRecipes",
          sourceId: 1,
          count: null,
          evidence: "verified",
        },
      ],
    },
  ];
  // Structural row for this test only (real producer rows cover other ids); restored below.
  const collections = slice.collections as Record<string, unknown[]>;
  const before = collections.itemSources;
  collections.itemSources = sources;
  const pack = buildRulesPackage({ databaseSha256: manifest.databaseSha256 });
  collections.itemSources = before!;
  if (!before) delete collections.itemSources;

  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mount(page, fixture, pack);
  await page.goto(`/?item=${battle.id}`);
  await expect(page.getByRole("tab", { name: "获取方式" })).toBeVisible();
  expect(await tabNames(page)).toEqual(["展示", "获取方式"]);
  await expect(selected(page)).toHaveText("展示");

  await page.getByRole("tab", { name: "获取方式" }).click();
  await expect(selected(page)).toHaveText("获取方式");
  expect(new URL(page.url()).searchParams.get("tab")).toBe("sources");
  await expect(page.locator("#detail-panel")).toHaveAttribute("data-tab", "sources");

  await page.reload();
  await expect(selected(page)).toHaveText("获取方式");

  // A tab the verified package has no record for is not shown, and a stale link falls back to 展示.
  await page.goto(`/?item=${battle.id}&tab=awakening`);
  await expect(page.getByRole("tab", { name: "展示" })).toBeVisible();
  expect(await tabNames(page)).toEqual(["展示", "获取方式"]);
  await expect(selected(page)).toHaveText("展示");

  // Back restores the tab: open sources, go to another item, come back.
  await page.goto(`/?item=${battle.id}&tab=sources`);
  await expect(selected(page)).toHaveText("获取方式");
  // 详情是盖在列表上的弹出卡，列表被遮住：换一件道具走网址（整页导航），再用浏览器后退。
  const other = page
    .locator(`.item-cell:not([data-item-id="${battle.id}"])`)
    .first();
  const otherId = (await other.getAttribute("data-item-id"))!;
  const otherName = await other.locator(".game-name").textContent();
  await page.goto(`/?item=${otherId}`);
  await expect(page.locator("#detail-title")).toHaveText(otherName!);
  await expect(selected(page)).toHaveText("展示");
  await page.goBack();
  await expect(page.locator("#detail-title")).toHaveText(battle.name);
  await expect(selected(page)).toHaveText("获取方式");

  // Arrow keys move between usable tabs.
  await selected(page).focus();
  await page.keyboard.press("Home");
  await expect(selected(page)).toHaveText("展示");
  await page.keyboard.press("ArrowRight");
  await expect(selected(page)).toHaveText("获取方式");
  expect(errors).toEqual([]);
});

test("a rules package from another release is refused instead of mixed in", async ({
  page,
}) => {
  // The unmodified producer subset names a different database than the items fixture.
  await mount(page, fixture, buildRulesPackage());
  await page.goto(`/?item=${battle.id}`);
  await expect(page.getByRole("tab", { name: "获取方式" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "获取方式" })).toBeEnabled();
  await page.getByRole("tab", { name: "获取方式" }).click();
  await expect(page.getByText("资料读取失败")).toBeVisible();
  await expect(page.getByRole("button", { name: "重试" }).last()).toBeVisible();
});
