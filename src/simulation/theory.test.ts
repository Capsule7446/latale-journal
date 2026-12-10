import assert from "node:assert/strict";
import { test } from "node:test";
import { runRounds, compileModel, createSeries } from "./engine.ts";
import type { SimConfig } from "./engine.ts";
import { createRng } from "./rng.ts";
import { theoreticalAverage } from "./theory.ts";

const stage = (chance: number, onFail: SimConfig["stages"][number]["onFail"], materials = {}) => ({
  chance,
  onFail,
  materials,
  ely: 0,
});

test("留在本阶：期望次数是成功率的倒数", () => {
  const result = theoreticalAverage({ stages: [stage(0.5, { kind: "stay" })], limit: 1000 })!;
  assert.ok(Math.abs(result.attempts - 2) < 1e-9);
  assert.ok(Math.abs(result.attemptsPerStage[0]! - 2) < 1e-9);
});

test("失败降一阶：各阶平均次数加起来就是总数，材料按次数折算", () => {
  const config: SimConfig = {
    stages: [
      stage(0.6, { kind: "stay" }, { a: 2 }),
      stage(0.5, { kind: "fallback", to: 0 }, { a: 2, b: 1 }),
    ],
    limit: 100000,
  };
  const result = theoreticalAverage(config)!;
  // v0 = 1 + 0.5 v1 + 0.4 v0 ；v1 = 0.6 v0 → v0 = 1/(0.6 - 0.3)
  assert.ok(Math.abs(result.attemptsPerStage[0]! - 1 / 0.3) < 1e-9);
  assert.ok(Math.abs(result.attemptsPerStage[1]! - 0.6 / 0.3) < 1e-9);
  assert.ok(Math.abs(result.attempts - (1 / 0.3 + 2)) < 1e-9);
  assert.ok(Math.abs(result.materials.a! - 2 * result.attempts) < 1e-9);
  assert.ok(Math.abs(result.materials.b! - result.attemptsPerStage[1]!) < 1e-9);
});

test("加成按引擎的有效概率算；超过 100% 按 100%", () => {
  const result = theoreticalAverage({ stages: [stage(0.9, { kind: "stay" })], bonus: 0.5, limit: 10 })!;
  assert.equal(result.attempts, 1);
});

test("会损坏、或成功率为 0：没有走到终点的平均，返回 null", () => {
  assert.equal(theoreticalAverage({ stages: [stage(0.5, { kind: "destroy" })], limit: 10 }), null);
  assert.equal(theoreticalAverage({ stages: [stage(0, { kind: "stay" })], limit: 10 }), null);
});

test("从头再来：和随机模拟的平均接近", () => {
  const config: SimConfig = {
    stages: [stage(0.7, { kind: "stay" }), stage(0.4, { kind: "restart" })],
    limit: 100000,
  };
  const theory = theoreticalAverage(config)!;
  const model = compileModel(config);
  const series = createSeries(model, 20000);
  runRounds(model, createRng(7), series, 20000, new Float64Array(model.stageCount));
  let sum = 0;
  for (let i = 0; i < series.filled; i += 1) sum += series.attempts[i]!;
  const mean = sum / series.filled;
  assert.ok(Math.abs(mean - theory.attempts) / theory.attempts < 0.05, `${mean} vs ${theory.attempts}`);
});
