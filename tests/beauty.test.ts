import test from "node:test";
import assert from "node:assert/strict";
import {
  beautyQuery,
  canSort,
  cardLabel,
  dyeRows,
  filterStyles,
  genderMatches,
  genderText,
  hasDyeTab,
  levelOptions,
  levelText,
  listedStyles,
  refView,
  styleChance,
  ticketRows,
  viewPatch,
} from "../src/beauty.ts";
import type { BeautyQuery } from "../src/beauty.ts";
import { compareShare, formatShare } from "../src/fashion/chance.ts";
import { beauty, beautyRow } from "./fixtures/reading-rules-v1/beauty.ts";

// Real producer rows: the whole 11.2.1.1 beautyStyles collection (see slice-beauty.mjs).
const styles = beauty.collections.beautyStyles;
const query = (patch: Partial<BeautyQuery> = {}): BeautyQuery => ({
  part: "hair",
  q: "",
  levels: [],
  gender: "",
  sort: "",
  ...patch,
});
const noName = () => null;

test("三个子类的款数与资料包一致：发型 1211／脸型 401／肤色 19", () => {
  assert.equal(styles.length, 1631);
  assert.equal(filterStyles(styles, query({ part: "hair" })).length, 1211);
  assert.equal(filterStyles(styles, query({ part: "face" })).length, 401);
  assert.equal(filterStyles(styles, query({ part: "skin" })).length, 19);
});

test("默认款（isDefault）不列，也不计数", () => {
  const withDefault = structuredClone(styles);
  withDefault[0]!.isDefault = true;
  assert.equal(listedStyles(withDefault).length, 1630);
  assert.ok(!filterStyles(withDefault, query({ part: "hair" })).some((style) => style.id === withDefault[0]!.id));
});

test("发型选「男」：只有码 1 和码 0；选「女」：只有码 2 和码 0", () => {
  const male = filterStyles(styles, query({ gender: "1" }));
  assert.ok(male.length > 0);
  assert.ok(male.every((style) => style.gender === 1 || style.gender === 0));
  const female = filterStyles(styles, query({ gender: "2" }));
  assert.ok(female.every((style) => style.gender === 2 || style.gender === 0));
  assert.equal(
    male.length + female.length,
    filterStyles(styles, query()).length,
    "发型里没有码 0 的款式，男女恰好分开",
  );
});

test("肤色不分性别：选「男」或「女」都显示全部 19 款", () => {
  for (const gender of ["1", "2"] as const)
    assert.equal(filterStyles(styles, query({ part: "skin", gender })).length, 19);
  assert.ok(genderMatches(0, "1") && genderMatches(0, "2"));
  assert.ok(!genderMatches(2, "1") && !genderMatches(1, "2") && !genderMatches(3, "1"));
  assert.ok(genderMatches(3, ""), "其他码只在「全部」出现");
});

test("搜「挑染」能找到颜色名含「挑染」的款式；名称按 NFKC 与大小写归一", () => {
  const found = filterStyles(styles, query({ q: " 挑染 " }));
  assert.ok(found.length > 0);
  assert.ok(
    found.every(
      (style) =>
        style.name?.includes("挑染") || style.colors.some((color) => color.name?.includes("挑染")),
    ),
  );
  assert.ok(found.some((style) => !style.name?.includes("挑染")), "靠颜色名命中的款式也在");
  assert.ok(filterStyles(styles, query({ q: "月歌" })).some((style) => style.id === 11585));
  assert.ok(filterStyles(styles, query({ q: "月　歌" })).length === 0, "全角空格不会被吞掉");
  assert.deepEqual(
    filterStyles(styles, query({ q: "ＡＢＣ" })).map((s) => s.id),
    filterStyles(styles, query({ q: "abc" })).map((s) => s.id),
  );
});

test("品质多选取并集，只列本子类实有的品质，按 _CategoryDetail 排", () => {
  assert.deepEqual(
    levelOptions(styles, "hair").map((level) => level.label),
    ["普通", "专家", "特殊", "闪耀"],
  );
  assert.deepEqual(
    levelOptions(styles, "face").map((level) => level.label),
    ["普通", "专家", "特殊"],
  );
  assert.deepEqual(
    levelOptions(styles, "skin").map((level) => level.label),
    ["普通", "专家"],
  );
  const shining = filterStyles(styles, query({ levels: ["3"] }));
  assert.equal(shining.length, 934);
  const two = filterStyles(styles, query({ levels: ["1", "2"] }));
  assert.equal(two.length, 197 + 60);
  assert.ok(
    filterStyles(styles, query({ levels: ["3"], gender: "1" })).every(
      (style) => style.category === 3 && style.gender !== 2,
    ),
    "不同筛选同时满足",
  );
});

