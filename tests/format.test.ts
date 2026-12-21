import test from "node:test";
import assert from "node:assert/strict";
import { formatCount } from "../src/format.ts";

test("formatCount writes Chinese thousands separators", () => {
  assert.equal(formatCount(0), "0");
  assert.equal(formatCount(999), "999");
  assert.equal(formatCount(1000), "1,000");
  assert.equal(formatCount(1234567), "1,234,567");
});

test("formatCount 对十进制字符串逐位加逗号，不转成数字", () => {
  assert.equal(formatCount("100000"), "100,000");
  assert.equal(formatCount("9007199254740993"), "9,007,199,254,740,993");
  assert.equal(formatCount("12"), "12");
});
