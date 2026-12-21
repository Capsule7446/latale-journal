/**
 * 镶嵌（拼图块 Lv1～10，非洗练）的随机模拟。不走强化／升阶的阶梯引擎（engine.ts）：成功率随剩余耐久
 * 逐次变化；每级要记数值，降级时回到那一级的数值；成功后还要抽人品爆发。阶梯引擎每阶只有固定概率和
 * 成败去向，放不下这些状态。
 *
 * 模型（全是按配置的模拟，不是服内概率；见 latale-research 镶嵌业务规则）：
 * - 每次操作从当前阶升一级；无论成败都扣该阶的材料与 Ely。
 * - 基础成功率：耐久区间行（banded）= 耐久度 − 修正值，夹在配置区间 [最小, 最大] 里；定值行取区间下限；
 *   「无视耐久度」按区间上限算。再加已选加成，封顶 100%。
 * - 耐久：每次升级成功扣一个区间内的整数（扣多少未证，取配置区间内等概率）；失败不扣、降级不恢复（均未证）。
 * - 数值：添加词条成功时在初始区间抽一个整数；累加成功时抽一个整数加上去，数值不超过该级上限。
 *   等概率是假设；起点不是 Lv.0 且没填当前数值时数值未知，不算数值。
 * - 人品爆发：每次升级成功后独立抽一次，爆发则数值 +1（不超过上限），累计 RP += 5（黑月做法，未证）。
 * - 失败后果由玩家选：
 *   destroy＝道具损坏，换新装备（耐久回到初始值）从起点重来，装备件数 +1；
 *   stay＝只扣材料与 Ely，留在原级；
 *   down＝降 1 级（Lv.0 不再降），数值回到那一级时的数值，耐久不恢复。
 */

import { SOCKET_OPERATION_LIMIT } from "./engine.ts";
import { createRng, randomSeed, type Rng, type Seed } from "./rng.ts";
import { histogram, summarize, type Bucket, type Summary } from "./stats.ts";

export type EnchantFailure = "destroy" | "stay" | "down";

/** 一次人品爆发消耗的 RP（客户端原值，已证）。 */
export const RP_PER_BURST = 5;
/** 操作日志最多记这么多条（只记第一轮）。 */
export const ENCHANT_LOG_LIMIT = 400;

export interface EnchantStage {
  fromLevel: number;
  level: number;
  kind: "addOption" | "accumulate";
  /** 配置的成功率区间（百分数）。 */
  rateMin: number;
  rateMax: number;
  /** 耐久区间行：成功率随耐久度变化；否则是定值。 */
  banded: boolean;
  /** 耐久区间行的修正值。 */
  modifier: number;
  ely: number;
  /** 材料键 → 每次操作的数量。 */
  materials: Record<string, number>;
  /** 成功时抽数值的整数闭区间。 */
  valueRange: { min: number; max: number };
  /** 该级数值上限；0 表示不限。 */
  valueLimit: number;
  /** 每次升级成功扣的耐久区间；未知为 null。 */
  durabilityCost: { min: number; max: number } | null;
}

export interface EnchantPlan {
  startLevel: number;
  stages: readonly EnchantStage[];
  failure: EnchantFailure;
  /** 起点是 Lv.0 时没有数值；起点 ≥ 1 且没填时为 null。 */
  startValue: number | null;
  /** 强化耐久度初始值（新装备或当前装备）。 */
  durability: number;
  ignoreDurability: boolean;
  /** 成功率加成，0～1 小数。 */
  bonus: number;
  /** 人品爆发概率，0～1。 */
  burstChance: number;
}

export function validateEnchantPlan(plan: EnchantPlan): void {
  if (plan.stages.length < 1) throw new RangeError("至少需要一个阶段");
  let at = plan.startLevel;
  plan.stages.forEach((stage, index) => {
    if (stage.fromLevel !== at) throw new RangeError(`第 ${index + 1} 阶没有接上前一阶`);
    if (stage.level <= stage.fromLevel) throw new RangeError(`第 ${index + 1} 阶必须升级`);
    if (!(stage.rateMin >= 0 && stage.rateMax <= 100 && stage.rateMin <= stage.rateMax)) {
      throw new RangeError(`第 ${index + 1} 阶成功率区间不合法`);
    }
    const { min, max } = stage.valueRange;
    if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
      throw new RangeError(`第 ${index + 1} 阶数值区间不合法`);
    }
    at = stage.level;
  });
  if (plan.startLevel === 0 && plan.stages[0]!.kind !== "addOption") {
    throw new RangeError("从未镶嵌开始，第一阶必须是添加词条");
  }
  if (!Number.isFinite(plan.durability) || plan.durability < 0) throw new RangeError("耐久度必须是非负数");
  if (!(plan.burstChance >= 0 && plan.burstChance <= 1)) throw new RangeError("人品爆发概率必须在 0～100%");
}

