import test from "node:test";
import assert from "node:assert/strict";
import {
  UNPRICED_NOTE,
  distributionOfAttempts,
  distributionOfStats,
  positionOf,
} from "../src/simulation/distribution.ts";
import { compileModel, createSeries, runRounds } from "../src/simulation/engine.ts";
import { createRng } from "../src/simulation/rng.ts";
import { summarizeSeries } from "../src/simulation/stats.ts";

function statsFor(prices: Record<string, number> | undefined) {
  const model = compileModel({
    stages: [
      { chance: 0.5, ely: 10, materials: { "1": 1, "2": 1 }, onFail: { kind: "stay" } },
      { chance: 0.4, ely: 10, materials: { "1": 2 }, onFail: { kind: "stay" } },
    ],
    limit: 100_000,
  });
  const series = createSeries(model, 400);
  runRounds(model, createRng("dist"), series, 400);
  return summarizeSeries(model, series, { prices });
}

test("分布：材料都有单价时横轴是折算总值，没有「未含」说明", () => {
  const result = distributionOfStats(statsFor({ "1": 5, "2": 7 }));
  assert.ok(result.ok);
  assert.equal(result.data.basis, "value");
  assert.deepEqual(result.data.notes, []);
  const { min, median, p90, max } = result.data.summary;
  assert.ok(min <= median && median <= p90 && p90 <= max);
  assert.equal(result.data.buckets.reduce((sum, bucket) => sum + bucket.count, 0), 400);
});

test("分布：有材料没定价就按 Ely，并注明「未含未定价材料」", () => {
  const result = distributionOfStats(statsFor({ "1": 5 }));
  assert.ok(result.ok);
  assert.equal(result.data.basis, "ely");
  assert.deepEqual(result.data.notes, [UNPRICED_NOTE]);
  assert.match(UNPRICED_NOTE, /未含未定价材料/);
});

test("分布：没有 Ely 资料（普通强化）：材料齐全只含材料；没定价则不画全零的花费图，改画尝试次数", () => {
  const priced = distributionOfStats(statsFor({ "1": 5, "2": 7 }), false);
  assert.ok(priced.ok);
  assert.match(priced.data.notes.join(""), /只含材料/);
  const stats = statsFor({ "1": 5 });
  const unpriced = distributionOfStats(stats, false);
  assert.ok(unpriced.ok);
  assert.equal(unpriced.data.basis, "attempts");
  assert.equal(unpriced.data.summary.min, stats.attempts.min);
  assert.equal(unpriced.data.summary.max, stats.attempts.max);
  assert.equal(unpriced.data.buckets.reduce((sum, bucket) => sum + bucket.count, 0), 400);
  assert.match(unpriced.data.notes.join(""), /没填单价/);
  assert.match(unpriced.data.notes.join(""), /每轮尝试次数/);
});

test("分布（觉醒）：次数乘每次花费；材料有未定价就退回 Ely", () => {
  const attempts = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const priced = distributionOfAttempts(attempts, { ely: 100, materials: [{ key: "5", count: 2 }] }, { "5": 50 });
  assert.ok(priced.ok);
  assert.equal(priced.data.basis, "value");
  assert.deepEqual(
    [priced.data.summary.min, priced.data.summary.max, priced.data.summary.median],
    [200, 2000, 1100],
  );
  const fallback = distributionOfAttempts(attempts, { ely: 100, materials: [{ key: "5", count: 2 }] }, {});
  assert.ok(fallback.ok);
  assert.equal(fallback.data.basis, "ely");
  assert.deepEqual(fallback.data.notes, [UNPRICED_NOTE]);
  assert.equal(fallback.data.summary.max, 1000);
  // 非公开材料（没有键）永远定不了价
  const hidden = distributionOfAttempts(attempts, { ely: 100, materials: [{ key: null, count: 1 }] }, { "5": 1 });
  assert.ok(hidden.ok && hidden.data.basis === "ely");
  // 没有 Ely 又有未定价材料：没有可比的花费，横轴改用洗练次数
  const none = distributionOfAttempts(attempts, { ely: 0, materials: [{ key: "5", count: 1 }] }, {});
  assert.ok(none.ok);
  assert.equal(none.data.basis, "attempts");
  assert.deepEqual([none.data.summary.min, none.data.summary.max, none.data.summary.median], [1, 10, 5.5]);
});

test("分布：全部轮次花费相同时只有一桶，标记都放在中间", () => {
  const same = distributionOfAttempts([3, 3, 3], { ely: 10, materials: [] }, {});
  assert.ok(same.ok);
  assert.equal(same.data.buckets.length, 1);
  assert.equal(positionOf(30, 30, 30), 0.5);
  assert.equal(positionOf(5, 0, 10), 0.5);
  assert.equal(positionOf(-1, 0, 10), 0);
  assert.equal(positionOf(99, 0, 10), 1);
});
