/**
 * 镶嵌（拼图块 Lv1～10，普通）的随机模拟：把“等级阶梯”交给共用引擎，再按成功次数补抽词条数值。
 *
 * 模型（全部是按配置的模拟，不是服内概率）：
 * - 每个阶段是一次镶嵌操作，从 `fromLevel` 升到 `level`；无论成败都扣该阶的材料与 Ely。
 * - 成功率取资料里的配置区间内玩家选定的一个值，再加已勾选的成功率加成（引擎负责截到 100%）。
 * - 失败后果两种，都是玩家的选择：装备损坏、本轮结束（默认，黑月做法，未证）；或失败不损失、留在原级重试（未证）。
 *   没有任何“降级”“保底”“人品爆发”的分支，这些资料未证。
 * - 数值：添加词条（addOption）成功时在该级初始范围内均匀抽一个整数；累加（accumulate）成功时在本次操作区间内
 *   均匀抽一个整数加到旧值。“均匀”是模拟的假设，资料里没有分布，界面会标〔未证〕。
 *   初始数值没填就不算数值，不当 0。
 *
 * 引擎只管阶梯；数值由本模块按每轮的成功次数用另一路随机源补抽，所以相同种子仍能复现。
 */

import {
  SOCKET_OPERATION_LIMIT,
  compileModel,
  createSeries,
  effectiveChance,
  runRounds,
  type RoundSeries,
  type SimConfig,
} from "./engine.ts";
import { createRng, randomSeed, type Seed } from "./rng.ts";
import { summarize, summarizeSeries, type SeriesStats, type Summary } from "./stats.ts";

export type SocketFailure = "destroy" | "stay";
export type SocketStageKind = "addOption" | "accumulate";

export interface SocketStage {
  /** 这一阶开始时所在等级（0＝未镶嵌）。 */
  fromLevel: number;
  /** 成功后的等级。 */
  level: number;
  kind: SocketStageKind;
  /** 取定的基础成功率，0～1（不含加成）。 */
  chance: number;
  ely: number;
  /** 材料键（道具 ID 字符串；非公开道具用 `hidden:<槽>`）→ 每次操作的数量。 */
  materials: Record<string, number>;
  /** 成功时抽数值的整数闭区间：添加用初始范围，累加用本次操作区间。 */
  valueRange: { min: number; max: number };
}

export interface SocketPlan {
  startLevel: number;
  /** 从起点逐级到目标的阶段；`stages[0].fromLevel === startLevel`，之后每阶接上一阶的 `level`。 */
  stages: readonly SocketStage[];
  failure: SocketFailure;
  /** 起点是 Lv.0 时没有数值；起点 ≥ 1 且没填时为 null＝数值未知，不算数值。 */
  startValue: number | null;
  /** 可选目标数值；只在能算出数值时才有判断。 */
  targetValue: number | null;
}

/** 校验计划，不合法抛 `RangeError`。 */
export function validatePlan(plan: SocketPlan): void {
  if (plan.stages.length < 1) throw new RangeError("至少需要一个阶段");
  let at = plan.startLevel;
  plan.stages.forEach((stage, index) => {
    if (stage.fromLevel !== at) throw new RangeError(`第 ${index + 1} 阶没有接上前一阶`);
    if (stage.level <= stage.fromLevel) throw new RangeError(`第 ${index + 1} 阶必须升级`);
    if (!(stage.chance >= 0 && stage.chance <= 1)) throw new RangeError(`第 ${index + 1} 阶成功率必须在 0～1`);
    const { min, max } = stage.valueRange;
    if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
      throw new RangeError(`第 ${index + 1} 阶数值区间不合法`);
    }
    at = stage.level;
  });
  if (plan.startLevel === 0 && plan.stages[0]!.kind !== "addOption") {
    throw new RangeError("从未镶嵌开始，第一阶必须是添加词条");
  }
}

/** 引擎配置：每个阶段一步，失败后果统一。 */
export function buildSimConfig(plan: SocketPlan, bonus = 0): SimConfig {
  validatePlan(plan);
  return {
    stages: plan.stages.map((stage) => ({
      chance: stage.chance,
      ely: stage.ely,
      materials: stage.materials,
      onFail: plan.failure === "destroy" ? { kind: "destroy" } : { kind: "stay" },
    })),
    bonus,
    limit: SOCKET_OPERATION_LIMIT,
  };
}

/**
 * 一轮的期望操作次数（只用于挡掉明显跑不完的设置）。
 * 装备损坏：每阶最多一次，不超过阶数；留在原级：每阶期望 1/p，成功率为 0 时无穷大。
 */
export function expectedOperations(plan: SocketPlan, bonus = 0): number {
  if (plan.failure === "destroy") return plan.stages.length;
  let total = 0;
  for (const stage of plan.stages) {
    const p = effectiveChance(stage.chance, bonus);
    if (p <= 0) return Infinity;
    total += 1 / p;
  }
  return total;
}

/** 一次点击允许的预计总操作次数上限，超过就让玩家减少轮数。 */
export const SOCKET_TOTAL_BUDGET = 20_000_000;

