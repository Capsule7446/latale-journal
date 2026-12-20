/**
 * Web Worker 入口：多轮模拟在后台跑，分块让出线程以便报告进度、响应取消。
 *
 * 协议（主线程 ⇄ Worker）：
 *   → { type: "run", id, config, rounds, seed?, prices?, buckets? }
 *   → { type: "cancel", id }
 *   → { type: "stop", id }
 *   ← { type: "progress", id, done, total, partial? }   // partial：已跑轮次的统计（隔一小段时间带一次）
 *   ← { type: "done", id, seed, stats, stopped? }        // 跑完，或被「停止」打断（stopped，stats 只含已跑的轮次）
 *   ← { type: "cancelled", id }                // 取消后只发这一条，不发任何结果
 *   ← { type: "error", id, message }
 *
 * 取消：Worker 在每个时间片之间让出线程处理消息；收到取消后丢弃已跑的轮次，
 * 不发 `done`。新的 `run` 会先取消正在跑的那次。
 * 停止（2026-12-10 起）：保留已跑的轮次，把它们当作结果发回；一轮也没跑完则同取消。
 *
 * 控制器 `createSimulationController` 与运行环境无关，测试里直接注入 `post`。
 * 只有真的运行在 Worker 里时才挂 `onmessage`，所以在主线程 / Node 里导入本文件没有副作用。
 */

import {
  FAILURE_TEXT,
  compileAwakening,
  simulateAwakening,
  type AwakeningTarget,
  type PoolCandidate,
} from "./awakening.ts";
import {
  MAX_ROUNDS,
  compileModel,
  createSeries,
  runRounds,
  type SimConfig,
} from "./engine.ts";
import {
  compileEnchant,
  createEnchantSeries,
  runEnchantRounds,
  summarizeEnchant,
  type EnchantLogLine,
  type EnchantPlan,
  type EnchantStats,
} from "./enchant.ts";
import { createRng, randomSeed, type Seed } from "./rng.ts";
import { socketExtras, type SocketExtras, type SocketPlan } from "./socket.ts";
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
  /** 镶嵌：跑完后再按每轮成功次数补抽数值，结果放在 `done.socket`。 */
  socket?: SocketPlan;
}

/** 觉醒：每一轮是「洗练到命中（或到上限）」一次，返回每轮的洗练次数。 */
export interface AwakeningRunRequest {
  type: "run-awakening";
  id: number;
  candidates: PoolCandidate[];
  thresholds: number[];
  /** 一个或多个指定词条：一次洗练里同时满足才算命中。 */
  target: AwakeningTarget | AwakeningTarget[];
  rounds: number;
  seed?: Seed;
}

/** 觉醒：已跑轮次的洗练次数（每 100 ms 带一份），界面据此更新 KPI 与分布。 */
export interface AwakeningPartial {
  attempts: Float64Array;
  limited: number;
  /** 最近跑完的一轮的洗练次数。 */
  last: number;
}

/** 镶嵌（耐久度、人品爆发、失败后果）：见 enchant.ts。 */
export interface EnchantRunRequest {
  type: "run-enchant";
  id: number;
  plan: EnchantPlan;
  rounds: number;
  seed?: Seed;
  /** 单价：折算总值的统计（跑的时候用）。 */
  prices?: Record<string, number | undefined>;
}

export interface CancelRequest {
  type: "cancel";
  id: number;
}

/** 停止：保留已跑的轮次，当作结果发回（一轮也没跑完则同取消）。 */
export interface StopRequest {
  type: "stop";
  id: number;
}

export type WorkerRequest = RunRequest | AwakeningRunRequest | EnchantRunRequest | CancelRequest | StopRequest;

