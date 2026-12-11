import type { EnchantFailure, EnchantPlan, EnchantStage } from "../../simulation/enchant.ts";
import type { SocketPlan, SocketFailure, SocketStage } from "../../simulation/socket.ts";
import { alternativeSlots } from "./enchant-rules.ts";
import type { Operation, SeriesRow } from "./enchant-rules.ts";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";

type Option = RuleRows["enchantOptions"];

/**
 * 能进模拟的规则：已证系列（拼图块 Lv1～10）、普通类型（1）、动作是添加或累加、结果词条可读、
 * 概率区间合法。超级（2）、降级（3）含义未证，洗练（4）不在系列里，都不进模拟；这里不看装备的
 * Type/Class，调用方传入的就是已按装备 `_OptionType` 筛过的系列规则。
 */
export interface SimRule {
  operation: Operation;
  option: Option;
  kind: "addOption" | "accumulate";
  /** 这一步开始时的等级：添加是 0，累加是结果等级减 1。 */
  fromLevel: number;
  /** 成功后的等级。 */
  level: number;
}

export interface SimChain {
  /** 结果词条的属性组。 */
  group: number;
  /** 名称样本（词条模板），可能没有。 */
  option: Option;
  /** 起点等级 → 该起点可用的规则（多于一条时由玩家选一条）。 */
  byFrom: Map<number, SimRule[]>;
}

const validPercentRange = (min: number, max: number) =>
  min >= 0 && max <= 100 && min <= max;

export function simRule(
  operation: Operation,
  options: ReadonlyMap<number, Option>,
  series: ReadonlyMap<number, SeriesRow>,
): SimRule | null {
  if (operation.type !== 1 || !series.has(operation.id)) return null;
  if (operation.action !== "addOption" && operation.action !== "accumulate") return null;
  if (operation.resultState !== "resolved" || operation.resultOptionId === null) return null;
  const option = options.get(operation.resultOptionId);
  if (!option || option.level < 1) return null;
  const { min, max } = operation.probabilityRange;
  if (!validPercentRange(min, max)) return null;
  const kind = operation.action;
  return {
    operation,
    option,
    kind,
    fromLevel: kind === "addOption" ? 0 : option.level - 1,
    level: option.level,
  };
}

/** 按属性组整理可模拟的规则；每个属性组一条链。 */
export function buildChains(
  operations: readonly Operation[],
  options: ReadonlyMap<number, Option>,
  series: ReadonlyMap<number, SeriesRow>,
): SimChain[] {
  const chains = new Map<number, SimChain>();
  for (const operation of operations) {
    const rule = simRule(operation, options, series);
    if (!rule) continue;
    let chain = chains.get(rule.option.group);
    if (!chain) {
      chain = { group: rule.option.group, option: rule.option, byFrom: new Map() };
      chains.set(rule.option.group, chain);
    }
    const list = chain.byFrom.get(rule.fromLevel);
    if (list) list.push(rule);
    else chain.byFrom.set(rule.fromLevel, [rule]);
  }
  for (const chain of chains.values()) {
    for (const list of chain.byFrom.values()) list.sort((a, b) => a.operation.id - b.operation.id);
  }
  return [...chains.values()].sort((a, b) => a.group - b.group);
}

export interface ChainSummary {
  /** 每级的数值增量（Lv.1 是初始范围，之后是每次累加的范围），按等级升序。 */
  levels: { level: number; increment: { min: number; max: number } }[];
  /** 满级累计：各级增量的下限之和～上限之和。 */
  total: { min: number; max: number };
  /** 各级成功率（配置区间，百分数）的最低～最高。 */
  rate: { min: number; max: number };
}

/**
 * 镶嵌主页「每个属性一行」要的概要：从最低起点按默认选择逐级走到头，
 * 取每级增量、满级累计和成功率范围。没有可走的规则时返回 null。
 */
export function summarizeChain(chain: SimChain): ChainSummary | null {
  const start = startLevels(chain)[0];
  if (start === undefined) return null;
  const path = walk(chain, start);
  if (path.length === 0) return null;
  const levels = path.map((rule) => ({
    level: rule.level,
    increment: rule.kind === "addOption" ? rule.option.initialRange : rule.option.operationRange,
  }));
  return {
    levels,
    total: {
      min: levels.reduce((sum, { increment }) => sum + increment.min, 0),
      max: levels.reduce((sum, { increment }) => sum + increment.max, 0),
    },
    rate: {
      min: Math.min(...path.map((rule) => rule.operation.probabilityRange.min)),
      max: Math.max(...path.map((rule) => rule.operation.probabilityRange.max)),
    },
  };
}

