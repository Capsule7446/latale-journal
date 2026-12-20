import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  QUESTS_PREFIX,
  buildQuestsPackage,
  slice,
} from "../fixtures/quests-v1/package";
import type { QuestsPackage } from "../fixtures/quests-v1/package";

const { categories, questIndex, quests, items } = slice.collections;
const category = (key: string) => categories.find((row) => row.key === key)!;
const membersOf = (key: string) =>
  questIndex.filter((row) => row.categories.includes(category(key).id));
const itemName = new Map(items.map((item) => [item.id, item.name]));

async function mount(page: Page, pack: QuestsPackage | null) {
  const state = { requests: [] as string[], apiCalls: [] as string[], errors: [] as string[] };
  page.on("pageerror", (error) => state.errors.push(error.message));
  await page.route("**/*", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.resourceType() === "document") {
      const response = await route.fetch();
      const html = (await response.text()).replace(
        /<meta\b[^>]*name="quests-data-root"[^>]*>/,
        `<meta name="quests-data-root" content="${pack ? QUESTS_PREFIX : ""}">`,
      );
      await route.fulfill({ response, body: html });
      return;
    }
    if (path.startsWith(QUESTS_PREFIX)) {
      state.requests.push(path);
      const bytes = pack?.files.get(path);
      await route.fulfill(
        bytes
          ? { status: 200, contentType: "application/json; charset=utf-8", body: bytes }
          : { status: 404, body: "Missing static file" },
      );
      return;
    }
    if (["fetch", "xhr"].includes(request.resourceType())) {
      state.apiCalls.push(request.url());
      await route.abort();
      return;
    }
    await route.fallback();
  });
  return state;
}

const pack = buildQuestsPackage();
const open = async (page: Page, query = "") => {
  await page.goto(`/?area=quests${query}`);
  await expect(page.getByRole("navigation", { name: "任务大类" })).toBeVisible();
};
const rows = (page: Page) => page.locator(".quest-result");
const rowIds = (page: Page) =>
  rows(page).evaluateAll((list) => list.map((row) => Number((row as HTMLElement).dataset.questId)));
const search = (page: Page) => page.locator("#quest-search");
const pager = (page: Page) => page.getByRole("navigation", { name: "任务分页" });
const next = (page: Page) => pager(page).getByRole("button", { name: "下一页" });
const currentPage = (page: Page) => pager(page).locator('[aria-current="page"]');
const size = (page: Page) => page.getByRole("button", { name: /每页/ });
const pickSize = async (page: Page, count: number) => {
  await size(page).click();
  await page.getByRole("option", { name: `${count} 条` }).click();
};

