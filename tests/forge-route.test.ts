import test from "node:test";
import assert from "node:assert/strict";
import type { RuleRows } from "../contracts/reading-rules-v1/types.d.ts";
import type { RouteOption } from "../src/display-model.ts";
import { SIM_PARAMS, pickRecipe, readRates, readSimParams, writeRates } from "../src/routes.ts";
import { walkRoute } from "../src/tabs/equip/growth-chain.ts";
import {
  buildSimulation,
  chosenPercent,
  forgeRange,
  forgeStageInput,
  refineStageInput,
  runSimulation,
  targetLabel,
  valueOfUsage,
} from "../src/tabs/equip/forge-sim.ts";
import { ENHANCE_ATTEMPT_LIMIT } from "../src/simulation/engine.ts";

type Forge = RuleRows["forgeRecipes"];
type Abyss = RuleRows["abyssRefiningRecipes"];
const ref = (id: number) => ({ id, state: "resolved" as const });
const open = (min: number, max = min): Forge["probability"] => ({
  openCode: 1,
  minRaw: min,
  maxRaw: max,
  modifierRaw: 0,
  state: "open",
  configuredRangePercent: { min, max },
});

/* ---- 路线连接：主件 → 成品，选择由玩家定 ---- */

const option = (id: number, result: number | null): RouteOption<number> => ({ id, result, data: id });
const graph = (edges: Record<number, RouteOption<number>[]>) => async (id: number) => edges[id] ?? [];

test("路线：单一方案逐阶走到头，没有后继写 end", async () => {
  const plan = await walkRoute(
    1,
    graph({ 1: [option(11, 2)], 2: [option(12, 3)], 3: [option(13, 4)] }),
    [],
  );
  assert.deepEqual(plan.stages.map((stage) => [stage.fromId, stage.picked?.id]), [
    [1, 11],
    [2, 12],
    [3, 13],
  ]);
  assert.equal(plan.end, "end");
});

test("路线：多个方案没选就停在该阶；选了才继续，同成品的品质方案也要选", async () => {
  const edges = {
    1: [option(11, 2), option(21, 5)], // 强化 → 2，升阶 → 5：分叉
    2: [option(12, 3), option(13, 3), option(14, 3)], // 按品质分，同成品
    3: [option(15, 4)],
  };
  const none = await walkRoute(1, graph(edges), []);
  assert.equal(none.end, "choose");
  assert.equal(none.stages.length, 1);
  assert.equal(none.stages[0].picked, null);

  const branch = await walkRoute(1, graph(edges), [11]);
  assert.equal(branch.end, "choose");
  assert.deepEqual(branch.stages.map((stage) => stage.picked?.id ?? null), [11, null]);

  const full = await walkRoute(1, graph(edges), [11, 13]);
  assert.equal(full.end, "end");
  assert.deepEqual(full.stages.map((stage) => stage.picked?.id), [11, 13, 15]);

  // 另一条分支不受影响；别处的选择、不存在的编号都被忽略
  const other = await walkRoute(1, graph(edges), [21, 13, 999]);
  assert.deepEqual(other.stages.map((stage) => stage.picked?.id), [21]);
  assert.equal(other.end, "end");
});

test("路线：成品缺失、成环、到上限各有终止原因", async () => {
  const missing = await walkRoute(1, graph({ 1: [option(11, null)] }), []);
  assert.equal(missing.end, "unresolved");
  assert.equal(missing.stages[0].picked?.id, 11);
  const cycle = await walkRoute(1, graph({ 1: [option(11, 2)], 2: [option(12, 1)] }), []);
  assert.equal(cycle.end, "cycle");
  const limit = await walkRoute(1, async (id) => [option(id, id + 1)], [], 3);
  assert.equal(limit.end, "limit");
  assert.equal(limit.stages.length, 3);
});

/* ---- URL 参数 ---- */

