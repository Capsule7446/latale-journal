import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFixture } from "../fixture-package";
import { mountFixture } from "./data-fixture";

// 截图只在设了 DETAIL_SHOTS=<目录> 时生成（PR 附图用）：
//   DETAIL_SHOTS=docs/screenshots/j57-detail-card npx playwright test tests/browser/detail-card-shots.spec.ts
const dir = process.env.DETAIL_SHOTS;
test.skip(!dir, "设置 DETAIL_SHOTS 才生成截图");

const fixture = readFixture();
const anchor = fixture.document.items.find((item) => item.id === "84905009")!;
const shot = (page: Page, name: string) => page.screenshot({ path: `${dir}/${name}.png` });

test("desktop-1440", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mountFixture(page, fixture);
  await page.goto(`/?area=items&q=${encodeURIComponent(anchor.name)}`);
  const cell = page.locator(`[data-item-id="${anchor.id}"]`);
  await page.mouse.move(2, 2);
  await cell.hover();
  await expect(page.locator(`[data-cell-preview="${anchor.id}"]`)).toBeVisible();
  await shot(page, "desktop-1440-hover");

  await cell.click();
  await expect(page.locator(".item-modal")).toBeVisible();
  await expect(page.locator("#detail-title")).toHaveText(anchor.name);
  await shot(page, "desktop-1440-card");

  await page.keyboard.press("Escape");
  await expect(page.locator(".item-modal")).toHaveCount(0);
  const absentId = String(Math.max(...fixture.document.items.map((item) => Number(item.id))) + 1);
  await page.goto(`/?area=items&item=${absentId}`);
  await expect(page.getByText("此资料版本未收录该编号", { exact: true })).toBeVisible();
  await shot(page, "desktop-1440-unknown");
});

test("mobile-390", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mountFixture(page, fixture);
  await page.goto(`/?area=items&q=${encodeURIComponent(anchor.name)}`);
  await shot(page, "mobile-390-list");
  await page.locator(`[data-item-id="${anchor.id}"]`).click();
  await expect(page.locator(".item-modal")).toBeVisible();
  await expect(page.locator("#detail-title")).toHaveText(anchor.name);
  await shot(page, "mobile-390-page");

  const absentId = String(Math.max(...fixture.document.items.map((item) => Number(item.id))) + 1);
  await page.goto(`/?area=items&item=${absentId}`);
  await expect(page.getByText("此资料版本未收录该编号", { exact: true })).toBeVisible();
  await shot(page, "mobile-390-unknown");
});
