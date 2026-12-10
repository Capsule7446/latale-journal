import test from "node:test";
import assert from "node:assert/strict";
import type { ItemRef, RuleRows } from "../contracts/reading-rules-v1/types.d.ts";
import { groupEnchantRules } from "../src/display-model.ts";
import type { Operation, SeriesRow } from "../src/tabs/equip/enchant-rules.ts";
import {
  buildChains,
  buildPlan,
  chargedMaterials,
  hasAlternatives,
  hasRateRange,
  reachableTargets,
  summarizeChain,
  startLevels,
  walk,
} from "../src/tabs/equip/enchant-sim-plan.ts";
import {
  SOCKET_TOTAL_BUDGET,
  buildSimConfig,
  expectedOperations,
  runSocket,
  validatePlan,
} from "../src/simulation/socket.ts";
import type { SocketPlan } from "../src/simulation/socket.ts";

type Option = RuleRows["enchantOptions"];

const ref = (id: number): ItemRef => ({ id, state: "resolved" });
const ONE_STAR = 300101401; // 力量 一星拼图块（规则 1 的材料）
const LV2_BLOCK = 300102602; // 规则 782 第一槽
const TWO_ONE_STARS = 300102601; // 规则 782 第二槽

const op = (id: number, patch: Partial<Operation>): Operation => ({
  id,
  label: null,
  type: 1,
  action: "accumulate",
  prerequisite: { optionType: 1, optionClass: 1, group: 100, level: 0, groupCheck: 0 },
  changeGroupCode: 0,
  materials: [],
  ely: 0,
  probabilityRange: { min: 100, max: 100 },
  failureCode: 0,
  failureText: null,
  resultOptionId: null,
  resultState: "none",
  probability: { basis: "unverified", modifierRaw: 0, shape: "fixed" },
  durabilityCost: { status: "unknown", value: null },
  ...patch,
});
const option = (id: number, group: number, level: number, patch: Partial<Option> = {}): Option => ({
  id,
  nameTemplate: "<力量> +%d",
  rangeTemplate: "%d～%d",
  group,
  level,
  initialRange: { min: 1, max: 2 },
  operationRange: { min: 3, max: 6 },
  enchantLimit: 300,
  ...patch,
});
const either = (): SeriesRow["materialChoice"] => ({ state: "eitherOfSlots", slots: [1, 2] });
const seriesRow = (id: number, materialChoice: SeriesRow["materialChoice"] = { state: "none" }): SeriesRow => ({
  id,
  series: "puzzleBlockLv1To10",
  materialChoice,
});

// 龙剑士之盔 力量组 100：规则 1 = Lv0→1（添加，1,500 Ely，5～95，无二选一）；规则 782 = Lv1→2（二选一，2,500 Ely，95%）
const RULE_1 = op(1, {
  action: "addOption",
  materials: [{ slot: 1, item: ref(ONE_STAR), count: 1 }],
  ely: 1500,
  probabilityRange: { min: 5, max: 95 },
  resultOptionId: 6001,
  resultState: "resolved",
});
const RULE_782 = op(782, {
  prerequisite: { optionType: 1, optionClass: 2, group: 100, level: 1, groupCheck: 1 },
  materials: [
    { slot: 1, item: ref(LV2_BLOCK), count: 1 },
    { slot: 2, item: ref(TWO_ONE_STARS), count: 2 },
  ],
  ely: 2500,
  probabilityRange: { min: 95, max: 95 },
  resultOptionId: 6002,
  resultState: "resolved",
});
const OPTIONS = new Map<number, Option>([
  [6001, option(6001, 100, 1, { initialRange: { min: 1, max: 1 } })],
  [6002, option(6002, 100, 2, { operationRange: { min: 3, max: 3 } })],
  [6003, option(6003, 200, 1)],
]);
const SERIES = new Map<number, SeriesRow>([
  [1, seriesRow(1)],
  [782, seriesRow(782, either())],
]);
const chainOf = (operations: Operation[]) => buildChains(operations, OPTIONS, SERIES)[0]!;

test("四组总在，按属性组与等级排序，没有规则的组留空而不是消失", () => {
  const second = op(900, { type: 2, resultOptionId: 6003, resultState: "resolved" });
  const groups = groupEnchantRules([RULE_782, second, RULE_1], OPTIONS);
  assert.deepEqual(
    groups.map((entry) => [entry.type, entry.label, entry.attributes.length]),
    [
      [1, "普通", 1],
      [2, "超级", 1],
      [3, "降级", 0],
      [4, "洗练", 0],
    ],
  );
  assert.equal(groups[1]!.unproven, true);
  assert.equal(groups[3]!.unproven, false);
  assert.deepEqual(
    groups[0]!.attributes[0]!.rows.map((row) => row.operation.id),
    [1, 782],
  );
});

