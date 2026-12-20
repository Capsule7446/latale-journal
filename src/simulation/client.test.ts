import test from "node:test";
import assert from "node:assert/strict";
import { runAwakeningInWorker, runEngineInWorker } from "./client.ts";
import type { WorkerFactory, WorkerLike } from "./client.ts";
import { compileAwakening, simulateAwakening } from "./awakening.ts";
import type { PoolCandidate } from "./awakening.ts";
import { createRng } from "./rng.ts";
import { buildSimConfig, runSocket } from "./socket.ts";
import type { SocketPlan } from "./socket.ts";
import { createSimulationController } from "./worker.ts";
import type { WorkerRequest, WorkerResponse } from "./worker.ts";

/** 把真正的 Worker 控制器接到一个进程内的假 Worker 上：协议、取消与计算都是真的。 */
function inProcess(log: { terminated: boolean; posted: WorkerRequest[] }): WorkerFactory {
  return () => {
    const worker: WorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage(message) {
        log.posted.push(message as WorkerRequest);
        controller.handle(message as WorkerRequest);
      },
      terminate() {
        log.terminated = true;
        worker.onmessage = null;
      },
    };
    const controller = createSimulationController((response: WorkerResponse) => {
      setTimeout(() => worker.onmessage?.({ data: response } as MessageEvent<WorkerResponse>), 0);
    });
    return worker;
  };
}
const fresh = () => ({ terminated: false, posted: [] as WorkerRequest[] });

const plan: SocketPlan = {
  startLevel: 0,
  failure: "destroy",
  startValue: null,
  targetValue: 3,
  stages: [
    { fromLevel: 0, level: 1, kind: "addOption", chance: 0.6, ely: 10, materials: { "1": 1 }, valueRange: { min: 1, max: 5 } },
    { fromLevel: 1, level: 2, kind: "accumulate", chance: 0.5, ely: 20, materials: { "1": 2 }, valueRange: { min: 1, max: 5 } },
  ],
};

test("后台多轮：报告进度，结束时给出和直接计算一致的统计", async () => {
  const log = fresh();
  const progress: [number, number][] = [];
  const handle = runEngineInWorker(
    { config: buildSimConfig(plan), rounds: 500, seed: "client", prices: { "1": 100 } },
    (done, total) => progress.push([done, total]),
    inProcess(log),
  );
  const done = await handle.result;
  assert.ok(done);
  assert.equal(done.stats.rounds, 500);
  assert.equal(done.seed, "client");
  assert.equal(done.stats.costBasis, "value");
  assert.deepEqual(progress.at(-1), [500, 500]);
  assert.ok(progress.every(([finished, total]) => finished <= total && total === 500));
  assert.equal(log.terminated, true, "跑完就关掉 Worker");
  const direct = runSocket({ plan, rounds: 500, seed: "client", prices: { "1": 100 } });
  assert.deepEqual(done.stats, direct.stats);
});

test("镶嵌：后台带回最终等级与数值，和同步 runSocket 完全一致", async () => {
  const handle = runEngineInWorker(
    { config: buildSimConfig(plan), rounds: 300, seed: 7, socket: plan },
    undefined,
    inProcess(fresh()),
  );
  const done = await handle.result;
  assert.ok(done?.socket);
  const direct = runSocket({ plan, rounds: 300, seed: 7 });
  assert.deepEqual(done.socket.finalLevel, direct.finalLevel);
  assert.deepEqual(done.socket.finalValue, direct.finalValue);
  assert.deepEqual(done.socket.target, direct.target);
  assert.equal(done.socket.valueRounds, direct.valueRounds);
});

test("取消：得到 null、Worker 被关掉，不会再收到结果", async () => {
  const log = fresh();
  const handle = runEngineInWorker(
    { config: buildSimConfig(plan), rounds: 100_000, seed: 1 },
    undefined,
    inProcess(log),
  );
  handle.cancel();
  assert.equal(await handle.result, null);
  assert.equal(log.terminated, true);
  // 再取消一次没有副作用
  handle.cancel();
});

test("配置不合法：后台报错，调用方拿到 reject 而不是半截结果", async () => {
  const handle = runEngineInWorker(
    { config: { stages: [], limit: 10 }, rounds: 10 },
    undefined,
    inProcess(fresh()),
  );
  await assert.rejects(handle.result, /至少需要一个阶段/);
});

const candidates: PoolCandidate[] = [
  { id: 1, weight: 10, type: 1, attributeId: 1, range: { min: 1, max: 5 } },
  { id: 2, weight: 10, type: 1, attributeId: 2, range: { min: 1, max: 5 } },
  { id: 3, weight: 0, type: 1, attributeId: 3, range: { min: 1, max: 5 } },
];

test("觉醒：每轮洗练到命中的次数，同一种子与直接模拟一致", async () => {
  const target = { attribute: "1:1", value: 5 };
  const handle = runAwakeningInWorker(
    { candidates, thresholds: [100, 50], target, rounds: 40, seed: "awake" },
    undefined,
    inProcess(fresh()),
  );
  const done = await handle.result;
  assert.ok(done);
  assert.equal(done.attempts.length, 40);
  assert.equal(done.limited, 0);
  const compiled = compileAwakening(candidates, [100, 50]);
  assert.ok(compiled.ok);
  const rng = createRng("awake");
  const expected = Array.from({ length: 40 }, () => simulateAwakening(compiled.model, target, rng).attempts);
  assert.deepEqual([...done.attempts], expected);
});

test("觉醒：不能模拟的池（权重全 0）后台直接报错", async () => {
  const handle = runAwakeningInWorker(
    {
      candidates: candidates.map((c) => ({ ...c, weight: 0 })),
      thresholds: [100],
      target: { attribute: "1:1", value: 1 },
      rounds: 5,
    },
    undefined,
    inProcess(fresh()),
  );
  await assert.rejects(handle.result, /权重全为 0/);
});

test("觉醒：取消后没有结果", async () => {
  const log = fresh();
  const handle = runAwakeningInWorker(
    { candidates, thresholds: [100], target: { attribute: "1:1", value: 5 }, rounds: 10_000 },
    undefined,
    inProcess(log),
  );
  handle.cancel();
  assert.equal(await handle.result, null);
  assert.equal(log.terminated, true);
});

test("觉醒：多个指定词条要同时出现，同一种子与直接模拟一致", async () => {
  const targets = [
    { attribute: "1:1", value: 3 },
    { attribute: "1:2", value: 2 },
  ];
  const handle = runAwakeningInWorker(
    { candidates, thresholds: [100, 50], target: targets, rounds: 30, seed: "awake-multi" },
    undefined,
    inProcess(fresh()),
  );
  const done = await handle.result;
  assert.ok(done);
  const compiled = compileAwakening(candidates, [100, 50]);
  assert.ok(compiled.ok);
  const rng = createRng("awake-multi");
  const expected = Array.from({ length: 30 }, () => simulateAwakening(compiled.model, targets, rng).attempts);
  assert.deepEqual([...done.attempts], expected);
});
