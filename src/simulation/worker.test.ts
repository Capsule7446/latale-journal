import test from "node:test";
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import { ENHANCE_ATTEMPT_LIMIT, type SimConfig } from "./engine.ts";
import {
  createSimulationController,
  type RunRequest,
  type WorkerRequest,
  type WorkerResponse,
} from "./worker.ts";

const helmet: SimConfig = {
  stages: [0.6, 0.5, 0.4, 0.35].map((chance) => ({
    chance,
    materials: { "1224101": 1, "迷城勇士之力": 10 },
    ely: 1000,
    onFail: { kind: "stay" as const },
  })),
  limit: ENHANCE_ATTEMPT_LIMIT,
};

/** 永远失败的重型配置：每轮要跑满上限，用来保证“跑到一半”。 */
const endless: SimConfig = {
  stages: [{ chance: 0, onFail: { kind: "stay" } }],
  limit: ENHANCE_ATTEMPT_LIMIT,
};

const run = (overrides: Partial<RunRequest> = {}): RunRequest => ({
  type: "run",
  id: 1,
  config: helmet,
  rounds: 1000,
  seed: 1224101,
  ...overrides,
});

/** 在同一进程里驱动控制器，收集全部输出直到 `until` 返回 true。 */
function drive(
  until: (messages: WorkerResponse[]) => boolean,
  script: (send: (m: WorkerRequest) => void, messages: WorkerResponse[]) => void,
): Promise<WorkerResponse[]> {
  return new Promise((resolve) => {
    const messages: WorkerResponse[] = [];
    const controller = createSimulationController((message) => {
      messages.push(message);
      if (until(messages)) resolve(messages);
      else script(controller.handle, messages);
    });
    script(controller.handle, messages);
  });
}

const terminal = (m: WorkerResponse) => m.type === "done" || m.type === "cancelled" || m.type === "error";

/** 直接驱动控制器并收集输出；`waitFor` 等到出现满足条件的消息（不靠固定等待）。 */
function collect() {
  const out: WorkerResponse[] = [];
  const waiters: Array<() => void> = [];
  const controller = createSimulationController((m) => {
    out.push(m);
    waiters.splice(0).forEach((w) => w());
  });
  const waitFor = async (predicate: (m: WorkerResponse) => boolean) => {
    while (!out.some(predicate)) await new Promise<void>((r) => waiters.push(r));
  };
  return { out, controller, waitFor };
}

test("controller: 1,000 rounds finish with progress and stats", async () => {
  const messages = await drive(
    (all) => all.some(terminal),
    (send, all) => {
      if (all.length === 0) send(run());
    },
  );
  const last = messages.at(-1)!;
  assert.equal(last.type, "done");
  if (last.type !== "done") return;
  assert.equal(last.seed, 1224101);
  assert.equal(last.stats.rounds, 1000);
  assert.equal(last.stats.status.completed, 1000);
  const progress = messages.filter((m) => m.type === "progress");
  assert.ok(progress.length >= 2);
  assert.deepEqual(progress[0], { type: "progress", id: 1, done: 0, total: 1000 });
  assert.deepEqual(progress.at(-1), { type: "progress", id: 1, done: 1000, total: 1000 });
});

test("controller: same seed gives identical stats, no seed reports the random one", async () => {
  const stats = async (seed?: number) => {
    const messages = await drive(
      (all) => all.some(terminal),
      (send, all) => {
        if (all.length === 0) send(run({ rounds: 200, seed }));
      },
    );
    const done = messages.find((m) => m.type === "done");
    assert.ok(done && done.type === "done");
    return done;
  };
  assert.deepEqual((await stats(5)).stats, (await stats(5)).stats);
  assert.notDeepEqual((await stats(5)).stats, (await stats(6)).stats);
  const random = await stats(undefined);
  assert.equal(typeof random.seed, "number");
});

