import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ItemRef, RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import { RULES_PREFIX } from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { configureRoot, mountFixture } from "./data-fixture";
import { BATTLE, GEM, buildEquipPackage } from "./equip-rows";

/**
 * 设置（J#55）：桌面右侧抽屉、手机底部弹层；本机配置与资料版本两个页签。
 * 规则包用结构测试行（equip-rows.ts：契约形状，不是游戏资料）。
 */
const fixture = readFixture();
const databaseSha256 = fixture.manifest.databaseSha256;
const ref = (id: number): ItemRef => ({ id, state: "resolved" });

type Bonus = RuleRows["successRateBonusSources"];
const bonus = (over: Partial<Bonus> & Pick<Bonus, "id" | "source">): Bonus => ({
  appliesTo: "both",
  addedPercent: "5",
  evidence: "verified",
  statedText: null,
  exclusion: { state: "none", text: null },
  exclusiveGroup: { status: "unknown", value: null },
  appliesToEvidence: "verified",
  ...over,
});
const BONUSES: Bonus[] = [
  bonus({ id: 1, source: { kind: "title", sourceId: 720 }, exclusiveGroup: { status: "inferred", value: "title" } }),
  bonus({
    id: 2,
    source: { kind: "title", sourceId: 721 },
    appliesTo: "enchant",
    addedPercent: "3",
    exclusiveGroup: { status: "inferred", value: "title" },
  }),
  bonus({
    id: 3,
    source: { kind: "item", item: ref(BATTLE), mergedEffectId: null },
    appliesTo: "enchant",
    addedPercent: "2",
    exclusiveGroup: { status: "ok", value: "enchantTonic" },
  }),
  bonus({
    id: 4,
    source: { kind: "item", item: ref(GEM), mergedEffectId: null },
    appliesTo: "enchant",
    addedPercent: "4",
    exclusiveGroup: { status: "ok", value: "enchantElixir" },
  }),
  bonus({ id: 5, source: { kind: "effect", sourceId: 13005702 }, addedPercent: "9", evidence: "unverified" }),
];

