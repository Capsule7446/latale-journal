import test from "node:test";
import assert from "node:assert/strict";
import { buildSupporters } from "../src/bond/bond-model.ts";
import {
  buffEffects,
  clampPage,
  durationText,
  effectParameterText,
  filterGifts,
  giftSize,
  giftsOf,
  mergeEntries,
  pageCount,
  pageWindow,
  percentText,
  pickLevel,
  pickTab,
  quantityText,
  shownGroups,
  shownItemIds,
  sortGifts,
} from "../src/bond/detail-model.ts";
import { bond } from "./fixtures/reading-rules-v1/bond.ts";

const { diplomacyAreas, diplomacySupports, diplomacyRewards, diplomacyRewardGroups, diplomacyGifts, publicItems } =
  bond.collections;
const supporters = buildSupporters(diplomacyAreas, diplomacySupports);
const rewardById = new Map(diplomacyRewards.map((row) => [row.id, row]));
const groupById = new Map(diplomacyRewardGroups.map((row) => [row.id, row]));
const itemNames = new Map(publicItems.map((row) => [row.id, row.name]));
const person = (name: string) => supporters.find((supporter) => supporter.name === name)!;
const rewardOf = (name: string, level: number) =>
  rewardById.get(person(name).levels[level - 1]!.rewardId!);

test("等级：缺省或不存在取最高级；只有 1 级的人取 1 级", () => {
  const levels = person("拉达特").levels;
  assert.equal(pickLevel(null, levels).level, 5);
  assert.equal(pickLevel("2", levels).level, 2);
  for (const bad of ["0", "6", "abc", "2.5", "-1", ""]) assert.equal(pickLevel(bad, levels).level, 5, bad);
  assert.equal(pickLevel("3", person("爱丽丝的幻影").levels).level, 1);
});

test("标签页：没有礼物的人只有能力页", () => {
  assert.equal(pickTab("gifts", true), "gifts");
  assert.equal(pickTab("gifts", false), "ability");
  assert.equal(pickTab(null, true), "ability");
  assert.equal(pickTab("x", true), "ability");
});

test("数字写法：百分比最多两位、范围全角～、持续时间读 0.1 秒", () => {
  assert.equal(percentText(12, 112), "10.71%");
  assert.equal(percentText(100, 100), "100%");
  assert.equal(percentText(1, 112), "0.89%");
  assert.equal(percentText(1, 0), "—");
  assert.equal(quantityText(2, 2), "2");
  assert.equal(quantityText(3, 5), "3～5");
  assert.equal(quantityText(1000, 1000), "1,000");
  assert.equal(durationText(36000), "60 分钟");
  assert.equal(durationText(36000 + 900), "61 分钟 30 秒");
  assert.equal(durationText(5), "0.5 秒");
  assert.equal(durationText(0), "—");
  assert.equal(durationText(null), "—");
  assert.equal(durationText(72000), "120 分钟");
});

test("效果参数：核验前一律写「—」，核验后写原值", () => {
  const effect = buffEffects(rewardOf("玛丽", 1))[0]!;
  assert.equal(effect.evidence, "unverified");
  assert.equal(effectParameterText(effect), "—");
  assert.equal(effectParameterText({ ...effect, evidence: "verified", parameterRaw: 1234 }), "1,234");
});

test("拉达特 Lv.5：两个奖励组，组 1 共 12 行，灵宠口粮 10.71%；组 2 只有拉达特的秘宝 100%", () => {
  const groups = shownGroups(rewardOf("拉达特", 5), groupById);
  assert.deepEqual(groups.map((group) => group.kind), ["items", "items"]);
  const [first, second] = groups;
  assert.ok(first?.kind === "items" && second?.kind === "items");
  assert.equal(first.lines.length, 12);
  const food = first.lines.find((line) => itemNames.get(line.item.id!) === "灵宠口粮")!;
  assert.equal(percentText(food.weight, first.totalWeight), "10.71%");
  // 权重升序：最稀有的在最前。
  assert.deepEqual(
    first.lines.map((line) => line.weight),
    [...first.lines.map((line) => line.weight)].sort((a, b) => a - b),
  );
  assert.equal(second.lines.length, 1);
  assert.equal(itemNames.get(second.lines[0]!.item.id!), "拉达特的秘宝");
  assert.equal(percentText(second.lines[0]!.weight, second.totalWeight), "100%");
});

test("拉达特 Lv.4 只有 1 个奖励组；森生 Lv.1 是 羁绊之石 × 2", () => {
  assert.equal(shownGroups(rewardOf("拉达特", 4), groupById).length, 1);
  const [group] = shownGroups(rewardOf("森生", 1), groupById);
  assert.ok(group?.kind === "items");
  assert.equal(group.lines.length, 1);
  assert.equal(itemNames.get(group.lines[0]!.item.id!), "羁绊之石");
  assert.equal(quantityText(group.lines[0]!.minCount, group.lines[0]!.maxCount), "2");
});

