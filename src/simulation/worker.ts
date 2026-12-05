/**
 * Web Worker 入口：多轮模拟在后台跑，分块让出线程以便报告进度、响应取消。
 *
 * 协议（主线程 ⇄ Worker）：
 *   → { type: "run", id, config, rounds, seed?, prices?, buckets? }
 *   → { type: "cancel", id }
 *   ← { type: "progress", id, done, total }
 *   ← { type: "done", id, seed, stats }        // 只在全部跑完时发
 *   ← { type: "cancelled", id }                // 取消后只发这一条，不发任何结果
 *   ← { type: "error", id, message }
 *
 * 取消：Worker 在每个时间片之间让出线程处理消息；收到取消后丢弃已跑的轮次，
 * 不发 `done`。新的 `run` 会先取消正在跑的那次。
 *
 * 控制器 `createSimulationController` 与运行环境无关，测试里直接注入 `post`。
 * 只有真的运行在 Worker 里时才挂 `onmessage`，所以在主线程 / Node 里导入本文件没有副作用。
 */

import {
  compileModel,
  createSeries,
  runRounds,
  type SimConfig,
} from "./engine.ts";
import { createRng, randomSeed, type Seed } from "./rng.ts";
import { summarizeSeries, type SeriesStats } from "./stats.ts";

export interface RunRequest {
  type: "run";
  id: number;
  config: SimConfig;
  rounds: number;
  /** 不传则随机取一个，并在 `done` 里带回，便于复现。 */
  seed?: Seed;
  prices?: Record<string, number | undefined>;
  buckets?: number;
}

export interface CancelRequest {
  type: "cancel";
  id: number;
}

export type WorkerRequest = RunRequest | CancelRequest;

export type WorkerResponse =
  | { type: "progress"; id: number; done: number; total: number }
  | { type: "done"; id: number; seed: Seed; stats: SeriesStats }
  | { type: "cancelled"; id: number }
  | { type: "error"; id: number; message: string };

/** 每个时间片的目标时长（毫秒）。 */
const SLICE_MS = 16;

/** 让出线程，让已排队的消息（取消）先被处理。 */
function yieldToMessages(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export interface SimulationController {
  handle(message: WorkerRequest): void;
}

export function createSimulationController(
  post: (message: WorkerResponse) => void,
  now: () => number = () => performance.now(),
): SimulationController {
  /** 正在跑的那次的 id 与取消标记。 */
  let active: { id: number; cancelled: boolean } | null = null;

  async function run(request: RunRequest): Promise<void> {
    if (active) active.cancelled = true;
    const token = { id: request.id, cancelled: false };
    active = token;
    try {
      const model = compileModel(request.config);
      const seed = request.seed ?? randomSeed();
      const rng = createRng(seed);
      const series = createSeries(model, request.rounds);
      const scratch = new Float64Array(model.stageCount);

      post({ type: "progress", id: request.id, done: 0, total: series.rounds });
      while (series.filled < series.rounds) {
        const sliceEnd = now() + SLICE_MS;
        do {
          runRounds(model, rng, series, 1, scratch);
        } while (series.filled < series.rounds && now() < sliceEnd);

        post({ type: "progress", id: request.id, done: series.filled, total: series.rounds });
        await yieldToMessages();
        if (token.cancelled) {
          post({ type: "cancelled", id: request.id });
          return;
        }
      }

      const stats = summarizeSeries(model, series, {
        prices: request.prices,
        buckets: request.buckets,
      });
      post({ type: "done", id: request.id, seed, stats });
    } catch (error) {
      if (!token.cancelled) {
        post({
          type: "error",
          id: request.id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    } finally {
      if (active === token) active = null;
    }
  }

  return {
    handle(message) {
      if (message.type === "run") {
        void run(message);
      } else if (message.type === "cancel" && active && active.id === message.id) {
        active.cancelled = true;
      }
    },
  };
}

// 只在真正的 Worker 环境里接线；主线程、Node 导入时不执行。
declare const WorkerGlobalScope: (abstract new () => object) | undefined;
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  const scope = self as unknown as {
    postMessage(message: WorkerResponse): void;
    onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  };
  const controller = createSimulationController((message) => scope.postMessage(message));
  scope.onmessage = (event) => controller.handle(event.data);
}