test("规则 1：龙剑士之盔 Lv0→1 取 300101401×1、1,500 Ely、成功率 5～95，默认取下限 5%", () => {
  const chain = chainOf([RULE_1, RULE_782]);
  const built = buildPlan(chain, SERIES, {
    start: 0,
    target: 1,
    scheme: 0,
    rate: "min",
    failure: "destroy",
    startValue: null,
    targetValue: null,
  });
  assert.ok(built.ok);
  const [stage] = built.plan.stages;
  assert.deepEqual(stage!.materials, { [ONE_STAR]: 1 });
  assert.equal(stage!.ely, 1500);
  assert.equal(stage!.chance, 0.05);
  assert.equal(stage!.kind, "addOption");
  assert.deepEqual(stage!.valueRange, { min: 1, max: 1 });
  for (const [rate, expected] of [["max", 0.95], ["mid", 0.5]] as const) {
    const other = buildPlan(chain, SERIES, {
      start: 0, target: 1, scheme: 0, rate, failure: "destroy", startValue: null, targetValue: null,
    });
    assert.ok(other.ok);
    assert.equal(other.plan.stages[0]!.chance, expected);
  }
});

test("规则 782 二选一：方案一只扣 Lv2 块×1，方案二只扣一星×2，Ely 与 95% 不变", () => {
  assert.deepEqual(chargedMaterials(RULE_782, either(), 0), { [LV2_BLOCK]: 1 });
  assert.deepEqual(chargedMaterials(RULE_782, either(), 1), { [TWO_ONE_STARS]: 2 });
  // 方案号超出时落到最后一个二选一槽，不会把两槽一起扣
  assert.deepEqual(chargedMaterials(RULE_782, either(), 5), { [TWO_ONE_STARS]: 2 });
  // 没有二选一标记：全部材料照扣，数量为 0 的槽不记
  const plain = op(5, {
    materials: [
      { slot: 1, item: ref(ONE_STAR), count: 2 },
      { slot: 2, item: ref(LV2_BLOCK), count: 0 },
    ],
  });
  assert.deepEqual(chargedMaterials(plain, { state: "none" }, 1), { [ONE_STAR]: 2 });
  assert.deepEqual(chargedMaterials(plain, undefined, 0), { [ONE_STAR]: 2 });

  const chain = chainOf([RULE_782]);
  for (const scheme of [0, 1]) {
    const built = buildPlan(chain, SERIES, {
      start: 1, target: 2, scheme, rate: "min", failure: "destroy", startValue: 10, targetValue: null,
    });
    assert.ok(built.ok);
    assert.equal(built.plan.stages[0]!.ely, 2500);
    assert.equal(built.plan.stages[0]!.chance, 0.95);
    assert.equal(Object.keys(built.plan.stages[0]!.materials).length, 1);
    assert.equal(hasAlternatives(built.rules, SERIES), true);
  }
});

test("非公开材料用槽号占位，不会冒充道具 ID", () => {
  const hidden = op(6, {
    materials: [{ slot: 2, item: { id: null, state: "excluded" }, count: 3 }],
  });
  assert.deepEqual(chargedMaterials(hidden, undefined, 0), { "hidden:2": 3 });
});

test("起点、目标与中断：只列走得通的等级；Lv.0 只在有添加规则时出现", () => {
  const chain = chainOf([RULE_1, RULE_782]);
  assert.deepEqual(startLevels(chain), [0, 1]);
  assert.deepEqual(reachableTargets(chain, 0), [1, 2]);
  assert.deepEqual(reachableTargets(chain, 1), [2]);
  assert.deepEqual(reachableTargets(chain, 2), []);
  assert.equal(walk(chain, 0).length, 2);
  // 只有 782：不能从 Lv.0 开始；没有 Lv2→3 的规则，到 Lv2 为止
  assert.deepEqual(startLevels(chainOf([RULE_782])), [1]);
  const bad = buildPlan(chainOf([RULE_782]), SERIES, {
    start: 1, target: 3, scheme: 0, rate: "min", failure: "destroy", startValue: null, targetValue: null,
  });
  assert.equal(bad.ok, false);
});

