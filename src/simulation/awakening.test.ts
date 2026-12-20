import test from "node:test";
import assert from "node:assert/strict";
import {
  AWAKENING_ATTEMPT_LIMIT,
  compileAwakening,
  drawInteger,
  rollOnce,
  simulateAwakening,
  singleAttemptProbability,
  targetAttributes,
  targetsReachable,
  targetReachable,
  type AwakeningModel,
  type PoolCandidate,
} from "./awakening.ts";
import { createRng, type Rng } from "./rng.ts";

const scripted = (values: number[]): Rng => {
  let i = 0;
  return () => {
    assert.ok(i < values.length, "随机数序列用完");
    return values[i++]!;
  };
};

const candidate = (
  id: number,
  weight: number,
  attributeId: number,
  min = 1,
  max = 10,
  type = 1,
): PoolCandidate => ({ id, weight, type, attributeId, range: { min, max } });

const compile = (candidates: PoolCandidate[], thresholds = [100, 50, 3, 0.1]): AwakeningModel => {
  const result = compileAwakening(candidates, thresholds);
  assert.ok(result.ok, "应当可模拟");
  return result.model;
};

/** 形状参照 `81805009` 池 31001：25 条，22 条权重 20，Check 2/3/4 三条权重 0（属性 26/594/455）。 */
const pool31001 = (): PoolCandidate[] => [
  ...Array.from({ length: 22 }, (_, i) => candidate(i + 1, 20, 100 + i, 1, 5)),
  candidate(23, 0, 26),
  candidate(24, 0, 594),
  candidate(25, 0, 455),
];

/** 形状参照 `70215807` 池 30010：37 条全零。 */
const pool30010 = (): PoolCandidate[] =>
  Array.from({ length: 37 }, (_, i) => candidate(i + 1, 0, 200 + i));

test("权重全零的池不能模拟（70215807 池 30010）", () => {
  assert.deepEqual(compileAwakening(pool30010(), [100, 50, 3, 0.1]), { ok: false, reason: "zeroWeights" });
});

test("空池、没有条数门槛、非法数据都不能模拟", () => {
  assert.deepEqual(compileAwakening([], [100]), { ok: false, reason: "zeroWeights" });
  assert.deepEqual(compileAwakening([candidate(1, 5, 1)], []), { ok: false, reason: "noThresholds" });
  assert.deepEqual(compileAwakening([candidate(1, -1, 1)], [100]), { ok: false, reason: "invalidData" });
  assert.deepEqual(compileAwakening([candidate(1, 5, 1)], [Number.NaN]), { ok: false, reason: "invalidData" });
  assert.deepEqual(compileAwakening([candidate(1, 5, 1, 10, 1)], [100]), { ok: false, reason: "invertedRange" });
});

test("池 31001 可模拟，零权重的 Check 2/3/4 三条不会被抽到也不在目标列表里", () => {
  const model = compile(pool31001());
  assert.equal(model.candidates.length, 22);
  const attributes = targetAttributes(model).map((t) => t.attribute);
  assert.equal(attributes.length, 22);
  for (const zero of ["1:26", "1:594", "1:455"]) assert.ok(!attributes.includes(zero));

  const rng = createRng("zero-weight");
  for (let i = 0; i < 5_000; i += 1) {
    for (const entry of rollOnce(model, rng)) {
      assert.ok(![23, 24, 25].includes(entry.candidateId), `抽到了零权重候选 ${entry.candidateId}`);
    }
  }
});

