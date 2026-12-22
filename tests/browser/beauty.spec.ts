import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { filterStyles, ticketRows } from "../../src/beauty";
import type { BeautyQuery } from "../../src/beauty";
import { DATA_PREFIX, readFixture } from "../fixture-package";
import { RULES_PREFIX } from "../fixtures/reading-rules-v1/package";
import type { RulesPackage } from "../fixtures/reading-rules-v1/package";
import { beauty, buildBeautyPackage } from "../fixtures/reading-rules-v1/beauty";
import { ICONS_PREFIX, ICON_FILES, buildIconsFixture } from "../fixtures/icons-v1/package";
import type { IconsFixture } from "../fixtures/icons-v1/package";
import { mountFixture } from "./data-fixture";

// Real producer rows (all 1,631 public styles of 11.2.1.1, hair 普通 included) behind the real item fixture.
const fixture = readFixture();
const styles = beauty.collections.beautyStyles;
const expected = (patch: Partial<BeautyQuery>) =>
  filterStyles(styles, { part: "hair", q: "", levels: [], gender: "", sort: "", ...patch });
const num = (value: number) => value.toLocaleString("zh-CN");

async function mount(page: Page, rules: RulesPackage, icons?: IconsFixture) {
  const transport = await mountFixture(page, fixture);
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
        `<meta name="rules-data-root" content="${RULES_PREFIX}">`,
      )
      .replace(
        /<meta\b[^>]*name="icons-data-root"[^>]*>/,
        `<meta name="icons-data-root" content="${icons ? ICONS_PREFIX : ""}">`,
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
  if (icons)
    await page.route(`**${ICONS_PREFIX}**`, async (route) => {
      const path = new URL(route.request().url()).pathname;
      const bytes = icons.files.get(path);
      await route.fulfill(
        bytes
          ? {
              status: 200,
              contentType: path.endsWith(".webp") ? "image/webp" : "application/json; charset=utf-8",
              body: bytes,
            }
          : { status: 404, body: "Missing static file" },
      );
    });
  return transport;
}

const heading = (page: Page) => page.locator(".items-count-bar > p");
const cardIds = (page: Page) =>
  page.locator(".fashion-card").evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-style-id")));
const dialog = (page: Page) => page.getByRole("dialog");
const search = (page: Page) => page.getByRole("textbox", { name: "搜索款式名或颜色名" });