/** 可选的初始等级：有规则从该等级起步。 */
export const startLevels = (chain: SimChain): number[] =>
  [...chain.byFrom.keys()].sort((a, b) => a - b);

/** `pick`：起点等级 → 选中的规则 ID；没选或失效取该起点的第一条。 */
export type RulePick = Readonly<Record<number, number>>;

const ruleAt = (chain: SimChain, from: number, pick: RulePick): SimRule | undefined => {
  const list = chain.byFrom.get(from);
  if (!list) return undefined;
  return list.find((rule) => rule.operation.id === pick[from]) ?? list[0];
};

/** 从 `start` 往上逐级走，返回依次经过的规则；中断（某级没有规则）处停止。 */
export function walk(chain: SimChain, start: number, pick: RulePick = {}): SimRule[] {
  const path: SimRule[] = [];
  let at = start;
  while (path.length < 64) {
    const rule = ruleAt(chain, at, pick);
    if (!rule || rule.level <= at) break;
    path.push(rule);
    at = rule.level;
  }
  return path;
}

/** 从 `start` 出发能到的目标等级（路径上每一级）。 */
export const reachableTargets = (chain: SimChain, start: number, pick: RulePick = {}): number[] =>
  walk(chain, start, pick).map((rule) => rule.level);

export type RateMode = "min" | "mid" | "max";
export const RATE_MODES: readonly { mode: RateMode; label: string }[] = [
  { mode: "min", label: "区间下限（默认）" },
  { mode: "mid", label: "区间中点" },
  { mode: "max", label: "区间上限" },
];

export const pickPercent = (range: { min: number; max: number }, mode: RateMode): number =>
  mode === "min" ? range.min : mode === "max" ? range.max : (range.min + range.max) / 2;

/** 材料键：公开道具用 ID 字符串；非公开道具无 ID，用槽号占位且无法定价。 */
export const materialKey = (material: Operation["materials"][number]): string =>
  material.item.id === null ? `hidden:${material.slot}` : String(material.item.id);

/**
 * 这一规则实际扣的材料：二选一的槽只扣所选方案（`scheme` 从 0 起），其余槽照扣。
 * 数量为 0 的槽不记。同键相加。
 */
export function chargedMaterials(
  operation: Operation,
  choice: SeriesRow["materialChoice"] | undefined,
  scheme: number,
  prefer?: (material: Operation["materials"][number]) => boolean,
): Record<string, number> {
  const alternatives = alternativeSlots(choice);
  // 二选一：有「优先」判断（镶嵌只取星级拼图块）且某一槽满足，就取它；否则按方案序号。
  const preferred = prefer
    ? alternatives.find((slot) => {
        const material = operation.materials.find((entry) => entry.slot === slot);
        return material !== undefined && prefer(material);
      })
    : undefined;
  const chosenSlot =
    alternatives.length === 0
      ? null
      : (preferred ?? alternatives[Math.min(scheme, alternatives.length - 1)]);
  const charged: Record<string, number> = {};
  for (const material of operation.materials) {
    if (alternatives.includes(material.slot) && material.slot !== chosenSlot) continue;
    if (material.count <= 0) continue;
    const key = materialKey(material);
    charged[key] = (charged[key] ?? 0) + material.count;
  }
  return charged;
}

export interface PlanInput {
  start: number;
  target: number;
  pick?: RulePick;
  /** 二选一方案，从 0 起。 */
  scheme: number;
  rate: RateMode;
  failure: SocketFailure;
  startValue: number | null;
  targetValue: number | null;
}

export type PlanResult =
  | { ok: true; plan: SocketPlan; rules: SimRule[] }
  | { ok: false; reason: string };

