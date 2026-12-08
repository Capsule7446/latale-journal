import test from "node:test";
import assert from "node:assert/strict";
import {
  ENHANCE_ATTEMPT_LIMIT,
  SOCKET_OPERATION_LIMIT,
  compileModel,
  createSeries,
  effectiveChance,
  runRounds,
  simulateRound,
  type SimConfig,
  type StageConfig,
} from "./engine.ts";
import { createRng, type Rng } from "./rng.ts";

/** 按给定序列依次返回随机数，用完即报错。 */
const scripted = (values: number[]): Rng => {
  let i = 0;
  return () => {
    assert.ok(i < values.length, "随机数序列用完");
    return values[i++]!;
  };
};

/** 龙剑士之盔 1224101 → +4：60/50/40/35%，每阶另投主件×1 + 迷城勇士之力×10，失败留在本阶。 */
const helmet = (overrides: Partial<SimConfig> = {}): SimConfig => ({
  stages: [0.6, 0.5, 0.4, 0.35].map(
    (chance): StageConfig => ({
      chance,
      materials: { "1224101": 1, "迷城勇士之力": 10 },
      ely: 1000,
      onFail: { kind: "stay" },
    }),
  ),
  limit: ENHANCE_ATTEMPT_LIMIT,
  ...overrides,
});

test("1224101 to +4: same seed repeats exactly, another seed differs", () => {
  const run = (seed: number) => simulateRound(helmet(), createRng(seed));
  assert.deepEqual(run(20261205), run(20261205));
  assert.notDeepEqual(run(20261205), run(20261206));
  const first = run(20261205);
  assert.equal(first.status, "completed");
  assert.equal(first.successes, 4);
  assert.equal(first.finalStage, 4);
  assert.equal(first.attempts, first.successes + first.failures);
});

test("costs are charged per attempt, success or failure", () => {
  // 第 0 阶：0.5 < 0.6 成功；第 1 阶：0.9 ≥ 0.5 失败留阶；再 0.1 成功。只有两阶。
  const result = simulateRound(
    { ...helmet(), stages: helmet().stages.slice(0, 2) },
    scripted([0.5, 0.9, 0.1]),
  );
  assert.equal(result.status, "completed");
  assert.equal(result.attempts, 3);
  assert.equal(result.successes, 2);
  assert.equal(result.failures, 1);
  assert.equal(result.ely, 3000);
  assert.deepEqual(result.materials, { "1224101": 3, "迷城勇士之力": 30 });
});

test("success is rng < chance (boundary excluded)", () => {
  const one: SimConfig = {
    stages: [{ chance: 0.6, onFail: { kind: "stay" } }],
    limit: 10,
  };
  assert.equal(simulateRound(one, scripted([0.5999])).attempts, 1);
  assert.equal(simulateRound(one, scripted([0.6, 0.0])).attempts, 2);
});

test("bonus is added to the chance and capped at 100%", () => {
  assert.equal(effectiveChance(0.6, 0.05), 0.65);
  assert.equal(effectiveChance(0.97, 0.05), 1);
  assert.equal(effectiveChance(1, 0.3), 1);
  assert.equal(effectiveChance(0.2, -0.5), 0);

  // 35% + 70% 超过 100% 按 100%：再大的随机数也必成功，一次过四阶。
  const capped = simulateRound(helmet({ bonus: 0.7 }), () => 0.999999999);
  assert.equal(capped.attempts, 4);
  assert.equal(capped.failures, 0);

  // 不超过 100% 时加成真的生效：0.62 对 60%+5% 成功，对 60% 失败。
  const stage: StageConfig = { chance: 0.6, onFail: { kind: "destroy" } };
  const withBonus = simulateRound({ stages: [stage], limit: 5, bonus: 0.05 }, scripted([0.62]));
  assert.equal(withBonus.status, "completed");
  const without = simulateRound({ stages: [stage], limit: 5 }, scripted([0.62]));
  assert.equal(without.status, "destroyed");
});

test("fail outcomes: stay, fallback, restart, destroy", () => {
  const stages = (fail: StageConfig["onFail"]): SimConfig => ({
    stages: [
      { chance: 0.5, onFail: { kind: "stay" } },
      { chance: 0.5, onFail: fail },
    ],
    limit: 100,
  });
  // 序列：第 0 阶成功，第 1 阶失败(0.9)，然后……
  const stay = simulateRound(stages({ kind: "stay" }), scripted([0.1, 0.9, 0.1]));
  assert.equal(stay.attempts, 3);

  // 降回第 0 阶：需要再过第 0 阶、第 1 阶。
  const fallback = simulateRound(stages({ kind: "fallback", to: 0 }), scripted([0.1, 0.9, 0.1, 0.1]));
  assert.equal(fallback.attempts, 4);

  const restart = simulateRound(stages({ kind: "restart" }), scripted([0.1, 0.9, 0.1, 0.1]));
  assert.equal(restart.attempts, 4);

  const destroyed = simulateRound(stages({ kind: "destroy" }), scripted([0.1, 0.9]));
  assert.equal(destroyed.status, "destroyed");
  assert.equal(destroyed.attempts, 2);
  assert.equal(destroyed.finalStage, 1);
});