test.describe("美容", () => {
  let rules: RulesPackage;
  let errors: string[];
  test.beforeAll(() => {
    rules = buildBeautyPackage(fixture.manifest.databaseSha256);
  });
  test.beforeEach(({ page }) => {
    errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
  });
  test.afterEach(() => expect(errors).toEqual([]));

  test("入口、装扮导航、三个子类款数与资料包一致，查询 API 不可达也不请求", async ({ page }) => {
    const transport = await mount(page, rules);
    await page.goto("/");
    await expect(page.locator("#home-card-beauty")).toContainText("美容");
    await expect(page.locator("#home-card-beauty")).toContainText(`${num(styles.length)} 款`);
    await page.locator("#home-card-beauty").click();
    await expect(page).toHaveURL(/\?area=beauty$/);
    await page.locator("#shell-nav-all").click();
    await expect(page.locator("#shell-menu-beauty")).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#shell-menu-beauty")).toContainText("美容");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "美容", level: 1 })).toBeVisible();
    await expect(page.locator("#fashion-nav-beauty")).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#data-status")).toHaveText(`已接入 ${num(styles.length)} 款 · 11.2.1.1`);
    const parts = page.getByRole("radiogroup", { name: "子类" });
    await expect(parts.getByRole("radio", { name: "发型" })).toBeChecked();
    await expect(heading(page)).toHaveText("共 1,211 款");
    await parts.getByRole("radio", { name: "脸型" }).click();
    await expect(heading(page)).toHaveText("共 401 款");
    await expect(page).toHaveURL(/part=face/);
    await parts.getByRole("radio", { name: "肤色" }).click();
    await expect(heading(page)).toHaveText("共 19 款");
    await expect(page.getByRole("radiogroup", { name: "性别" })).toHaveCount(0);
    await expect(page.getByRole("toolbar", { name: "品质" }).getByRole("button")).toHaveCount(2);
    expect(await page.locator("body").innerText()).not.toMatch(/颜色|资料未接入/);
    expect(transport.apiCalls).toEqual([]);
  });

  test("子类必选单选；品质只列本子类有的；性别只在发型、脸型出现", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty");
    const parts = page.getByRole("radiogroup", { name: "子类" });
    const quality = page.getByRole("toolbar", { name: "品质" });
    await expect(parts.getByRole("radio")).toHaveText(["发型", "脸型", "肤色"]);
    await expect(quality.getByRole("button")).toHaveText(["普通", "专家", "特殊", "闪耀"]);
    await expect(page.getByRole("radiogroup", { name: "性别" })).toBeVisible();
    // 单选且必选：再点当前项不会变成空。
    await parts.getByRole("radio", { name: "发型" }).click();
    await expect(parts.getByRole("radio", { name: "发型" })).toBeChecked();
    await parts.getByRole("radio", { name: "脸型" }).click();
    await expect(quality.getByRole("button")).toHaveText(["普通", "专家", "特殊"]);
    await expect(page.getByRole("radiogroup", { name: "性别" })).toBeVisible();
    // 没有颜色筛选。
    await expect(page.locator(".fashion-filters").getByRole("combobox")).toHaveCount(0);
    await expect(page.getByText("颜色", { exact: true })).toHaveCount(0);
  });

  test("发型「普通」芯片（journal#173）：男女各 10 款，样式同脸型「普通」；条数随资料包", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty");
    const quality = page.getByRole("toolbar", { name: "品质" });
    const look = (chip: ReturnType<Page["locator"]>) =>
      chip.evaluate((node) => {
        const style = getComputedStyle(node);
        const box = node.getBoundingClientRect();
        return [
          box.width,
          box.height,
          style.paddingLeft,
          style.paddingRight,
          style.fontSize,
          style.fontWeight,
          style.lineHeight,
          style.borderTopWidth,
          style.borderTopColor,
          style.borderRadius,
          style.backgroundColor,
          style.color,
        ];
      });
    const hairChip = quality.getByRole("button", { name: "普通" });
    const hairIdle = await look(hairChip);
    await hairChip.click();
    await expect(hairChip).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/lv=0/);
    await expect(heading(page)).toHaveText(`共 ${num(expected({ levels: ["0"] }).length)} 款`);
    await expect(heading(page)).toHaveText("共 20 款");
    await page.mouse.move(0, 0);
    const hairOn = await look(hairChip);
    await page.getByRole("radiogroup", { name: "性别" }).getByRole("radio", { name: "女" }).click();
    await expect(heading(page)).toHaveText("共 10 款");
    const female = expected({ levels: ["0"], gender: "2" });
    expect(await cardIds(page)).toEqual(Array.from({ length: 10 }, (_, i) => String(12101 + i)));
    await expect(page.locator(".fashion-card-name")).toHaveText(female.map((style) => style.name!));
    await expect(page.locator(".fashion-card-caption")).toHaveText(Array(10).fill("普通"));
    // 脸型的「普通」芯片：同一个组件、同一套样式（未选与选中两态都一样）。
    await page.goto("/?area=beauty&part=face");
    const faceChip = quality.getByRole("button", { name: "普通" });
    expect(await look(faceChip)).toEqual(hairIdle);
    await faceChip.click();
    await expect(faceChip).toHaveAttribute("aria-pressed", "true");
    await page.mouse.move(0, 0);
    expect(await look(faceChip)).toEqual(hairOn);
  });

  test("发型「专家」女款按游戏美容店顺序（wiki-data#90）：前 4 款莱菲卡、柔柔、小恶魔女、萤灵", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty&lv=1&gender=2");
    await expect(heading(page)).toHaveText("共 124 款");
    const female = expected({ levels: ["1"], gender: "2" });
    expect(await cardIds(page)).toEqual(female.slice(0, 24).map((style) => String(style.id)));
    expect((await cardIds(page)).slice(0, 4)).toEqual(["45011", "45010", "45009", "45008"]);
    await expect(page.locator(".fashion-card-name").nth(0)).toHaveText("莱菲卡");
    await expect(page.locator(".fashion-card-name").nth(1)).toHaveText("柔柔");
    await expect(page.locator(".fashion-card-name").nth(2)).toHaveText("小恶魔女");
    await expect(page.locator(".fashion-card-name").nth(3)).toHaveText("萤灵");
    // 「全部」性别：先男后女，男款也从游戏顺序第 1 款起。
    await page.getByRole("radiogroup", { name: "性别" }).getByRole("radio", { name: "全部" }).click();
    await expect(heading(page)).toHaveText("共 197 款");
    const both = expected({ levels: ["1"] });
    expect(await cardIds(page)).toEqual(both.slice(0, 24).map((style) => String(style.id)));
    expect(both[0]).toMatchObject({ gender: 1, listOrder: 1 });
  });

  test("发型「特殊」男款按页内名次 1..30（wiki-data#90）：不收录的 11202、11201 不占位", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty&lv=2&gender=1&bsize=48");
    await expect(heading(page)).toHaveText("共 30 款");
    const male = expected({ levels: ["2"], gender: "1" });
    expect(male.map((style) => style.listOrder)).toEqual(Array.from({ length: 30 }, (_, at) => at + 1));
    expect(await cardIds(page)).toEqual(male.map((style) => String(style.id)));
    expect((await cardIds(page)).slice(0, 2)).toEqual(["11203", "59701"]);
    await expect(page.locator(".fashion-card-name").nth(0)).toHaveText("燕尾头发型");
    await expect(page.locator(".fashion-card-name").nth(1)).toHaveText("雅黑1.0");
    await expect(page.locator(".fashion-card-name").last()).toHaveText("灰灵灵短发");
  });

  test("发型「普通」芯片随资料包：包里没有发型普通款时不出现，也不计数", async ({ page }) => {
    const without = buildBeautyPackage(fixture.manifest.databaseSha256, (rows) => {
      rows.beautyStyles = rows.beautyStyles.filter((style) => !(style.position === 3 && style.category === 0));
    });
    await mount(page, without);
    await page.goto("/?area=beauty");
    await expect(page.getByRole("toolbar", { name: "品质" }).getByRole("button")).toHaveText(["专家", "特殊", "闪耀"]);
    await expect(heading(page)).toHaveText("共 1,191 款");
  });

  test("美容图标按 54×54 原尺寸居中：格子 64 不变、不放大不裁切；弹窗头部同样（journal#173）", async ({ page }) => {
    const ok54 = { state: "ok", file: ICON_FILES.green54, width: 54, height: 54 } as const;
    // 道具资料夹具不含美容券：把 12101 的永久激活券指到夹具里有的道具，并让它的图标也在美容图集里（合成 54×54）。
    const ticket = fixture.document.items[0]!;
    const icons = buildIconsFixture({
      items: [{ id: Number(ticket.id), icon: { state: "frame", resourceId: 10002108, index: 14 } }],
      frames: [
        { resourceId: 10002104, index: 1, frame: ok54 },
        { resourceId: 10002105, index: 59, frame: ok54 },
        { resourceId: 10002108, index: 14, frame: ok54 },
      ],
      // 包里带每色头像集合（wiki-data#92）：本单界面不读它，页面与图标照常（journal#185 才接入染色表）。
      beautyColors: [
        { styleId: 12101, slot: 1, frame: ok54 },
        { styleId: 12101, slot: 2, frame: { state: "missing", reason: "noEntry" } },
      ],
    });
    const linked = buildBeautyPackage(fixture.manifest.databaseSha256, (rows) => {
      rows.beautyStyles.find((style) => style.id === 12101)!.pItems[0]!.item = {
        id: Number(ticket.id),
        state: "resolved",
      };
    });
    await mount(page, linked, icons);
    const native = async (slot: ReturnType<Page["locator"]>, size: number) => {
      const image = slot.locator("img.pixel-icon");
      await expect(image).toBeVisible();
      await expect
        .poll(() => image.evaluate((node: HTMLImageElement) => [node.naturalWidth, node.naturalHeight]))
        .toEqual([54, 54]);
      await expect(image).toHaveAttribute("data-frame", "54x54");
      await expect(image).toHaveCSS("width", "54px");
      await expect(image).toHaveCSS("height", "54px");
      await expect(image).toHaveCSS("image-rendering", "pixelated");
      const outer = (await slot.boundingBox())!;
      const inner = (await image.boundingBox())!;
      expect([outer.width, outer.height]).toEqual([size, size]);
      // 居中、整张在格子里
      const gap = (size - 54) / 2;
      expect([inner.x - outer.x, inner.y - outer.y]).toEqual([gap, gap]);
    };
    // 发型「普通」第一款：小可爱马尾巴（10002104 第 1 格）
    await page.goto("/?area=beauty&lv=0&gender=2");
    await native(page.locator('[data-style-id="12101"] .item-icon'), 64);
    // 专家：印度安GG（10002105 第 59 格）
    await page.goto(`/?area=beauty&q=${encodeURIComponent("印度安GG")}`);
    await native(page.locator('[data-style-id="11303"] .item-icon'), 64);
    // 测试子集没覆盖的款式仍是占位，不借别的图
    await page.goto("/?area=beauty&lv=0&gender=1");
    await expect(page.locator('[data-style-id="11101"] .item-icon')).toHaveAttribute("data-icon-status", "unconnected");
    await expect(page.locator('[data-style-id="11101"] img')).toHaveCount(0);
    // 弹窗头部：桌面 64、手机 56 的格子，图都是 54
    await page.goto("/?area=beauty&style=12101");
    await native(dialog(page).locator(".fashion-dialog-icon .item-icon"), 64);
    // 获取方式里 24 的道具图标位比 54 小：只有这种槽位才把 54×54 缩进去，不溢出、不裁切
    await dialog(page).getByRole("tab", { name: "获取方式" }).click();
    const small = dialog(page).locator(".fashion-item-icon.has-image");
    await expect(small.locator("img.pixel-icon")).toHaveAttribute("data-frame", "54x54");
    await expect(small.locator("img.pixel-icon")).toHaveCSS("width", "24px");
    await expect(small.locator("img.pixel-icon")).toHaveCSS("height", "24px");
    expect(await small.evaluate((node) => [node.scrollWidth, node.scrollHeight])).toEqual([24, 24]);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?area=beauty&style=11303");
    await native(dialog(page).locator(".fashion-dialog-icon .item-icon"), 56);
  });

  test("性别：发型选男只有男和不限；换到肤色不再过滤；切回保持", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty");
    const gender = page.getByRole("radiogroup", { name: "性别" });
    await gender.getByRole("radio", { name: "男" }).click();
    await expect(heading(page)).toHaveText(`共 ${num(expected({ gender: "1" }).length)} 款`);
    await expect(page).toHaveURL(/gender=1/);
    await page.getByRole("radiogroup", { name: "子类" }).getByRole("radio", { name: "肤色" }).click();
    await expect(heading(page)).toHaveText("共 19 款");
    await page.getByRole("radiogroup", { name: "子类" }).getByRole("radio", { name: "发型" }).click();
    await expect(gender.getByRole("radio", { name: "男" })).toBeChecked();
  });

  test("名称搜索覆盖颜色名；品质多选与性别叠加；没有匹配时说明", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty");
    await search(page).fill("挑染");
    await expect(heading(page)).toHaveText(`共 ${num(expected({ q: "挑染" }).length)} 款`);
    await expect(page).toHaveURL(/q=%E6%8C%91%E6%9F%93/);
    await search(page).fill("");
    await expect(heading(page)).toHaveText("共 1,211 款");
    const quality = page.getByRole("toolbar", { name: "品质" });
    await quality.getByRole("button", { name: "闪耀" }).click();
    await expect(heading(page)).toHaveText("共 934 款");
    await quality.getByRole("button", { name: "专家" }).click();
    await expect(heading(page)).toHaveText(`共 ${num(expected({ levels: ["1", "3"] }).length)} 款`);
    await page.getByRole("radiogroup", { name: "性别" }).getByRole("radio", { name: "女" }).click();
    await expect(heading(page)).toHaveText(
      `共 ${num(expected({ levels: ["1", "3"], gender: "2" }).length)} 款`,
    );
    await search(page).fill("zzzz不存在");
    await expect(page.getByText("没有匹配的款式")).toBeVisible();
    await expect(heading(page)).toHaveText("共 0 款");
  });

  test("卡片：图｜名称｜品质 · 概率；只有闪耀发型有概率；薄樱 #11504 写「闪耀 · 0.048%」", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty");
    // 默认顺序：普通在前（journal#173），卡片只写品质。
    await expect(page.locator(".fashion-card").first().locator(".fashion-card-caption")).toHaveText("普通");
    await search(page).fill("薄樱");
    const card = page.locator('[data-style-id="11504"]');
    await expect(card.locator(".fashion-card-name")).toHaveText("薄樱");
    await expect(card.locator(".fashion-card-caption")).toHaveText("闪耀 · 0.048%");
    await expect(page.getByRole("img", { name: /.+/ })).toHaveCount(0);
  });

  test("分页同道具图鉴：每页 24／48／96、可跳页；旧的 10／20／40 回到 24", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty");
    await expect(page.locator(".fashion-card")).toHaveCount(24);
    const size = page.getByRole("button", { name: /每页/ });
    await expect(size).toContainText("每页 24 条");
    await size.click();
    await expect(page.getByRole("option")).toHaveText(["24 条", "48 条", "96 条"]);
    await page.keyboard.press("Escape");
    const first = (await cardIds(page))[0];
    const pages = page.getByRole("navigation", { name: "款式分页" });
    await pages.getByRole("button", { name: "下一页" }).click();
    await expect(page).toHaveURL(/bpage=2/);
    expect((await cardIds(page))[0]).not.toBe(first);
    await size.click();
    await page.getByRole("option", { name: "48 条" }).click();
    await expect(page.locator(".fashion-card")).toHaveCount(48);
    await page.getByRole("textbox", { name: "款式跳转页码" }).fill("3");
    await page.getByRole("textbox", { name: "款式跳转页码" }).press("Enter");
    await expect(page).toHaveURL(/bpage=3/);
    await expect(pages.getByRole("button", { name: "第 3 页" })).toHaveAttribute("aria-current", "page");
    await page.goto("/?area=beauty&bsize=10");
    await expect(page.locator(".fashion-card")).toHaveCount(24);
  });

  test("只选闪耀时出现排序：默认／概率升序／概率降序；改选其他品质就消失", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty");
    await expect(page.getByRole("radiogroup", { name: "排序" })).toHaveCount(0);
    const quality = page.getByRole("toolbar", { name: "品质" });
    await quality.getByRole("button", { name: "闪耀" }).click();
    const sort = page.getByRole("radiogroup", { name: "排序" });
    await expect(sort.getByRole("radio")).toHaveText(["默认", "概率升序", "概率降序"]);
    await expect(sort.getByRole("radio", { name: "默认" })).toBeChecked();
    const share = (style: (typeof styles)[number]) =>
      style.styleDraw.state === "weighted"
        ? style.styleDraw.weightRaw / style.styleDraw.groupWeightSum
        : Infinity;
    await sort.getByRole("radio", { name: "概率升序" }).click();
    await expect(page).toHaveURL(/sort=asc/);
    const ids = await cardIds(page);
    const asc = expected({ levels: ["3"], sort: "asc" }).slice(0, 24);
    expect(ids).toEqual(asc.map((style) => String(style.id)));
    const shares = asc.map(share);
    expect([...shares].sort((a, b) => a - b)).toEqual(shares);
    await sort.getByRole("radio", { name: "概率降序" }).click();
    expect(await cardIds(page)).toEqual(
      expected({ levels: ["3"], sort: "desc" }).slice(0, 24).map((style) => String(style.id)),
    );
    await quality.getByRole("button", { name: "专家" }).click();
    await expect(page.getByRole("radiogroup", { name: "排序" })).toHaveCount(0);
    await expect(page).not.toHaveURL(/sort=/);
  });

  test("弹窗·薄樱：头部、展示（时尚值 70、重复保存写「—」）、获取方式、染色按换色概率升序", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty");
    await search(page).fill("薄樱");
    await page.locator("#beauty-link-11504").click();
    await expect(page).toHaveURL(/style=11504/);
    const box = dialog(page);
    await expect(box).toBeVisible();
    await expect(box.locator(".fashion-kicker")).toHaveText("发型 #11504");
    await expect(box.getByRole("heading", { name: "薄樱" })).toBeVisible();
    await expect(box.locator(".fashion-tags li")).toHaveText(["男", "闪耀 · 0.048%"]);
    await expect(box.getByRole("tab")).toHaveText(["展示", "获取方式", "染色"]);
    await expect(box.getByRole("tab", { name: "展示" })).toHaveAttribute("aria-selected", "true");
    // 展示照游戏提示框：框里是名称和永久激活时尚值，重复保存时尚值在框外。
    const show = box.locator(".fashion-show");
    const panel = show.locator(".game-panel");
    await expect(panel.locator(".game-name")).toHaveText("薄樱");
    await expect(panel).toContainText("永久激活时尚值：70");
    await expect(panel).not.toContainText("重复保存时尚值");
    await expect(show.locator(".fashion-show-outside")).toContainText("重复保存时尚值");
    await expect(show.locator(".fashion-show-outside dd")).toHaveText("—");
    expect((await panel.boundingBox())!.width).toBe(204);

    await box.getByRole("tab", { name: "获取方式" }).click();
    await expect(page).toHaveURL(/dtab=obtain/);
    const rows = box.locator("tbody tr");
    // 抽取 2、永久激活 2、换色（创意染色券）1。
    await expect(rows).toHaveCount(5);
    await expect(rows.locator("td.fashion-col-method")).toHaveText([
      "抽取",
      "抽取",
      "永久激活",
      "永久激活",
      "换色",
    ]);
    // 款式概率只在抽取（创意美发券）行；永久激活券、换色券的概率格留空。
    await expect(rows.locator("td.fashion-col-chance")).toHaveText(["0.048%", "0.048%", "", "", ""]);
    // 数量列写「1」，不写「×1」；每个道具前有图标位。
    await expect(rows.locator("td.fashion-col-count").first()).toHaveText("1");
    // 换色券（创意染色券）资料里没有数量：写「—」，不留空白。
    await expect(rows.locator("td.fashion-col-count").last()).toHaveText("—");
    await expect(rows.first().locator(".fashion-item-icon")).toBeVisible();
    // 焕新值资料包未导出前写「—」。
    await expect(rows.locator("td.fashion-col-renewal")).toHaveText(Array(5).fill("—"));
    // 原型 f8nAtL：列宽只算文字（方式 64、数量 40、概率 64、焕新值 48），每行 48，「永久激活」「0.048%」不折行（D-R1）。
    const heights = await rows.evaluateAll((trs) => trs.map((tr) => tr.getBoundingClientRect().height));
    for (const height of heights) expect(height).toBeLessThan(52);
    const cellWidths = await rows.first().evaluate((tr) =>
      [...tr.children].map((cell) => parseFloat(getComputedStyle(cell).width)),
    );
    expect([cellWidths[0], cellWidths[2], cellWidths[3], cellWidths[4]]).toEqual([64, 40, 64, 48]);

    await box.getByRole("tab", { name: "染色" }).click();
    await expect(page).toHaveURL(/dtab=dye/);
    await expect(box.getByRole("heading", { name: "染色 7 色" })).toBeVisible();
    const dye = box.locator("tbody tr");
    await expect(dye.locator("td:first-child")).toHaveText([
      "渐变色",
      "挑染色",
      "粉色",
      "绿色",
      "灰色",
      "蓝色",
      "粉白色",
    ]);
    await expect(dye.locator("td.fashion-col-chance")).toHaveText([
      "0.70%",
      "1.4%",
      "14%",
      "14%",
      "14%",
      "21%",
      "35%",
    ]);
    expect(await page.locator("body").innerText()).not.toMatch(/推算|未证|资料未接入/);
  });

  test("弹窗·脸型 31101 只有两个标签（单色以外才有染色）；没有换色概率列；页面不出现「头发测试」", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty&style=31101");
    const box = dialog(page);
    await expect(box.getByRole("heading", { name: "炯炯有神的眼" })).toBeVisible();
    await expect(box.locator(".fashion-kicker")).toHaveText("脸型 #31101");
    // 链接没带 part，也落在这款自己的子类上。
    await expect(page.getByRole("radio", { name: "脸型" })).toBeChecked();
    await box.getByRole("tab", { name: "染色" }).click();
    await expect(box.getByRole("heading", { name: "染色 8 色" })).toBeVisible();
    await expect(box.locator("tbody tr")).toHaveCount(8);
    await expect(box.locator("th", { hasText: "换色概率" })).toHaveCount(0);
    await expect(box.locator("tbody tr").first()).toContainText("颜色 1");
    expect(await page.locator("body").innerText()).not.toContain("头发测试");
    // 脸型不是闪耀发型：展示里没有重复保存时尚值。
    await box.getByRole("tab", { name: "展示" }).click();
    await expect(box.locator(".fashion-show")).not.toContainText("重复保存时尚值");
  });

  test("没有染色的单色款：只有展示（和获取方式）两个标签", async ({ page }) => {
    await mount(page, rules);
    const single = styles.find((style) => style.colors.length < 2 && style.position === 5 && ticketRows(style).length);
    test.skip(!single, "资料里没有这样的款式");
    await page.goto(`/?area=beauty&style=${single!.id}`);
    await expect(dialog(page).getByRole("tab", { name: "染色" })).toHaveCount(0);
    await expect(dialog(page).getByRole("tab", { name: "展示" })).toBeVisible();
  });

  test("弹窗的道具链接到道具详情，后退回到弹窗，再后退回到列表", async ({ page }) => {
    // 道具资料夹具是子集、不含美容券：把薄樱的一张永久激活券指到夹具里有的道具，只改这一个测试的资料包。
    const target = fixture.document.items[0]!;
    const linked = buildBeautyPackage(fixture.manifest.databaseSha256, (rows) => {
      rows.beautyStyles.find((style) => style.id === 11504)!.pItems[0]!.item = {
        id: Number(target.id),
        state: "resolved",
      };
    });
    await mount(page, linked);
    await page.goto("/?area=beauty&style=11504&dtab=obtain");
    const link = dialog(page).getByRole("link", { name: target.name });
    await expect(link).toHaveAttribute("href", `/?item=${target.id}`);
    // 夹具里查不到名字的券只写编号，不猜名称、不链接。
    await expect(dialog(page).getByText(/^道具 #/).first()).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(`/?item=${target.id}`);
    await expect(page.locator("#shell-nav-items")).toHaveAttribute("aria-current", "page");
    await page.goBack();
    await expect(page).toHaveURL(/area=beauty&style=11504&dtab=obtain/);
    await expect(dialog(page)).toBeVisible();
  });

  test("键盘与历史：回车打开、Esc 关闭并回到那一格；后退关弹窗", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty");
    await expect(heading(page)).toHaveText("共 1,211 款");
    const firstId = (await cardIds(page))[0]!;
    await page.locator(`#beauty-link-${firstId}`).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`style=${firstId}`));
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).not.toHaveURL(/style=/);
    await expect(page.locator(`#beauty-link-${firstId}`)).toBeFocused();
    await page.locator(`#beauty-link-${firstId}`).click();
    await expect(dialog(page)).toBeVisible();
    await page.goBack();
    await expect(dialog(page)).toHaveCount(0);
    await page.locator(`#beauty-link-${firstId}`).click();
    await dialog(page).getByRole("button", { name: "关闭" }).click();
    await expect(dialog(page)).toHaveCount(0);
    // 标签用方向键切换。
    await page.locator(`#beauty-link-${firstId}`).click();
    await dialog(page).getByRole("tab", { name: "展示" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(dialog(page).getByRole("tab", { name: "获取方式" })).toHaveAttribute("aria-selected", "true");
  });

  test("没有的款式编号：弹窗里写「—」并可关闭", async ({ page }) => {
    await mount(page, rules);
    await page.goto("/?area=beauty&style=999999999");
    await expect(dialog(page).locator(".fashion-tab-panel")).toHaveText("—");
    expect(await page.locator("body").innerText()).not.toContain("未收录");
    await dialog(page).getByRole("button", { name: "关闭" }).click();
    await expect(dialog(page)).toHaveCount(0);
  });

  test("手机 390 宽：装扮导航不撑宽页面；弹窗是底部弹层；表格不溢出", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mount(page, rules);
    await page.goto("/?area=beauty");
    await expect(heading(page)).toHaveText("共 1,211 款");
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    // 分页按钮位置固定：行起点 x=16，按钮在 37、81 ｜ 233、277（原型 RGVTC › AurXl，C9）。
    const pages = page.getByRole("navigation", { name: "款式分页" });
    const xs: number[] = [];
    for (const name of ["首页", "上一页", "下一页", "末页"])
      xs.push(Math.round((await pages.getByRole("button", { name }).boundingBox())!.x - 16));
    expect(xs).toEqual([37, 81, 233, 277]);
    await search(page).fill("薄樱");
    await page.locator("#beauty-link-11504").click();
    const box = page.locator(".fashion-modal");
    await expect(box).toBeVisible();
    const rect = await box.boundingBox();
    expect(rect!.x).toBe(0);
    expect(Math.round(rect!.width)).toBe(390);
    expect(Math.round(rect!.y + rect!.height)).toBe(844);
    await dialog(page).getByRole("tab", { name: "获取方式" }).click();
    await expect(dialog(page).locator("th.fashion-col-method")).toBeHidden();
    await expect(dialog(page).locator("tbody tr").first()).toContainText("抽取");
    const tableFits = await box.evaluate((node) => node.scrollWidth <= node.clientWidth);
    expect(tableFits).toBe(true);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await page.keyboard.press("Escape");
    await expect(search(page)).toHaveValue("薄樱");
  });
});