export type WorkerResponse =
  | {
      type: "progress";
      id: number;
      done: number;
      total: number;
      /** 已跑轮次的统计（隔一小段时间带一次），界面据此每跑完一批就更新。 */
      partial?: SeriesStats;
      /** 镶嵌：已跑轮次的统计。 */
      partialEnchant?: EnchantStats;
      /** 觉醒：已跑轮次的洗练次数。 */
      partialAwakening?: AwakeningPartial;
    }
  | {
      type: "done-enchant";
      id: number;
      seed: Seed;
      stats: EnchantStats;
      /** 第一轮的操作日志。 */
      log: readonly EnchantLogLine[];
      stopped?: boolean;
    }
  | {
      type: "done";
      id: number;
      seed: Seed;
      stats: SeriesStats;
      socket?: SocketExtras;
      /** 被「停止」打断：`stats.rounds` 是已跑的轮数，少于请求的轮数。 */
      stopped?: boolean;
    }
  | {
      type: "done-awakening";
      id: number;
      seed: Seed;
      /** 每轮洗练次数（停止时只含已跑的轮次）。 */
      attempts: Float64Array;
      /** 达到单次上限仍未命中的轮数。 */
      limited: number;
      stopped?: boolean;
    }
  | { type: "cancelled"; id: number }
  | { type: "error"; id: number; message: string };

