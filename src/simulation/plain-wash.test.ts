import test from "node:test";
import assert from "node:assert/strict";
import {
  PLAIN_WASH_ATTEMPT_LIMIT,
  listLevels,
  listValueRange,
  samplePlainWash,
  singleWashChance,
  targetChance,
  totalWeight,
  type WashList,
  type WashTarget,
} from "./plain-wash.ts";
import { createRng } from "./rng.ts";

const tiers = (spec: [number, number, number, number][]) =>
  spec.map(([level, weight, min, max]) => ({ level, weight, min, max }));
/** 三档：Lv1 权重 100 范围 2～9，Lv2 权重 90 范围 10～19，Lv3 权重 80 范围 20～29。 */
const strength: WashList = { id: 1, name: "力量", tiers: tiers([[1, 100, 2, 9], [2, 90, 10, 19], [3, 80, 20, 29]]) };
const vitality: WashList = { id: 2, name: "体力", tiers: tiers([[1, 10, 1, 1]]) };
const lists = [strength, vitality, { id: 3, name: "幸运", tiers: tiers([[1, 5, 1, 4]]) }, { id: 4, name: "魔力", tiers: tiers([[1, 5, 1, 4]]) }];
const any = (list: number): WashTarget => ({ list, minLevel: null, minValue: null });

test("不设下限：被挑中后一定达标", () => {
  assert.equal(targetChance(strength, { minLevel: null, minValue: null }), 1);
  assert.equal(totalWeight(strength), 270);
});

test("最低档只算不低于该档的权重", () => {
  assert.ok(Math.abs(targetChance(strength, { minLevel: 2, minValue: null }) - 170 / 270) < 1e-12);
  assert.equal(targetChance(strength, { minLevel: 4, minValue: null }), 0);
});

test("最低数值在档内按整数个数折算，跨档累加", () => {
  // Lv1 2～9 里 ≥ 6 的有 4 个（共 8 个）；Lv2、Lv3 全部达标
  const expected = (100 / 270) * (4 / 8) + 170 / 270;
  assert.ok(Math.abs(targetChance(strength, { minLevel: null, minValue: 6 }) - expected) < 1e-12);
  // 最低档与数值同时限制
  assert.ok(Math.abs(targetChance(strength, { minLevel: 2, minValue: 15 }) - ((90 / 270) * (5 / 10) + 80 / 270)) < 1e-12);
  // 超过可抽上限
  assert.equal(targetChance(strength, { minLevel: null, minValue: 30 }), 0);
});

test("单次概率：条数／列表数 × 达标概率；多条词条要同时被挑中", () => {
  // 4 张列表挑 2 条，指定力量不设下限：2/4
  assert.ok(Math.abs(singleWashChance(lists, 2, [any(1)]) - 0.5) < 1e-12);
  // 指定力量与体力：C(2,0)/C(4,2) = 1/6
  assert.ok(Math.abs(singleWashChance(lists, 2, [any(1), any(2)]) - 1 / 6) < 1e-12);
  // 条数不够放下全部指定词条
  assert.equal(singleWashChance(lists, 1, [any(1), any(2)]), 0);
  // 全部列表都洗出来：只看达标概率
  assert.ok(Math.abs(singleWashChance(lists, 4, [{ list: 1, minLevel: 2, minValue: null }]) - 170 / 270) < 1e-12);
  // 列表不存在
  assert.equal(singleWashChance(lists, 2, [any(99)]), 0);
});

test("档与范围的读取", () => {
  assert.deepEqual(listLevels(strength), [1, 2, 3]);
  assert.deepEqual(listValueRange(strength), { min: 2, max: 29 });
  assert.equal(listValueRange({ id: 9, name: "零", tiers: tiers([[1, 0, 1, 5]]) }), null);
});

test("几何抽样：平均次数≈1/p，同种子可复现", () => {
  const p = 0.25;
  const run = samplePlainWash(p, 20_000, createRng("plain-wash"));
  const mean = run.attempts.reduce((a, b) => a + b, 0) / run.attempts.length;
  assert.ok(Math.abs(mean - 1 / p) < 0.15, `mean ${mean}`);
  assert.ok(run.attempts.every((n) => Number.isInteger(n) && n >= 1));
  assert.equal(run.limited, 0);
  assert.deepEqual(samplePlainWash(p, 50, createRng("a")).attempts, samplePlainWash(p, 50, createRng("a")).attempts);
});

test("概率 1 每轮一次；概率 0 每轮记上限并计入 limited", () => {
  assert.deepEqual(samplePlainWash(1, 3, createRng(1)).attempts, [1, 1, 1]);
  const none = samplePlainWash(0, 4, createRng(1));
  assert.deepEqual(none.attempts, Array(4).fill(PLAIN_WASH_ATTEMPT_LIMIT));
  assert.equal(none.limited, 4);
});

test("极小概率超过上限的轮数按上限计", () => {
  const run = samplePlainWash(1e-9, 10, createRng(7), 1000);
  assert.ok(run.limited > 0);
  assert.ok(run.attempts.every((n) => n <= 1000));
});