test("资料包读取失败：显示错误并可重试，不当作没有款式", async ({ page }) => {
  const rules = buildBeautyPackage(fixture.manifest.databaseSha256);
  await mount(page, rules);
  let fail = true;
  await page.route(`**${RULES_PREFIX}**`, async (route) => {
    if (fail && route.request().url().includes("/beautyStyles/")) {
      await route.fulfill({ status: 503, body: "Unavailable" });
      return;
    }
    await route.fallback();
  });
  await page.goto("/?area=beauty");
  await expect(page.getByText("资料加载失败").first()).toBeVisible();
  await expect(page.locator(".items-count-bar > p")).toHaveText("共 — 款");
  fail = false;
  await page.getByRole("button", { name: "重试" }).click();
  await expect(page.locator(".items-count-bar > p")).toHaveText("共 1,211 款");
});

// 验收截图：FASHION_SHOTS=<目录> npx playwright test tests/browser/beauty.spec.ts -g 截图
test.describe("截图", () => {
  test.skip(!process.env.FASHION_SHOTS, "只在需要截图时运行");
  for (const [label, viewport] of [
    ["desktop-1280", { width: 1280, height: 900 }],
    ["mobile-390", { width: 390, height: 844 }],
  ] as const) {
    test(label, async ({ page }) => {
      const out = process.env.FASHION_SHOTS;
      await page.setViewportSize(viewport);
      await mount(page, buildBeautyPackage(fixture.manifest.databaseSha256));
      await page.goto("/?area=beauty");
      await expect(page.locator(".fashion-card").first()).toBeVisible();
      await page.screenshot({ path: `${out}/${label}-list.png` });
      await page.getByRole("toolbar", { name: "品质" }).getByRole("button", { name: "闪耀" }).click();
      await expect(page.getByRole("radiogroup", { name: "排序" })).toBeVisible();
      await page.screenshot({ path: `${out}/${label}-list-shining-sort.png` });
      await search(page).fill("薄樱");
      await expect(page.locator(".fashion-card")).toHaveCount(1);
      await page.locator("#beauty-link-11504").click();
      await expect(dialog(page)).toBeVisible();
      await page.screenshot({ path: `${out}/${label}-dialog-show.png` });
      await dialog(page).getByRole("tab", { name: "获取方式" }).click();
      await page.screenshot({ path: `${out}/${label}-dialog-obtain.png` });
      await dialog(page).getByRole("tab", { name: "染色" }).click();
      await page.screenshot({ path: `${out}/${label}-dialog-dye.png` });
    });
  }
});