/** 每个时间片的目标时长（毫秒）。 */
const SLICE_MS = 16;
/** 带「已跑轮次统计」的进度消息之间的最短间隔（毫秒）。 */
const PARTIAL_MS = 100;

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
  /** 正在跑的那次的 id、取消标记与停止标记。 */
  let active: { id: number; cancelled: boolean; stopped: boolean } | null = null;

  async function run(request: RunRequest): Promise<void> {
    if (active) active.cancelled = true;
    const token = { id: request.id, cancelled: false, stopped: false };
    active = token;
    try {
      const model = compileModel(request.config);
      const seed = request.seed ?? randomSeed();
      const rng = createRng(seed);
      const series = createSeries(model, request.rounds);
      const scratch = new Float64Array(model.stageCount);
      let lastPartial = now();

      post({ type: "progress", id: request.id, done: 0, total: series.rounds });
      while (series.filled < series.rounds) {
        const sliceEnd = now() + SLICE_MS;
        do {
          runRounds(model, rng, series, 1, scratch);
        } while (series.filled < series.rounds && now() < sliceEnd);

        // 每跑完一批就带一份已跑轮次的统计，界面据此更新；统计要排序，所以隔 PARTIAL_MS 才算一次。
        const sendPartial = series.filled < series.rounds && now() - lastPartial >= PARTIAL_MS;
        if (sendPartial) lastPartial = now();
        post({
          type: "progress",
          id: request.id,
          done: series.filled,
          total: series.rounds,
          ...(sendPartial
            ? { partial: summarizeSeries(model, series, { prices: request.prices, buckets: request.buckets }) }
            : {}),
        });
        await yieldToMessages();
        if (token.cancelled) {
          post({ type: "cancelled", id: request.id });
          return;
        }
        if (token.stopped) break;
      }

      if (series.filled === 0) {
        post({ type: "cancelled", id: request.id });
        return;
      }
      const stats = summarizeSeries(model, series, {
        prices: request.prices,
        buckets: request.buckets,
      });
      const stopped = series.filled < series.rounds;
      const socket = request.socket ? socketExtras(request.socket, seed, series) : undefined;
      post({
        type: "done",
        id: request.id,
        seed,
        stats,
        ...(socket ? { socket } : {}),
        ...(stopped ? { stopped } : {}),
      });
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

  async function runAwakening(request: AwakeningRunRequest): Promise<void> {
    if (active) active.cancelled = true;
    const token = { id: request.id, cancelled: false, stopped: false };
    active = token;
    try {
      if (!Number.isInteger(request.rounds) || request.rounds < 1 || request.rounds > MAX_ROUNDS) {
        throw new RangeError(`轮数必须是 1～${MAX_ROUNDS} 的整数`);
      }
      const compiled = compileAwakening(request.candidates, request.thresholds);
      if (!compiled.ok) throw new RangeError(FAILURE_TEXT[compiled.reason]);
      const seed = request.seed ?? randomSeed();
      const rng = createRng(seed);
      const attempts = new Float64Array(request.rounds);
      let finished = 0;
      let limited = 0;
      let lastPartial = now();

      post({ type: "progress", id: request.id, done: 0, total: request.rounds });
      while (finished < request.rounds) {
        const sliceEnd = now() + SLICE_MS;
        do {
          const run = simulateAwakening(compiled.model, request.target, rng);
          attempts[finished] = run.attempts;
          if (run.status === "limit") limited += 1;
          finished += 1;
        } while (finished < request.rounds && now() < sliceEnd);

        const sendPartial = finished < request.rounds && now() - lastPartial >= PARTIAL_MS;
        if (sendPartial) lastPartial = now();
        post({
          type: "progress",
          id: request.id,
          done: finished,
          total: request.rounds,
          ...(sendPartial
            ? { partialAwakening: { attempts: attempts.slice(0, finished), limited, last: attempts[finished - 1]! } }
            : {}),
        });
        await yieldToMessages();
        if (token.cancelled) {
          post({ type: "cancelled", id: request.id });
          return;
        }
        if (token.stopped) break;
      }
      if (finished === 0) {
        post({ type: "cancelled", id: request.id });
        return;
      }
      const stopped = finished < request.rounds;
      post({
        type: "done-awakening",
        id: request.id,
        seed,
        attempts: stopped ? attempts.slice(0, finished) : attempts,
        limited,
        ...(stopped ? { stopped } : {}),
      });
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

  async function runEnchant(request: EnchantRunRequest): Promise<void> {
    if (active) active.cancelled = true;
    const token = { id: request.id, cancelled: false, stopped: false };
    active = token;
    try {
      if (!Number.isInteger(request.rounds) || request.rounds < 1 || request.rounds > MAX_ROUNDS) {
        throw new RangeError(`轮数必须是 1～${MAX_ROUNDS} 的整数`);
      }
      const model = compileEnchant(request.plan);
      const seed = request.seed ?? randomSeed();
      const rng = createRng(seed);
      const series = createEnchantSeries(model, request.rounds);
      let lastPartial = now();

      post({ type: "progress", id: request.id, done: 0, total: series.rounds });
      while (series.filled < series.rounds) {
        const sliceEnd = now() + SLICE_MS;
        do {
          runEnchantRounds(model, rng, series, 1);
        } while (series.filled < series.rounds && now() < sliceEnd);

        const sendPartial = series.filled < series.rounds && now() - lastPartial >= PARTIAL_MS;
        if (sendPartial) lastPartial = now();
        post({
          type: "progress",
          id: request.id,
          done: series.filled,
          total: series.rounds,
          ...(sendPartial ? { partialEnchant: summarizeEnchant(model, series, request.prices) } : {}),
        });
        await yieldToMessages();
        if (token.cancelled) {
          post({ type: "cancelled", id: request.id });
          return;
        }
        if (token.stopped) break;
      }
      if (series.filled === 0) {
        post({ type: "cancelled", id: request.id });
        return;
      }
      const stopped = series.filled < series.rounds;
      post({
        type: "done-enchant",
        id: request.id,
        seed,
        stats: summarizeEnchant(model, series, request.prices),
        log: series.log,
        ...(stopped ? { stopped } : {}),
      });
    } catch (error) {
      if (!token.cancelled) {
        post({ type: "error", id: request.id, message: error instanceof Error ? error.message : String(error) });
      }
    } finally {
      if (active === token) active = null;
    }
  }

  return {
    handle(message) {
      if (message.type === "run") {
        void run(message);
      } else if (message.type === "run-enchant") {
        void runEnchant(message);
      } else if (message.type === "run-awakening") {
        void runAwakening(message);
      } else if (message.type === "cancel" && active && active.id === message.id) {
        active.cancelled = true;
      } else if (message.type === "stop" && active && active.id === message.id) {
        active.stopped = true;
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