test("发型「普通」（journal#173）：男女各 10 款，与脸型「普通」同为码 0，芯片同一个键；条数随资料包", () => {
  const normal = filterStyles(styles, query({ levels: ["0"] }));
  assert.deepEqual(
    normal.map((style) => style.id),
    [
      ...Array.from({ length: 10 }, (_, i) => 11101 + i),
      ...Array.from({ length: 10 }, (_, i) => 12101 + i),
    ],
  );
  assert.ok(normal.every((style) => style.categoryName === "普通" && style.position === 3));
  assert.deepEqual(levelOptions(styles, "hair")[0], { key: "0", label: "普通" });
  assert.deepEqual(levelOptions(styles, "hair")[0], levelOptions(styles, "face")[0]);
  assert.equal(filterStyles(styles, query({ levels: ["0"], gender: "2" })).length, 10);
  // 图标是美容图集里的格子：12101 小可爱马尾巴是 10002104 第 1 格
  assert.deepEqual(beautyRow(12101).icon, { resourceId: 10002104, index: 1 });
  // 条数随资料包：去掉这 20 款，芯片也跟着没有
  const without = styles.filter((style) => !(style.position === 3 && style.category === 0));
  assert.deepEqual(
    levelOptions(without, "hair").map((level) => level.label),
    ["专家", "特殊", "闪耀"],
  );
});

test("默认顺序：品质 → 性别 → 游戏美容店顺序 listOrder（没有的排后）→ 款式编号", () => {
  // wiki-data#90：每款都有 listOrder，是收录款式在同一页（性别、子类、品质）里的名次，16 页各自正好 1..n。
  assert.ok(styles.every((style) => Number.isInteger(style.listOrder) && style.listOrder! > 0));
  const pages = new Map<string, number[]>();
  for (const style of styles) {
    const page = `${style.gender}/${style.position}/${style.category}`;
    pages.set(page, [...(pages.get(page) ?? []), style.listOrder!]);
  }
  assert.equal(pages.size, 16);
  for (const [page, orders] of pages)
    assert.deepEqual(
      orders.sort((a, b) => a - b),
      orders.map((_, at) => at + 1),
      `页 ${page} 不是 1..${orders.length}`,
    );
  // 特殊发型两页：不收录的 _PositionIndex 2、3（11202／11201、12202／12201）不占名次，其后各款前移 2 位。
  for (const [gender, head, second, last] of [
    ["1", 11203, 59701, 59751],
    ["2", 12203, 59702, 59752],
  ] as const) {
    const special = filterStyles(styles, query({ levels: ["2"], gender }));
    assert.equal(special.length, 30);
    assert.deepEqual(
      [special[0]!.id, special[1]!.id, special.at(-1)!.id, special.at(-1)!.listOrder],
      [head, second, last, 30],
    );
  }
  for (const part of ["hair", "face", "skin"] as const) {
    const rows = filterStyles(styles, query({ part }));
    for (let at = 1; at < rows.length; at++) {
      const [a, b] = [rows[at - 1]!, rows[at]!];
      assert.ok(
        a.category < b.category ||
          (a.category === b.category &&
            (a.gender < b.gender || (a.gender === b.gender && a.listOrder! < b.listOrder!))),
        `${part}: ${a.id} 应在 ${b.id} 前`,
      );
    }
  }
  // 「全部」性别：同一品质先男后女，各自从 listOrder 1 起。
  const expert = filterStyles(styles, query({ levels: ["1"] }));
  const firstFemale = expert.findIndex((style) => style.gender === 2);
  assert.deepEqual([expert[0]!.gender, expert[0]!.listOrder], [1, 1]);
  assert.deepEqual([expert[firstFemale]!.id, expert[firstFemale]!.listOrder], [45011, 1]);
  assert.ok(expert.slice(firstFemale).every((style) => style.gender === 2));
  // 没有 listOrder 的排在本组最后，再按编号。
  const ordered = structuredClone(styles);
  const female = ordered.filter((style) => style.position === 3 && style.category === 1 && style.gender === 2);
  const [x, y] = female.sort((a, b) => a.listOrder! - b.listOrder!);
  x!.listOrder = null;
  y!.listOrder = null;
  const list = filterStyles(ordered, query({ levels: ["1"], gender: "2" }));
  assert.deepEqual(
    list.slice(-2).map((style) => style.id),
    [x!.id, y!.id].sort((a, b) => a - b),
  );
  assert.equal(list[0]!.listOrder, 3);
});