test("URL：目标阶、所选方案与失败选择；坏值回到默认", () => {
  const params = new URLSearchParams("forge-target=4&forge-plan=9001,9004,9001,x,0&forge-fail=restart");
  assert.deepEqual(readSimParams(params, "forge"), {
    target: 4,
    start: 0,
    picks: [9001, 9004],
    fail: "restart",
    percents: {},
  });
  assert.deepEqual(readSimParams(new URLSearchParams("refine-target=0&refine-fail=boom"), "refine"), {
    target: null,
    start: 0,
    picks: [],
    fail: "stay",
    percents: {},
  });
  // 两组互不串
  assert.equal(readSimParams(params, "refine").target, null);
  // 强化、燃练、镶嵌、觉醒的选择都是换道具时要清掉的参数，也是分享链接保留的参数
  assert.deepEqual([...SIM_PARAMS].sort(), [
    "awaken-attr", "awaken-stage",
    "awaken-targets", "awaken-value",
    "enchant-burst", "enchant-dur", "enchant-fail", "enchant-group", "enchant-ign", "enchant-rate", "enchant-rules",
    "enchant-scheme", "enchant-start", "enchant-sval", "enchant-target", "enchant-tval",
    "forge-fail", "forge-plan", "forge-rate", "forge-start", "forge-target",
    "refine-fail", "refine-plan", "refine-rate", "refine-start", "refine-target", "sub",
    "wash-lines", "wash-targets",
  ]);
});

test("URL：配置区间内选的成功率，坏项丢弃", () => {
  const params = new URLSearchParams("forge-rate=9001:45.5,9002:abc,0:10,9003:100,x:5");
  assert.deepEqual(readSimParams(params, "forge").percents, { 9001: 45.5, 9003: 100 });
  assert.deepEqual(readRates("9001:50,9002:70"), { 9001: 50, 9002: 70 });
  assert.equal(writeRates({ 9002: 70, 9001: 50 }), "9001:50,9002:70");
  assert.equal(writeRates({}), null);
});

test("URL：改选某阶方案只换该阶的选择，其他阶保留", () => {
  assert.equal(pickRecipe([1, 7], [7, 8, 9], 9), "1,9");
  assert.equal(pickRecipe([], [7, 8], 8), "8");
});

/* ---- 验收样例：龙剑士之盔 1224101 → +4 ---- */

const HELM = 1224101;
const POWER = 12030001; // 迷城勇士之力（材料）
const chainIds = [HELM, 1224102, 1224103, 1224104, 1224105];
const dragonRecipe = (index: number, percent: number): Forge => ({
  id: 12130 + index,
  mainItem: ref(chainIds[index]),
  mainQualityCheck: 1,
  requirements: { characterLevel: { status: "none", value: null }, transcend: { status: "none", stage: null, value: null } },
  result: ref(chainIds[index + 1]),
  materials: [
    { slot: 1, item: ref(HELM), count: 1, quality: 0 },
    { slot: 2, item: ref(POWER), count: 10, quality: 0 },
  ],
  conditions: [],
  probability: open(percent),
  failure: {
    hintCode: 6,
    hint: null,
    // 失败仍是前一阶（第 1 阶没有配失败结果）
    result: index === 0 ? null : ref(chainIds[index - 1]),
    extra: null,
    losses: {
      mainItem: { status: "unknown", value: null },
      materials: { status: "unknown", value: null },
      crystals: { status: "unknown", value: null },
    },
  },
});
const dragon = [60, 50, 40, 35].map((percent, index) => dragonRecipe(index, percent));
const dragonStages = dragon.map((recipe, index) => forgeStageInput(recipe.id, chainIds[index], recipe));

test("1224101 目标 +4：4 阶 60/50/40/35%，每阶另投头盔×1＋勇士之力×10", () => {
  const built = buildSimulation(dragonStages, 4, { unset: "stay" });
  assert.ok(built.ok);
  assert.deepEqual(built.percents, [60, 50, 40, 35]);
  assert.deepEqual(
    built.config.stages.map((stage) => stage.chance),
    [0.6, 0.5, 0.4, 0.35],
  );
  for (const stage of built.config.stages)
    assert.deepEqual(stage.materials, { [HELM]: 1, [POWER]: 10 });
  assert.equal(built.elyKnown, false); // 普通强化没有 Ely 资料，不按 0 计
  assert.deepEqual(built.unsetStages, [1]);
  assert.equal(built.config.limit, ENHANCE_ATTEMPT_LIMIT);
  assert.equal(targetLabel(4, 4), "+4 · 共 4 阶");
});

test("1224101 目标 +4：连续模拟两次，次数可以不同；材料用量 = 次数 × 每阶材料", () => {
  const built = buildSimulation(dragonStages, 4, { unset: "stay" });
  assert.ok(built.ok);
  const runs = [1, 2, 3, 4, 5].map((seed) => runSimulation(built.config, seed));
  assert.ok(new Set(runs.map((run) => run.attempts)).size > 1, "不同种子的次数应不全相同");
  for (const run of runs) {
    assert.equal(run.status, "completed");
    assert.equal(run.attempts, run.successes + run.failures);
    assert.ok(run.successes >= 4);
    assert.equal(run.materials[String(HELM)], run.attempts);
    assert.equal(run.materials[String(POWER)], run.attempts * 10);
    assert.equal(run.ely, 0);
  }
  // 同一种子可复现
  assert.equal(runSimulation(built.config, 7).attempts, runSimulation(built.config, 7).attempts);
});

