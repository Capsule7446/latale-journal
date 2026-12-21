/**
 * 强化／升阶（含燃练）的阶梯模拟核心（纯逻辑，无界面、无 DOM）。
 * 镶嵌、觉醒各有自己的模型，不走这里：镶嵌（enchant.ts）的成功率随剩余耐久逐次变化，每级要记数值、
 * 降级时回到那一级的数值，成功后还要抽人品爆发，每阶固定概率的阶梯放不下这些状态；觉醒（awakening.ts）
 * 一次洗练按权重抽多条词条，没有逐阶升级。
 *
 * 模型：一条“阶梯”。位置 p（0 起）表示当前所在阶，`stages[p]` 是从 p 升到 p+1 的一次尝试；
 * 升到 `stages.length` 即完成。每次尝试：
 *   1. 无论成败，扣该阶的材料与 Ely；
 *   2. 以“有效概率”抽一次：成功进 p+1；失败按该阶 `onFail` 处理。
 *
 * 有效概率 = clamp(基础概率 + 加成, 0, 1)：加成与基础概率都用 0～1 的小数，
 * 例如 60% 加 5% 为 `0.6 + 0.05`，超过 100% 按 100% 算。
 * 引擎不负责“新主件”的成本：失败后果为“主件消失、从头再来”时，重新开始的主件
 * 由调用方写进第 0 阶的材料里，引擎只把位置放回起点。
 */

import type { Rng } from "./rng.ts";

/** 强化单轮上限：100,000 次尝试。 */
export const ENHANCE_ATTEMPT_LIMIT = 100_000;
/** 镶嵌单轮上限：10,000,000 次操作。 */
export const SOCKET_OPERATION_LIMIT = 10_000_000;
/** 多轮模拟的轮数上限（防止误传超大数撑爆内存）；界面可选的轮数见 SimParts.tsx 的 `ROUND_CHOICES`、`DEFAULT_SIM_ROUNDS`。 */
export const MAX_ROUNDS = 100_000;

export type FailOutcome =
  /** 留在本阶，下次继续试。 */
  | { kind: "stay" }
  /** 降到指定阶（0 起，必须在 0 到最后一阶之间），例如“失败仍是前一阶”。 */
  | { kind: "fallback"; to: number }
  /** 主件消失，从起点重新开始。 */
  | { kind: "restart" }
  /** 装备损坏，本轮结束。 */
  | { kind: "destroy" };

export interface StageConfig {
  /** 基础成功率，0～1。 */
  chance: number;
  /** 每次尝试消耗的材料：材料键 → 数量。同名材料不合并由调用方保证（同键相加）。 */
  materials?: Record<string, number>;
  /** 每次尝试花费的 Ely。 */
  ely?: number;
  onFail: FailOutcome;
}

export interface SimConfig {
  stages: readonly StageConfig[];
  /** 成功率加成，0～1 小数，默认 0。 */
  bonus?: number;
  /** 单轮最多尝试次数，达到就停并标记；强化与镶嵌的取值见上面的常量。 */
  limit: number;
  /** 起点（0 起），默认 0；“从头再来”也回到这里。 */
  startAt?: number;
}

export type RoundStatus = "completed" | "destroyed" | "limit";

export interface RoundResult {
  status: RoundStatus;
  /** 总尝试次数（= 成功 + 失败）。 */
  attempts: number;
  successes: number;
  failures: number;
  ely: number;
  /** 各材料总用量；只含配置里出现过的材料键。 */
  materials: Record<string, number>;
  /** 结束时所在阶（completed 时等于阶数）。 */
  finalStage: number;
}

/** 校验并预处理后的模型，可复用于多轮。 */
export interface CompiledModel {
  stageCount: number;
  startAt: number;
  limit: number;
  /** 含加成并截到 [0,1] 的有效概率。 */
  chances: Float64Array;
  /** 失败处理：0 留在本阶 / 1 降到 failTo / 2 从头 / 3 损坏。 */
  failKinds: Uint8Array;
  failTo: Int32Array;
  elyCosts: Float64Array;
  materialKeys: readonly string[];
  /** 行 = 阶，列 = 材料，行优先。 */
  materialCosts: Float64Array;
}

const FAIL_STAY = 0;
const FAIL_FALLBACK = 1;
const FAIL_RESTART = 2;
const FAIL_DESTROY = 3;

