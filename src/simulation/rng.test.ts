import test from "node:test";
import assert from "node:assert/strict";
import { createRng, randomSeed } from "./rng.ts";

const take = (seed: number | string, n: number) => {
  const rng = createRng(seed);
  return Array.from({ length: n }, () => rng());
};

test("same seed gives the same sequence, different seed does not", () => {
  assert.deepEqual(take(1224101, 1000), take(1224101, 1000));
  assert.notDeepEqual(take(1224101, 20), take(1224102, 20));
});

test("numeric and string seeds with the same text are equivalent", () => {
  assert.deepEqual(take(7, 10), take("7", 10));
});

test("values stay in [0, 1) and are roughly uniform", () => {
  const values = take("uniform", 100_000);
  assert.ok(values.every((v) => v >= 0 && v < 1));
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  assert.ok(Math.abs(mean - 0.5) < 0.01, `mean ${mean}`);
  const below = values.filter((v) => v < 0.35).length / values.length;
  assert.ok(Math.abs(below - 0.35) < 0.01, `P(<0.35) ${below}`);
});

test("randomSeed returns a 32-bit unsigned integer", () => {
  const seed = randomSeed();
  assert.ok(Number.isInteger(seed) && seed >= 0 && seed < 2 ** 32);
});
