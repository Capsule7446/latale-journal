import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ItemRef } from "../../contracts/reading-rules-v1/types.d.ts";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import { RULES_PREFIX } from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { mountFixture } from "./data-fixture";
import { BATTLE, buildEquipPackage } from "./equip-rows";

const fixture = readFixture();
const databaseSha256 = fixture.manifest.databaseSha256;

const MATERIAL_A = 180190113;
const MATERIAL_B = 180190130;
const ref = (id: number): ItemRef => ({ id, state: "resolved" });
const THRESHOLDS = [100, 50, 3, 0.1];

// 结构测试行（占位文字，数字取自验收样例的形状）：
// 阶段 189/190 共用池 36081（两条正权重 + 一条零权重），阶段 191 的池 30010 全零。
const rows = {
  equipmentAwakenings: [{ id: BATTLE, kind: 1, stageIds: [189, 190, 191] }],
  equipmentAwakeningStages: [
    {
      id: 189,
      step: 1,
      poolId: 36081,
      countThresholdPercents: THRESHOLDS,
      ely: 50_000_000,
      materials: [{ slot: 1, item: ref(MATERIAL_A), count: 1, rarityCode: 0 }],
    },
    {
      id: 190,
      step: 2,
      poolId: 36081,
      countThresholdPercents: THRESHOLDS,
      ely: 200_000_000,
      materials: [{ slot: 1, item: ref(MATERIAL_B), count: 2, rarityCode: 0 }],
    },
    {
      id: 191,
      step: 3,
      poolId: 30010,
      countThresholdPercents: THRESHOLDS,
      ely: 1_000,
      materials: [],
    },
  ],
  equipmentAwakeningPools: [
    {
      id: 30010,
      candidates: [1, 2].map((id) => ({
        id,
        checkCode: 1,
        weight: 0,
        type: 1,
        attributeId: 50 + id,
        range: { min: 1, max: 5 },
        nameTemplate: `<零权重词条${id}> +%d`,
        rangeTemplate: "%d～%d",
      })),
    },
    {
      id: 36081,
      candidates: [
        { id: 1, checkCode: 1, weight: 20, type: 1, attributeId: 7, range: { min: 1, max: 5 }, nameTemplate: "<词条甲> +%d", rangeTemplate: "%d～%d" },
        { id: 2, checkCode: 1, weight: 20, type: 1, attributeId: 8, range: { min: 1, max: 3 }, nameTemplate: "<词条乙> +%d", rangeTemplate: "%d～%d" },
        { id: 3, checkCode: 2, weight: 0, type: 1, attributeId: 9, range: { min: 1, max: 3 }, nameTemplate: "<词条丙> +%d", rangeTemplate: "%d～%d" },
      ],
    },
  ],
};

