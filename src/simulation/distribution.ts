/**
 * 多次模拟后的花费分布：横轴是总花费，标出最少、中位数、90% 分位、最多。
 *
 * 横轴取法（INTERACTION 二）：用到的材料都有单价时按折算总值；否则按 Ely，并注明「未含未定价材料」。
 * 没有 Ely 资料（普通强化）又有材料没定价时没有可用的花费，如实说明，不画全零的图。
 */

import { histogram, summarize } from "./stats.ts";
import type { Bucket, SeriesStats, Summary } from "./stats.ts";

export interface DistributionData {
  basis: "value" | "ely";
  rounds: number;
  buckets: Bucket[];
  summary: Pick<Summary, "min" | "median" | "p90" | "max">;
  /** 横轴下方的说明；没有就不写。 */
  notes: string[];
}

export type DistributionResult =
  | { ok: true; data: DistributionData }
  | { ok: false; reason: string };

export const UNPRICED_NOTE = "未含未定价材料";

const pick = ({ min, median, p90, max }: Summary) => ({ min, median, p90, max });

/**
 * 从引擎的多轮统计取分布。`elyKnown`＝本版有 Ely 资料；false 时 Ely 全是 0（不是真的 0），
 * 折算总值只含材料。
 */
export function distributionOfStats(stats: SeriesStats, elyKnown = true): DistributionResult {
  const notes: string[] = [];
  if (stats.costBasis === "value" && stats.value) {
    if (!elyKnown) notes.push("只含材料，不含 Ely：本版资料没有这项");
    return {
      ok: true,
      data: { basis: "value", rounds: stats.rounds, buckets: stats.costBuckets, summary: pick(stats.value), notes },
    };
  }
  if (!elyKnown) {
    return { ok: false, reason: "有材料没填单价，且本版没有 Ely 资料，无法给出花费分布。填写材料单价后重新模拟。" };
  }
  notes.push(UNPRICED_NOTE);
  return {
    ok: true,
    data: { basis: "ely", rounds: stats.rounds, buckets: stats.costBuckets, summary: pick(stats.ely), notes },
  };
}

/** 觉醒：每轮的洗练次数乘以每次的花费。 */
export function distributionOfAttempts(
  attempts: ArrayLike<number>,
  cost: {
    ely: number;
    /** 每次洗练的材料：材料键为 null 表示非公开，没法定价。 */
    materials: readonly { key: string | null; count: number }[];
  },
  prices: Readonly<Record<string, number>>,
): DistributionResult {
  const rounds = attempts.length;
  let perAttemptValue = cost.ely;
  let complete = true;
  for (const material of cost.materials) {
    const price = material.key === null ? undefined : prices[material.key];
    if (price === undefined) complete = false;
    else perAttemptValue += price * material.count;
  }
  const perAttempt = complete ? perAttemptValue : cost.ely;
  if (!complete && cost.ely <= 0) {
    return { ok: false, reason: "有材料没填单价，每次洗练又没有 Ely，无法给出花费分布。填写材料单价后重新模拟。" };
  }
  const costs = Float64Array.from(attempts, (n) => n * perAttempt);
  return {
    ok: true,
    data: {
      basis: complete ? "value" : "ely",
      rounds,
      buckets: histogram(costs),
      summary: pick(summarize(costs)),
      notes: complete ? [] : [UNPRICED_NOTE],
    },
  };
}

/** 图上的横向位置（0～1）；最小等于最大时放中间。 */
export function positionOf(value: number, min: number, max: number): number {
  return max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0.5;
}