/** 把选择变成引擎计划；起点到目标走不通时给出原因，不硬凑。 */
export function buildPlan(
  chain: SimChain,
  series: ReadonlyMap<number, SeriesRow>,
  input: PlanInput,
): PlanResult {
  const path = walk(chain, input.start, input.pick);
  const cut = path.findIndex((rule) => rule.level >= input.target);
  if (cut < 0 || path[cut]!.level !== input.target) {
    return { ok: false, reason: "起点到目标等级之间有一级没有可模拟的规则。" };
  }
  const rules = path.slice(0, cut + 1);
  const stages: SocketStage[] = rules.map((rule) => ({
    fromLevel: rule.fromLevel,
    level: rule.level,
    kind: rule.kind,
    chance: pickPercent(rule.operation.probabilityRange, input.rate) / 100,
    ely: rule.operation.ely,
    materials: chargedMaterials(
      rule.operation,
      series.get(rule.operation.id)?.materialChoice,
      input.scheme,
    ),
    valueRange: rule.kind === "addOption" ? rule.option.initialRange : rule.option.operationRange,
  }));
  // 起点是 Lv.0 时没有数值；起点 ≥ 1 且没填数值，数值保持未知。
  const startValue = input.start === 0 ? null : input.startValue;
  return {
    ok: true,
    rules,
    plan: {
      startLevel: input.start,
      stages,
      failure: input.failure,
      startValue,
      targetValue: input.targetValue,
    },
  };
}

export interface EnchantPlanInput {
  start: number;
  target: number;
  pick?: RulePick;
  /** 二选一方案，从 0 起；界面不提供选择。 */
  scheme: number;
  /** 二选一时优先取满足它的槽（镶嵌只取星级拼图块）。 */
  prefer?: (material: Operation["materials"][number]) => boolean;
  failure: EnchantFailure;
  startValue: number | null;
  /** 强化耐久度。 */
  durability: number;
  ignoreDurability: boolean;
  /** 成功率加成，0～1 小数。 */
  bonus: number;
  /** 人品爆发概率，0～1。 */
  burstChance: number;
}

export type EnchantPlanResult =
  | { ok: true; plan: EnchantPlan; rules: SimRule[] }
  | { ok: false; reason: string };

/** 把选择变成耐久度模型的计划（原型 P65FsS）；走不通时给出原因，不硬凑。 */
export function buildEnchantPlan(
  chain: SimChain,
  series: ReadonlyMap<number, SeriesRow>,
  input: EnchantPlanInput,
): EnchantPlanResult {
  const path = walk(chain, input.start, input.pick);
  const cut = path.findIndex((rule) => rule.level >= input.target);
  if (cut < 0 || path[cut]!.level !== input.target) return { ok: false, reason: "—" };
  const rules = path.slice(0, cut + 1);
  const stages: EnchantStage[] = rules.map((rule) => {
    const { operation, option } = rule;
    const cost = operation.durabilityCost;
    return {
      fromLevel: rule.fromLevel,
      level: rule.level,
      kind: rule.kind,
      rateMin: operation.probabilityRange.min,
      rateMax: operation.probabilityRange.max,
      banded: operation.probability.shape === "durabilityBand",
      modifier: operation.probability.modifierRaw,
      ely: operation.ely,
      materials: chargedMaterials(operation, series.get(operation.id)?.materialChoice, input.scheme, input.prefer),
      valueRange: rule.kind === "addOption" ? option.initialRange : option.operationRange,
      valueLimit: option.enchantLimit,
      durabilityCost: cost.status === "inferred" ? cost.value : null,
    };
  });
  return {
    ok: true,
    rules,
    plan: {
      startLevel: input.start,
      stages,
      failure: input.failure,
      startValue: input.start === 0 ? null : input.startValue,
      durability: input.durability,
      ignoreDurability: input.ignoreDurability,
      bonus: input.bonus,
      burstChance: input.burstChance,
    },
  };
}

/** 路径上是否有二选一的规则（决定要不要出方案选择）。 */
export const hasAlternatives = (
  rules: readonly SimRule[],
  series: ReadonlyMap<number, SeriesRow>,
): boolean =>
  rules.some((rule) => alternativeSlots(series.get(rule.operation.id)?.materialChoice).length > 0);

/** 路径上是否有成功率区间不是单值的规则（决定要不要出取值方式）。 */
export const hasRateRange = (rules: readonly SimRule[]): boolean =>
  rules.some(
    (rule) => rule.operation.probabilityRange.min !== rule.operation.probabilityRange.max,
  );