async function mount(page: Page, rules: RulesPackage) {
  const transport = await mountFixture(page, fixture);
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    const html = (await response.text())
      .replace(/<meta\b[^>]*name="items-data-root"[^>]*>/, `<meta name="items-data-root" content="${DATA_PREFIX}">`)
      .replace(/<meta\b[^>]*name="rules-data-root"[^>]*>/, `<meta name="rules-data-root" content="${RULES_PREFIX}">`);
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

const open = async (page: Page) => {
  await page.goto(`/?item=${BATTLE}&tab=awakening`);
  await expect(page.locator("#detail-title")).toBeVisible();
  await expect(page.locator("[data-awakening-sim]")).toBeVisible();
};
const sim = (page: Page) => page.locator("[data-awakening-sim]");
const startButton = (page: Page) => sim(page).getByRole("button", { name: /模拟一次/ });
const toNumber = (text: string | null) => Number((text ?? "").replace(/[^\d]/g, ""));

test.describe("觉醒洗练模拟（推算，非官方；结构测试行）", () => {
  let rules: RulesPackage;
  test.beforeAll(() => {
    rules = buildEquipPackage(databaseSha256, rows);
  });

  test("可模拟的池：标「推算，非官方」，零权重候选不在目标列表，按所选阶段计材料与 Ely", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const transport = await mount(page, rules);
    await open(page);

    await expect(sim(page).locator("#awakening-sim-title")).toContainText("推算，非官方");
    await expect(startButton(page)).toHaveCount(1);
    // 阶段 1：材料 A、5000 万 Ely；目标列表只有两种正权重词条
    const options = await sim(page).getByLabel("目标词条").locator("option").allTextContents();
    expect(options).toEqual(["<词条甲>", "<词条乙>"]);

    // 选第 2 阶段（与阶段 1 共用池 36081）、目标 词条乙 ≥ 1，随机洗练直到命中
    await sim(page).getByLabel("阶段").selectOption({ label: "第 2 阶段 · #190" });
    await sim(page).getByLabel("目标词条").selectOption({ label: "<词条乙>" });
    await sim(page).getByLabel("目标数值（至少）").fill("1");
    await startButton(page).click();

    const result = page.locator("[data-awakening-result]");
    await expect(result).toBeVisible();
    await expect(result.locator("h5").first()).toContainText("推算，非官方");
    await expect(result.locator("[data-result-status]")).toHaveAttribute("data-result-status", "hit");
    const attempts = toNumber(await result.locator("[data-result-attempts]").textContent());
    expect(attempts).toBeGreaterThanOrEqual(1);
    // Ely 按第 2 阶段 2 亿 × 次数；材料 B 按 2 × 次数；不出现阶段 1 的材料
    expect(toNumber(await result.locator("[data-result-ely]").textContent())).toBe(attempts * 200_000_000);
    await expect(result.locator("[data-item-ref]")).toHaveCount(1);
    await expect(result.locator("[data-item-ref]")).toHaveAttribute("data-item-ref", String(MATERIAL_B));
    await expect(result.locator(".quantity")).toHaveText(`× ${(attempts * 2).toLocaleString("en-US")}`);
    // 没填单价：总值写「未定价」，不按 0 计
    await expect(result.locator("[data-result-total]")).toContainText("未定价");
    // 命中的这一次里有目标词条
    await expect(result.locator(".awakening-draw")).toContainText("<词条乙>");
    // 不给整轮概率、不出现零权重词条
    const text = (await sim(page).textContent()) ?? "";
    expect(text).not.toContain("命中率");
    expect(text).not.toContain("<词条丙>");

    expect(transport.apiCalls).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("权重全零的池显示「不能模拟」，没有模拟按钮；切回可模拟阶段按钮恢复", async ({ page }) => {
    await mount(page, rules);
    await open(page);
    await sim(page).getByLabel("阶段").selectOption({ label: "第 3 阶段 · #191" });
    await expect(sim(page).locator("[data-cannot-simulate]")).toContainText("不能模拟");
    await expect(sim(page).locator("[data-cannot-simulate]")).toContainText("权重全为 0");
    await expect(page.getByRole("button", { name: /模拟/ })).toHaveCount(0);
    await sim(page).getByLabel("阶段").selectOption({ label: "第 1 阶段 · #189" });
    await expect(startButton(page)).toHaveCount(1);
  });

  test("目标数值超过可抽上限时按钮禁用并说明；填单价后总值按次数折算", async ({ page }) => {
    await mount(page, rules);
    await open(page);
    const value = sim(page).getByLabel("目标数值（至少）");
    await sim(page).getByLabel("目标词条").selectOption({ label: "<词条乙>" });
    await expect(value).toHaveValue("3");
    await value.fill("4");
    await expect(startButton(page)).toBeDisabled();
    await expect(sim(page)).toContainText("超过可抽上限 3");
    await value.fill("abc");
    await expect(startButton(page)).toBeDisabled();
    await value.fill("1");
    await expect(startButton(page)).toBeEnabled();

    // 阶段 1：材料 A × 1；填单价后总值 = Ely + 单价 × 次数
    await sim(page).locator(".sim-settings-fold > summary").click();
    await sim(page).locator(".sim-settings .price-row input").first().fill("10");
    await startButton(page).click();
    const result = page.locator("[data-awakening-result]");
    const attempts = toNumber(await result.locator("[data-result-attempts]").textContent());
    const total = attempts * 50_000_000 + attempts * 10;
    await expect(result.locator("[data-result-total]")).toContainText(
      `${total.toLocaleString("zh-CN", { maximumFractionDigits: 2 })} Ely`,
    );
    await expect(result.locator("[data-result-total]")).toContainText("未填比例");
  });

  test("手机窄屏：模拟区不横向溢出，键盘可操作", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mount(page, rules);
    await open(page);
    await startButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-awakening-result]")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
