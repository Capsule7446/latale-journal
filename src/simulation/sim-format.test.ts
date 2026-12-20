import assert from "node:assert/strict";
import test from "node:test";
import { tableNumber, tickText } from "./sim-format.ts";

test("表格数字：Ely 大数按原型写「亿」「万」，带千分位", () => {
  // 原型 Z9CeQ7／c1IYiH／P65FsS 的写法
  assert.equal(tableNumber(395_000_000), "3.95 亿");
  assert.equal(tableNumber(645_000_000), "6.45 亿");
  assert.equal(tableNumber(2_460_000_000), "24.6 亿");
  assert.equal(tableNumber(73_750_000), "7,375 万");
  assert.equal(tableNumber(40_000_000), "4,000 万");
  assert.equal(tableNumber(5_000_000), "500 万");
  assert.equal(tableNumber(475_000), "47.5 万");
  assert.equal(tableNumber(1_170_000_000_000), "11,700 亿");
  assert.equal(tableNumber(1_170_000_000), "11.7 亿");
});

test("表格数字：小数与没有数", () => {
  assert.equal(tableNumber(62.9), "62.9");
  assert.equal(tableNumber(1.08), "1.08");
  assert.equal(tableNumber(2_500), "2,500");
  assert.equal(tableNumber(0), "0");
  assert.equal(tableNumber(Number.NaN), "—");
});

test("轴刻度：亿、万与千分位", () => {
  assert.equal(tickText(200_000_000), "2 亿");
  assert.equal(tickText(40_000), "4 万");
  assert.equal(tickText(1_500), "1,500");
});
