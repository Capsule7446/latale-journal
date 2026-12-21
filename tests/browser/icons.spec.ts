import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import { ICONS_PREFIX, ICON_FILES, buildIconsFixture } from "../fixtures/icons-v1/package";
import type { IconsFixture } from "../fixtures/icons-v1/package";
import { mountFixture } from "./data-fixture";

// Real item rows behind a SYNTHETIC icons package (checkerboard WebP, see the fixture): this proves
// the front end's read → verify → render chain and its placeholders. The producer's real icons are
// checked by hand against the wiki-data#32 package (journal#36), not from here.
const fixture = readFixture();
const OK_RED = "751601";
const OK_BLUE = "1044408";
const NO_RESOURCE = "1833011";
const BLANK = "1833017";
const UNCOVERED = "1951325";

const icons = (): IconsFixture => {
  return buildIconsFixture({
    items: [
      { id: Number(OK_RED), icon: { state: "frame", resourceId: 10000001, index: 1 } },
      { id: Number(OK_BLUE), icon: { state: "frame", resourceId: 10000002, index: 1 } },
      { id: Number(NO_RESOURCE), icon: { state: "missing", reason: "noResource" } },
      { id: Number(BLANK), icon: { state: "frame", resourceId: 10000003, index: 5 } },
    ],
    frames: [
      { resourceId: 10000001, index: 1, frame: { state: "ok", file: ICON_FILES.red, width: 32, height: 32 } },
      { resourceId: 10000002, index: 1, frame: { state: "ok", file: ICON_FILES.blue, width: 32, height: 32 } },
      { resourceId: 10000003, index: 5, frame: { state: "missing", reason: "blank" } },
    ],
  });
};

async function mount(page: Page, pack: IconsFixture | null, fail?: (path: string) => boolean) {
  const transport = await mountFixture(page, fixture);
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    const html = (await response.text())
      .replace(/<meta\b[^>]*name="items-data-root"[^>]*>/, `<meta name="items-data-root" content="${DATA_PREFIX}">`)
      .replace(
        /<meta\b[^>]*name="icons-data-root"[^>]*>/,
        `<meta name="icons-data-root" content="${pack ? ICONS_PREFIX : ""}">`,
      );
    await route.fulfill({ response, body: html });
  });
  const requests: string[] = [];
  if (pack)
    await page.route(`**${ICONS_PREFIX}**`, async (route) => {
      const path = new URL(route.request().url()).pathname;
      requests.push(path);
      const bytes = pack.files.get(path);
      if (fail?.(path) || !bytes) return route.fulfill({ status: fail?.(path) ? 503 : 404, body: "Unavailable" });
      await route.fulfill({
        status: 200,
        contentType: path.endsWith(".webp") ? "image/webp" : "application/json; charset=utf-8",
        body: bytes,
      });
    });
  return { transport, requests };
}

const row = (page: Page, id: string) => page.locator(`#item-link-${id}`);
const heading = (page: Page) => page.locator(".detail-heading .item-icon");

test("verified icons are 32×32 files drawn pixelated at an integer scale, in grid cells and in the detail header", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await mount(page, icons());
  await page.goto(`/?q=${encodeURIComponent("中秋月儿圆上衣")}`);
  const image = row(page, OK_RED).locator("img.pixel-icon");
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((node: HTMLImageElement) => [node.naturalWidth, node.naturalHeight]))
    .toEqual([32, 32]);
  await expect(image).toHaveCSS("image-rendering", "pixelated");
  // 道具格里是 2 倍（64×64）：整数倍，仍然是最近邻、不糊。
  await expect(image).toHaveCSS("width", "64px");
  await expect(image).toHaveCSS("height", "64px");
  // the name next to it is untouched text
  await expect(row(page, OK_RED)).toContainText("中秋月儿圆上衣");

  await page.goto(`/?item=${OK_BLUE}`);
  const header = heading(page).locator("img.pixel-icon");
  await expect(header).toBeVisible();
  await expect(header).toHaveCSS("image-rendering", "pixelated");
  // 2× the native size: an integer factor
  await expect(header).toHaveCSS("width", "64px");
  expect(errors).toEqual([]);
});