test("只模拟已证系列的普通添加／累加：超级、非系列、倒置区间、断链都不进模拟", () => {
  const superOp = op(2, { type: 2, action: "addOption", resultOptionId: 6003, resultState: "resolved" });
  const unlisted = op(3, { action: "addOption", resultOptionId: 6003, resultState: "resolved" });
  const inverted = op(4, {
    action: "addOption",
    probabilityRange: { min: 45, max: 40 },
    resultOptionId: 6003,
    resultState: "resolved",
  });
  const over = op(7, {
    action: "addOption",
    probabilityRange: { min: 50, max: 150 },
    resultOptionId: 6003,
    resultState: "resolved",
  });
  const broken = op(8, { action: "addOption", resultOptionId: 999, resultState: "missing" });
  const replaced = op(9, { action: "replace", resultOptionId: 6003, resultState: "resolved" });
  const series = new Map([...SERIES, ...[2, 4, 7, 8, 9].map((id) => [id, seriesRow(id)] as const)]);
  const chains = buildChains([superOp, unlisted, inverted, over, broken, replaced], OPTIONS, series);
  assert.equal(chains.length, 0);
});

test("成功率区间是否出“取值方式”：单值不出，区间才出", () => {
  const chain = chainOf([RULE_1, RULE_782]);
  assert.equal(hasRateRange(walk(chain, 0)), true);
  assert.equal(hasRateRange(walk(chain, 1)), false);
});

const plan = (patch: Partial<SocketPlan> = {}): SocketPlan => ({
  startLevel: 0,
  stages: [
    {
      fromLevel: 0, level: 1, kind: "addOption", chance: 1, ely: 1500,
      materials: { a: 1 }, valueRange: { min: 7, max: 7 },
    },
    {
      fromLevel: 1, level: 2, kind: "accumulate", chance: 1, ely: 2500,
      materials: { b: 2 }, valueRange: { min: 3, max: 3 },
    },
  ],
  failure: "destroy",
  startValue: null,
  targetValue: null,
  ...patch,
});

test("100% 成功：一轮走完，次数、Ely、材料按阶累计，数值 = 添加 7 再累加 3", () => {
  const result = runSocket({ plan: plan(), rounds: 1, seed: 1 });
  assert.equal(result.stats.status.completed, 1);
  assert.equal(result.stats.attempts.max, 2);
  assert.equal(result.stats.successes.max, 2);
  assert.equal(result.stats.ely.max, 4000);
  assert.deepEqual(
    Object.fromEntries(Object.entries(result.stats.materials).map(([key, value]) => [key, value.max])),
    { a: 1, b: 2 },
  );
  assert.equal(result.finalLevel.max, 2);
  assert.equal(result.finalValue!.max, 10);
});

test("装备损坏：0% 第一次就结束，已花费的材料和 Ely 照算，没有最终数值", () => {
  const result = runSocket({
    plan: plan({ stages: plan().stages.map((stage) => ({ ...stage, chance: 0 })) }),
    rounds: 1,
    seed: 1,
  });
  assert.equal(result.stats.status.destroyed, 1);
  assert.equal(result.stats.attempts.max, 1);
  assert.equal(result.stats.ely.max, 1500);
  assert.equal(result.finalValue, null);
  assert.equal(result.finalLevel.max, 0);
});

test("成功率加成计入引擎：0% + 100% 加成必成功；加成不改基础区间", () => {
  const zero = plan({ stages: plan().stages.map((stage) => ({ ...stage, chance: 0 })) });
  assert.equal(runSocket({ plan: zero, rounds: 1, seed: 3, bonus: 1 }).stats.status.completed, 1);
  assert.equal(buildSimConfig(zero, 0.05).bonus, 0.05);
});

test("留在原级重试：材料按每次尝试累计，起点数值未填时数值保持未知", () => {
  const stay = plan({
    startLevel: 1,
    stages: [plan().stages[1]!].map((stage) => ({ ...stage, chance: 0.5 })),
    failure: "stay",
  });
  const result = runSocket({ plan: stay, rounds: 200, seed: "stay" });
  assert.equal(result.stats.status.completed, 200);
  assert.equal(result.finalValue, null);
  assert.equal(result.valueRounds, 0);
  assert.ok(result.stats.attempts.max > 1);
  // 每次尝试都扣 2 个 b、2,500 Ely
  assert.equal(result.stats.materials.b!.min, result.stats.attempts.min * 2);
  assert.equal(result.stats.ely.min, result.stats.attempts.min * 2500);
});