/** 单次模拟的操作日志：每个走到的阶一行（该阶操作了几次、结果如何）。 */
export interface SocketLogLine {
  fromLevel: number;
  level: number;
  attempts: number;
  /** success＝升到 `level`；destroyed＝这一阶失败、装备损坏；limit＝达到操作上限停在这一阶。 */
  outcome: "success" | "destroyed" | "limit";
}

export interface SocketResult {
  seed: Seed;
  /** 实际跑完的轮数（被停止时少于请求的轮数）。 */
  rounds: number;
  /** 被「停止」打断：`rounds` 是已跑的轮数，`requested` 是原本要跑的轮数。 */
  stopped?: boolean;
  requested?: number;
  /** 只有单次模拟（1 轮）才有操作日志。 */
  log?: readonly SocketLogLine[];
  stats: SeriesStats;
  /** 每轮结束时的等级（装备损坏的轮次为损坏前所在等级）。 */
  finalLevel: Summary;
  /** 完成的轮次里可算出数值的最终数值；没有可算的轮次为 null。 */
  finalValue: Summary | null;
  /** 能算数值的完成轮数；0 时界面写“数值未知”。 */
  valueRounds: number;
  /** 填了目标数值且有可算轮次时：达到目标的轮数（只在完成的轮次里数）。 */
  target: { value: number; reached: number; of: number } | null;
}

const draw = (rng: () => number, min: number, max: number) =>
  min + Math.floor(rng() * (max - min + 1));

/** 阶梯之外的结果：每轮最终等级与数值。后台多轮与同步单次共用，所以同一种子结果一致。 */
export type SocketExtras = Pick<SocketResult, "finalLevel" | "finalValue" | "valueRounds" | "target">;

export function runSocket(options: {
  plan: SocketPlan;
  /** 成功率加成，0～1 小数。 */
  bonus?: number;
  rounds: number;
  seed?: Seed;
  prices?: Record<string, number | undefined>;
}): SocketResult {
  const { plan, rounds } = options;
  const bonus = options.bonus ?? 0;
  const model = compileModel(buildSimConfig(plan, bonus));
  const seed = options.seed ?? randomSeed();
  const series = createSeries(model, rounds);
  // 临时数组装的是最后一轮每阶的操作次数；只跑 1 轮时就是这一轮的操作日志。
  const scratch = new Float64Array(model.stageCount);
  runRounds(model, createRng(seed), series, rounds, scratch);
  const stats = summarizeSeries(model, series, { prices: options.prices });
  return {
    seed,
    rounds,
    ...(rounds === 1 ? { log: operationLog(plan, scratch, series.successes[0]!, series.status[0]!) } : {}),
    stats,
    ...socketExtras(plan, seed, series),
  };
}

/** 一轮的操作日志：按阶列出走到的阶；`climbed` 是这一轮成功升了几级，`status` 0 完成／1 损坏／2 达到上限。 */
function operationLog(
  plan: SocketPlan,
  stageAttempts: Float64Array,
  climbed: number,
  status: number,
): SocketLogLine[] {
  const lines: SocketLogLine[] = [];
  plan.stages.forEach((stage, index) => {
    const attempts = stageAttempts[index]!;
    if (attempts === 0) return;
    lines.push({
      fromLevel: stage.fromLevel,
      level: stage.level,
      attempts,
      outcome: index < climbed ? "success" : status === 1 ? "destroyed" : "limit",
    });
  });
  return lines;
}

/**
 * 按每轮的成功次数补抽数值。只依赖已跑完的轮次与种子，所以后台跑完后在 Worker 里调用即可。
 * 每阶成功恰好升一级，且失败不降级，所以第 i 轮成功 k 次就是升了前 k 个阶段。
 */
export function socketExtras(plan: SocketPlan, seed: Seed, series: RoundSeries): SocketExtras {
  const rounds = series.filled;
  const valueRng = createRng(`${seed}:value`);
  const finalLevels = new Float64Array(rounds);
  const values: number[] = [];
  let reached = 0;
  for (let i = 0; i < rounds; i += 1) {
    const climbed = series.successes[i]!;
    finalLevels[i] = climbed === 0 ? plan.startLevel : plan.stages[climbed - 1]!.level;
    let value = plan.startValue;
    for (let s = 0; s < climbed; s += 1) {
      const stage = plan.stages[s]!;
      const step = draw(valueRng, stage.valueRange.min, stage.valueRange.max);
      if (stage.kind === "addOption") value = step;
      else if (value !== null) value += step;
    }
    // 数值只对完成的轮次有意义；装备损坏没有最终数值，留在原级到上限的轮次也不算完成。
    const completed = series.status[i] === 0;
    if (completed && value !== null) {
      values.push(value);
      if (plan.targetValue !== null && value >= plan.targetValue) reached += 1;
    }
  }
  return {
    finalLevel: summarize(finalLevels),
    finalValue: values.length > 0 ? summarize(values) : null,
    valueRounds: values.length,
    target:
      plan.targetValue !== null && values.length > 0
        ? { value: plan.targetValue, reached, of: values.length }
        : null,
  };
}