test("noItem 组（999999）整组不画；玛丽只有增益效果，没有奖励组", () => {
  for (const level of [1, 2, 3, 4, 5]) {
    assert.deepEqual(shownGroups(rewardOf("玛丽", level), groupById), []);
    const effects = buffEffects(rewardOf("玛丽", level));
    assert.equal(effects.length, 1);
    assert.equal(effects[0]!.kind, "buff");
    assert.equal(effects[0]!.durationTenthsOfSecond, 36000);
  }
});

test("奖励提示（rewardHint）不是增益：不进支援效果", () => {
  const hinted = diplomacyRewards.filter((row) => row.effects.some((effect) => effect.kind === "rewardHint"));
  assert.ok(hinted.length > 0);
  for (const row of hinted)
    assert.ok(buffEffects(row).every((effect) => effect.kind === "buff"));
});

test("未知奖励组和不在包里的奖励组写成 unknown；没有奖励行也不报错", () => {
  const reward = rewardOf("拉达特", 5)!;
  const missing = { ...reward, groups: [{ slot: 1, groupId: 1 }] };
  assert.deepEqual(shownGroups(missing, groupById), [{ kind: "unknown", groupId: 1 }]);
  const unknown = new Map([[7, { ...diplomacyRewardGroups[0]!, id: 7, meaning: "unknown" as const }]]);
  assert.deepEqual(shownGroups({ ...reward, groups: [{ slot: 1, groupId: 7 }] }, unknown), [
    { kind: "unknown", groupId: 7 },
  ]);
  assert.deepEqual(shownGroups(undefined, groupById), []);
  assert.deepEqual(buffEffects(undefined), []);
});

test("同组内道具和数量都相同的档合并，权重相加（备注 N6）；数量不同仍分行", () => {
  const item = { id: 1, state: "resolved" as const };
  const entry = (id: number, minCount: number, maxCount: number, weight: number, itemRef = item) =>
    ({ id, item: itemRef, minCount, maxCount, weight }) as (typeof diplomacyRewardGroups)[number]["entries"][number];
  const lines = mergeEntries([
    entry(1, 1, 1, 5),
    entry(2, 1, 1, 7),
    entry(3, 2, 2, 3),
    entry(4, 1, 1, 1, { id: 9, state: "resolved" }),
  ]);
  assert.deepEqual(
    lines.map((line) => [line.item.id, line.minCount, line.weight, line.entryIds]),
    [
      [9, 1, 1, [4]],
      [1, 2, 3, [3]],
      [1, 1, 12, [1, 2]],
    ],
  );
});

test("奖励里要查名称的道具编号只含已解析的", () => {
  const ids = shownItemIds(shownGroups(rewardOf("拉达特", 5), groupById));
  assert.equal(ids.length, 13);
  assert.ok(ids.every((id) => itemNames.has(id)));
});

test("森生的礼物 30 件：礼盒在前，其余按道具编号；埃及羁绊礼盒基础 1,000、额外 1,000、合计 2,000", () => {
  const gifts = sortGifts(giftsOf(person("森生").personType, diplomacyGifts), itemNames);
  assert.equal(gifts.length, 30);
  assert.deepEqual(
    [gifts[0]!.name, gifts[0]!.base, gifts[0]!.extra, gifts[0]!.total],
    ["埃及羁绊礼盒", 1000, 1000, 2000],
  );
  const rest = gifts.slice(1).map((gift) => gift.id);
  assert.deepEqual(rest, [...rest].sort((a, b) => a - b));
  assert.equal(giftsOf(person("欧罗拉").personType, diplomacyGifts).length, 0);
  assert.equal(giftsOf(person("西门宏").personType, diplomacyGifts).length, 1145);
});

test("礼物搜索按名称、全半角和大小写不敏感；空词不筛", () => {
  const gifts = sortGifts(giftsOf(person("森生").personType, diplomacyGifts), itemNames);
  assert.equal(filterGifts(gifts, "").length, 30);
  assert.equal(filterGifts(gifts, "  ").length, 30);
  assert.deepEqual(filterGifts(gifts, "埃及").map((gift) => gift.name), ["埃及羁绊礼盒"]);
  assert.equal(filterGifts(gifts, "不存在ZZZ").length, 0);
});

test("分页：每页 5/10/20，缺省 5；页码夹到范围内；30 件 5 条一页是 6 页", () => {
  assert.equal(giftSize(null), 5);
  assert.equal(giftSize("20"), 20);
  assert.equal(giftSize("7"), 5);
  assert.equal(pageCount(30, 5), 6);
  assert.equal(pageCount(0, 5), 1);
  assert.equal(pageCount(1145, 5), 229);
  assert.equal(clampPage(null, 6), 1);
  assert.equal(clampPage("99", 6), 6);
  assert.equal(clampPage("0", 6), 1);
  assert.equal(clampPage("abc", 6), 1);
});

test("页码条：7 页以内全列；更多时折叠成「…」并保留首末页", () => {
  assert.deepEqual(pageWindow(1, 6), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(pageWindow(1, 229), [1, 2, 3, 4, "…", 229]);
  assert.deepEqual(pageWindow(100, 229), [1, "…", 99, 100, 101, "…", 229]);
  assert.deepEqual(pageWindow(229, 229), [1, "…", 226, 227, 228, 229]);
  assert.deepEqual(pageWindow(5, 8), [1, "…", 4, 5, 6, "…", 8]);
});