test("发型「专家」女款按游戏美容店顺序：与 2026-12-21 游戏截图的前 42 格逐格一致（wiki-data#90）", () => {
  // 截图逐格配对得到的款式编号（截图只放本机，不进仓库）；正是 _PositionIndex 1～42。
  const game = [
    45011, 45010, 45009, 45008, 45006, 45007, 45004, 45005, 45002, 45003, 45000, 45001, 12576, 12551,
    12547, 12545, 12546, 12542, 12534, 12504, 12505, 12506, 12507, 12498, 12482, 12483, 12477, 12478,
    12471, 12472, 12468, 12469, 12470, 12465, 12466, 12467, 12459, 12456, 12457, 12451, 12449, 12446,
  ];
  const list = filterStyles(styles, query({ levels: ["1"], gender: "2" }));
  assert.equal(list.length, 124);
  assert.deepEqual(list.slice(0, 42).map((style) => style.id), game);
  assert.deepEqual(list.slice(0, 42).map((style) => style.listOrder), game.map((_, at) => at + 1));
  assert.deepEqual(
    list.slice(0, 4).map((style) => style.name),
    ["莱菲卡", "柔柔", "小恶魔女", "萤灵"],
  );
  // 「普通」女款 12101～12110 是 1～10。
  assert.deepEqual(
    filterStyles(styles, query({ levels: ["0"], gender: "2" })).map((style) => [style.id, style.listOrder]),
    Array.from({ length: 10 }, (_, at) => [12101 + at, at + 1]),
  );
});

test("排序只在品质只选闪耀时出现；概率升序、降序，没有概率的排最后", () => {
  assert.ok(canSort(["3"]));
  assert.ok(!canSort([]) && !canSort(["1"]) && !canSort(["1", "3"]));
  assert.equal(beautyQuery(new URLSearchParams("sort=asc")).sort, "", "没选闪耀时忽略排序");
  assert.equal(beautyQuery(new URLSearchParams("lv=3&sort=asc")).sort, "asc");
  const asc = filterStyles(styles, query({ levels: ["3"], sort: "asc" }));
  const desc = filterStyles(styles, query({ levels: ["3"], sort: "desc" }));
  assert.equal(asc.length, 934);
  assert.deepEqual(desc.map((s) => s.id).sort(), asc.map((s) => s.id).sort());
  const shares = (rows: typeof asc) =>
    rows.map((row) => styleChance(row)).map((c) => (c.state === "weighted" ? c.share : undefined));
  const ascShares = shares(asc).filter((s) => s);
  for (let at = 1; at < ascShares.length; at++)
    assert.ok(compareShare(ascShares[at - 1]!, ascShares[at]!) <= 0, "升序");
  const descShares = shares(desc).filter((s) => s);
  for (let at = 1; at < descShares.length; at++)
    assert.ok(compareShare(descShares[at - 1]!, descShares[at]!) >= 0, "降序");
});

test("概率保留两位有效数字，10% 以上取整数（整数相除）", () => {
  assert.equal(formatShare(1, 2084), "0.048%");
  assert.equal(formatShare(2, 2084), "0.096%");
  assert.equal(formatShare(1, 4100), "0.024%");
  assert.equal(formatShare(2, 726), "0.28%");
  assert.equal(formatShare(1, 143), "0.70%");
  assert.equal(formatShare(2, 143), "1.4%");
  assert.equal(formatShare(20, 143), "14%");
  assert.equal(formatShare(30, 143), "21%");
  assert.equal(formatShare(50, 143), "35%");
  assert.equal(formatShare(1, 3), "33%");
  assert.equal(formatShare(1, 8), "13%");
  assert.equal(formatShare(996, 10000), "10%", "进位到整十时不留小数");
  assert.equal(formatShare(1, 1), "100%");
  assert.equal(formatShare(0, 143), "0%");
  assert.ok(compareShare({ numerator: 1, denominator: 3 }, { numerator: 2, denominator: 5 }) < 0);
});

test("薄樱 11504：卡片「闪耀 · 0.048%」、时尚值 70、染色 7 色按换色概率升序", () => {
  const style = beautyRow(11504);
  assert.equal(cardLabel(style), "闪耀 · 0.048%");
  assert.equal(style.fashionScore, 70);
  assert.equal(genderText(style), "男");
  assert.ok(hasDyeTab(style));
  assert.deepEqual(
    dyeRows(style).map((row) => `${row.label} ${row.chance?.text}`),
    ["渐变色 0.70%", "挑染色 1.4%", "粉色 14%", "绿色 14%", "灰色 14%", "蓝色 21%", "粉白色 35%"],
  );
});

