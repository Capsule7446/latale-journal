/**
 * 装备觉醒洗练的「推算模型」（纯逻辑，无界面）。
 *
 * 【推算，非官方】2026-12-05 用户裁决采用的展示算法；资料层只证实了配置（材料、Ely、四列门槛、
 * 候选权重与上下限），条数怎样组合、零权重行含义、去重与区间分布都未证（见 wiki-data
 * `docs/verified-reading-rules.md` B3）。所以这里的结果只是按下面规则的模拟，不是服内概率：
 *
 *   1. 一次洗练从第 1 条起逐条判定：第 N 条的成功率 = `countThresholdPercents[N-1] / 100`；
 *      某条失败，后面全部失败（一次洗练最多 `countThresholdPercents.length` 条）。
 *   2. 每一条在「尚未抽中、权重为正」的候选里按权重抽取（不放回）；同属性不重复，
 *      以 `(type, attributeId)` 判同属性，所以同池里同一属性的多行只会出现一次。
 *   3. 数值在候选的 `[min, max]` 内等概率取整数。
 *   4. 权重和为 0 的池不能模拟；零权重行（含 Check 2/3/4）在该模型里不会被抽中，
 *      这是模型的结果，不是「永不出」的结论。
 *
 * 不输出整轮命中率或平均洗练费；只做单次「洗练到命中」的随机模拟。
 */

import type { Rng } from "./rng.ts";

/** 单次模拟最多洗练次数，达到就停并标记（与强化的单轮上限同量级）。 */
export const AWAKENING_ATTEMPT_LIMIT = 100_000;

export interface PoolCandidate {
  id: number;
  weight: number;
  type: number;
  attributeId: number;
  range: { min: number; max: number };
}

export const attributeKey = (candidate: Pick<PoolCandidate, "type" | "attributeId">): string =>
  `${candidate.type}:${candidate.attributeId}`;

export interface DrawnEntry {
  /** 第几条（1 起）。 */
  position: number;
  candidateId: number;
  attribute: string;
  value: number;
}

/** 编译后的可模拟模型。 */
export interface AwakeningModel {
  /** 权重为正的候选（保持原顺序）。 */
  candidates: readonly PoolCandidate[];
  attributes: readonly string[];
  /** 与 `candidates` 同序：该候选所属属性在 `attributes` 里的下标。 */
  attributeIndex: Int32Array;
  weights: Float64Array;
  /** 第 N 条（0 起）的成功率，0～1。 */
  chances: Float64Array;
}

export type CompileFailure =
  | "noThresholds" // 条数门槛缺失
  | "zeroWeights" // Σ权重 = 0
  | "invertedRange" // 有权重的候选区间倒置
  | "invalidData"; // 权重或门槛不是有限数

export type CompileResult =
  | { ok: true; model: AwakeningModel }
  | { ok: false; reason: CompileFailure };

export const FAILURE_TEXT: Record<CompileFailure, string> = {
  noThresholds: "条数门槛缺失",
  zeroWeights: "候选池权重全为 0",
  invertedRange: "有权重的候选区间倒置（最小值大于最大值）",
  invalidData: "权重或门槛不是有效数字",
};

export function compileAwakening(
  candidates: readonly PoolCandidate[],
  thresholdPercents: readonly number[],
): CompileResult {
  if (thresholdPercents.length === 0) return { ok: false, reason: "noThresholds" };
  if (
    thresholdPercents.some((p) => !Number.isFinite(p)) ||
    candidates.some((c) => !Number.isFinite(c.weight) || c.weight < 0)
  ) {
    return { ok: false, reason: "invalidData" };
  }
  const positive = candidates.filter((c) => c.weight > 0);
  if (positive.length === 0) return { ok: false, reason: "zeroWeights" };
  if (positive.some((c) => c.range.min > c.range.max)) return { ok: false, reason: "invertedRange" };

  const attributes: string[] = [];
  const index = new Map<string, number>();
  const attributeIndex = new Int32Array(positive.length);
  positive.forEach((candidate, i) => {
    const key = attributeKey(candidate);
    let at = index.get(key);
    if (at === undefined) {
      at = attributes.length;
      attributes.push(key);
      index.set(key, at);
    }
    attributeIndex[i] = at;
  });
  return {
    ok: true,
    model: {
      candidates: positive,
      attributes,
      attributeIndex,
      weights: Float64Array.from(positive, (c) => c.weight),
      chances: Float64Array.from(thresholdPercents, (p) => Math.min(1, Math.max(0, p / 100))),
    },
  };
}

