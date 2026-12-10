import test from "node:test";
import assert from "node:assert/strict";
import {
  allRewardItemIds,
  buildSupporters,
  filterSupporters,
  normalize,
  parseRegions,
  regionChips,
  regionsParam,
  rewardItemIdsBySupporter,
  supporterCountText,
} from "../src/bond/bond-model.ts";
import { bond } from "./fixtures/reading-rules-v1/bond.ts";

const { diplomacyAreas, diplomacySupports, diplomacyRewards, diplomacyRewardGroups, publicItems } =
  bond.collections;
const supporters = buildSupporters(diplomacyAreas, diplomacySupports);
const rewardItems = rewardItemIdsBySupporter(supporters, diplomacyRewards, diplomacyRewardGroups);
const itemNames = new Map(publicItems.map((row) => [row.id, row.name]));
const names = (list: typeof supporters) => list.map((supporter) => supporter.name);
const run = (patch: Partial<Parameters<typeof filterSupporters>[1]>) =>
  filterSupporters(supporters, { regions: [], q: "", rewardItems, itemNames, ...patch });

test("共 56 位，每人有 1～5 个等级行，共 252 行", () => {
  assert.equal(supporters.length, 56);
  assert.equal(supporterCountText(supporters.length), "共 56 位");
  assert.equal(supporters.reduce((sum, supporter) => sum + supporter.levels.length, 0), 252);
  for (const supporter of supporters)
    assert.deepEqual(
      supporter.levels.map((row) => row.level),
      supporter.levels.map((_, index) => index + 1),
      supporter.name,
    );
});

test("先按地区编号和槽位，最后是没有地区的 7 位（按人物类型升序，不带地区）", () => {
  assert.deepEqual(
    supporters.slice(0, 5).map((supporter) => [supporter.personType, supporter.area?.name]),
    [[1, "贝罗斯"], [2, "贝罗斯"], [3, "贝罗斯"], [4, "贝罗斯"], [6, "艾利娅斯"]],
  );
  const tail = supporters.slice(-7);
  assert.deepEqual(tail.map((supporter) => supporter.personType), [5, 10, 15, 20, 25, 30, 35]);
  assert.ok(tail.every((supporter) => supporter.area === null));
  assert.ok(supporters.slice(0, 49).every((supporter) => supporter.area !== null));
});

test("地区芯片 12 个，顺序同 diplomacyAreas", () => {
  const chips = regionChips(diplomacyAreas);
  assert.equal(chips.length, 12);
  assert.deepEqual(chips.slice(0, 3).map((chip) => chip.name), ["贝罗斯", "艾利娅斯", "上京"]);
  assert.equal(chips.at(-1)?.name, "尘世城");
});

test("选艾尔法只剩 4 位，其中有玛丽；选了地区后没有地区的人不显示", () => {
  const alfa = diplomacyAreas.find((area) => area.name === "艾尔法")!;
  const list = run({ regions: [alfa.id] });
  assert.equal(list.length, 4);
  assert.ok(names(list).includes("玛丽"));
  assert.equal(run({ regions: diplomacyAreas.map((area) => area.id) }).length, 49);
});

test("多选地区取并集，顺序不变", () => {
  const list = run({ regions: [6, 1] });
  assert.deepEqual(names(list).slice(0, 4), ["阿修斯", "巴尔特", "菲薄", "莫恩和左翼"]);
  assert.equal(list.length, 8);
});

test("搜人物名；全半角和大小写不敏感", () => {
  assert.deepEqual(names(run({ q: "拉达特" })), ["拉达特"]);
  assert.deepEqual(names(run({ q: " ben " })), ["BEN"]);
  assert.deepEqual(names(run({ q: "ＢＥＮ" })), ["BEN"]);
});

test("搜支援奖励的道具名：拉达特的秘宝 → 拉达特", () => {
  assert.deepEqual(names(run({ q: "拉达特的秘宝" })), ["拉达特"]);
  assert.ok(names(run({ q: "羁绊之石" })).includes("森生"));
});

test("道具名还没读到时只按人物名搜，不把没读到当成没有奖励", () => {
  assert.deepEqual(names(run({ q: "拉达特的秘宝", itemNames: undefined })), []);
  assert.deepEqual(names(run({ q: "拉达特", itemNames: undefined })), ["拉达特"]);
});

test("搜索与地区同时生效", () => {
  assert.deepEqual(names(run({ q: "拉达特", regions: [1] })), []);
  assert.deepEqual(names(run({ q: "拉达特", regions: [6] })), ["拉达特"]);
});

test("奖励道具编号合集：每人去重，合集排序", () => {
  const ladat = rewardItems.get(27)!;
  assert.ok(ladat.has(202301003));
  assert.ok(ladat.has(611113733));
  const all = allRewardItemIds(rewardItems);
  assert.deepEqual(all, [...all].sort((a, b) => a - b));
  assert.equal(new Set(all).size, all.length);
});

test("地区参数：只认已有地区，去重排序；写回时空则去掉", () => {
  const known = diplomacyAreas.map((area) => area.id);
  assert.deepEqual(parseRegions("5,1,5,99,x,0", known), [1, 5]);
  assert.deepEqual(parseRegions(null, known), []);
  assert.equal(regionsParam([5, 1]), "1,5");
  assert.equal(regionsParam([]), null);
});

test("normalize 去首尾空白", () => {
  assert.equal(normalize("  Ａb "), "ab");
});