/** 基础概率加上加成，超过 100% 按 100% 算，低于 0 按 0 算。 */
export function effectiveChance(base: number, bonus = 0): number {
  const value = base + bonus;
  return value >= 1 ? 1 : value <= 0 ? 0 : value;
}

function assertNumber(value: unknown, label: string, min: number): asserts value is number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min) {
    throw new RangeError(`${label}必须是不小于 ${min} 的有限数字，收到 ${String(value)}`);
  }
}

function assertInteger(value: unknown, label: string, min: number): asserts value is number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
    throw new RangeError(`${label}必须是不小于 ${min} 的整数，收到 ${String(value)}`);
  }
}

/** 校验配置并生成可重复使用的模型；不合法抛 `RangeError`。 */
export function compileModel(config: SimConfig): CompiledModel {
  const stageCount = config.stages?.length ?? 0;
  if (stageCount < 1) throw new RangeError("至少需要一个阶段");
  assertInteger(config.limit, "单轮上限", 1);
  const startAt = config.startAt ?? 0;
  assertInteger(startAt, "起点", 0);
  if (startAt >= stageCount) throw new RangeError("起点必须在阶段范围内");
  const bonus = config.bonus ?? 0;
  if (typeof bonus !== "number" || !Number.isFinite(bonus)) {
    throw new RangeError(`加成必须是有限数字，收到 ${String(bonus)}`);
  }

  const keyIndex = new Map<string, number>();
  for (const stage of config.stages) {
    for (const key of Object.keys(stage.materials ?? {})) {
      if (!keyIndex.has(key)) keyIndex.set(key, keyIndex.size);
    }
  }
  const materialCount = keyIndex.size;

  const chances = new Float64Array(stageCount);
  const failKinds = new Uint8Array(stageCount);
  const failTo = new Int32Array(stageCount);
  const elyCosts = new Float64Array(stageCount);
  const materialCosts = new Float64Array(stageCount * materialCount);

  config.stages.forEach((stage, p) => {
    assertNumber(stage.chance, `第 ${p} 阶成功率`, 0);
    if (stage.chance > 1) throw new RangeError(`第 ${p} 阶成功率不能超过 1，收到 ${stage.chance}`);
    chances[p] = effectiveChance(stage.chance, bonus);
    const ely = stage.ely ?? 0;
    assertNumber(ely, `第 ${p} 阶 Ely`, 0);
    elyCosts[p] = ely;
    for (const [key, qty] of Object.entries(stage.materials ?? {})) {
      assertNumber(qty, `第 ${p} 阶材料 ${key} 的数量`, 0);
      materialCosts[p * materialCount + keyIndex.get(key)!] = qty;
    }
    const fail = stage.onFail;
    switch (fail?.kind) {
      case "stay":
        failKinds[p] = FAIL_STAY;
        break;
      case "restart":
        failKinds[p] = FAIL_RESTART;
        break;
      case "destroy":
        failKinds[p] = FAIL_DESTROY;
        break;
      case "fallback":
        assertInteger(fail.to, `第 ${p} 阶失败降到的阶`, 0);
        if (fail.to >= stageCount) throw new RangeError(`第 ${p} 阶失败降到的阶超出范围`);
        failKinds[p] = FAIL_FALLBACK;
        failTo[p] = fail.to;
        break;
      default:
        throw new RangeError(`第 ${p} 阶缺少有效的失败后果`);
    }
  });

  return {
    stageCount,
    startAt,
    limit: config.limit,
    chances,
    failKinds,
    failTo,
    elyCosts,
    materialKeys: [...keyIndex.keys()],
    materialCosts,
  };
}

/** 一轮的紧凑结果；材料用量写在 `materials`（长度 = 材料数）。 */
export interface RoundCore {
  status: RoundStatus;
  attempts: number;
  successes: number;
  /** 失败后降到别的阶的次数（失败后果是「降到某阶」，不含留在本阶、从头再来）。 */
  downgrades: number;
  ely: number;
  finalStage: number;
}

/**
 * 跑一轮，把材料用量累加进 `materialsOut`（调用方事先清零，长度 = 材料数）。
 * `stageAttempts` 是复用的临时数组（长度 = 阶数），本函数会先清零。
 */