test("controller: cancel mid-run emits cancelled and never a result", async () => {
  let cancelSent = false;
  const messages = await drive(
    (all) => all.some(terminal),
    (send, all) => {
      if (all.length === 0) send(run({ config: endless, rounds: 100_000 }));
      else if (!cancelSent && all.some((m) => m.type === "progress" && m.done > 0)) {
        cancelSent = true;
        send({ type: "cancel", id: 1 });
      }
    },
  );
  assert.equal(messages.at(-1)!.type, "cancelled");
  assert.ok(!messages.some((m) => m.type === "done"));
  // 取消发生在中途：没有跑完全部轮次。
  const lastProgress = messages.filter((m) => m.type === "progress").at(-1)!;
  assert.ok(lastProgress.type === "progress" && lastProgress.done < 100_000);
});

test("controller: stop mid-run keeps the finished rounds as the result (stopped)", async () => {
  let stopSent = false;
  const messages = await drive(
    (all) => all.some(terminal),
    (send, all) => {
      if (all.length === 0) send(run({ config: endless, rounds: 100_000 }));
      else if (!stopSent && all.some((m) => m.type === "progress" && m.done > 0)) {
        stopSent = true;
        send({ type: "stop", id: 1 });
      }
    },
  );
  const last = messages.at(-1)!;
  assert.equal(last.type, "done");
  if (last.type !== "done") return;
  assert.equal(last.stopped, true);
  assert.ok(last.stats.rounds > 0 && last.stats.rounds < 100_000, `rounds ${last.stats.rounds}`);
  // 停止发出时已跑的轮数，不会比最后一次进度少。
  const lastProgress = messages.filter((m) => m.type === "progress").at(-1)!;
  assert.ok(lastProgress.type === "progress" && lastProgress.done <= last.stats.rounds);
});

test("controller: progress carries stats of the rounds run so far while a long run goes on", async () => {
  // 收到第一份中间统计就停止，不必把 20,000 轮跑完。
  let stopSent = false;
  const messages = await drive(
    (all) => all.some(terminal),
    (send, all) => {
      if (all.length === 0) send(run({ config: endless, rounds: 20_000 }));
      else if (!stopSent && all.some((m) => m.type === "progress" && m.partial)) {
        stopSent = true;
        send({ type: "stop", id: 1 });
      }
    },
  );
  const partials = messages.flatMap((m) => (m.type === "progress" && m.partial ? [m.partial] : []));
  assert.ok(partials.length > 0, "跑得久时带已跑轮次的统计");
  assert.ok(partials.every((p) => p.rounds > 0 && p.rounds < 20_000));
});

test("controller: results never follow a cancel, even if it arrives late in the run", async () => {
  // 取消紧跟在 run 之后同步发出：第一个时间片结束后必须停下。
  const { out, controller, waitFor } = collect();
  controller.handle(run({ rounds: 100, config: helmet }));
  controller.handle({ type: "cancel", id: 1 });
  await waitFor(terminal);
  assert.ok(!out.some((m) => m.type === "done"));
  assert.equal(out.at(-1)!.type, "cancelled");
});

test("controller: a new run cancels the one in progress; cancel of another id is ignored", async () => {
  const { out, controller, waitFor } = collect();
  controller.handle(run({ id: 1, config: endless, rounds: 100_000 }));
  controller.handle({ type: "cancel", id: 99 }); // 无关 id，不影响
  controller.handle(run({ id: 2, rounds: 50 }));
  await waitFor((m) => terminal(m) && m.id === 2);
  assert.ok(out.some((m) => m.type === "cancelled" && m.id === 1));
  assert.ok(!out.some((m) => m.type === "done" && m.id === 1));
  assert.ok(out.some((m) => m.type === "done" && m.id === 2));
});

test("controller: invalid config reports an error instead of throwing", async () => {
  const messages = await drive(
    (all) => all.some(terminal),
    (send, all) => {
      if (all.length === 0) send(run({ config: { stages: [], limit: 10 } }));
    },
  );
  const last = messages.at(-1)!;
  assert.equal(last.type, "error");
});