async function mount(page: Page, extra: Parameters<typeof buildEquipPackage>[1] = {}, withRules = true) {
  const rules: RulesPackage = buildEquipPackage(databaseSha256, { successRateBonusSources: BONUSES, ...extra });
  const transport = await mountFixture(page, fixture);
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    const html = (await response.text())
      .replace(/<meta\b[^>]*name="items-data-root"[^>]*>/, `<meta name="items-data-root" content="${DATA_PREFIX}">`)
      .replace(
        /<meta\b[^>]*name="rules-data-root"[^>]*>/,
        `<meta name="rules-data-root" content="${withRules ? RULES_PREFIX : ""}">`,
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

const dialog = (page: Page) => page.getByRole("dialog", { name: "设置" });
const choice = (page: Page, text: string | RegExp) => dialog(page).locator("label.set-radio", { hasText: text });
const rowOf = (page: Page, label: string) => dialog(page).locator(".set-row", { hasText: label });
const openSettings = async (page: Page) => {
  await page.locator("#shell-settings").click();
  await expect(dialog(page)).toBeVisible();
  await expect(rowOf(page, "加成合计 · 强化")).toContainText("+0%"); // 规则包读到后才有合计
};

let errors: string[];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => expect(errors).toEqual([]));

test.describe("设置 · 桌面抽屉", () => {
  test("右侧抽屉，两个页签；Esc 关闭，焦点回到「设置」按钮", async ({ page }) => {
    const transport = await mount(page);
    await page.goto("/?area=items");
    await page.locator("#shell-settings").click();
    const box = (await dialog(page).boundingBox())!;
    const view = page.viewportSize()!;
    expect(box.x + box.width).toBeCloseTo(view.width, 0); // 贴右
    expect(box.height).toBeCloseTo(view.height, 0); // 通高
    await expect(dialog(page).getByRole("tab")).toHaveText(["本机配置", "资料版本"]);
    await expect(dialog(page).getByRole("tab", { name: "本机配置" })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator("#shell-settings")).toBeFocused();
    expect(transport.apiCalls).toEqual([]);
  });

  test("点关闭、点遮罩也能关；点版本号直达「资料版本」", async ({ page }) => {
    await mount(page);
    await page.goto("/");
    await page.locator("#data-status").getByRole("button", { name: fixture.manifest.gameVersion }).click();
    await expect(dialog(page).getByRole("tab", { name: "资料版本" })).toHaveAttribute("aria-selected", "true");
    await dialog(page).getByRole("button", { name: "关闭设置" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await page.locator("#shell-settings").click();
    await expect(dialog(page).getByRole("tab", { name: "本机配置" })).toHaveAttribute("aria-selected", "true");
    await page.mouse.click(40, 400);
    await expect(dialog(page)).toHaveCount(0);
  });

  test("主题和密度：切换后立刻生效，刷新后还在；设置里没有单价", async ({ page }) => {
    await mount(page);
    await page.goto("/?area=items");
    await page.locator("#shell-settings").click();
    const group = dialog(page);
    await expect(group.getByRole("radio", { name: "浅色" })).toBeVisible();
    await group.getByRole("radio", { name: "深色" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await group.getByRole("radio", { name: "紧凑" }).click();
    await expect(page.locator("html")).toHaveClass(/compact/);
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.locator("html")).toHaveClass(/compact/);
    await page.locator("#shell-settings").click();
    await expect(group.getByRole("radio", { name: "深色" })).toBeChecked();
    await expect(group).not.toContainText(/单价|石头|材料/);
  });

  test("成功率加成：称号单选、药水各一组；未证的行置灰写「—」，不计入合计", async ({ page }) => {
    await mount(page);
    await page.goto("/?area=items");
    await openSettings(page);
    await expect(dialog(page)).not.toContainText("13005702"); // 未证来源不出现

    await choice(page, /称号 720/).click();
    await expect(rowOf(page, "加成合计 · 强化")).toContainText("+5%");
    await expect(rowOf(page, "加成合计 · 镶嵌")).toContainText("+5%");
    await choice(page, /称号 721/).click(); // 同组互相取代：不是 +8%
    await expect(rowOf(page, "加成合计 · 强化")).toContainText("+0%");
    await expect(rowOf(page, "加成合计 · 镶嵌")).toContainText("+3%");
    await choice(page, /吴刚猛男斧头/).click(); // 妙药，镶嵌 +2
    await choice(page, /闪亮的 无视防御/).click(); // 神药，镶嵌 +4；与妙药可叠加
    await expect(rowOf(page, "加成合计 · 镶嵌")).toContainText("+9%");
    await expect(rowOf(page, "加成合计 · 强化")).toContainText("+0%");
    await choice(page, /称号 721/).locator("xpath=ancestor::div[contains(@class,'set-choice')]").getByText("不使用").click();
    await expect(rowOf(page, "加成合计 · 镶嵌")).toContainText("+6%");

    // 外交：巴尔特、玛丽各 Lv1～5，只显示等级；没证实的加成写「—」
    const balt = dialog(page).getByRole("radiogroup", { name: /巴尔特/ });
    const mary = dialog(page).getByRole("radiogroup", { name: /玛丽/ });
    await expect(balt.getByRole("radio")).toHaveCount(5);
    await expect(balt.getByRole("radio", { name: "Lv1" })).toBeChecked();
    await balt.locator("label", { hasText: "Lv4" }).click();
    await expect(balt.getByRole("radio", { name: "Lv4" })).toBeChecked();
    await expect(mary.getByRole("radio", { name: "Lv1" })).toBeChecked();
    for (const label of ["面具", "外交 · 巴尔特", "外交 · 玛丽", "时尚值", "用 20% / 5% 镶嵌石补到 100%", "人品爆发概率"]) {
      const row = rowOf(page, label);
      await expect(row).toHaveAttribute("data-unproven", "true");
      await expect(row.locator(".set-row-value")).toHaveText("—");
    }
    await expect(dialog(page).getByRole("switch", { name: "面具" })).toBeDisabled();
    await expect(dialog(page).getByRole("switch", { name: /镶嵌石补到 100%/ })).toBeDisabled();
    await expect(dialog(page).getByLabel("人品爆发概率")).toBeDisabled();
    // 合计只含已证来源：外交等级、时尚值怎么改都不动
    await dialog(page).getByLabel("时尚值").fill("999");
    await expect(rowOf(page, "加成合计 · 镶嵌")).toContainText("+6%");
  });

  test("没接规则资料：加成行写「—」，合计也是「—」，不写 0", async ({ page }) => {
    await mount(page, {}, false);
    await page.goto("/?area=items");
    await page.locator("#shell-settings").click();
    await expect(rowOf(page, "称号").first().locator(".set-row-value")).toHaveText("—");
    await expect(rowOf(page, "加成合计 · 强化").locator(".set-row-value")).toHaveText("—");
    await expect(rowOf(page, "加成合计 · 镶嵌").locator(".set-row-value")).toHaveText("—");
    await expect(dialog(page)).not.toContainText("资料未接入");
  });

  test("导出、清空、再导入：配置恢复", async ({ page }, testInfo) => {
    await mount(page);
    await page.goto("/?area=items");
    await openSettings(page);
    await choice(page, /称号 720/).click();
    await dialog(page).getByRole("radiogroup", { name: /玛丽/ }).locator("label", { hasText: "Lv3" }).click();
    await dialog(page).getByLabel("时尚值").fill("1234");
    await dialog(page).getByLabel("1 元人民币兑 Ely").fill("800");
    await dialog(page).getByRole("radio", { name: "深色" }).click();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog(page).getByRole("button", { name: "导出" }).click(),
    ]);
    const file = testInfo.outputPath("config.json");
    await download.saveAs(file);

    await dialog(page).getByRole("button", { name: "清空本机配置" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await expect(choice(page, /称号 720/)).not.toHaveAttribute("data-selected");
    await expect(dialog(page).getByLabel("时尚值")).toHaveValue("");
    await expect(dialog(page).getByLabel("1 元人民币兑 Ely")).toHaveValue("");
    await expect(dialog(page).getByRole("radiogroup", { name: /玛丽/ }).getByRole("radio", { name: "Lv1" })).toBeChecked();
    await expect(rowOf(page, "加成合计 · 强化")).toContainText("+0%");

    await dialog(page).locator('input[type="file"]').setInputFiles(file);
    await expect(choice(page, /称号 720/)).toHaveAttribute("data-selected", "true");
    await expect(rowOf(page, "加成合计 · 强化")).toContainText("+5%");
    await expect(dialog(page).getByRole("radiogroup", { name: /玛丽/ }).getByRole("radio", { name: "Lv3" })).toBeChecked();
    await expect(dialog(page).getByLabel("时尚值")).toHaveValue("1234");
    await expect(dialog(page).getByLabel("1 元人民币兑 Ely")).toHaveValue("800");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(dialog(page).getByRole("alert")).toHaveCount(0);
    // 刷新后仍在本机
    await page.reload();
    await page.locator("#shell-settings").click();
    await expect(dialog(page).getByLabel("时尚值")).toHaveValue("1234");
  });

  test("导入坏文件：报错，原配置不动", async ({ page }, testInfo) => {
    await mount(page);
    await page.goto("/?area=items");
    await openSettings(page);
    await choice(page, /称号 720/).click();
    await dialog(page).getByLabel("时尚值").fill("77");
    const bad = (name: string, text: string) => {
      const path = testInfo.outputPath(name);
      writeFileSync(path, text);
      return path;
    };
    const input = dialog(page).locator('input[type="file"]');
    await input.setInputFiles(bad("garbage.json", "{这不是 JSON"));
    await expect(dialog(page).getByRole("alert")).toContainText("导入失败");
    await input.setInputFiles(bad("wrong.json", JSON.stringify({ format: "latale-journal-config", version: 1, appearance: { theme: "pink", density: "standard" } })));
    await expect(dialog(page).getByRole("alert")).toContainText("导入失败");
    await expect(choice(page, /称号 720/)).toHaveAttribute("data-selected", "true");
    await expect(dialog(page).getByLabel("时尚值")).toHaveValue("77");
    await page.reload();
    await page.locator("#shell-settings").click();
    await expect(dialog(page).getByLabel("时尚值")).toHaveValue("77");
  });

  test("资料版本：当前使用＋资料包表，合计；没有的日期写「—」", async ({ page }) => {
    await mount(page, {}, true);
    await page.goto("/");
    await page.locator("#data-status").getByRole("button", { name: fixture.manifest.gameVersion }).click();
    const panel = dialog(page).getByRole("tabpanel");
    await expect(panel.locator(".set-current")).toContainText(fixture.manifest.gameVersion);
    await expect(panel.locator(".set-current")).toContainText(fixture.manifest.dataVersion.slice(0, 8));
    await expect(panel.locator(".set-current > div", { hasText: "日期" }).locator("dd")).toHaveText("—");
    const items = panel.locator('tr[data-package="items"]');
    await expect(items).toContainText("道具");
    await expect(items).toContainText(fixture.manifest.dataVersion.slice(0, 8));
    await expect(items).toContainText(fixture.manifest.formatVersion);
    await expect(panel.locator('tr[data-package="rules"] .set-hash')).not.toHaveText("—");
    // 任务包、图标包没接：整行「—」，合计也不给（不把缺的当 0）
    await expect(panel.locator('tr[data-package="quests"] td').first()).toHaveText("—");
    await expect(panel.locator('tr[data-package="icons"] td').first()).toHaveText("—");
    await expect(panel.locator('tr[data-package="total"] [data-label="大小"]')).toHaveText("—");
    await expect(panel.locator('tr[data-package="total"] [data-label="文件数"]')).toHaveText("—");
    await expect(panel.getByRole("button")).toHaveCount(0); // 下载、切换、移除不在本单
  });

  test("没接任何资料：资料版本全是「—」", async ({ page }) => {
    await configureRoot(page);
    await page.goto("/");
    await page.locator("#shell-settings").click();
    await dialog(page).getByRole("tab", { name: "资料版本" }).click();
    const panel = dialog(page).getByRole("tabpanel");
    await expect(panel.locator(".set-current dd")).toHaveText(["—", "—", "—"]);
    await expect(panel.locator('tr[data-package="items"] td')).toHaveText(["—", "—", "—", "—"]);
  });
});

test.describe("设置 · 试算只显示对应的外交", () => {
  const ranged = {
    forgeRecipes: [
      {
        id: 9301,
        mainItem: ref(BATTLE),
        mainQualityCheck: 1,
        result: ref(40101901),
        materials: [{ slot: 1, item: ref(180190113), count: 10, quality: 0 }],
        conditions: [],
        requirements: {
          characterLevel: { status: "none" as const, value: null },
          transcend: { status: "none" as const, stage: null, value: null },
        },
        probability: { openCode: 1, minRaw: 30, maxRaw: 60, modifierRaw: 0, state: "open" as const, configuredRangePercent: { min: 30, max: 60 } },
        failure: {
          hintCode: 6,
          hint: null,
          result: null,
          extra: null,
          losses: {
            mainItem: { status: "unknown" as const, value: null },
            materials: { status: "unknown" as const, value: null },
            crystals: { status: "unknown" as const, value: null },
          },
        },
      },
    ],
    itemGrowthLinks: [
      { id: BATTLE, routes: [{ slot: 1, recipeId: 9301, kind: "strengthen" as const, partChange: "same" as const }], refiningRecipeIds: [], specialUpgrades: [] },
    ],
  };

  test("强化试算只有巴尔特，镶嵌试算只有玛丽；等级来自设置", async ({ page }) => {
    await mount(page, ranged as never);
    await page.goto("/?area=items");
    await openSettings(page);
    await dialog(page).getByRole("radiogroup", { name: /巴尔特/ }).locator("label", { hasText: "Lv4" }).click();
    await dialog(page).getByRole("radiogroup", { name: /玛丽/ }).locator("label", { hasText: "Lv2" }).click();
    await page.keyboard.press("Escape");

    await page.goto(`/?item=${BATTLE}&tab=strengthen&sub=sim&forge-target=1`);
    await expect(page.getByTestId("forge-sim-page")).toBeVisible();
    const forge = page.getByTestId("bonus-diplomacy");
    await expect(forge).toHaveAccessibleName("外交 · 巴尔特");
    await expect(forge.getByRole("radio", { name: "Lv4" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("radiogroup", { name: /玛丽/ })).toHaveCount(0);

    await page.goto(`/?item=${BATTLE}&tab=enchant&sub=sim&enchant-group=100`);
    await expect(page.getByTestId("enchant-sim-page")).toBeVisible();
    const enchant = page.getByTestId("sim-diplomacy");
    await expect(enchant).toHaveText(/外交 · 玛丽 Lv2\s*—/);
    await expect(enchant).not.toContainText("巴尔特");
  });
});

test.describe("设置 · 手机 390 底部弹层", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("顶部留 44、圆角 22；两个页签都能用，不横向溢出；Esc 关闭回到设置按钮", async ({ page }) => {
    await mount(page);
    await page.goto("/?area=items");
    await page.locator("#shell-settings").click();
    const modal = page.locator(".settings-modal");
    await expect(dialog(page)).toBeVisible();
    const box = (await modal.boundingBox())!;
    expect(box.x).toBe(0);
    expect(box.width).toBe(390);
    expect(box.y).toBeCloseTo(44, 0);
    expect(box.y + box.height).toBeCloseTo(844, 0);
    expect(await modal.evaluate((node) => getComputedStyle(node).borderTopLeftRadius)).toBe("22px");

    await choice(page, /称号 720/).click();
    await expect(rowOf(page, "加成合计 · 强化")).toContainText("+5%");
    for (const panel of [".settings-panel"]) {
      const overflow = await page.locator(panel).first().evaluate((node) => node.scrollWidth - node.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    }
    // 可点区域不小于 44
    for (const control of [
      dialog(page).getByRole("tab", { name: "本机配置" }),
      dialog(page).getByRole("radio", { name: "深色" }),
      dialog(page).getByRole("button", { name: "导出" }),
      dialog(page).getByRole("button", { name: "关闭设置" }),
    ]) {
      const rect = (await control.boundingBox())!;
      expect(rect.height).toBeGreaterThanOrEqual(43.5);
      expect(rect.width).toBeGreaterThanOrEqual(43.5);
    }

    await dialog(page).getByRole("tab", { name: "资料版本" }).click();
    await expect(dialog(page).locator('tr[data-package="items"]')).toBeVisible();
    const overflow = await dialog(page).locator(".settings-panel").evaluate((node) => node.scrollWidth - node.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator("#shell-settings")).toBeFocused();
  });
});

// 验收截图：SETTINGS_SHOTS=<目录> npx playwright test tests/browser/settings.spec.ts -g 截图
test.describe("截图", () => {
  test.skip(!process.env.SETTINGS_SHOTS, "只在需要截图时运行");
  for (const [label, viewport] of [
    ["desktop-1280", { width: 1280, height: 900 }],
    ["mobile-390", { width: 390, height: 844 }],
  ] as const) {
    test(label, async ({ page }) => {
      const shot = (name: string) => page.screenshot({ path: `${process.env.SETTINGS_SHOTS}/${label}-${name}.png` });
      await page.setViewportSize(viewport);
      await mount(page);
      await page.goto("/?area=items");
      await expect(page.locator(".item-result").first()).toBeVisible();
      await page.locator("#shell-settings").click();
      await expect(rowOf(page, "加成合计 · 强化")).toContainText("+0%");
      await choice(page, /称号 720/).click();
      await dialog(page).getByRole("radiogroup", { name: /巴尔特/ }).locator("label", { hasText: "Lv3" }).click();
      await dialog(page).getByLabel("1 元人民币兑 Ely").fill("800");
      await page.locator(".settings-panel").evaluate((node) => node.scrollTo(0, 0));
      await shot("local-top");
      await page.locator(".settings-panel").evaluate((node) => node.scrollTo(0, node.scrollHeight));
      await shot("local-bottom");
      await dialog(page).getByRole("tab", { name: "资料版本" }).click();
      await expect(dialog(page).locator('tr[data-package="items"]')).toBeVisible();
      await shot("data-version");
    });
  }
});