test("第 N 条成功率取门槛 / 100：第 1 条恒出，某条失败后面全失败", () => {
  const model = compile([candidate(1, 10, 1), candidate(2, 10, 2), candidate(3, 10, 3), candidate(4, 10, 4)]);
  // 第 1 条门槛 100% 不耗随机数；之后每条先掷门槛、再选候选、再取值。
  assert.equal(rollOnce(model, scripted([0, 0.9, 0.9])).length, 1); // 第 2 条门槛 0.9 ≥ 0.5 失败
  // 1 条（选、值） + 第 2 条（掷 0.49<0.5，选，值） + 第 3 条（掷 0.5 ≥ 0.03 失败）
  const two = rollOnce(model, scripted([0, 0, 0.49, 0, 0, 0.5]));
  assert.deepEqual(two.map((e) => e.position), [1, 2]);
  // 全部成功：4 条，第 4 条门槛 0.1% → 掷 0.0009 < 0.001
  const four = rollOnce(model, scripted([0, 0, 0.1, 0, 0, 0.02, 0, 0, 0.0009, 0, 0]));
  assert.deepEqual(four.map((e) => e.position), [1, 2, 3, 4]);
});

test("按权重不放回抽取，同属性不重复", () => {
  // 属性 1 有两行（Check 1、Check 2 形态），属性 2 一行。
  const model = compile(
    [candidate(1, 20, 1, 1, 5), candidate(2, 20, 1, 6, 9), candidate(3, 20, 2, 1, 5)],
    [100, 100, 100],
  );
  const rng = createRng("dedupe");
  for (let i = 0; i < 2_000; i += 1) {
    const entries = rollOnce(model, rng);
    const attributes = entries.map((e) => e.attribute);
    assert.equal(new Set(attributes).size, attributes.length, "同属性重复了");
    assert.equal(entries.length, 2, "只有两种属性，第 3 条没有候选可抽");
  }
});

test("抽取比例与权重一致（5/10/20）", () => {
  const model = compile([candidate(1, 5, 1), candidate(2, 10, 2), candidate(3, 20, 3)], [100]);
  const rng = createRng("weights");
  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0 };
  const n = 70_000;
  for (let i = 0; i < n; i += 1) counts[rollOnce(model, rng)[0]!.candidateId]! += 1;
  // 期望 1/7、2/7、4/7
  assert.ok(Math.abs(counts[1]! / n - 1 / 7) < 0.01);
  assert.ok(Math.abs(counts[2]! / n - 2 / 7) < 0.01);
  assert.ok(Math.abs(counts[3]! / n - 4 / 7) < 0.01);
});

test("区间内等概率取整数，含两端，可为负", () => {
  assert.equal(drawInteger(-5, 10, () => 0), -5);
  assert.equal(drawInteger(-5, 10, () => 0.999999999), 10);
  assert.equal(drawInteger(3, 3, () => 0.5), 3);
  const rng = createRng("range");
  const seen = new Set<number>();
  for (let i = 0; i < 2_000; i += 1) seen.add(drawInteger(-2, 2, rng));
  assert.deepEqual([...seen].sort((a, b) => a - b), [-2, -1, 0, 1, 2]);
});

test("洗练到命中：目标属性且数值不低于目标；命中那次也计入次数", () => {
  const model = compile([candidate(1, 10, 1, 1, 10), candidate(2, 10, 2, 1, 10)], [100]);
  // 第 1 次：选 2、值 1（不是目标）；第 2 次：选 1、值 4 < 5；第 3 次：选 1、值 10 ≥ 5 命中。
  const run = simulateAwakening(
    model,
    { attribute: "1:1", value: 5 },
    scripted([0.9, 0, 0, 0.3, 0, 0.95]),
  );
  assert.equal(run.status, "hit");
  assert.equal(run.attempts, 3);
  assert.deepEqual(run.last.map((e) => [e.attribute, e.value]), [["1:1", 10]]);
});

test("达到上限仍未命中就停并标记", () => {
  const model = compile([candidate(1, 10, 1, 1, 10)], [100]);
  const run = simulateAwakening(model, { attribute: "1:1", value: 10 }, () => 0, 50);
  assert.equal(run.status, "limit");
  assert.equal(run.attempts, 50);
  assert.equal(AWAKENING_ATTEMPT_LIMIT, 100_000);
});

