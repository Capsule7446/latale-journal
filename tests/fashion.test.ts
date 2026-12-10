import test from "node:test";
import assert from "node:assert/strict";
import {
  CATEGORIES,
  cardCaption,
  fashionQuery,
  filterEntries,
  levelOptions,
  orderedGroups,
  shareText,
  toEntries,
} from "../src/fashion/categories.ts";
import type { Entry, FashionKind, FashionQuery } from "../src/fashion/categories.ts";
import { buildExchangeIndex, dungeonRows, exchangeRows } from "../src/fashion/exchange.ts";
import { fashion } from "./fixtures/reading-rules-v1/fashion.ts";

// Real producer rows (11.2.1.1 export): whole fashion collections plus the rows reachable from them.
const rows = fashion.collections;
const entries = (kind: FashionKind) => toEntries(kind, rows);
const query = (patch: Partial<FashionQuery> = {}): FashionQuery => ({
  sub: 0,
  q: "",
  levels: [],
  group: "",
  ...patch,
});
const groups = new Map(rows.weaponSkinGroups.map((group) => [group.id, group]));
const entry = (kind: FashionKind, id: number) => entries(kind).find((candidate) => candidate.id === id)!;
const params = (search: string) => new URLSearchParams(search);

test("每类款数：默认款不列，名片只数游戏里显示的（view＝1）", () => {
  assert.equal(entries("damage").length, 127);
  assert.equal(entries("footEffect").length, 20);
  assert.equal(entries("mount").length, 137);
  assert.equal(entries("motion").length, 263);
  assert.equal(entries("weaponSkin").length, 1655);
  assert.equal(rows.nameCardAppearances.length, 1093);
  assert.equal(entries("card").length, rows.nameCardAppearances.filter((row) => row.view === 1).length);
});

test("基础、基本款不进列表：伤害数字／脚底特效 1、2，动作美化 100000，武器皮肤第 9 档", () => {
  const ids = new Set([...entries("damage"), ...entries("footEffect")].map((e) => e.id));
  assert.ok(!ids.has(1) && !ids.has(2));
  assert.ok(!entries("motion").some((e) => e.id === 100000));
  assert.ok(!rows.weaponAppearances.filter((row) => row.category === 9).some((row) => entries("weaponSkin").some((e) => e.id === row.id)));
});

test("伤害数字与脚底特效分开：同一集合 `_Type` 1／2", () => {
  const damage = new Set(entries("damage").map((e) => e.id));
  const foot = new Set(entries("footEffect").map((e) => e.id));
  assert.ok(![...damage].some((id) => foot.has(id)));
  assert.ok(damage.has(100090) && foot.has(300002));
});

test("黑月公主 #100090：时尚值 19、焕新值 200，激活道具一行", () => {
  const row = entry("damage", 100090);
  assert.equal(row.name, "黑月公主");
  assert.equal(row.fashionScore, 19);
  assert.equal(row.renewal, 200);
  assert.deepEqual(
    row.acquire.map((a) => [a.method, a.item?.id, a.count]),
    [["激活道具", 190148092, 1]],
  );
  assert.deepEqual(row.sourceItems, [190148092]);
  assert.equal(cardCaption(row, groups), undefined, "伤害数字卡片只有图和名称");
});

test("蝙蝠 #50001：坐骑页签 1＝普通，时尚值 5、焕新值 100，卡片「普通」", () => {
  const row = entry("mount", 50001);
  assert.equal(row.fashionScore, 5);
  assert.equal(row.renewal, 100);
  assert.equal(cardCaption(row, groups), "普通");
  assert.deepEqual(
    levelOptions("mount", entries("mount"), 0).map((l) => l.label),
    ["普通", "稀有", "闪耀"],
  );
  // 17／59／61 款（含 6 款有活动道具的），不含默认款。
  const count = (level: number) => filterEntries("mount", entries("mount"), query({ levels: [String(level)] })).length;
  assert.deepEqual([count(1), count(2), count(3)], [17, 59, 61]);
});

test("动作美化：只有子类「坐下」，普通 11、稀有 234、闪耀 18；基础不列", () => {
  assert.deepEqual(CATEGORIES.motion.subs, [{ key: 1, label: "坐下" }]);
  const all = entries("motion");
  assert.deepEqual(
    [1, 2, 3].map((level) => filterEntries("motion", all, query({ sub: 1, levels: [String(level)] })).length),
    [11, 234, 18],
  );
  assert.equal(fashionQuery("motion", params("sub=9")).sub, 1, "不认识的子类退回「坐下」");
});