/** 一个可选的目标属性：该属性在池里所有正权重行的数值范围并集。 */
export interface TargetAttribute {
  attribute: string;
  /** 该属性正权重行里最小的下限、最大的上限。 */
  min: number;
  max: number;
  /** 用于取显示名的第一条候选。 */
  first: PoolCandidate;
}

export function targetAttributes(model: AwakeningModel): TargetAttribute[] {
  const out = new Map<string, TargetAttribute>();
  for (const candidate of model.candidates) {
    const key = attributeKey(candidate);
    const found = out.get(key);
    if (!found) {
      out.set(key, {
        attribute: key,
        min: candidate.range.min,
        max: candidate.range.max,
        first: candidate,
      });
    } else {
      found.min = Math.min(found.min, candidate.range.min);
      found.max = Math.max(found.max, candidate.range.max);
    }
  }
  return [...out.values()];
}

/** 区间内等概率取整数（含两端）。 */
export function drawInteger(min: number, max: number, rng: Rng): number {
  return min + Math.min(max - min, Math.floor(rng() * (max - min + 1)));
}

/**
 * 洗练一次：返回抽到的条目（1～N 条；第 1 条的门槛不是 100% 时可能 0 条）。
 */
export function rollOnce(model: AwakeningModel, rng: Rng): DrawnEntry[] {
  const { candidates, weights, attributeIndex, chances } = model;
  const blocked = new Uint8Array(model.attributes.length);
  const entries: DrawnEntry[] = [];
  for (let n = 0; n < chances.length; n += 1) {
    const chance = chances[n]!;
    if (chance < 1 && !(rng() < chance)) break; // 这一条失败，后面全失败
    let total = 0;
    for (let i = 0; i < candidates.length; i += 1) {
      if (!blocked[attributeIndex[i]!]) total += weights[i]!;
    }
    if (total <= 0) break; // 没有剩余可抽的属性
    let pick = rng() * total;
    let chosen = -1;
    for (let i = 0; i < candidates.length; i += 1) {
      if (blocked[attributeIndex[i]!]) continue;
      chosen = i; // 兜底：浮点误差时落在最后一个可选项
      pick -= weights[i]!;
      if (pick < 0) break;
    }
    const candidate = candidates[chosen]!;
    blocked[attributeIndex[chosen]!] = 1;
    entries.push({
      position: n + 1,
      candidateId: candidate.id,
      attribute: attributeKey(candidate),
      value: drawInteger(candidate.range.min, candidate.range.max, rng),
    });
  }
  return entries;
}

export interface AwakeningTarget {
  attribute: string;
  /** 至少达到的数值。 */
  value: number;
}

export interface AwakeningRun {
  status: "hit" | "limit";
  /** 洗练次数（命中那一次也计入）。 */
  attempts: number;
  /** 最后一次洗练的全部条目；命中时即命中的那一次。 */
  last: DrawnEntry[];
}

/** 重复洗练直到出现「目标属性且数值不低于目标」，或达到上限。 */
export function simulateAwakening(
  model: AwakeningModel,
  target: AwakeningTarget,
  rng: Rng,
  limit: number = AWAKENING_ATTEMPT_LIMIT,
): AwakeningRun {
  let attempts = 0;
  let last: DrawnEntry[] = [];
  while (attempts < limit) {
    attempts += 1;
    last = rollOnce(model, rng);
    if (last.some((e) => e.attribute === target.attribute && e.value >= target.value)) {
      return { status: "hit", attempts, last };
    }
  }
  return { status: "limit", attempts, last };
}

/** 目标是否可能被抽到：属性存在且目标不超过该属性的最大值。 */
export function targetReachable(model: AwakeningModel, target: AwakeningTarget): boolean {
  return targetAttributes(model).some((a) => a.attribute === target.attribute && target.value <= a.max);
}