test("填了起点数值才算数值与目标：达标轮数只数完成的轮", () => {
  const withValue = plan({
    startLevel: 1,
    stages: [plan().stages[1]!],
    startValue: 20,
    targetValue: 23,
  });
  const hit = runSocket({ plan: withValue, rounds: 5, seed: 9 });
  assert.deepEqual(hit.target, { value: 23, reached: 5, of: 5 });
  const miss = runSocket({ plan: { ...withValue, targetValue: 24 }, rounds: 5, seed: 9 });
  assert.deepEqual(miss.target, { value: 24, reached: 0, of: 5 });
  // 目标数值不会让没有数值的运行假装达标
  const unknown = runSocket({ plan: { ...withValue, startValue: null }, rounds: 5, seed: 9 });
  assert.equal(unknown.target, null);
});

test("同一种子可复现，不同种子的随机结果不同", () => {
  const random = plan({
    stages: plan().stages.map((stage) => ({ ...stage, chance: 0.5, valueRange: { min: 1, max: 100 } })),
    failure: "stay",
  });
  const sum = (seed: number) => runSocket({ plan: random, rounds: 50, seed }).stats.attempts.mean;
  assert.equal(sum(11), sum(11));
  assert.notEqual(sum(11), sum(12));
});

test("预计操作量：装备损坏不超过阶数；留在原级为 Σ1/p，0% 为无穷，超预算由界面拦下", () => {
  assert.equal(expectedOperations(plan()), 2);
  const stay = plan({ failure: "stay", stages: plan().stages.map((stage) => ({ ...stage, chance: 0.25 })) });
  assert.equal(expectedOperations(stay), 8);
  assert.equal(expectedOperations({ ...stay, stages: stay.stages.map((stage) => ({ ...stage, chance: 0 })) }), Infinity);
  assert.equal(expectedOperations({ ...stay, stages: stay.stages.map((stage) => ({ ...stage, chance: 0 })) }, 0.5), 4);
  assert.ok(SOCKET_TOTAL_BUDGET > 1_000_000);
});

test("计划校验：断链、不升级、起点 Lv.0 却累加、数值区间不合法都拒绝", () => {
  const stages = plan().stages;
  assert.throws(() => validatePlan(plan({ stages: [] })), /至少需要一个阶段/);
  assert.throws(() => validatePlan(plan({ startLevel: 1 })), /没有接上/);
  assert.throws(
    () => validatePlan(plan({ stages: [{ ...stages[0]!, level: 0 }] })),
    /必须升级/,
  );
  assert.throws(
    () => validatePlan(plan({ stages: [{ ...stages[0]!, kind: "accumulate" }] })),
    /必须是添加词条/,
  );
  assert.throws(
    () => validatePlan(plan({ stages: [{ ...stages[0]!, valueRange: { min: 5, max: 1 } }] })),
    /数值区间/,
  );
});

test("镶嵌主页概要：每级增量、满级累计、成功率最低～最高；没有规则返回 null", () => {
  const summary = summarizeChain(chainOf([RULE_1, RULE_782]))!;
  // Lv.1 取初始范围，Lv.2 取每次累加范围
  assert.deepEqual(summary.levels, [
    { level: 1, increment: { min: 1, max: 1 } },
    { level: 2, increment: { min: 3, max: 3 } },
  ]);
  assert.deepEqual(summary.total, { min: 4, max: 4 });
  assert.deepEqual(summary.rate, { min: 5, max: 95 });
  // 只有第二级规则（起点 Lv.1）：从该起点走，只有一级
  const only = summarizeChain(chainOf([RULE_782]))!;
  assert.deepEqual(only.levels.map((entry) => entry.level), [2]);
  assert.deepEqual(only.rate, { min: 95, max: 95 });
});

test("单轮操作日志：逐级记录次数与结果；装备损坏记在损坏的那一级；多轮不记", () => {
  const done = runSocket({ plan: plan(), rounds: 1, seed: 1 });
  assert.deepEqual(done.log, [
    { fromLevel: 0, level: 1, attempts: 1, outcome: "success" },
    { fromLevel: 1, level: 2, attempts: 1, outcome: "success" },
  ]);
  const broken = runSocket({
    plan: plan({ stages: plan().stages.map((stage) => ({ ...stage, chance: 0 })) }),
    rounds: 1,
    seed: 1,
  });
  assert.deepEqual(broken.log, [{ fromLevel: 0, level: 1, attempts: 1, outcome: "destroyed" }]);
  assert.equal(runSocket({ plan: plan(), rounds: 5, seed: 1 }).log, undefined);
});
