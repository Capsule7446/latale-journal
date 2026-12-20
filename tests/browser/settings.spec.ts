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
const card = (page: Page, group: string) => dialog(page).locator(`.set-card[data-group="${group}"]`);
const openSettings = async (page: Page) => {
  await page.locator("#shell-settings").click();
  await expect(dialog(page)).toBeVisible();
  await expect(rowOf(page, "加成合计").locator(".set-row-value")).toHaveText("未选加成 = +0%"); // 规则包读到后才有合计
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
    // 强化与镶嵌吃同样的加成：一行算式（A46，原型 BjfYN）
    await expect(rowOf(page, "加成合计").locator(".set-row-value")).toHaveText("称号 +5% = +5%");
    await expect(dialog(page).locator(".set-row[data-total]")).toHaveCount(1);
    await choice(page, /称号 721/).click(); // 同组互相取代：不是 +8%；这个称号只加镶嵌，两边不同才分两行
    await expect(rowOf(page, "加成合计 · 强化").locator(".set-row-value")).toHaveText("未选加成 = +0%");
    await expect(rowOf(page, "加成合计 · 镶嵌").locator(".set-row-value")).toHaveText("称号 +3% = +3%");
    await choice(page, /吴刚猛男斧头/).click(); // 妙药，镶嵌 +2
    await choice(page, /闪亮的 无视防御/).click(); // 神药，镶嵌 +4；与妙药可叠加
    await expect(rowOf(page, "加成合计 · 镶嵌").locator(".set-row-value")).toHaveText("称号 +3% + 妙药 +2% + 神药 +4% = +9%");
    await expect(rowOf(page, "加成合计 · 强化").locator(".set-row-value")).toHaveText("未选加成 = +0%");
    // A46：标签单行、不收缩（原型 15/600），放不下时让值折行；手机窄屏同样。
    for (const size of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size);
      for (const name of ["加成合计 · 强化", "加成合计 · 镶嵌"]) {
        const label = rowOf(page, name).locator(".set-row-label");
        const box = (await label.boundingBox())!;
        expect(box.height, `${name} @${size.width} 标签单行`).toBeLessThan(30);
        expect(box.width, `${name} @${size.width} 标签没被压缩`).toBeGreaterThan(90);
        await expect(label).toHaveCSS("font-size", "15px");
        await expect(label).toHaveCSS("font-weight", "600");
      }
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await choice(page, /称号 721/).locator("xpath=ancestor::div[contains(@class,'set-choice')]").getByText("不使用").click();
    await expect(rowOf(page, "加成合计 · 镶嵌").locator(".set-row-value")).toHaveText("妙药 +2% + 神药 +4% = +6%");

    // 外交：巴尔特、玛丽各 Lv1～5，只显示等级；没证实的加成写「—」
    const balt = dialog(page).getByRole("radiogroup", { name: /巴尔特/ });
    const mary = dialog(page).getByRole("radiogroup", { name: /玛丽/ });
    await expect(balt.getByRole("radio")).toHaveCount(5);
    await expect(balt.getByRole("radio", { name: "Lv1" })).toBeChecked();
    await balt.locator("label", { hasText: "Lv4" }).click();
    await expect(balt.getByRole("radio", { name: "Lv4" })).toBeChecked();
    await expect(mary.getByRole("radio", { name: "Lv1" })).toBeChecked();
    for (const label of ["巴尔特", "玛丽", "用 20% / 5% 镶嵌石补到 100%"]) {
      const row = rowOf(page, label);
      await expect(row).toHaveAttribute("data-unproven", "true");
      // 外交行右侧不写「—」（A45，原型没有）；其余未证行的值写「—」
      if (label.startsWith("用 ")) await expect(row.locator(".set-row-value")).toHaveText("—");
      else await expect(row.locator(".set-row-value")).toHaveCount(0);
    }
    // 面具只有一张卡；这份规则包没有面具来源，整卡置灰写「—」，也没有第二个「面具」开关
    await expect(dialog(page).getByText("面具", { exact: true })).toHaveCount(1);
    const mask = card(page, "other");
    await expect(mask).toHaveAttribute("data-unproven", "true");
    await expect(mask).toHaveText("面具—");
    await expect(dialog(page).getByRole("switch", { name: "面具" })).toHaveCount(0);
    // 时尚值：置灰、输入框里写「—」；人品爆发：置灰、带「%」单位
    await expect(card(page, "fashion")).toHaveAttribute("data-unproven", "true");
    await expect(dialog(page).getByLabel("时尚值")).toHaveAttribute("placeholder", "—");
    await expect(dialog(page).getByRole("switch", { name: /镶嵌石补到 100%/ })).toBeDisabled();
    await expect(dialog(page).getByLabel("人品爆发概率")).toBeDisabled();
    await expect(dialog(page).getByLabel("人品爆发概率")).toHaveAttribute("placeholder", "—");
    await expect(dialog(page).getByLabel("人品爆发概率").locator("xpath=following-sibling::span")).toHaveText("%");
    // 合计只含已证来源：外交等级、时尚值怎么改都不动
    await dialog(page).getByLabel("时尚值").fill("999");
    await expect(rowOf(page, "加成合计 · 镶嵌").locator(".set-row-value")).toHaveText("妙药 +2% + 神药 +4% = +6%");
  });

  test("版式（#110）：宽 560、「× 关闭」胶囊、黑底分段页签；显示在前、模拟设置在后，各类一张灰卡", async ({ page }) => {
    await mount(page);
    await page.goto("/?area=items");
    await openSettings(page);
    const box = (await page.locator(".settings-modal").boundingBox())!;
    expect(box.width).toBeCloseTo(560, 0);
    const close = dialog(page).getByRole("button", { name: "关闭设置" });
    await expect(close).toHaveText("关闭");
    expect(await close.evaluate((node) => getComputedStyle(node).borderTopLeftRadius)).not.toBe("0px");
    const selected = dialog(page).getByRole("tab", { name: "本机配置" });
    await expect(selected).toHaveCSS("background-color", "rgb(29, 29, 31)");
    await expect(selected).toHaveCSS("color", "rgb(255, 255, 255)");

    await expect(dialog(page).locator(".set-section > h3")).toHaveText(["显示", "模拟设置"]);
    await expect(dialog(page).locator(".set-sub-heading")).toHaveText([
      "成功率加成",
      "保证成功率 100%（保底石）",
      "人品爆发概率",
      "人民币兑 Ely",
    ]);
    // 主题顺序，主题、密度各占一整行
    await expect(dialog(page).locator('[aria-labelledby="set-theme-label"] > *')).toHaveText(["跟随系统", "浅色", "深色"]);
    for (const id of ["set-theme-label", "set-density-label"]) {
      const group = (await dialog(page).locator(`[aria-labelledby="${id}"]`).boundingBox())!;
      expect(group.width).toBeGreaterThan(480);
    }
    // 每类一张灰卡，顺序固定；称号第一项写「不使用称号」
    expect(await dialog(page).locator(".set-card").evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.group))).toEqual([
      "title",
      "enchantTonic",
      "enchantElixir",
      "diplomacy",
      "fashion",
      "other",
    ]);
    await expect(card(page, "title").locator("label.set-radio").first()).toHaveText("不使用称号");
    // 外交：一张卡，写「巴尔特」＋小灰字；Lv 一条胶囊分段，选中项黑底
    await expect(card(page, "diplomacy").locator(".set-diplomacy-name")).toHaveText(["巴尔特锻造成功率", "玛丽镶嵌成功率"]);
    await expect(card(page, "diplomacy").locator(".set-level-list")).toHaveCount(2);
    await expect(card(page, "diplomacy").locator(".set-level[data-selected]").first()).toHaveCSS("background-color", "rgb(29, 29, 31)");
    // 人民币：1 元人民币 = [ ] Ely
    await expect(dialog(page).locator(".set-inline").last()).toHaveText("1 元人民币 =Ely");
  });

  test("同名称号分得出来（同名称号 · ID）；面具是一张勾选卡", async ({ page }) => {
    const title = (id: number) => ({ id, name: "幸运之术", description: null, attributes: [], effects: [] });
    await mount(page, {
      titles: [title(903), title(9030)],
      successRateBonusSources: [
        ...BONUSES,
        bonus({
          id: 6,
          source: { kind: "title", sourceId: 903 },
          appliesTo: "enchant",
          addedPercent: "2",
          exclusiveGroup: { status: "inferred", value: "title" },
        }),
        bonus({
          id: 7,
          source: { kind: "title", sourceId: 9030 },
          appliesTo: "enchant",
          addedPercent: "2",
          exclusiveGroup: { status: "inferred", value: "title" },
        }),
        bonus({
          id: 8,
          source: { kind: "item", item: ref(40101901), mergedEffectId: null },
          appliesTo: "enchant",
          addedPercent: "2",
        }),
      ],
    } as never);
    await page.goto("/?area=items");
    await openSettings(page);
    await expect(choice(page, /幸运之术 同名称号 · ID 903 \+2%/)).toHaveCount(1);
    await expect(choice(page, /幸运之术 同名称号 · ID 9030 \+2%/)).toHaveCount(1);
    await choice(page, /ID 9030/).click();
    await expect(rowOf(page, "加成合计 · 镶嵌")).toContainText("+2%");

    await expect(dialog(page).getByText("面具", { exact: true })).toHaveCount(1);
    const mask = card(page, "other");
    await expect(mask).not.toHaveAttribute("data-unproven");
    const check = mask.locator("label.set-check");
    await check.click();
    await expect(check).toHaveAttribute("data-selected", "true");
    await expect(mask.getByRole("checkbox")).toBeChecked();
    await expect(rowOf(page, "加成合计 · 镶嵌")).toContainText("+4%");
    await check.click();
    await expect(check).not.toHaveAttribute("data-selected");
    await expect(rowOf(page, "加成合计 · 镶嵌")).toContainText("+2%");
  });

  test("妙药、神药：数值写前面；同互斥组里同效果同加成的合成一项，旧配置里的单个药映射到合并项", async ({ page }) => {
    const tonic = (id: number, item: number, over: Partial<Bonus> = {}) =>
      bonus({
        id,
        source: { kind: "item", item: ref(item), mergedEffectId: 13005701 },
        appliesTo: "enchant",
        addedPercent: "2",
        exclusiveGroup: { status: "ok", value: "enchantTonic" },
        ...over,
      });
    await mount(page, {
      successRateBonusSources: [
        tonic(1, 40101901),
        tonic(2, 40101902),
        tonic(3, 40101903),
        // 加成不同，不合并
        tonic(4, 40101904, {
          source: { kind: "item", item: ref(40101904), mergedEffectId: 13005703 },
          addedPercent: "3",
        }),
        bonus({
          id: 5,
          source: { kind: "item", item: ref(GEM), mergedEffectId: 13005701 },
          appliesTo: "enchant",
          addedPercent: "1",
          exclusiveGroup: { status: "ok", value: "enchantElixir" },
        }),
      ],
    } as never);
    // 旧本机配置：当时选的是三种 +2% 里的第二种
    await page.addInitScript(() => {
      if (!localStorage.getItem("journal-sim-settings-v1"))
        localStorage.setItem(
          "journal-sim-settings-v1",
          JSON.stringify({ version: 2, bonuses: ["item:40101902"], diplomacy: { balt: 1, mary: 1 }, fashionValue: null, elyPerRmb: null }),
        );
    });
    await page.goto("/?area=items");
    await page.locator("#shell-settings").click();
    await expect(dialog(page)).toBeVisible();
    await expect(rowOf(page, "加成合计 · 镶嵌")).toContainText("+2%");

    const tonics = card(page, "enchantTonic").locator("label.set-radio");
    await expect(tonics).toHaveCount(3); // 不使用、合并项、+3%
    const merged = tonics.nth(1);
    await expect(merged).toContainText(/^\+2% 妙药类（.+、.+、.+）/);
    await expect(merged).toHaveAttribute("data-selected", "true"); // 旧配置里的单个药 → 合并项
    await expect(tonics.nth(2)).toContainText(/^\+3% /);
    await expect(tonics.nth(2)).not.toContainText("妙药类");
    const elixirs = card(page, "enchantElixir").locator("label.set-radio");
    await expect(elixirs.nth(1)).toContainText(/^\+1% /);

    await tonics.nth(2).click(); // 换成 +3%：合并项取消，旧键不留
    await expect(rowOf(page, "加成合计 · 镶嵌")).toContainText("+3%");
    await expect(merged).not.toHaveAttribute("data-selected");
    await merged.click(); // 再选合并项：只算一次
    await expect(rowOf(page, "加成合计 · 镶嵌")).toContainText("+2%");
    await expect(merged).toHaveAttribute("data-selected", "true");
    await elixirs.nth(1).click(); // 与神药叠加
    await expect(rowOf(page, "加成合计 · 镶嵌")).toContainText("+3%");
    await tonics.first().click(); // 不使用
    await expect(rowOf(page, "加成合计 · 镶嵌")).toContainText("+1%");
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("journal-sim-settings-v1")!).bonuses);
    expect(stored).toEqual(["item:" + GEM]);
  });

  test("没接规则资料：加成行写「—」，合计也是「—」，不写 0", async ({ page }) => {
    await mount(page, {}, false);
    await page.goto("/?area=items");
    await page.locator("#shell-settings").click();
    for (const group of ["title", "enchantTonic", "enchantElixir", "other"]) {
      await expect(card(page, group)).toHaveAttribute("data-unproven", "true");
      await expect(card(page, group)).toContainText("—");
    }
    await expect(rowOf(page, "加成合计").locator(".set-row-value")).toHaveText("—");
    await expect(dialog(page).locator(".set-row[data-total]")).toHaveCount(1);
    await expect(dialog(page)).not.toContainText("资料未接入");
  });

  test("导出、清空、再导入：配置恢复", async ({ page }, testInfo) => {
    await mount(page);
    await page.goto("/?area=items");
    await openSettings(page);
    await choice(page, /称号 720/).click();
    await dialog(page).getByRole("radiogroup", { name: /玛丽/ }).locator("label", { hasText: "Lv3" }).click();
    await dialog(page).getByLabel("时尚值").fill("1234");
    await dialog(page).getByLabel("人民币兑 Ely").fill("800");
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
    await expect(dialog(page).getByLabel("人民币兑 Ely")).toHaveValue("");
    await expect(dialog(page).getByRole("radiogroup", { name: /玛丽/ }).getByRole("radio", { name: "Lv1" })).toBeChecked();
    await expect(rowOf(page, "加成合计").locator(".set-row-value")).toHaveText("未选加成 = +0%");

    await dialog(page).locator('input[type="file"]').setInputFiles(file);
    await expect(choice(page, /称号 720/)).toHaveAttribute("data-selected", "true");
    await expect(rowOf(page, "加成合计").locator(".set-row-value")).toHaveText("称号 +5% = +5%");
    await expect(dialog(page).getByRole("radiogroup", { name: /玛丽/ }).getByRole("radio", { name: "Lv3" })).toBeChecked();
    await expect(dialog(page).getByLabel("时尚值")).toHaveValue("1234");
    await expect(dialog(page).getByLabel("人民币兑 Ely")).toHaveValue("800");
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
    // 当前使用：大号版本号＋日期（清单没有日期，写「—」）；哈希在资料包表里
    await expect(panel.locator(".set-current-version")).toHaveText(fixture.manifest.gameVersion);
    await expect(panel.locator(".set-current-date")).toHaveText("—");
    expect(await panel.locator(".set-current-version").evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(36);
    // 资料包表的列：名称（哈希在名称下）｜格式版本｜文件数｜大小
    await expect(panel.locator("thead th")).toHaveText(["名称", "格式版本", "文件数", "大小"]);
    const items = panel.locator('tr[data-package="items"]');
    await expect(items.locator("th .set-package-name")).toHaveText("道具");
    await expect(items.locator("th .set-hash")).toHaveText(fixture.manifest.dataVersion.slice(0, 8));
    await expect(items.locator("td").first()).toHaveText(fixture.manifest.formatVersion);
    await expect(panel.locator('tr[data-package="rules"] .set-hash')).not.toHaveText("—");
    // 任务包、图标包没接：整行「—」，合计也不给（不把缺的当 0）
    await expect(panel.locator('tr[data-package="quests"] td')).toHaveText(["—", "—", "—"]);
    await expect(panel.locator('tr[data-package="icons"] td')).toHaveText(["—", "—", "—"]);
    // 哈希位：没读到的包写「—」（读取中）或「读取失败」，都不是哈希
    await expect(panel.locator('tr[data-package="quests"] .set-hash')).toHaveText(/^(—|读取失败)$/);
    await expect(panel.locator('tr[data-package="icons"] .set-hash')).toHaveText(/^(—|读取失败)$/);
    await expect(panel.locator('tr[data-package="total"] [data-label="大小"]')).toHaveText("—");
    await expect(panel.locator('tr[data-package="total"] [data-label="文件数"]')).toHaveText("—");
    // 下载、切换、移除不在本单；「当前使用」右上是「联网」状态胶囊，读取正常时不是按钮
    await expect(panel.locator(".set-net-pill")).toHaveText("联网");
    await expect(panel.getByRole("button")).toHaveCount(0);
  });

  test("资料版本：重新联网时重新读取资料入口", async ({ page }) => {
    const transport = await mount(page, {}, true);
    await page.goto("/");
    await page.locator("#data-status").getByRole("button", { name: fixture.manifest.gameVersion }).click();
    const before = transport.requests.length;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect.poll(() => transport.requests.length).toBeGreaterThan(before);
    await expect(dialog(page).locator(".set-net-pill")).toHaveText("联网");
    await expect(dialog(page).locator(".set-current-version")).toHaveText(fixture.manifest.gameVersion);
  });

  test("资料版本：读取出错时胶囊是重试按钮", async ({ page }) => {
    const transport = await mount(page, {}, true);
    await page.goto("/");
    await page.locator("#data-status").getByRole("button", { name: fixture.manifest.gameVersion }).click();
    transport.failCurrent = true;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    const pill = dialog(page).getByRole("button", { name: "读取出错，点按重试" });
    await expect(pill).toHaveText("读取出错");
    transport.failCurrent = false;
    await pill.click();
    await expect(dialog(page).locator(".set-net-pill")).toHaveText("联网");
  });

  test("没接任何资料：资料版本全是「—」", async ({ page }) => {
    await configureRoot(page);
    await page.goto("/");
    await page.locator("#shell-settings").click();
    await dialog(page).getByRole("tab", { name: "资料版本" }).click();
    const panel = dialog(page).getByRole("tabpanel");
    await expect(panel.locator(".set-current-version")).toHaveText("—");
    await expect(panel.locator(".set-current-date")).toHaveText("—");
    await expect(panel.getByRole("button")).toHaveCount(0); // 没接资料，没有可检查的
    await expect(panel.locator('tr[data-package="items"] td')).toHaveText(["—", "—", "—"]);
    await expect(panel.locator('tr[data-package="items"] .set-hash')).toHaveText("—");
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

  test("试算页的妙药下拉与设置同一套合并项：数值在前，旧配置里的单个药映射到合并项", async ({ page }) => {
    const tonic = (id: number, item: number, over: Partial<Bonus> = {}) =>
      bonus({
        id,
        source: { kind: "item", item: ref(item), mergedEffectId: 13005701 },
        appliesTo: "enchant",
        addedPercent: "2",
        exclusiveGroup: { status: "ok", value: "enchantTonic" },
        ...over,
      });
    await mount(page, {
      ...ranged,
      successRateBonusSources: [
        tonic(1, 40101901),
        tonic(2, 40101902),
        tonic(3, 40101903),
        tonic(4, 40101904, { source: { kind: "item", item: ref(40101904), mergedEffectId: 13005703 }, addedPercent: "3" }),
      ],
    } as never);
    await page.addInitScript(() => {
      if (!localStorage.getItem("journal-sim-settings-v1"))
        localStorage.setItem(
          "journal-sim-settings-v1",
          JSON.stringify({ version: 2, bonuses: ["item:40101902"], diplomacy: { balt: 1, mary: 1 }, fashionValue: null, elyPerRmb: null }),
        );
    });
    await page.goto(`/?item=${BATTLE}&tab=enchant&sub=sim&enchant-group=100`);
    const select = page.getByTestId("bonus-enchantTonic");
    await expect(select.locator("option")).toHaveCount(3); // 无、合并项、+3%
    await expect(select.locator("option").nth(1)).toHaveText(/^\+2% 妙药类（.+、.+、.+）/);
    await expect(select.locator("option").nth(2)).toHaveText(/^\+3% /);
    await expect(select.locator("option").nth(2)).not.toContainText("妙药类");
    await expect(select).toHaveValue("item:40101901"); // 旧配置里的第二种药 → 合并项
    await expect(page.getByTestId("bonus-total")).toContainText("+2%");
    await select.selectOption({ index: 2 });
    await expect(page.getByTestId("bonus-total")).toContainText("+3%");
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("journal-sim-settings-v1")!).bonuses);
    expect(stored).toEqual(["item:40101904"]);
  });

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
    const enchant = page.getByTestId("bonus-diplomacy");
    await expect(enchant).toHaveAccessibleName("外交 · 玛丽");
    await expect(enchant.getByRole("radio", { name: "Lv2" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("radiogroup", { name: /巴尔特/ })).toHaveCount(0);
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
    await expect(rowOf(page, "加成合计").locator(".set-row-value")).toHaveText("称号 +5% = +5%");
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
      await expect(rowOf(page, "加成合计").locator(".set-row-value")).toHaveText("未选加成 = +0%");
      await choice(page, /称号 720/).click();
      await dialog(page).getByRole("radiogroup", { name: /巴尔特/ }).locator("label", { hasText: "Lv3" }).click();
      await dialog(page).getByLabel("人民币兑 Ely").fill("800");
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
