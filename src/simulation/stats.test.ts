import test from "node:test";
import assert from "node:assert/strict";
import { compileModel, createSeries, runRounds, type SimConfig } from "./engine.ts";
import { createRng } from "./rng.ts";
import { histogram, percentileSorted, summarize, summarizeSeries } from "./stats.ts";

test("summarize: min, median, p90, max, mean", () => {
  const s = summarize([5, 1, 3, 2, 4, 10, 9, 8, 7, 6]);
  assert.deepEqual(s, { min: 1, median: 5.5, p90: 9, max: 10, mean: 5.5 });
  assert.equal(summarize([3, 1, 2]).median, 2);
  assert.deepEqual(summarize([7]), { min: 7, median: 7, p90: 7, max: 7, mean: 7 });
});

test("summarize does not reorder the caller's data and sorts numerically", () => {
  const data = [10, 9, 100, 1];
  const s = summarize(data);
  assert.deepEqual(data, [10, 9, 100, 1]);
  assert.equal(s.max, 100);
  assert.equal(s.median, 9.5);
});

test("p90 uses nearest rank", () => {
  const sorted = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(percentileSorted(sorted, 0.9), 90);
  assert.equal(percentileSorted([1, 2, 3], 0.9), 3);
  assert.throws(() => summarize([]), RangeError);
});

test("histogram: equal-width buckets, max in the last bucket, counts add up", () => {
  const buckets = histogram([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5);
  assert.equal(buckets.length, 5);
  assert.equal(buckets[0]!.from, 0);
  assert.equal(buckets[4]!.to, 10);
  assert.deepEqual(
    buckets.map((b) => b.count),
    [2, 2, 2, 2, 3],
  );
  assert.deepEqual(histogram([4, 4, 4]), [{ from: 4, to: 4, count: 3 }]);
});

const config: SimConfig = {
  stages: [
    { chance: 0.5, materials: { a: 2, b: 1 }, ely: 100, onFail: { kind: "stay" } },
    { chance: 0.4, materials: { a: 1 }, ely: 200, onFail: { kind: "destroy" } },
  ],
  limit: 1000,
};

function runSeries(rounds: number) {
  const model = compileModel(config);
  const series = createSeries(model, rounds);
  runRounds(model, createRng("stats"), series, rounds);
  return { model, series };
}

test("summarizeSeries: counts, materials, Ely, bucket totals", () => {
  const { model, series } = runSeries(1000);
  const stats = summarizeSeries(model, series);
  assert.equal(stats.rounds, 1000);
  assert.equal(stats.status.completed + stats.status.destroyed + stats.status.limit, 1000);
  assert.ok(stats.status.destroyed > 0 && stats.status.completed > 0);
  assert.equal(stats.hitLimit, false);
  assert.equal(stats.value, null);
  assert.equal(stats.costBasis, "ely");
  assert.equal(stats.costBuckets.reduce((n, b) => n + b.count, 0), 1000);
  assert.deepEqual(Object.keys(stats.materials), ["a", "b"]);
  assert.ok(stats.ely.min <= stats.ely.median && stats.ely.median <= stats.ely.p90 && stats.ely.p90 <= stats.ely.max);
});

test("summarizeSeries: priced value uses value buckets; unpriced materials are flagged, not zero", () => {
  const { model, series } = runSeries(500);

  const full = summarizeSeries(model, series, { prices: { a: 10, b: 5 } });
  assert.equal(full.valueComplete, true);
  assert.deepEqual(full.unpriced, []);
  assert.equal(full.costBasis, "value");
  // 第 i 轮折算值 = ely + 10a + 5b，最小值不小于最小 Ely。
  assert.ok(full.value!.min >= full.ely.min);

  const partial = summarizeSeries(model, series, { prices: { a: 10 } });
  assert.equal(partial.valueComplete, false);
  assert.deepEqual(partial.unpriced, ["b"]);
  assert.equal(partial.costBasis, "ely");
  assert.ok(partial.value !== null);
});

test("hitLimit is reported when any round reaches the limit", () => {
  const model = compileModel({
    stages: [{ chance: 0, onFail: { kind: "stay" } }],
    limit: 50,
  });
  const series = createSeries(model, 10);
  runRounds(model, createRng(1), series, 10);
  const stats = summarizeSeries(model, series);
  assert.equal(stats.hitLimit, true);
  assert.equal(stats.status.limit, 10);
  assert.equal(stats.attempts.max, 50);
});