test("获取方式：抽取 → 永久激活 → 换色；抽取行带款式概率；换色券一行不带概率", () => {
  const style = beautyRow(11504);
  const rows = ticketRows(style);
  assert.deepEqual(
    rows.map((row) => row.method),
    [...style.dItems.map(() => "抽取"), ...style.pItems.map(() => "永久激活"), "换色"],
  );
  for (const row of rows) {
    if (row.method === "抽取") assert.equal(row.chance?.text, "0.048%");
    else assert.equal(row.chance, undefined);
  }
  assert.equal(rows.at(-1)!.count, null);
  assert.deepEqual(rows.at(-1)!.item, style.randomColorItem);
  const plain = styles.find((s) => s.styleDraw.state === "noWeight" && !s.randomColorItem)!;
  assert.ok(ticketRows(plain).every((row) => row.chance === undefined && row.method !== "换色"));
});

test("获取方式：没有款式概率的暂时激活券原型没画，写「暂时激活」，排在永久激活后面", () => {
  const plain = styles.find(
    (s) => s.styleDraw.state === "noWeight" && s.pItems.length > 0 && s.dItems.length > 0,
  );
  if (!plain) return;
  const methods = ticketRows(plain).map((row) => row.method);
  assert.ok(!methods.includes("抽取"));
  assert.ok(methods.lastIndexOf("永久激活") < methods.indexOf("暂时激活"));
});

test("炯炯有神的眼 31101：8 色，前 7 种无公开道具，且不含任何测试名；没有换色概率", () => {
  const style = beautyRow(31101);
  assert.equal(style.colors.length, 8);
  const views = style.colors.map((color) => refView(color.item, noName));
  assert.deepEqual(
    views.slice(0, 7).map((view) => view.kind),
    Array(7).fill("hidden"),
  );
  assert.equal(views[7]!.kind, "item");
  const rows = dyeRows(style);
  assert.equal(rows[0]!.label, "颜色 1", "没有颜色名写「颜色 N」");
  assert.ok(rows.every((row) => row.chance === undefined), "没有颜色权重不写概率");
  assert.deepEqual(styleChance(style), { state: "noWeight" });
  assert.ok(!JSON.stringify(style).includes("头发测试"));
  assert.ok(!JSON.stringify(beauty.collections.beautyStyles).includes("头发测试"));
});

test("品质、性别缺失写「—」，不按款式名猜", () => {
  assert.equal(genderText({ gender: 0, genderLabel: null }), "不限");
  assert.equal(genderText({ gender: 1, genderLabel: "男" }), "男");
  assert.equal(genderText({ gender: 2, genderLabel: null }), "—");
  assert.equal(genderText({ gender: 3, genderLabel: null }), "—");
  assert.equal(levelText({ categoryName: null }), "—");
  assert.ok(styles.filter((style) => style.position === 5).every((s) => genderText(s) === "不限"));
});

test("非闪耀款没有抽取概率，卡片只写品质，不是 0%", () => {
  const plain = styles.find((style) => style.styleDraw.state === "noWeight")!;
  assert.deepEqual(styleChance(plain), { state: "noWeight" });
  assert.equal(cardLabel(plain), levelText(plain));
  const single = styles.find((style) => style.colors.length === 0)!;
  assert.ok(!hasDyeTab(single), "单色款没有染色标签");
});

test("道具引用：公开的取同版道具名，缺失只给编号，不公开不给编号", () => {
  assert.deepEqual(refView({ id: 7, state: "resolved" }, () => "名"), {
    kind: "item",
    id: 7,
    name: "名",
  });
  assert.deepEqual(refView({ id: 7, state: "resolved" }, noName), { kind: "item", id: 7, name: null });
  assert.deepEqual(refView({ id: 7, state: "missing" }, () => "名"), { kind: "missing", id: 7 });
  assert.deepEqual(refView({ id: null, state: "excluded" }, () => "名"), { kind: "hidden" });
  assert.deepEqual(refView(null, () => "名"), { kind: "unset" });
});

test("地址参数：默认发型；肤色忽略性别；非法取值回到默认", () => {
  assert.equal(beautyQuery(new URLSearchParams("area=beauty")).part, "hair");
  const skin = beautyQuery(new URLSearchParams("part=skin&lv=1,2&gender=2"));
  assert.deepEqual(skin, { part: "skin", q: "", levels: ["1", "2"], gender: "", sort: "" });
  const bad = beautyQuery(new URLSearchParams("part=x&color=y&gender=0&lv=3"));
  assert.deepEqual(bad, { part: "hair", q: "", levels: ["3"], gender: "", sort: "" });
});

test("切换页面清掉另一页的全部参数", () => {
  assert.deepEqual(viewPatch(new URLSearchParams("q=a&page=2&item=5"), { area: "beauty" }), {
    q: null,
    page: null,
    item: null,
    area: "beauty",
  });
});
