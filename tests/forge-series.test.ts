import test from "node:test";
import assert from "node:assert/strict";
import { formEntries, seriesIds, splitFormName } from "../src/item-show/forge-series.ts";

const names = (list: string[], start = 1) => new Map(list.map((name, index) => [start + index, name]));
const LADDER = ["雨伞", "雨伞 ☆", "雨伞 ★", "雨伞 ★☆", "雨伞 ★★", "雨伞 ★★☆", "雨伞 ★★★"];

test("名称末尾的 ☆／★ 拆成形态后缀", () => {
  assert.deepEqual(splitFormName("[觉醒]黯灭·雨伞"), { base: "[觉醒]黯灭·雨伞", stars: "" });
  assert.deepEqual(splitFormName("[觉醒]黯灭·雨伞 ★☆"), { base: "[觉醒]黯灭·雨伞", stars: "★☆" });
  assert.deepEqual(splitFormName("邪语·守护者之盔☆"), { base: "邪语·守护者之盔", stars: "☆" });
});

test("7 件系列：初始、☆、★、★☆、★★、★★☆、★★★", () => {
  const ids = [1, 2, 3, 4, 5, 6, 7];
  assert.deepEqual(
    formEntries(ids, names(LADDER))?.map((entry) => entry.label),
    ["初始", "☆", "★", "★☆", "★★", "★★☆", "★★★"],
  );
});

test("系列长度不固定：5 件、4 件都按名称后缀写，不靠位置", () => {
  assert.deepEqual(formEntries([1, 2, 3, 4, 5], names(LADDER.slice(0, 5)))?.map((e) => e.label), [
    "初始", "☆", "★", "★☆", "★★",
  ]);
  assert.deepEqual(formEntries([1, 2, 3, 4], names(LADDER.slice(0, 4)))?.map((e) => e.label), [
    "初始", "☆", "★", "★☆",
  ]);
});

test("不是形态的系列不出胶囊：强化等级、只有一件、同名、缺名称、起点带星", () => {
  assert.equal(formEntries([1, 2, 3], names(["徽章", "徽章+1", "徽章+2"])), null);
  assert.equal(formEntries([1], names(["雨伞"])), null);
  assert.equal(formEntries([1, 2], names(["手套", "手套"])), null);
  assert.equal(formEntries([1, 2, 3], names(["雨伞", "雨伞 ☆"])), null);
  assert.equal(formEntries([1, 2], names(["雨伞 ☆", "雨伞 ★"])), null);
  assert.equal(formEntries([1, 2], names(["雨伞", "长伞 ☆"])), null);
  assert.equal(formEntries([1, 2, 3], names(["雨伞", "雨伞 ☆", "雨伞 ☆"])), null);
});

test("系列 ID：往前接到升阶就截断，往后沿成品走，分叉则不成立", () => {
  // 本件 = 3：前面 1→2→3，后面 3→4→5
  assert.deepEqual(
    seriesIds(3, [{ main: 1, strengthenOnly: true }, { main: 2, strengthenOnly: true }], [[4], [5], []]),
    [1, 2, 3, 4, 5],
  );
  assert.deepEqual(
    seriesIds(3, [{ main: 1, strengthenOnly: false }, { main: 2, strengthenOnly: true }], [[4]]),
    [2, 3, 4],
  );
  assert.equal(seriesIds(1, [], [[2, 3]]), null);
  assert.deepEqual(seriesIds(1, [], [[2], [1]]), [1, 2]); // 回到已出现的道具：停
  assert.deepEqual(seriesIds(1, [], []), [1]);
});