test("失败后果：配了就按配置（回前一阶／留本阶／路线外结束），没配按玩家选", () => {
  const stage = (index: number, failure: StageFailure) => {
    const recipe: Forge = { ...dragonRecipe(index, 50), failure: { hintCode: 0, hint: null, result: failure, extra: null, losses: { mainItem: { status: "unknown", value: null }, materials: { status: "unknown", value: null }, crystals: { status: "unknown", value: null } } } };
    return forgeStageInput(recipe.id, chainIds[index], recipe);
  };
  type StageFailure = Forge["failure"]["result"];
  const stages = [
    stage(0, null),
    stage(1, ref(chainIds[0])), // 回前一阶
    stage(2, ref(chainIds[2])), // 就是本阶：留在本阶
    stage(3, ref(999)), // 路线外的道具：本次结束
  ];
  const stay = buildSimulation(stages, 4, { unset: "stay" });
  assert.ok(stay.ok);
  assert.deepEqual(
    stay.config.stages.map((s) => s.onFail),
    [{ kind: "stay" }, { kind: "fallback", to: 0 }, { kind: "stay" }, { kind: "destroy" }],
  );
  const restart = buildSimulation(stages, 4, { unset: "restart" });
  assert.ok(restart.ok);
  assert.deepEqual(restart.config.stages[0].onFail, { kind: "restart" });
  // 只改没配的那一阶
  assert.deepEqual(restart.config.stages[1].onFail, { kind: "fallback", to: 0 });
  // 目标阶更靠前时，后面的阶不进配置
  const short = buildSimulation(stages, 2, { unset: "stay" });
  assert.ok(short.ok);
  assert.equal(short.config.stages.length, 2);
});

/* ---- 不模拟的阶 ---- */

test("12974（45/40 倒置）、关闭、缺配方：只列原值，经过的路线不出模拟", () => {
  const inverted: Forge = {
    ...dragonRecipe(0, 50),
    id: 12974,
    probability: { openCode: 1, minRaw: 45, maxRaw: 40, modifierRaw: 0, state: "invalid", configuredRangePercent: null },
  };
  const closed: Forge = {
    ...dragonRecipe(1, 50),
    probability: { openCode: 0, minRaw: 100, maxRaw: 100, modifierRaw: 0, state: "closed", configuredRangePercent: null },
  };
  assert.equal(forgeRange(inverted.probability), null);
  assert.equal(forgeRange(closed.probability), null);
  // 倒置的区间即使被标成 open 也不报百分比
  assert.equal(forgeRange({ ...inverted.probability, state: "open", configuredRangePercent: { min: 45, max: 40 } }), null);
  assert.equal(forgeRange({ ...inverted.probability, state: "open", configuredRangePercent: { min: 0, max: 150 } }), null);

  const stages = [
    forgeStageInput(12974, chainIds[0], inverted),
    forgeStageInput(closed.id, chainIds[1], closed),
    forgeStageInput(77, chainIds[2], undefined),
  ];
  const first = buildSimulation(stages, 1, { unset: "stay" });
  assert.ok(!first.ok);
  assert.equal(first.stage, 1);
  assert.match(first.reason, /区间异常/);
  // 路线经过 12974 后面的阶也不出模拟
  const later = buildSimulation([dragonStages[0], ...stages.slice(1)], 3, { unset: "stay" });
  assert.ok(!later.ok);
  assert.equal(later.stage, 2);
  assert.match(later.reason, /未开放/);
  assert.match(
    (buildSimulation([dragonStages[0], dragonStages[1], stages[2]], 3, { unset: "stay" }) as { reason: string }).reason,
    /没有记录/,
  );
  // 目标阶在不可模拟的阶之前则可以模拟
  assert.ok(buildSimulation([dragonStages[0], ...stages], 1, { unset: "stay" }).ok);
  assert.ok(!buildSimulation(stages, 0, { unset: "stay" }).ok);
  assert.ok(!buildSimulation(stages, 9, { unset: "stay" }).ok);
});