export function runRoundInto(
  model: CompiledModel,
  rng: Rng,
  stageAttempts: Float64Array,
  materialsOut: Float64Array,
  materialsOffset = 0,
): RoundCore {
  const { stageCount, limit, chances, failKinds, failTo } = model;
  stageAttempts.fill(0);
  let p = model.startAt;
  let attempts = 0;
  let successes = 0;
  let downgrades = 0;
  let destroyed = false;

  while (p < stageCount && attempts < limit) {
    attempts += 1;
    stageAttempts[p]! += 1;
    if (rng() < chances[p]!) {
      successes += 1;
      p += 1;
      continue;
    }
    const kind = failKinds[p]!;
    if (kind === FAIL_STAY) continue;
    if (kind === FAIL_FALLBACK) {
      if (failTo[p]! !== p) downgrades += 1;
      p = failTo[p]!;
    } else if (kind === FAIL_RESTART) p = model.startAt;
    else {
      destroyed = true;
      break;
    }
  }

  let ely = 0;
  const materialCount = model.materialKeys.length;
  for (let s = 0; s < stageCount; s += 1) {
    const n = stageAttempts[s]!;
    if (n === 0) continue;
    ely += n * model.elyCosts[s]!;
    for (let m = 0; m < materialCount; m += 1) {
      materialsOut[materialsOffset + m]! += n * model.materialCosts[s * materialCount + m]!;
    }
  }

  const status: RoundStatus = destroyed ? "destroyed" : p >= stageCount ? "completed" : "limit";
  return { status, attempts, successes, downgrades, ely, finalStage: p };
}

/** 跑一轮并返回完整结果（单次模拟用）。`model` 可以是配置或已编译的模型。 */
export function simulateRound(model: SimConfig | CompiledModel, rng: Rng): RoundResult {
  const compiled = "chances" in model ? model : compileModel(model);
  const usage = new Float64Array(compiled.materialKeys.length);
  const core = runRoundInto(compiled, rng, new Float64Array(compiled.stageCount), usage);
  return {
    status: core.status,
    attempts: core.attempts,
    successes: core.successes,
    failures: core.attempts - core.successes,
    ely: core.ely,
    materials: Object.fromEntries(compiled.materialKeys.map((key, m) => [key, usage[m]!])),
    finalStage: core.finalStage,
  };
}

/** 多轮的按列存储：第 i 轮的数据在各数组的下标 i（材料为 i * 材料数 + m）。 */
export interface RoundSeries {
  rounds: number;
  /** 已写入的轮数。 */
  filled: number;
  attempts: Float64Array;
  successes: Float64Array;
  downgrades: Float64Array;
  ely: Float64Array;
  /** 0 completed / 1 destroyed / 2 limit。 */
  status: Uint8Array;
  materials: Float64Array;
  /** 各阶在已跑轮次里的尝试次数合计（长度 = 阶数）。 */
  stageAttempts: Float64Array;
}

export const STATUS_CODES: readonly RoundStatus[] = ["completed", "destroyed", "limit"];

export function createSeries(model: CompiledModel, rounds: number): RoundSeries {
  assertInteger(rounds, "轮数", 1);
  if (rounds > MAX_ROUNDS) throw new RangeError(`轮数不能超过 ${MAX_ROUNDS}`);
  return {
    rounds,
    filled: 0,
    attempts: new Float64Array(rounds),
    successes: new Float64Array(rounds),
    downgrades: new Float64Array(rounds),
    ely: new Float64Array(rounds),
    status: new Uint8Array(rounds),
    materials: new Float64Array(rounds * model.materialKeys.length),
    stageAttempts: new Float64Array(model.stageCount),
  };
}

/** 接着 `series.filled` 往后跑最多 `count` 轮，返回实际跑的轮数。 */
export function runRounds(
  model: CompiledModel,
  rng: Rng,
  series: RoundSeries,
  count: number,
  scratch: Float64Array = new Float64Array(model.stageCount),
): number {
  const n = Math.min(count, series.rounds - series.filled);
  const materialCount = model.materialKeys.length;
  for (let k = 0; k < n; k += 1) {
    const i = series.filled + k;
    const core = runRoundInto(model, rng, scratch, series.materials, i * materialCount);
    series.attempts[i] = core.attempts;
    series.successes[i] = core.successes;
    series.downgrades[i] = core.downgrades;
    series.ely[i] = core.ely;
    series.status[i] = STATUS_CODES.indexOf(core.status);
    for (let s = 0; s < model.stageCount; s += 1) series.stageAttempts[s]! += scratch[s]!;
  }
  series.filled += n;
  return n;
}
