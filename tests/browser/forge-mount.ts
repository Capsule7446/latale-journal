import type { Page } from "@playwright/test";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import { RULES_PREFIX } from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { mountFixture } from "./data-fixture";

/** 强化相关浏览器测试共用：挂上物品固定产物，并把规则包换成测试用的结构行。 */
export const fixture = readFixture();
export const databaseSha256 = fixture.manifest.databaseSha256;

export async function mountForge(page: Page, rules: RulesPackage) {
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
