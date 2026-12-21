import test from "node:test";
import assert from "node:assert/strict";
import { isPlainClick } from "../src/navigation.ts";

const click = (patch: Partial<Parameters<typeof isPlainClick>[0]> = {}) => ({
  button: 0,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...patch,
});

test("only an unmodified left click is a plain click", () => {
  assert.equal(isPlainClick(click()), true);
  assert.equal(isPlainClick(click({ button: 1 })), false);
  for (const key of ["ctrlKey", "metaKey", "shiftKey", "altKey"] as const)
    assert.equal(isPlainClick(click({ [key]: true })), false, key);
});