test("同一种子重现同一结果，不同种子可以不同", () => {
  const model = compile(pool31001());
  const target = { attribute: "1:100", value: 5 };
  const a = simulateAwakening(model, target, createRng(7));
  const b = simulateAwakening(model, target, createRng(7));
  assert.deepEqual(a, b);
  const attempts = new Set(Array.from({ length: 20 }, (_, i) => simulateAwakening(model, target, createRng(i)).attempts));
  assert.ok(attempts.size > 1);
});

test("目标是否可能：超过该属性可抽上限就不可达", () => {
  const model = compile([candidate(1, 20, 1, 1, 5), candidate(2, 0, 1, 1, 99)]);
  assert.ok(targetReachable(model, { attribute: "1:1", value: 5 }));
  assert.ok(!targetReachable(model, { attribute: "1:1", value: 6 })); // 零权重行的 99 不算
  assert.ok(!targetReachable(model, { attribute: "1:2", value: 1 }));
});

test("不同类型同属性号算不同属性", () => {
  const model = compile([candidate(1, 20, 7, 1, 5, 1), candidate(2, 20, 7, 1, 5, 2)], [100, 100]);
  assert.equal(rollOnce(model, createRng("types")).length, 2);
  assert.equal(targetAttributes(model).length, 2);
});

test("多个指定词条：一次洗练里要同时出现，且同属性不能重复指定", () => {
  const model = compile([candidate(1, 10, 1, 1, 5), candidate(2, 10, 2, 1, 5), candidate(3, 10, 3, 1, 5)]);
  const both = [
    { attribute: "1:1", value: 3 },
    { attribute: "1:2", value: 3 },
  ];
  assert.ok(targetsReachable(model, both));
  assert.ok(!targetsReachable(model, [both[0]!, both[0]!]), "同一属性不能指定两次");
  assert.ok(!targetsReachable(compile([candidate(1, 10, 1)], [100, 50]), both), "池里没有的属性不可达");
  assert.ok(!targetsReachable(compile([candidate(1, 10, 1), candidate(2, 10, 2)], [100]), both), "条数超过门槛个数不可达");
  const run = simulateAwakening(model, both, createRng(7));
  assert.equal(run.status, "hit");
  for (const target of both) {
    assert.ok(run.last.some((e) => e.attribute === target.attribute && e.value >= target.value));
  }
});

test("单次概率：只有一个必出词条时是数值达标的比例；与模拟一致", () => {
  // 单条池、门槛 100：必出该属性，数值 1～10 等概率，≥8 的概率 3/10。
  const single = compile([candidate(1, 10, 1, 1, 10)], [100]);
  assert.ok(Math.abs(singleAttemptProbability(single, [{ attribute: "1:1", value: 8 }]) - 0.3) < 1e-12);
  assert.equal(singleAttemptProbability(single, [{ attribute: "1:1", value: 11 }]), 0);

  // 一般情形：精确值与大量模拟的命中率（轮数 ÷ 总洗练次数）接近。
  const model = compile(
    [candidate(1, 20, 1, 1, 5), candidate(2, 10, 1, 3, 9), candidate(3, 20, 2, 1, 5), candidate(4, 30, 3, 1, 5), candidate(5, 10, 4, 1, 5)],
    [100, 60, 20],
  );
  for (const targets of [
    [{ attribute: "1:1", value: 4 }],
    [{ attribute: "1:2", value: 2 }, { attribute: "1:4", value: 1 }],
    [{ attribute: "1:1", value: 1 }, { attribute: "1:2", value: 1 }, { attribute: "1:3", value: 1 }],
  ]) {
    const exact = singleAttemptProbability(model, targets);
    const rng = createRng(20261211);
    let rounds = 0;
    let attempts = 0;
    for (; rounds < 4000; rounds += 1) attempts += simulateAwakening(model, targets, rng).attempts;
    const measured = rounds / attempts;
    assert.ok(exact > 0 && Math.abs(measured - exact) / exact < 0.06, `精确 ${exact} 与模拟 ${measured} 相差过大`);
  }
});
