import test from "node:test";
import assert from "node:assert/strict";
import {
  activations,
  beautyQuery,
  colorCountText,
  colorRows,
  filterStyles,
  formatPercent,
  genderMatches,
  genderText,
  levelOptions,
  refView,
  styleChance,
  viewPatch,
} from "../src/beauty.ts";
import type { BeautyQuery } from "../src/beauty.ts";
import { beauty, beautyRow } from "./fixtures/reading-rules-v1/beauty.ts";

// Real producer rows: the whole 11.2.1.1 beautyStyles collection (see slice-beauty.mjs).
const styles = beauty.collections.beautyStyles;
const query = (patch: Partial<BeautyQuery> = {}): BeautyQuery => ({
  part: "hair",
  q: "",
  levels: [],
  color: "",
  gender: "",
  ...patch,
});
const noName = () => null;

test("三个分页的款式数与资料包一致：1191／401／19", () => {
  assert.equal(styles.length, 1611);
  assert.equal(filterStyles(styles, query({ part: "hair" })).length, 1191);
  assert.equal(filterStyles(styles, query({ part: "face" })).length, 401);
  assert.equal(filterStyles(styles, query({ part: "skin" })).length, 19);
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

test("皮肤选「男」或「女」都显示全部 19 款（皮肤全是码 0＝不限）", () => {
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

test("等级多选取并集，只列本分页实有的等级，按 _CategoryDetail 排", () => {
  assert.deepEqual(
    levelOptions(styles, "hair").map((level) => level.label),
    ["专家", "特殊", "闪耀"],
  );
  assert.deepEqual(
    levelOptions(styles, "face").map((level) => level.label),
    ["普通", "专家", "特殊"],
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

test("颜色筛选：多色＝至少有一个非零颜色槽，单色＝没有", () => {
  const multi = filterStyles(styles, query({ color: "multi" }));
  const single = filterStyles(styles, query({ color: "single" }));
  assert.equal(multi.length + single.length, 1191);
  assert.ok(multi.every((style) => style.colors.length > 0));
  assert.ok(single.every((style) => colorCountText(style) === "单色"));
});

test("排序：等级 → 性别 → 款式编号", () => {
  const rows = filterStyles(styles, query());
  for (let at = 1; at < rows.length; at++) {
    const [a, b] = [rows[at - 1]!, rows[at]!];
    assert.ok(
      a.category < b.category ||
        (a.category === b.category &&
          (a.gender < b.gender || (a.gender === b.gender && a.id < b.id))),
    );
  }
});

test("百分比由整数相除：月歌 2/2084＝0.10%，橙色 50/122＝41.0%", () => {
  assert.equal(formatPercent(2, 2084, 2), "0.10%");
  assert.equal(formatPercent(50, 122, 1), "41.0%");
  assert.equal(formatPercent(1, 3, 1), "33.3%");
  assert.equal(formatPercent(1, 8, 1), "12.5%");
  assert.equal(formatPercent(0, 122, 1), "0.0%");
  assert.equal(formatPercent(122, 122, 1), "100.0%");
});

test("月歌 11585：随机 2/2084（404 款）、7 色、橙色 50/122、时尚分 70、两张券未证", () => {
  const style = beautyRow(11585);
  assert.deepEqual(styleChance(style), {
    state: "weighted",
    percent: "0.10%",
    fraction: "2/2084",
    note: "同组 404 款",
  });
  const rows = colorRows(style);
  assert.equal(rows.length, 7);
  const orange = rows.find((row) => row.label === "橙色")!;
  assert.deepEqual(orange.chance, {
    state: "weighted",
    percent: "41.0%",
    fraction: "50/122",
  });
  assert.equal(style.shiningHairDisplayScore, 70);
  assert.equal(genderText(style), "男");
  for (const entry of activations(style)) {
    assert.equal(entry.kind, "unverified");
    assert.equal(entry.tickets.length, 2);
  }
});

test("炯炯有神的眼 31101：8 色，前 7 种无公开道具，且不含任何测试名", () => {
  const style = beautyRow(31101);
  const rows = colorRows(style);
  assert.equal(rows.length, 8);
  const views = rows.map((row) => refView(row.ref, noName));
  assert.deepEqual(
    views.slice(0, 7).map((view) => view.kind),
    Array(7).fill("hidden"),
  );
  assert.equal(views[7]!.kind, "item");
  assert.equal(rows[0]!.label, "颜色 1", "没有颜色名写「颜色 N」");
  assert.deepEqual(styleChance(style), { state: "noWeight" });
  assert.ok(rows.every((row) => row.chance?.state === "noWeight"));
  assert.ok(!JSON.stringify(style).includes("头发测试"));
  assert.ok(!JSON.stringify(beauty.collections.beautyStyles).includes("头发测试"));
});

test("性别：码 0 写「不限」，标签缺失写「性别未知」，不按款式名猜", () => {
  assert.equal(genderText({ gender: 0, genderLabel: null }), "不限");
  assert.equal(genderText({ gender: 1, genderLabel: "男" }), "男");
  assert.equal(genderText({ gender: 2, genderLabel: null }), "性别未知");
  assert.equal(genderText({ gender: 3, genderLabel: null }), "性别未知");
  assert.ok(styles.filter((style) => style.position === 5).every((s) => genderText(s) === "不限"));
});

test("单色款只列它那一件道具；非闪耀款没有随机概率，不是 0%", () => {
  const single = styles.find((style) => style.colors.length === 0)!;
  const rows = colorRows(single);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.label, "单色");
  assert.equal(rows[0]!.ref, single.mainItem);
  const plain = styles.find((style) => style.styleDraw.state === "noWeight")!;
  assert.deepEqual(styleChance(plain), { state: "noWeight" });
  assert.equal(plain.shiningHairDisplayScore, null);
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

test("地址参数：默认发型；皮肤忽略等级与颜色；非法取值回到默认", () => {
  assert.equal(beautyQuery(new URLSearchParams("view=beauty")).part, "hair");
  const skin = beautyQuery(new URLSearchParams("part=skin&lv=1,2&color=multi&gender=2"));
  assert.deepEqual(skin, { part: "skin", q: "", levels: [], color: "", gender: "2" });
  const bad = beautyQuery(new URLSearchParams("part=x&color=y&gender=0&lv=3"));
  assert.deepEqual(bad, { part: "hair", q: "", levels: ["3"], color: "", gender: "" });
});

test("切换页面清掉另一页的全部参数", () => {
  assert.deepEqual(viewPatch(new URLSearchParams("q=a&page=2&item=5"), { view: "beauty" }), {
    q: null,
    page: null,
    item: null,
    view: "beauty",
  });
});