/** 这一阶在给定耐久度下的成功率（0～1，含加成，封顶 100%）。 */
export function stageChance(stage: EnchantStage, durability: number, ignoreDurability: boolean, bonus: number): number {
  let base: number;
  if (!stage.banded) base = stage.rateMin;
  else if (ignoreDurability) base = stage.rateMax;
  else {
    const raw = durability - stage.modifier;
    base = raw < stage.rateMin ? stage.rateMin : Math.min(raw, stage.rateMax);
  }
  const chance = base / 100 + bonus;
  return chance >= 1 ? 1 : chance <= 0 ? 0 : chance;
}

export interface EnchantModel {
  plan: EnchantPlan;
  materialKeys: readonly string[];
  /** 行 = 阶，列 = 材料。 */
  materialCosts: Float64Array;
  elyCosts: Float64Array;
}

export function compileEnchant(plan: EnchantPlan): EnchantModel {
  validateEnchantPlan(plan);
  const keyIndex = new Map<string, number>();
  for (const stage of plan.stages) for (const key of Object.keys(stage.materials)) if (!keyIndex.has(key)) keyIndex.set(key, keyIndex.size);
  const count = keyIndex.size;
  const materialCosts = new Float64Array(plan.stages.length * count);
  const elyCosts = new Float64Array(plan.stages.length);
  plan.stages.forEach((stage, p) => {
    elyCosts[p] = stage.ely;
    for (const [key, qty] of Object.entries(stage.materials)) materialCosts[p * count + keyIndex.get(key)!] = qty;
  });
  return { plan, materialKeys: [...keyIndex.keys()], materialCosts, elyCosts };
}

export type EnchantLogLine = {
  fromLevel: number;
  level: number;
  outcome: "success" | "fail";
  burst: boolean;
  /** 这次操作后的耐久度。 */
  durability: number;
  /** 失败后果：换新装备／降级；留在原级不写。 */
  effect?: "destroy" | "down";
};

export interface EnchantSeries {
  rounds: number;
  filled: number;
  attempts: Float64Array;
  successes: Float64Array;
  bursts: Float64Array;
  equipment: Float64Array;
  /** 结束时的耐久度。 */
  durability: Float64Array;
  /** 完成且数值已知的最终数值；其余为 NaN。 */
  value: Float64Array;
  ely: Float64Array;
  /** 0 completed / 1 limit。 */
  status: Uint8Array;
  /** 完成且没有失败过。 */
  direct: Uint8Array;
  materials: Float64Array;
  /** 各阶在已跑轮次里的尝试次数合计。 */
  stageAttempts: Float64Array;
  /** 第一轮的操作日志。 */
  log: EnchantLogLine[];
}

export function createEnchantSeries(model: EnchantModel, rounds: number): EnchantSeries {
  if (!Number.isInteger(rounds) || rounds < 1) throw new RangeError("轮数必须是正整数");
  return {
    rounds,
    filled: 0,
    attempts: new Float64Array(rounds),
    successes: new Float64Array(rounds),
    bursts: new Float64Array(rounds),
    equipment: new Float64Array(rounds),
    durability: new Float64Array(rounds),
    value: new Float64Array(rounds).fill(NaN),
    ely: new Float64Array(rounds),
    status: new Uint8Array(rounds),
    direct: new Uint8Array(rounds),
    materials: new Float64Array(rounds * model.materialKeys.length),
    stageAttempts: new Float64Array(model.plan.stages.length),
    log: [],
  };
}

const draw = (rng: Rng, min: number, max: number) => min + Math.floor(rng() * (max - min + 1));

