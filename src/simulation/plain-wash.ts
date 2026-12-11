/**
 * 普通候选词条洗练的「推算模型」（纯逻辑，无界面；design-fixes#114 第 4 批）。
 *
 * 【推算，非官方】资料只给了拼图重置的候选组：组 → 若干列表（一个词条一张列表）→ 每个列表的档
 * （每档对应一个镶嵌词条定义：等级、初始范围）和同一列表内的权重。条数怎样定、列表之间怎样挑、
 * 品质与条数的对应都没有字段，下面是模拟时采用的最简假设，不是服内概率：
 *
 *   1. 一次洗练洗出 N 条（N 由调用方给），N 条来自 N 张不同的列表，每张列表被挑中的机会相同。
 *   2. 被挑中的列表按档权重抽一档，数值在该档初始范围内等概率取整数。
 *   3. 命中 = 每个指定词条所在的列表都被挑中，且抽到的档不低于最低档、数值不低于最低数值。
 *
 * 单次概率有闭式解，所以「洗到命中要几次」直接按几何分布抽样，与逐次模拟同分布。
 */

import type { Rng } from "./rng.ts";

/** 单轮最多洗练次数，达到就停并标记。 */
export const PLAIN_WASH_ATTEMPT_LIMIT = 100_000;

export interface WashTier {
  /** 档（镶嵌词条等级）。 */
  level: number;
  weight: number;
  /** 该档的初始范围。 */
  min: number;
  max: number;
}

export interface WashList {
  id: number;
  name: string;
  tiers: readonly WashTier[];
}

export interface WashTarget {
  list: number;
  /** 最低档；null＝不限。 */
  minLevel: number | null;
  /** 最低数值；null＝不限。 */
  minValue: number | null;
}

/** 列表里权重为正的档总权重；为 0 表示没法抽。 */
export const totalWeight = (list: WashList): number => list.tiers.reduce((sum, tier) => sum + Math.max(0, tier.weight), 0);

/** 该列表可抽到的最低、最高数值（所有有权重的档）。 */
export function listValueRange(list: WashList): { min: number; max: number } | null {
  const live = list.tiers.filter((tier) => tier.weight > 0);
  if (live.length === 0) return null;
  return { min: Math.min(...live.map((t) => t.min)), max: Math.max(...live.map((t) => t.max)) };
}

/** 该列表里「档 ≥ 最低档」的最大档位（供下拉选项用）。 */
export const listLevels = (list: WashList): number[] =>
  [...new Set(list.tiers.filter((tier) => tier.weight > 0).map((tier) => tier.level))].sort((a, b) => a - b);

/** 被挑中后，抽到的结果同时满足最低档与最低数值的概率。 */
export function targetChance(list: WashList, target: Pick<WashTarget, "minLevel" | "minValue">): number {
  const total = totalWeight(list);
  if (total <= 0) return 0;
  let chance = 0;
  for (const tier of list.tiers) {
    if (tier.weight <= 0 || tier.max < tier.min) continue;
    if (target.minLevel !== null && tier.level < target.minLevel) continue;
    const span = tier.max - tier.min + 1;
    const from = target.minValue === null ? tier.min : Math.max(tier.min, target.minValue);
    const inside = Math.max(0, Math.min(span, tier.max - from + 1));
    chance += (tier.weight / total) * (inside / span);
  }
  return chance;
}

/** 一次洗练里每个指定词条都要出现，条数不够或列表不够时为 0。 */
export function singleWashChance(
  lists: readonly WashList[],
  lines: number,
  targets: readonly WashTarget[],
): number {
  const total = lists.length;
  const wanted = targets.length;
  if (wanted === 0 || lines < wanted || lines > total) return 0;
  const byId = new Map(lists.map((list) => [list.id, list]));
  let chance = 1;
  for (const target of targets) {
    const list = byId.get(target.list);
    if (!list) return 0;
    chance *= targetChance(list, target);
  }
  // 指定的 T 张列表都在 N 条里：C(L-T, N-T) / C(L, N) = Π (N-i)/(L-i)
  for (let i = 0; i < wanted; i += 1) chance *= (lines - i) / (total - i);
  return chance;
}

export interface PlainWashRun {
  /** 每轮洗练次数。 */
  attempts: number[];
  /** 达到上限仍未命中的轮数。 */
  limited: number;
}

/** 每轮洗到命中的次数：几何分布。`chance` 为 0 时每轮都记上限。 */
export function samplePlainWash(
  chance: number,
  rounds: number,
  rng: Rng,
  limit: number = PLAIN_WASH_ATTEMPT_LIMIT,
): PlainWashRun {
  const attempts: number[] = [];
  let limited = 0;
  for (let round = 0; round < rounds; round += 1) {
    if (chance >= 1) {
      attempts.push(1);
      continue;
    }
    // 1 - rng() ∈ (0, 1]；ceil(ln(u)/ln(1-p)) 是 P(X=k)=(1-p)^(k-1)p 的反函数抽样。
    const draw = chance > 0 ? Math.ceil(Math.log(1 - rng()) / Math.log1p(-chance)) : Infinity;
    if (!(draw <= limit)) {
      attempts.push(limit);
      limited += 1;
    } else {
      attempts.push(Math.max(1, draw));
    }
  }
  return { attempts, limited };
}
