import test from "node:test";
import assert from "node:assert/strict";
import { formatCount } from "../src/format.ts";

test("formatCount writes Chinese thousands separators", () => {
  assert.equal(formatCount(0), "0");
  assert.equal(formatCount(999), "999");
  assert.equal(formatCount(1000), "1,000");
  assert.equal(formatCount(1234567), "1,234,567");
});