test("an item drawn from a beauty atlas keeps its 54×54 frame: native in the 64 cell and the header, never enlarged or cropped", async ({ page }) => {
  // journal#173: the size follows the atlas, so an item whose icon is a beauty atlas cell (the 2026-12-20 package
  // has 64, e.g. hair items on 10002108) gets the 54×54 frame. The fixture is synthetic, so a listed item stands
  // in for one; the 32×32 icons next to it keep their 2× (see the test above).
  const BEAUTY_ITEM = OK_BLUE;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await mount(
    page,
    buildIconsFixture({
      items: [
        { id: Number(OK_RED), icon: { state: "frame", resourceId: 10000001, index: 1 } },
        { id: Number(BEAUTY_ITEM), icon: { state: "frame", resourceId: 10002108, index: 14 } },
      ],
      frames: [
        { resourceId: 10000001, index: 1, frame: { state: "ok", file: ICON_FILES.red, width: 32, height: 32 } },
        { resourceId: 10002108, index: 14, frame: { state: "ok", file: ICON_FILES.green54, width: 54, height: 54 } },
      ],
    }),
  );
  const fits = async (slot: ReturnType<Page["locator"]>, slotSize: number, imageSize: number) => {
    const image = slot.locator("img.pixel-icon");
    await expect(image).toBeVisible();
    await expect
      .poll(() => image.evaluate((node: HTMLImageElement) => [node.naturalWidth, node.naturalHeight]))
      .toEqual([54, 54]);
    await expect(image).toHaveCSS("image-rendering", "pixelated");
    await expect(image).toHaveCSS("width", `${imageSize}px`);
    await expect(image).toHaveCSS("height", `${imageSize}px`);
    const outer = (await slot.boundingBox())!;
    const inner = (await image.boundingBox())!;
    expect([outer.width, outer.height]).toEqual([slotSize, slotSize]);
    const gap = (slotSize - imageSize) / 2;
    expect([inner.x - outer.x, inner.y - outer.y]).toEqual([gap, gap]);
  };
  await page.goto(`/?q=${encodeURIComponent("名师葡萄药剂")}`);
  await fits(row(page, BEAUTY_ITEM).locator(".item-icon"), 64, 54);
  await page.goto(`/?q=${encodeURIComponent("中秋月儿圆上衣")}`);
  await expect(row(page, OK_RED).locator("img.pixel-icon")).toHaveCSS("width", "64px");

  // desktop header: 72 with a 1px border, so 70 inside: 54 fits as is
  await page.goto(`/?item=${BEAUTY_ITEM}`);
  await fits(heading(page), 72, 54);
  // phone header: 52 with a 1px border; the 54×54 is the only case that shrinks, to the 50 inside
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/?item=${BEAUTY_ITEM}`);
  await fits(heading(page), 52, 50);
  expect(errors).toEqual([]);
});

test("the page says the icons are candidate data", async ({ page }) => {
  await mount(page, icons());
  await page.goto(`/?item=${OK_RED}`);
  await expect(page.getByTestId("icons-notice")).toHaveText("图标：真实测试子集，仅覆盖部分图标，不是全量");
});

test("a missing icon keeps the placeholder and says why; uncovered keys say 未接入", async ({ page }) => {
  await mount(page, icons());
  await page.goto(`/?item=${NO_RESOURCE}`);
  await expect(heading(page)).toHaveAttribute("data-icon-reason", "noResource");
  await expect(heading(page)).toHaveAttribute("title", "无图标：资料里没有图标资源编号");
  await expect(heading(page).locator("img")).toHaveCount(0);

  await page.goto(`/?item=${BLANK}`);
  await expect(heading(page)).toHaveAttribute("data-icon-reason", "blank");
  await expect(heading(page)).toHaveAttribute("title", "无图标：图标格是空白（整格透明）");

  await page.goto(`/?item=${UNCOVERED}`);
  await expect(heading(page)).toHaveAttribute("data-icon-status", "unconnected");
  await expect(heading(page)).toHaveAttribute("title", "图标资料未接入");
});

test("an icons data root that is not configured keeps 图标资料未接入 everywhere", async ({ page }) => {
  const { requests } = await mount(page, null);
  await page.goto(`/?item=${OK_RED}`);
  await expect(heading(page)).toHaveAttribute("title", "图标资料未接入");
  await expect(page.getByRole("img", { name: "图标资料未接入" })).toBeVisible();
  await expect(page.getByTestId("icons-notice")).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("a failed icons read is an error, never 'no icon', and the text still shows", async ({ page }) => {
  await mount(page, icons(), (path) => path.includes("/frames/"));
  await page.goto(`/?q=${encodeURIComponent("中秋月儿圆上衣")}`);
  await expect(row(page, OK_RED)).toContainText("中秋月儿圆上衣");
  await expect(row(page, OK_RED).locator(".item-icon")).toHaveAttribute("data-icon-status", "error");
  await expect(row(page, OK_RED).locator(".item-icon")).toHaveAttribute("title", /^图标读取失败/);
  await page.goto(`/?item=${OK_RED}`);
  await expect(page.locator("#detail-title")).toHaveText("中秋月儿圆上衣");
  await expect(heading(page)).toHaveAttribute("data-icon-status", "error");
});

test("a tampered image is refused: the failure shows, the broken file is not drawn", async ({ page }) => {
  const pack = icons();
  const tampered = [...pack.files.keys()].find((path) => path.endsWith(".webp") && path.includes(ICON_FILES.red))!;
  const bytes = Buffer.from(pack.files.get(tampered)!);
  bytes[bytes.byteLength - 1] ^= 1;
  pack.files.set(tampered, bytes);
  await mount(page, pack);
  await page.goto(`/?item=${OK_RED}`);
  await expect(heading(page)).toHaveAttribute("data-icon-status", "error");
  await expect(heading(page).locator("img")).toHaveCount(0);
  await expect(page.locator("#detail-title")).toHaveText("中秋月儿圆上衣");
});