test("restart returns to startAt, not necessarily stage 0", () => {
  const config: SimConfig = {
    stages: [
      { chance: 1, onFail: { kind: "stay" } },
      { chance: 0.5, onFail: { kind: "restart" } },
      { chance: 0.5, onFail: { kind: "stay" } },
    ],
    startAt: 1,
    limit: 100,
  };
  // 从第 1 阶起：失败 → 回第 1 阶（不是第 0 阶）→ 成功 → 第 2 阶成功。
  const result = simulateRound(config, scripted([0.9, 0.1, 0.1]));
  assert.equal(result.attempts, 3);
  assert.equal(result.status, "completed");
});

test("enhance limit: 100,000 attempts then stop and flag", () => {
  const result = simulateRound(
    { stages: [{ chance: 0, ely: 1, onFail: { kind: "stay" } }], limit: ENHANCE_ATTEMPT_LIMIT },
    createRng(1),
  );
  assert.equal(ENHANCE_ATTEMPT_LIMIT, 100_000);
  assert.equal(result.status, "limit");
  assert.equal(result.attempts, 100_000);
  assert.equal(result.failures, 100_000);
  assert.equal(result.ely, 100_000);
  assert.equal(result.finalStage, 0);
});

test("socket limit: 10,000,000 operations then stop and flag", () => {
  const result = simulateRound(
    { stages: [{ chance: 0, onFail: { kind: "restart" } }], limit: SOCKET_OPERATION_LIMIT },
    createRng(1),
  );
  assert.equal(SOCKET_OPERATION_LIMIT, 10_000_000);
  assert.equal(result.status, "limit");
  assert.equal(result.attempts, 10_000_000);
});

test("finishing exactly on the limit counts as completed", () => {
  const result = simulateRound(
    { stages: [{ chance: 1, onFail: { kind: "stay" } }], limit: 1 },
    createRng(1),
  );
  assert.equal(result.status, "completed");
});

test("mean attempts matches the geometric expectation", () => {
  // 1/0.6 + 1/0.5 + 1/0.4 + 1/0.35 ≈ 9.0238
  const model = compileModel(helmet());
  const series = createSeries(model, 20_000);
  runRounds(model, createRng("mean"), series, 20_000);
  const mean = series.attempts.reduce((a, b) => a + b, 0) / series.rounds;
  assert.ok(Math.abs(mean - 9.0238) / 9.0238 < 0.03, `mean ${mean}`);
});

test("runRounds fills incrementally and is chunk-independent", () => {
  const model = compileModel(helmet());
  const whole = createSeries(model, 50);
  runRounds(model, createRng(9), whole, 50);

  const rng = createRng(9);
  const chunked = createSeries(model, 50);
  while (chunked.filled < 50) runRounds(model, rng, chunked, 7);
  assert.deepEqual(chunked.attempts, whole.attempts);
  assert.deepEqual(chunked.materials, whole.materials);
});

test("invalid configs are rejected", () => {
  const bad = (config: SimConfig) => assert.throws(() => compileModel(config), RangeError);
  const ok: StageConfig = { chance: 0.5, onFail: { kind: "stay" } };
  bad({ stages: [], limit: 10 });
  bad({ stages: [ok], limit: 0 });
  bad({ stages: [ok], limit: 1.5 });
  bad({ stages: [{ ...ok, chance: 1.2 }], limit: 10 });
  bad({ stages: [{ ...ok, chance: -0.1 }], limit: 10 });
  bad({ stages: [{ ...ok, chance: NaN }], limit: 10 });
  bad({ stages: [{ ...ok, ely: -1 }], limit: 10 });
  bad({ stages: [{ ...ok, materials: { a: -1 } }], limit: 10 });
  bad({ stages: [{ ...ok, onFail: { kind: "fallback", to: 5 } }], limit: 10 });
  bad({ stages: [ok], limit: 10, startAt: 1 });
  bad({ stages: [ok], limit: 10, bonus: Infinity });
  bad({ stages: [{ chance: 0.5 } as StageConfig], limit: 10 });
});