/** 接着 `series.filled` 往后跑最多 `count` 轮，返回实际跑的轮数。 */
export function runEnchantRounds(model: EnchantModel, rng: Rng, series: EnchantSeries, count: number): number {
  const { plan } = model;
  const stages = plan.stages;
  const stageCount = stages.length;
  const materialCount = model.materialKeys.length;
  const n = Math.min(count, series.rounds - series.filled);
  const startValue = plan.startValue ?? NaN;
  const perStage = new Float64Array(stageCount);
  const valueAt = new Float64Array(stageCount + 1);

  for (let k = 0; k < n; k += 1) {
    const i = series.filled + k;
    const logging = i === 0;
    perStage.fill(0);
    valueAt.fill(NaN);
    valueAt[0] = startValue;
    let p = 0;
    let durability = plan.durability;
    let attempts = 0;
    let successes = 0;
    let failures = 0;
    let bursts = 0;
    let equipment = 1;

    while (p < stageCount && attempts < SOCKET_OPERATION_LIMIT) {
      attempts += 1;
      perStage[p]! += 1;
      const stage = stages[p]!;
      const chance = stageChance(stage, durability, plan.ignoreDurability, plan.bonus);
      if (rng() < chance) {
        successes += 1;
        const step = draw(rng, stage.valueRange.min, stage.valueRange.max);
        const before = valueAt[p]!;
        let value = stage.kind === "addOption" ? step : before + step;
        if (stage.valueLimit > 0 && value > stage.valueLimit) value = stage.valueLimit;
        let burst = false;
        if (plan.burstChance > 0 && rng() < plan.burstChance) {
          burst = true;
          bursts += 1;
          value += 1;
          if (stage.valueLimit > 0 && value > stage.valueLimit) value = stage.valueLimit;
        }
        valueAt[p + 1] = value;
        if (stage.durabilityCost) {
          durability = Math.max(0, durability - draw(rng, stage.durabilityCost.min, stage.durabilityCost.max));
        }
        if (logging && series.log.length < ENCHANT_LOG_LIMIT) {
          series.log.push({ fromLevel: stage.fromLevel, level: stage.level, outcome: "success", burst, durability });
        }
        p += 1;
        continue;
      }
      failures += 1;
      let effect: EnchantLogLine["effect"];
      if (plan.failure === "destroy") {
        effect = "destroy";
        equipment += 1;
        p = 0;
        durability = plan.durability;
        valueAt.fill(NaN);
        valueAt[0] = startValue;
      } else if (plan.failure === "down" && p > 0) {
        effect = "down";
        p -= 1;
      }
      if (logging && series.log.length < ENCHANT_LOG_LIMIT) {
        series.log.push({
          fromLevel: stage.fromLevel,
          level: stage.level,
          outcome: "fail",
          burst: false,
          durability,
          ...(effect ? { effect } : {}),
        });
      }
    }

    let ely = 0;
    for (let s = 0; s < stageCount; s += 1) {
      const times = perStage[s]!;
      if (times === 0) continue;
      series.stageAttempts[s]! += times;
      ely += times * model.elyCosts[s]!;
      for (let m = 0; m < materialCount; m += 1) {
        series.materials[i * materialCount + m]! += times * model.materialCosts[s * materialCount + m]!;
      }
    }
    const completed = p >= stageCount;
    series.attempts[i] = attempts;
    series.successes[i] = successes;
    series.bursts[i] = bursts;
    series.equipment[i] = equipment;
    series.durability[i] = durability;
    series.ely[i] = ely;
    series.status[i] = completed ? 0 : 1;
    series.direct[i] = completed && failures === 0 ? 1 : 0;
    series.value[i] = completed ? valueAt[stageCount]! : NaN;
  }
  series.filled += n;
  return n;
}

export interface EnchantStats {
  rounds: number;
  /** 达到单轮操作上限、没有完成的轮数。 */
  limit: number;
  attempts: Summary;
  successes: Summary;
  failures: Summary;
  bursts: Summary;
  rp: Summary;
  equipment: Summary;
  durability: Summary;
  ely: Summary;
  /** 完成且数值已知的最终数值；没有可算的轮次为 null。 */
  value: Summary | null;
  valueRounds: number;
  valueBuckets: Bucket[];
  /** 完成且没失败过的轮数占比（一次直达概率）。 */
  directRate: number;
  /** 各阶每轮平均尝试次数。 */
  stageAttempts: number[];
  materials: Record<string, Summary>;
  /** 折算总值（Ely + Σ 已定价材料 × 单价）的统计；没定价的材料不计入（界面注「未定价 N 种」）。 */
  cost: Summary | null;
}