// ---- 真正的 Worker（node:worker_threads）里跑同一份控制器 ----

const workerUrl = new URL("./worker.ts", import.meta.url).href;
const bridge = `
const { parentPort } = require("node:worker_threads");
import(${JSON.stringify(workerUrl)}).then(({ createSimulationController }) => {
  const controller = createSimulationController((m) => parentPort.postMessage(m));
  parentPort.on("message", (m) => controller.handle(m));
  parentPort.postMessage({ type: "ready" });
});
`;

function startWorker() {
  const worker = new Worker(bridge, { eval: true });
  const messages: Array<WorkerResponse | { type: "ready" }> = [];
  const waiters: Array<() => void> = [];
  worker.on("message", (m) => {
    messages.push(m);
    waiters.splice(0).forEach((w) => w());
  });
  worker.on("error", (e) => {
    throw e;
  });
  const waitFor = async (predicate: (m: (typeof messages)[number]) => boolean) => {
    while (!messages.some(predicate)) await new Promise<void>((r) => waiters.push(r));
  };
  return { worker, messages, waitFor };
}

test("real Worker: 1,000 rounds complete off the main thread", async () => {
  const { worker, messages, waitFor } = startWorker();
  try {
    await waitFor((m) => m.type === "ready");
    worker.postMessage(run());
    await waitFor((m) => m.type === "done");
    const done = messages.find((m) => m.type === "done")!;
    assert.ok(done.type === "done" && done.stats.rounds === 1000);
    assert.ok(messages.some((m) => m.type === "progress" && m.done === 1000));
  } finally {
    await worker.terminate();
  }
});

test("real Worker: cancelling mid-run produces no result", async () => {
  const { worker, messages, waitFor } = startWorker();
  try {
    await waitFor((m) => m.type === "ready");
    worker.postMessage(run({ config: endless, rounds: 100_000 }));
    await waitFor((m) => m.type === "progress" && m.done > 0);
    worker.postMessage({ type: "cancel", id: 1 });
    await waitFor((m) => m.type === "cancelled");
    // 确认之后也没有结果冒出来：再开一次（id 2）并取消，Worker 的消息按序到达，
    // 等到它的 cancelled 时，id 1 若有迟到的结果必然已经收到。
    worker.postMessage(run({ id: 2, config: endless, rounds: 100_000 }));
    worker.postMessage({ type: "cancel", id: 2 });
    await waitFor((m) => m.type === "cancelled" && m.id === 2);
    assert.ok(!messages.some((m) => m.type === "done"));
    assert.ok(!messages.some((m) => m.type === "error"));
  } finally {
    await worker.terminate();
  }
});

test("controller: awakening progress carries the attempts of the rounds finished so far", async () => {
  let clock = 0;
  const messages: WorkerResponse[] = [];
  await new Promise<void>((resolve) => {
    const controller = createSimulationController(
      (message) => {
        messages.push(message);
        if (message.type === "done-awakening") resolve();
      },
      () => (clock += 60),
    );
    controller.handle({
      type: "run-awakening",
      id: 1,
      candidates: [
        { id: 1, weight: 10, type: 1, attributeId: 1, range: { min: 1, max: 5 } },
        { id: 2, weight: 10, type: 1, attributeId: 2, range: { min: 1, max: 5 } },
      ],
      thresholds: [100, 50],
      target: [{ attribute: "1:1", value: 1 }],
      rounds: 40,
      seed: 7,
    });
  });
  const partials = messages.flatMap((m) => (m.type === "progress" && m.partialAwakening ? [{ done: m.done, ...m.partialAwakening }] : []));
  assert.ok(partials.length >= 1, "至少带一次已跑轮次的洗练次数");
  for (const partial of partials) {
    assert.equal(partial.attempts.length, partial.done);
    assert.equal(partial.last, partial.attempts[partial.attempts.length - 1]);
  }
  const done = messages.at(-1)!;
  assert.equal(done.type, "done-awakening");
});