test("武器皮肤：41 个武器类型按游戏下拉顺序；类型和品质叠加筛选", () => {
  assert.equal(orderedGroups(rows.weaponSkinGroups).length, 41);
  assert.deepEqual(
    orderedGroups(rows.weaponSkinGroups).slice(0, 3).map((g) => g.name),
    ["双手剑", "枪", "双刀"],
  );
  assert.deepEqual(
    orderedGroups(rows.weaponSkinGroups).map((g) => g.listOrder),
    rows.weaponSkinGroups.map((g) => g.listOrder).sort((a, b) => a - b),
  );
  const all = entries("weaponSkin");
  const shortSwords = filterEntries("weaponSkin", all, query({ group: "102" }));
  assert.ok(shortSwords.length > 0 && shortSwords.every((e) => e.groupId === 102));
  const shining = filterEntries("weaponSkin", all, query({ group: "102", levels: ["3"] }));
  assert.ok(shining.length > 0 && shining.length < shortSwords.length);
  assert.ok(shining.every((e) => e.level === 3));
  const mario = entry("weaponSkin", 102040);
  assert.equal(mario.fashionScore, 51);
  assert.equal(mario.renewal, 500);
  assert.equal(cardCaption(mario, groups), "短剑 · 特殊");
  assert.deepEqual(
    mario.acquire.map((a) => [a.method, a.item?.id, a.count]),
    [
      ["激活道具", 688907655, 1],
      ["活动道具", 80297701, null],
    ],
  );
  assert.deepEqual(mario.sourceItems, [688907655, 80297701]);
  assert.deepEqual(levelOptions("weaponSkin", all, 0).map((l) => l.label), ["普通", "副本", "特殊", "闪耀"]);
});

test("名字搜索：NFKC 与大小写归一，字面包含；名片没有名字搜索", () => {
  const all = entries("damage");
  assert.deepEqual(
    filterEntries("damage", all, query({ q: "  黑月公主 " })).map((e) => e.id),
    [100090],
  );
  assert.equal(filterEntries("damage", all, query({ q: "不存在的名字" })).length, 0);
  assert.equal(fashionQuery("card", params("q=abc")).q, "", "名片的网址里带 q 也不筛");
  assert.equal(fashionQuery("damage", params("q=abc")).q, "abc");
});

test("个人名片：四个子类、品质基本／闪耀；名片背景 1 号时尚值 50，占比 2/726＝0.28%", () => {
  const all = entries("card");
  assert.deepEqual(CATEGORIES.card.subs!.map((s) => s.label), ["名片背景", "名片装饰", "动态名片", "聊天泡泡"]);
  const counts = [1, 2, 3, 4].map((sub) => filterEntries("card", all, query({ sub })).length);
  assert.equal(counts.reduce((a, b) => a + b, 0), all.length);
  const first = entry("card", 1);
  assert.equal(first.fashionScore, 50);
  assert.equal(first.renewal, null, "名片的焕新值按券计，不在款上");
  assert.equal(shareText(first), "0.28%");
  assert.equal(cardCaption(first, groups), "闪耀 · 0.28%");
  assert.deepEqual(
    first.acquire.map((a) => [a.method, a.count, a.share ? "概率" : ""]),
    [
      ["永久激活", 1, ""],
      ["永久激活", 1, ""],
      ["暂时激活", 10, "概率"],
      ["暂时激活", 10, "概率"],
      ["暂时激活", 10, "概率"],
    ],
  );
  assert.deepEqual(first.sourceItems, [], "名片按券计，不查兑换和副本");
  // 基本款没有抽取权重，卡片只写品质。
  const basic = all.find((e) => e.sub === 1 && e.level === 1)!;
  assert.equal(cardCaption(basic, groups), "基本");
  assert.equal(shareText(basic), undefined);
  assert.deepEqual(
    levelOptions("card", all, 1).map((l) => l.label),
    ["基本", "闪耀"],
  );
});

test("默认顺序：品质 → 游戏列表顺序（没有的排后）→ 编号", () => {
  const sorted = filterEntries("mount", entries("mount"), query());
  const keys = sorted.map((e) => [e.level, e.id]);
  assert.deepEqual(keys, [...keys].sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!));
  const withOrder: Entry[] = structuredClone(sorted.slice(0, 3));
  withOrder[0]!.listOrder = 9;
  withOrder[1]!.listOrder = 1;
  const reordered = filterEntries("mount", withOrder, query());
  assert.deepEqual(reordered.map((e) => e.id).slice(0, 2), [withOrder[1]!.id, withOrder[0]!.id]);
});

