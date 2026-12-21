import test from "node:test";
import assert from "node:assert/strict";
import { itemNames } from "../src/item-names.ts";

test("itemNames builds one map per items array", () => {
  const items = [
    { id: "1", name: "甲" },
    { id: "2", name: "乙" },
  ];
  const names = itemNames(items);
  assert.equal(itemNames(items), names);
  assert.equal(names.get("2"), "乙");
  assert.equal(names.get("3"), undefined);
  assert.notEqual(itemNames([...items]), names);
});