test.describe("任务页（真实任务包测试子集，见 tests/fixtures/quests-v1）", () => {
  test("主导航「任务」进入，18 大类按表序排成一行，默认主线，没有 Wiki 说明和标签来源", async ({ page }) => {
    const state = await mount(page, pack);
    await page.goto("/");
    await page.getByRole("link", { name: "任务" }).first().click();
    await expect(page).toHaveURL(/\?area=quests$/);
    const bar = page.getByRole("navigation", { name: "任务大类" });
    await expect(bar.getByRole("button")).toHaveCount(18);
    expect(await bar.getByRole("button").allTextContents()).toEqual(categories.map((row) => row.label));
    await expect(page.locator("#quest-cat-main")).toHaveAttribute("aria-pressed", "true");
    // 选中项深底白字；其余不着色
    const colors = (id: string) =>
      page.locator(id).evaluate((el) => {
        const style = getComputedStyle(el);
        return [style.backgroundColor, style.color];
      });
    const [selectedBackground, selectedColor] = await colors("#quest-cat-main");
    expect(selectedBackground).toBe("rgb(29, 29, 31)");
    expect(selectedColor).toBe("rgb(255, 255, 255)");
    expect((await colors("#quest-cat-normal"))[0]).toBe("rgba(0, 0, 0, 0)");
    // 桌面一行放下：18 项同一高度，页面不横向溢出
    const tops = await bar.getByRole("button").evaluateAll((list) => list.map((b) => Math.round(b.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.locator("#quest-cat-normal").click();
    await expect(page.locator("#quest-cat-normal")).toHaveAttribute("aria-pressed", "true");
    // 说明段、Wiki 标记、标签来源、断引用提示都不在界面里
    for (const text of ["Wiki", "标签来源", "没有对应任务", "按大类浏览"]) await expect(page.getByText(text)).toHaveCount(0);
    expect(state.apiCalls).toEqual([]);
    expect(state.errors).toEqual([]);
  });

  test("默认打开的主线已是目录浏览：不再有「尚未接入」，搜索可用（详见 quest-directory.spec.ts）", async ({ page }) => {
    await mount(page, pack);
    await open(page);
    await expect(page.getByText("目录浏览尚未接入")).toHaveCount(0);
    await expect(search(page)).toBeEnabled();
    await expect(page.locator(".quest-stop").first()).toBeVisible();
    await expect(page.locator(".items-count")).toHaveText(/^[\d,]+ 节 · [\d,]+ 条$/);
  });

  test("每日：分页列表每页 24 条，一行写名称、大类标签、编号，摘要开关默认开", async ({ page }) => {
    const state = await mount(page, pack);
    await open(page, "&qcat=everyday");
    const everyday = membersOf("everyday");
    await expect(page.locator(".items-count-bar > span")).toHaveText(`共 ${everyday.length.toLocaleString("zh-CN")} 条`);
    await expect(rows(page)).toHaveCount(24);
    expect(await rowIds(page)).toEqual(everyday.slice(0, 24).map((row) => row.id));
    const first = rows(page).first();
    await expect(first.locator(".game-name")).toHaveText(everyday[0].name);
    await expect(first.locator(".quest-id")).toHaveText(String(everyday[0].id));
    const tags = await first.locator(".quest-tag").allTextContents();
    expect(tags).toEqual(
      everyday[0].categories.map((id) => categories.find((row) => row.id === id)!.label),
    );
    expect(tags).toContain("每日");
    // 摘要开关在「共 N 条」那一行的右边（文字在开关左边），默认开
    const toggle = page.getByRole("switch", { name: "摘要" });
    await expect(toggle).toBeChecked();
    const [box, count] = await Promise.all([
      page.locator(".quest-switch").boundingBox(),
      page.locator(".items-count-bar > span").boundingBox(),
    ]);
    expect(Math.abs((box!.y + box!.height / 2) - (count!.y + count!.height / 2))).toBeLessThan(20);
    expect(box!.x).toBeGreaterThan(count!.x + count!.width);
    // purpose summary: on by default, original text; off hides it
    const purpose = everyday.find((row) => row.purpose.state === "present")!;
    const target = page.locator(`#quest-row-${purpose.id}`);
    if (await target.count())
      await expect(target.locator(".quest-purpose")).toHaveText(purpose.purpose.value!);
    await page.locator(".quest-switch").click();
    await expect(toggle).not.toBeChecked();
    await expect(page).toHaveURL(/qpurpose=0/);
    await expect(page.locator(".quest-purpose")).toHaveCount(0);
    await page.locator(".quest-switch").click();
    await expect(page).not.toHaveURL(/qpurpose/);
    await expect(page.locator(".quest-purpose").first()).toBeVisible();
    // page sizes
    await pickSize(page, 48);
    await expect(rows(page)).toHaveCount(48);
    await pickSize(page, 24);
    await expect(rows(page)).toHaveCount(24);
    await next(page).click();
    await expect(page).toHaveURL(/qpage=2/);
    expect(await rowIds(page)).toEqual(everyday.slice(24, 48).map((row) => row.id));
    expect(state.apiCalls).toEqual([]);
    expect(state.errors).toEqual([]);
  });

  test("点列表行直接开详情；返回回到同一页同一行", async ({ page }) => {
    await mount(page, pack);
    await open(page, "&qcat=normal");
    const target = membersOf("normal")[3];
    await page.locator(`#quest-link-${target.id}`).click();
    await expect(page).toHaveURL(new RegExp(`quest=${target.id}`));
    await expect(page.locator("#quest-detail-title")).toHaveText(target.name);
    await page.goBack();
    await expect(page).not.toHaveURL(/quest=/);
    await expect(page.locator(`#quest-link-${target.id}`)).toBeFocused();
  });

  test("搜索：数字精确查编号；同名不同编号分别列出；只在当前大类内", async ({ page }) => {
    await mount(page, pack);
    const normal = membersOf("normal");
    const target = normal[Math.floor(normal.length / 2)];
    await open(page, "&qcat=normal");
    await search(page).fill(String(target.id));
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first().locator(".quest-id")).toHaveText(String(target.id));
    await expect(page).toHaveURL(/qq=\d+/);
    // the same number in another category finds nothing there, and says so as 没有匹配
    await page.locator("#quest-cat-field").click();
    await expect(search(page)).toHaveValue("");
    await search(page).fill(String(target.id));
    await expect(page.getByText("没有匹配的任务")).toBeVisible();

    const counts = new Map<string, number[]>();
    for (const row of normal) counts.set(row.name, [...(counts.get(row.name) ?? []), row.id]);
    const [name, twins] = [...counts].find(([, list]) => list.length > 1)!;
    await page.locator("#quest-cat-normal").click();
    await search(page).fill(name);
    await expect.poll(() => rowIds(page)).toEqual(expect.arrayContaining(twins));
    expect((await rowIds(page)).filter((id) => twins.includes(id))).toEqual(twins);
  });

  test("搜索：命中实际奖励道具名，提交材料名不命中", async ({ page }) => {
    await mount(page, pack);
    const normal = membersOf("normal");
    const names = normal.map((row) => row.name.toLowerCase());
    const rewardNames = new Set(
      questIndex.flatMap((row) => row.rewardItemIds).map((id) => (itemName.get(id) ?? "").toLowerCase()),
    );
    const reward = normal.find((row) =>
      row.rewardItemIds.some((id) => itemName.get(id) && !names.some((n) => n.includes(itemName.get(id)!.toLowerCase()))),
    )!;
    const rewardId = reward.rewardItemIds.find(
      (id) => itemName.get(id) && !names.some((n) => n.includes(itemName.get(id)!.toLowerCase())),
    )!;
    await open(page, "&qcat=normal");
    await search(page).fill(itemName.get(rewardId)!);
    await expect(page.locator(`#quest-row-${reward.id}`)).toBeVisible();

    const material = quests
      .filter((quest) => quest.categories.includes(category("normal").id))
      .flatMap((quest) => quest.consumption)
      .map((entry) => (entry.item.state === "resolved" ? itemName.get(entry.item.id) : undefined))
      .find(
        (name) =>
          name &&
          !names.some((n) => n.includes(name.toLowerCase())) &&
          ![...rewardNames].some((r) => r.includes(name.toLowerCase())),
      )!;
    await search(page).fill(material);
    await expect(page.getByText("没有匹配的任务")).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
  });

  test("切大类、改搜索都回第一页", async ({ page }) => {
    await mount(page, pack);
    await open(page, "&qcat=normal&qpage=3&qsize=24");
    await expect(currentPage(page)).toHaveText("3");
    await page.locator("#quest-cat-field").click();
    await expect(page).not.toHaveURL(/qpage/);
    await expect(currentPage(page)).toHaveText("1");
    await next(page).click();
    await next(page).click();
    await expect(currentPage(page)).toHaveText("3");
    await search(page).fill("的");
    await expect(page).toHaveURL(/qq=/);
    await expect(page).not.toHaveURL(/qpage/);
    await expect(currentPage(page)).toHaveText("1");
  });

  test("离开再返回：恢复大类、搜索、页码、滚动与焦点；前进后退走浏览器历史", async ({ page }) => {
    await mount(page, pack);
    await open(page, "&qcat=normal");
    await search(page).fill("的");
    await expect(page).toHaveURL(/qq=/);
    await next(page).click();
    await expect(page).toHaveURL(/qpage=2/);
    await page.evaluate(() => window.scrollTo(0, 240));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    const before = await page.evaluate(() => window.scrollY);
    const ids = await rowIds(page);
    const url = page.url();
    // The side nav sits above the fold; focus and click it without scrolling, as a keyboard
    // user would, so the saved position is the one this test scrolled to.
    await page.locator("#shell-nav-items").evaluate((link) => (link as HTMLElement).focus({ preventScroll: true }));
    await page.locator("#shell-nav-items").dispatchEvent("click");
    await expect(page).not.toHaveURL(/area=quests/);
    await expect(page.getByRole("heading", { name: "道具图鉴" })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(url);
    await expect(page.locator("#quest-cat-normal")).toHaveAttribute("aria-pressed", "true");
    await expect(search(page)).toHaveValue("的");
    await expect(currentPage(page)).toHaveText("2");
    expect(await rowIds(page)).toEqual(ids);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 40);
    await expect(page.locator("#shell-nav-items")).toBeFocused();
    await page.goForward();
    await expect(page).not.toHaveURL(/area=quests/);
  });

  test("手机窄屏：分页按钮位置固定在 37、81 ｜ 233、277（原型 P6vyb8 › UUgze，C9）", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mount(page, pack);
    await open(page, "&qcat=normal");
    await expect(pager(page)).toContainText(/第 1 \/ \d+ 页/);
    const xs: number[] = [];
    for (const name of ["首页", "上一页", "下一页", "末页"])
      xs.push(Math.round((await pager(page).getByRole("button", { name }).boundingBox())!.x - 16));
    expect(xs).toEqual([37, 81, 233, 277]);
  });

  test("手机窄屏：任务入口可达，大类栏横向滑动加渐隐，选中项自动滑进视野，键盘可切大类", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mount(page, pack);
    await page.goto("/");
    await page.getByRole("link", { name: "任务" }).first().click();
    const bar = page.getByRole("navigation", { name: "任务大类" });
    await expect(bar).toBeVisible();
    const row = bar.locator(".quest-categories");
    // 18 项排成一行，比屏幕宽，在栏里滑动；页面本身不横向溢出
    const sizes = await row.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth, left: el.scrollLeft }));
    expect(sizes.scroll).toBeGreaterThan(sizes.client);
    expect(sizes.left).toBe(0);
    const tops = await bar.getByRole("button").evaluateAll((list) => list.map((b) => Math.round(b.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    expect(await row.evaluate((el) => getComputedStyle(el).maskImage)).toContain("linear-gradient");
    // 屏外的「普通」「觉醒1」被点中后滑到屏内
    for (const key of ["normal", "awakenPoint1"]) {
      await page.locator(`#quest-cat-${key}`).focus();
      await page.keyboard.press("Enter");
      await expect(page.locator(`#quest-cat-${key}`)).toHaveAttribute("aria-pressed", "true");
      await expect
        .poll(() =>
          page.locator(`#quest-cat-${key}`).evaluate((el) => {
            const box = el.getBoundingClientRect();
            return box.left >= 0 && box.right <= innerWidth;
          }),
        )
        .toBe(true);
    }
    expect((await row.evaluate((el) => el.scrollLeft))).toBeGreaterThan(0);
    // 直接带 qcat 打开，也把选中项滑进视野
    await open(page, "&qcat=normal");
    await expect
      .poll(() => page.locator("#quest-cat-normal").evaluate((el) => el.getBoundingClientRect().right <= innerWidth))
      .toBe(true);
    await page.locator("#quest-cat-everyday").focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/qcat=everyday/);
    await expect(rows(page)).toHaveCount(24);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toBeVisible();
  });

  test("资料未接入、分片损坏、契约不符：整块不显示，不说成没有任务", async ({ page }) => {
    // no data root: 资料未接入
    await mount(page, null);
    await page.goto("/?area=quests");
    await expect(page.locator("#data-status")).toHaveText("—");
    await expect(page.getByRole("navigation", { name: "任务大类" })).toHaveCount(0);

    // a shard that no longer matches its manifest hash
    const broken = buildQuestsPackage();
    const shardPath = `${broken.base}questIndex/0.json`;
    const shard = Buffer.from(broken.files.get(shardPath)!);
    shard[shard.length - 3] ^= 1;
    broken.files.set(shardPath, shard);
    const second = await page.context().newPage();
    await mount(second, broken);
    await second.goto("/?area=quests&qcat=everyday");
    await expect(second.getByRole("alert").filter({ hasText: "任务资料加载失败" })).toBeVisible();
    await expect(second.getByText("任务资料分片校验失败")).toBeVisible();
    await expect(second.getByText("没有匹配的任务")).toHaveCount(0);
    await expect(second.locator(".quest-result")).toHaveCount(0);

    // a package from another contract is not shown at all
    const foreign = buildQuestsPackage({ manifest: (m) => { m.contractSha256 = "0".repeat(64); } });
    const third = await page.context().newPage();
    await mount(third, foreign);
    await third.goto("/?area=quests");
    await expect(third.getByText("任务资料契约身份不受此应用信任")).toBeVisible();
    await expect(third.getByRole("navigation", { name: "任务大类" })).toHaveCount(0);
    // retry after the data root recovers
    await expect(third.getByRole("button", { name: "重试" }).first()).toBeVisible();
  });

  test("测试子集在状态行标出范围，不冒充全量", async ({ page }) => {
    await mount(page, pack);
    await open(page);
    await expect(page.locator("#data-status")).toContainText("测试子集");
  });
});