test("配置区间：玩家在区间内取值，默认下限，超出按区间截", () => {
  const recipe: Forge = { ...dragonRecipe(0, 50), probability: open(30, 60) };
  const stage = forgeStageInput(1, HELM, recipe);
  assert.deepEqual(stage.range, { min: 30, max: 60 });
  assert.equal(chosenPercent(stage.range!, undefined), 30);
  assert.equal(chosenPercent(stage.range!, 45), 45);
  assert.equal(chosenPercent(stage.range!, 99), 60);
  assert.equal(chosenPercent(stage.range!, 1), 30);
  assert.equal(chosenPercent(stage.range!, Number.NaN), 30);
  const lower = buildSimulation([stage], 1, { unset: "stay" });
  const picked = buildSimulation([stage], 1, { unset: "stay", percents: { 1: 45 } });
  assert.ok(lower.ok && picked.ok);
  assert.deepEqual([lower.percents, picked.percents], [[30], [45]]);
  assert.equal(picked.config.stages[0].chance, 0.45);
});

test("成功率加成只进引擎配置，超过 100% 由引擎截断", () => {
  const built = buildSimulation(dragonStages, 1, { unset: "stay", bonus: 0.5 });
  assert.ok(built.ok);
  assert.equal(built.config.bonus, 0.5);
  assert.equal(built.config.stages[0].chance, 0.6); // 基础仍是配置率，加成单独传
});

/* ---- 奈落燃练 ---- */

test("燃练：3 阶 80/40/20%，Ely 来自燃练表，失败后果全由玩家选", () => {
  const ids = [721101072, 721201072, 721301072, 721401072];
  const recipes = [80, 40, 20].map(
    (percent, index): Abyss => ({
      id: 72 + index,
      mainItem: ref(ids[index]),
      result: ref(ids[index + 1]),
      materials: [{ slot: 1, item: ref(POWER), count: index + 1 }],
      feeEly: String(200000 * (index + 1)),
      basePercent: percent,
      crystalCheck: 0,
      failureHintCode: 5,
    }),
  );
  const stages = recipes.map((recipe, index) => refineStageInput(recipe.id, ids[index], recipe));
  const built = buildSimulation(stages, 3, { unset: "restart" });
  assert.ok(built.ok);
  assert.deepEqual(built.percents, [80, 40, 20]);
  assert.deepEqual(built.config.stages.map((stage) => stage.ely), [200000, 400000, 600000]);
  assert.equal(built.elyKnown, true);
  assert.deepEqual(built.unsetStages, [1, 2, 3]);
  assert.ok(built.config.stages.every((stage) => stage.onFail.kind === "restart"));
  const run = runSimulation(built.config, 3);
  assert.equal(run.status, "completed");
  assert.ok(run.ely >= 200000 + 400000 + 600000);
  // 缺方案或基础率越界：不模拟
  assert.ok(!buildSimulation([refineStageInput(1, ids[0], undefined)], 1, { unset: "stay" }).ok);
  const bad = refineStageInput(1, ids[0], { ...recipes[0], basePercent: 180 });
  assert.ok(!buildSimulation([bad], 1, { unset: "stay" }).ok);
});

/* ---- 折算：没填单价不按 0 计 ---- */

test("折算总值：未定价的材料单列，填 0 才算已定价", () => {
  const usage = { [HELM]: 3, [POWER]: 30 };
  assert.deepEqual(valueOfUsage(usage, {}), { priced: 0, unpriced: [String(HELM), String(POWER)], complete: false });
  assert.deepEqual(valueOfUsage(usage, { [HELM]: 1000 }), {
    priced: 3000,
    unpriced: [String(POWER)],
    complete: false,
  });
  assert.deepEqual(valueOfUsage(usage, { [HELM]: 1000, [POWER]: 0 }), {
    priced: 3000,
    unpriced: [],
    complete: true,
  });
  // 本次没用到的材料不要求单价
  assert.equal(valueOfUsage({ [HELM]: 0 }, {}).complete, true);
});

test("同 ID 的材料槽在用量里相加，非公开材料各占一个键", () => {
  const recipe: Forge = {
    ...dragonRecipe(0, 50),
    materials: [
      { slot: 1, item: ref(HELM), count: 1, quality: 0 },
      { slot: 2, item: ref(HELM), count: 2, quality: 2 },
      { slot: 3, item: { id: null, state: "excluded" }, count: 1, quality: 0 },
    ],
  };
  const stage = forgeStageInput(5, HELM, recipe);
  assert.deepEqual(stage.materials, [
    { key: String(HELM), count: 3 },
    { key: "excluded:5:3", count: 1 },
  ]);
});