export function summarizeEnchant(
  model: EnchantModel,
  series: EnchantSeries,
  prices: Readonly<Record<string, number | undefined>> = {},
  bucketCount = 20,
): EnchantStats {
  const n = series.filled;
  if (n === 0) throw new RangeError("没有数据");
  const attempts = series.attempts.subarray(0, n);
  const successes = series.successes.subarray(0, n);
  const failures = Float64Array.from(attempts, (value, index) => value - successes[index]!);
  const bursts = series.bursts.subarray(0, n);
  const materialCount = model.materialKeys.length;
  const materials: Record<string, Summary> = {};
  model.materialKeys.forEach((key, m) => {
    const column = new Float64Array(n);
    for (let i = 0; i < n; i += 1) column[i] = series.materials[i * materialCount + m]!;
    materials[key] = summarize(column);
  });
  const used = model.materialKeys.filter((key) => materials[key]!.max > 0);
  const total = Float64Array.from(series.ely.subarray(0, n));
  model.materialKeys.forEach((key, m) => {
    const price = prices[key];
    if (typeof price !== "number" || !Number.isFinite(price) || !used.includes(key)) return;
    for (let i = 0; i < n; i += 1) total[i]! += series.materials[i * materialCount + m]! * price;
  });
  const cost: Summary | null = summarize(total);
  const values: number[] = [];
  let limit = 0;
  let direct = 0;
  for (let i = 0; i < n; i += 1) {
    if (series.status[i] === 1) limit += 1;
    if (series.direct[i] === 1) direct += 1;
    const value = series.value[i]!;
    if (!Number.isNaN(value)) values.push(value);
  }
  let valueBuckets: Bucket[] = [];
  if (values.length > 0) {
    const low = Math.min(...values);
    const high = Math.max(...values);
    valueBuckets = histogram(values, Math.max(1, Math.min(bucketCount, Math.round(high - low) + 1)));
  }
  return {
    rounds: n,
    limit,
    attempts: summarize(attempts),
    successes: summarize(successes),
    failures: summarize(failures),
    bursts: summarize(bursts),
    rp: summarize(Float64Array.from(bursts, (value) => value * RP_PER_BURST)),
    equipment: summarize(series.equipment.subarray(0, n)),
    durability: summarize(series.durability.subarray(0, n)),
    ely: summarize(series.ely.subarray(0, n)),
    value: values.length > 0 ? summarize(values) : null,
    valueRounds: values.length,
    valueBuckets,
    directRate: direct / n,
    stageAttempts: Array.from(series.stageAttempts, (total) => total / n),
    materials,
    cost,
  };
}

export interface EnchantRun {
  seed: Seed;
  stats: EnchantStats;
  log: readonly EnchantLogLine[];
}

/** 同步跑完（测试与小规模用）。 */
export function runEnchant(
  plan: EnchantPlan,
  rounds: number,
  seed: Seed = randomSeed(),
  prices: Readonly<Record<string, number | undefined>> = {},
): EnchantRun {
  const model = compileEnchant(plan);
  const series = createEnchantSeries(model, rounds);
  runEnchantRounds(model, createRng(seed), series, rounds);
  return { seed, stats: summarizeEnchant(model, series, prices), log: series.log };
}

/** 一次点击允许的预计总操作次数上限（`expectedEnchantOperations` × 轮数），超过就让玩家减少轮数。 */
export const SOCKET_TOTAL_BUDGET = 20_000_000;

/**
 * 一轮预计操作次数（只用来挡掉明显跑不完的设置）。成功率按「走到这一阶时的平均剩余耐久」取，
 * 所以比真实偏低一点；任何一阶成功率为 0 时为无穷大。p 是这一阶的成功率：
 * - 留在本阶：每阶几何分布，期望 1/p 次，各阶相加。
 * - 降一级：e_k＝1＋(1−p)(e_{k−1}＋e_k)，即 e_k＝(1＋(1−p)e_{k−1})/p（失败先花 e_{k−1} 回到本阶再试），各阶相加。
 * - 从头再来：T_k＝T_{k−1}＋1＋(1−p)T_k，即 T_k＝(T_{k−1}＋1)/p，取最后一阶的 T。
 */
export function expectedEnchantOperations(plan: EnchantPlan): number {
  let durability = plan.durability;
  let previous = 0;
  let total = 0;
  let restartTotal = 0;
  for (const stage of plan.stages) {
    const p = stageChance(stage, durability, plan.ignoreDurability, plan.bonus);
    if (p <= 0) return Infinity;
    if (plan.failure === "stay") total += 1 / p; // 1/p
    else if (plan.failure === "down") {
      // e_k = (1 + (1 − p)·e_{k−1}) / p
      previous = (1 + (1 - p) * previous) / p;
      total += previous;
    } else restartTotal = (restartTotal + 1) / p; // T_k = (T_{k−1} + 1) / p
    if (stage.durabilityCost) durability -= (stage.durabilityCost.min + stage.durabilityCost.max) / 2;
  }
  return plan.failure === "destroy" ? restartTotal : total;
}
