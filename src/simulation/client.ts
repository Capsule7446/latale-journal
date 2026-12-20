/**
 * 主线程这一侧：把一次多轮模拟交给后台 Worker，汇报进度，可取消。
 *
 * 每次运行新开一个 Worker，结束或取消就 `terminate()`：取消后立刻停下，不会留下半截结果。
 * 协议与计算在 `worker.ts`，这里只管开关和转发，不含任何模拟规则。
 */

import type { EnchantStats } from "./enchant.ts";
import type { SeriesStats } from "./stats.ts";
import type { AwakeningPartial, AwakeningRunRequest, EnchantRunRequest, RunRequest, WorkerResponse } from "./worker.ts";

export type Progress<P = SeriesStats> = (done: number, total: number, partial?: P) => void;

export interface RunHandle<T> {
  /** 跑完或被停止得到结果；被取消得到 `null`；出错则 reject。 */
  result: Promise<T | null>;
  /** 取消：立刻停下，不留结果。 */
  cancel(): void;
  /** 停止：保留已跑的轮次，当作结果（`stopped` 为真）。 */
  stop(): void;
}

type EngineDone = Extract<WorkerResponse, { type: "done" }>;
type AwakeningDone = Extract<WorkerResponse, { type: "done-awakening" }>;

/** 测试可注入：给定入口，返回一个类似 Worker 的对象。 */
export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}
export type WorkerFactory = () => WorkerLike;

export const defaultWorkerFactory: WorkerFactory = () =>
  new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike;

export const workerSupported = () => typeof Worker !== "undefined";

function launch<T extends WorkerResponse, P = SeriesStats>(
  request: Omit<RunRequest | AwakeningRunRequest | EnchantRunRequest, "id">,
  doneType: T["type"],
  onProgress: Progress<P> | undefined,
  factory: WorkerFactory,
): RunHandle<T> {
  let worker: WorkerLike | null = null;
  let settle: (value: T | null) => void = () => {};
  let fail: (error: Error) => void = () => {};
  const result = new Promise<T | null>((resolve, reject) => {
    settle = resolve;
    fail = reject;
  });
  const finish = () => {
    worker?.terminate();
    worker = null;
  };
  try {
    worker = factory();
  } catch (error) {
    fail(error instanceof Error ? error : new Error(String(error)));
    return { result, cancel() {}, stop() {} };
  }
  const id = 1;
  worker.onmessage = (event) => {
    const message = event.data;
    if (message.id !== id) return;
    if (message.type === "progress")
      onProgress?.(
        message.done,
        message.total,
        (message.partial ?? message.partialEnchant ?? message.partialAwakening) as P | undefined,
      );
    else if (message.type === doneType) {
      finish();
      settle(message as T);
    } else if (message.type === "cancelled") {
      finish();
      settle(null);
    } else if (message.type === "error") {
      finish();
      fail(new Error(message.message));
    }
  };
  worker.onerror = (event) => {
    finish();
    fail(new Error(event.message || "后台计算出错"));
  };
  worker.postMessage({ ...request, id });
  return {
    result,
    cancel() {
      if (!worker) return;
      finish();
      settle(null);
    },
    stop() {
      // 让 Worker 把已跑的轮次当结果发回；它收不到（已结束）就什么也不做。
      worker?.postMessage({ type: "stop", id });
    },
  };
}

export function runEngineInWorker(
  request: Omit<RunRequest, "id" | "type">,
  onProgress?: Progress,
  factory: WorkerFactory = defaultWorkerFactory,
): RunHandle<EngineDone> {
  return launch<EngineDone>({ type: "run", ...request }, "done", onProgress, factory);
}

type EnchantDone = Extract<WorkerResponse, { type: "done-enchant" }>;

export function runEnchantInWorker(
  request: Omit<EnchantRunRequest, "id" | "type">,
  onProgress?: Progress<EnchantStats>,
  factory: WorkerFactory = defaultWorkerFactory,
): RunHandle<EnchantDone> {
  return launch<EnchantDone, EnchantStats>({ type: "run-enchant", ...request }, "done-enchant", onProgress, factory);
}

export function runAwakeningInWorker(
  request: Omit<AwakeningRunRequest, "id" | "type">,
  onProgress?: Progress<AwakeningPartial>,
  factory: WorkerFactory = defaultWorkerFactory,
): RunHandle<AwakeningDone> {
  return launch<AwakeningDone, AwakeningPartial>({ type: "run-awakening", ...request }, "done-awakening", onProgress, factory);
}
