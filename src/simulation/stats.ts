/**
 * 多轮结果的统计：最少、中位数、90% 分位、最多，以及花费分布的分桶。
 *
 * 约定：
 * - 中位数：轮数为偶数时取中间两个的平均。
 * - 90% 分位：最近秩法，取升序第 ceil(0.9 × n) 个（n=10 时取第 9 个）。
 * - 分桶：在 [最少, 最多] 之间等宽分桶，最大值落入最后一桶；全部相同则只有一桶。
 */

import type { CompiledModel, RoundSeries } from "./engine.ts";
import { STATUS_CODES } from "./engine.ts";

export interface Summary {
  min: number;
  median: number;
  p90: number;
  max: number;
  mean: number;
}

export interface Bucket {
  /** 含。 */
  from: number;
  /** 不含；最后一桶含。 */
  to: number;
  count: number;
}

export const DEFAULT_BUCKETS = 20;

function sortedCopy(values: ArrayLike<number>): Float64Array {
  const sorted = Float64Array.from(values);
  sorted.sort();
  return sorted;
}

/** 对已升序的数组取分位（最近秩法）。`q` 在 (0,1]。 */
export function percentileSorted(sorted: ArrayLike<number>, q: number): number {
  if (sorted.length === 0) throw new RangeError("没有数据");
  const rank = Math.max(1, Math.ceil(q * sorted.length - 1e-9));
  return sorted[Math.min(rank, sorted.length) - 1]!;
}

export function summarize(values: ArrayLike<number>): Summary {
  const n = values.length;
  if (n === 0) throw new RangeError("没有数据");
  const sorted = sortedCopy(values);
  const mid = n >> 1;
  const median = n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  let sum = 0;
  for (let i = 0; i < n; i += 1) sum += sorted[i]!;
  return {
    min: sorted[0]!,
    median,
    p90: percentileSorted(sorted, 0.9),
    max: sorted[n - 1]!,
    mean: sum / n,
  };
}

export function histogram(values: ArrayLike<number>, bucketCount = DEFAULT_BUCKETS): Bucket[] {
  const n = values.length;
  if (n === 0) throw new RangeError("没有数据");
  if (!Number.isInteger(bucketCount) || bucketCount < 1) {
    throw new RangeError("分桶数必须是正整数");
  }
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i += 1) {
    const v = values[i]!;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (min === max) return [{ from: min, to: max, count: n }];

  const width = (max - min) / bucketCount;
  const buckets: Bucket[] = Array.from({ length: bucketCount }, (_, b) => ({
    from: min + b * width,
    to: b === bucketCount - 1 ? max : min + (b + 1) * width,
    count: 0,
  }));
  for (let i = 0; i < n; i += 1) {
    const b = Math.min(bucketCount - 1, Math.floor((values[i]! - min) / width));
    buckets[b]!.count += 1;
  }
  return buckets;
}

export interface SeriesStats {
  rounds: number;
  /** 各结束状态的轮数。 */
  status: { completed: number; destroyed: number; limit: number };
  /** 达到单轮上限的轮数大于 0 时为 true，界面据此提示。 */
  hitLimit: boolean;
  attempts: Summary;
  successes: Summary;
  /** 失败后降到别的阶的次数（每轮）。 */
  downgrades: Summary;
  /** 各阶每轮平均尝试次数（与配置的阶同序）。 */
  stageAttempts: number[];
  ely: Summary;
  /** 每种材料的单轮用量统计。 */
  materials: Record<string, Summary>;
  /**
   * 折算总值（Ely + Σ 材料用量 × 单价）的统计；未传 `prices` 时为 null。
   * 单价缺失或不是有限数字的材料视为“未定价”，列在 `unpriced`，不按 0 计入 `valueComplete`。
   */
  value: Summary | null;
  valueComplete: boolean;
  unpriced: string[];
  /** 花费分布分桶：折算总值齐全时按折算总值，否则按 Ely。 */
  costBuckets: Bucket[];
  costBasis: "value" | "ely";
  /** 每轮尝试次数的分桶：没有可比的花费（无 Ely 资料又有材料没定价）时，分布图改用它。 */
  attemptBuckets: Bucket[];
}

function column(series: RoundSeries, model: CompiledModel, m: number): Float64Array {
  const count = model.materialKeys.length;
  const out = new Float64Array(series.filled);
  for (let i = 0; i < series.filled; i += 1) out[i] = series.materials[i * count + m]!;
  return out;
}

/**
 * 汇总一批已跑完的轮次。`prices`：材料键 → 单价（Ely）。
 * 只对 `series.filled` 轮统计，调用方只应在全部跑完后调用（取消则不调用）。
 */
export function summarizeSeries(
  model: CompiledModel,
  series: RoundSeries,
  options: { prices?: Record<string, number | undefined>; buckets?: number } = {},
): SeriesStats {
  const n = series.filled;
  if (n === 0) throw new RangeError("没有数据");
  const attempts = series.attempts.subarray(0, n);
  const successes = series.successes.subarray(0, n);
  const ely = series.ely.subarray(0, n);

  const status = { completed: 0, destroyed: 0, limit: 0 };
  for (let i = 0; i < n; i += 1) status[STATUS_CODES[series.status[i]!]!] += 1;

  const materials: Record<string, Summary> = {};
  const columns: Float64Array[] = [];
  model.materialKeys.forEach((key, m) => {
    const col = column(series, model, m);
    columns.push(col);
    materials[key] = summarize(col);
  });

  let value: Summary | null = null;
  let valueComplete = false;
  const unpriced: string[] = [];
  let valueSeries: Float64Array | null = null;
  const prices = options.prices;
  if (prices) {
    valueSeries = Float64Array.from(ely);
    model.materialKeys.forEach((key, m) => {
      const price = prices[key];
      const used = materials[key]!.max > 0;
      if (typeof price !== "number" || !Number.isFinite(price)) {
        if (used) unpriced.push(key);
        return;
      }
      const col = columns[m]!;
      for (let i = 0; i < n; i += 1) valueSeries![i]! += col[i]! * price;
    });
    valueComplete = unpriced.length === 0;
    value = summarize(valueSeries);
  }

  const useValue = valueComplete && valueSeries !== null;
  return {
    rounds: n,
    status,
    hitLimit: status.limit > 0,
    attempts: summarize(attempts),
    successes: summarize(successes),
    downgrades: summarize(series.downgrades.subarray(0, n)),
    stageAttempts: Array.from(series.stageAttempts, (total) => total / n),
    ely: summarize(ely),
    materials,
    value,
    valueComplete,
    unpriced,
    costBuckets: histogram(useValue ? valueSeries! : ely, options.buckets),
    costBasis: useValue ? "value" : "ely",
    attemptBuckets: histogram(attempts, options.buckets),
  };
}