test("网址参数：品质、武器类型只收本类认识的值", () => {
  assert.deepEqual(fashionQuery("mount", params("lv=1,3,9,x")).levels, ["1", "3"]);
  assert.deepEqual(fashionQuery("damage", params("lv=1")).levels, []);
  assert.equal(fashionQuery("weaponSkin", params("wt=102")).group, "102");
  assert.equal(fashionQuery("weaponSkin", params("wt=abc")).group, "");
  assert.equal(fashionQuery("mount", params("wt=102")).group, "");
  assert.equal(fashionQuery("card", params("sub=3")).sub, 3);
  assert.equal(fashionQuery("card", params("sub=7")).sub, 1);
  assert.equal(fashionQuery("damage", params("sub=3")).sub, 0);
});

// —— 兑换和副本 ——
const index = buildExchangeIndex({
  groups: rows.npcExchangeGroups,
  lists: rows.npcExchangeLists,
  npcs: rows.npcs,
});
const goodsFor = (itemId: number) => {
  const source = rows.itemSources.find((row) => row.id === itemId);
  const ids = new Set(
    (source?.entries ?? []).filter((e) => e.source === "npcExchangeGoods").map((e) => e.sourceId),
  );
  return rows.npcExchangeGoods.filter((good) => ids.has(good.id));
};

test("兑换写全：黑月公主 → 小豪｜艾丽娅斯城市｜(4500, 1391)｜道具×150", () => {
  const found = exchangeRows(index, goodsFor(190148092));
  assert.equal(found.length, 1);
  const [row] = found;
  assert.equal(row!.npc.name, "小豪");
  assert.equal(row!.map, "艾丽娅斯城市");
  assert.deepEqual(row!.coordinate, { x: 4500, y: 1391 });
  assert.deepEqual(row!.costs.map((c) => [c.item.id, c.count]), [[302597397, 150]]);
  assert.deepEqual(row!.ely, []);
});

test("兑换的缺值保留缺值：大图坐标算不出写 null，没有地图名写 null，没有摆放仍留一行", () => {
  const all = rows.itemSources.flatMap((source) => goodsFor(source.id));
  const found = exchangeRows(index, all);
  assert.ok(found.some((row) => row.coordinate === null), "夹具里有大图坐标算不出的摆放");
  assert.ok(found.some((row) => row.map === null), "夹具里有地图名对不上的摆放");
  const placeless = rows.npcs.filter((npc) => npc.locations.length === 0).map((npc) => npc.id);
  assert.ok(placeless.length > 0);
  assert.ok(found.some((row) => placeless.includes(row.npc.id) && row.map === null && row.coordinate === null));
  assert.equal(new Set(found.map((row) => row.key)).size, found.length);
});

test("兑换消耗＝商品材料加兑换组材料，Ely 分开写不相加", () => {
  const all = rows.itemSources.flatMap((source) => goodsFor(source.id));
  const found = exchangeRows(index, all);
  const grouped = rows.npcExchangeGroups.filter((group) => group.materials.length > 0);
  assert.ok(grouped.length > 0);
  assert.ok(found.some((row) => row.costs.some((cost) => cost.key.startsWith("m"))), "兑换组自己的材料也算消耗");
  assert.ok(found.some((row) => row.ely.length > 0));
  for (const row of found) for (const value of row.ely) assert.match(value, /^[1-9]\d*$/);
});

test("副本：同一副本各难度只写一行；翻牌对得上才有方式，其余是 null", () => {
  const lefika = rows.dungeonPassRewards.find((row) => row.id === 190148704)!;
  assert.deepEqual(dungeonRows([lefika]), [
    { dungeonId: 424, method: null },
    { dungeonId: 425, method: null },
  ]);
  const flip = rows.dungeonPassRewards.filter((row) => row.sources.some((s) => s.method === "flipCard"));
  assert.ok(flip.length > 0);
  for (const reward of flip) {
    const dungeons = dungeonRows([reward]);
    assert.equal(new Set(dungeons.map((d) => d.dungeonId)).size, dungeons.length);
    assert.ok(dungeons.some((d) => d.method === "flipCard"));
  }
  assert.ok(rows.dungeons.some((d) => d.id === 424 && d.name?.startsWith("摩克沙")));
});
