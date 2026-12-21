/**
 * 强化／燃练模拟：把玩家选定的路线（逐阶的配方）变成引擎配置，并把一次结果折成可显示的数字。
 * 纯逻辑，不含界面。原则（spec：.scratch/forge-enchant-sim/spec.md）：
 * - 概率一律是「配置率」，只在资料里有效的区间内取值，默认取下限；关闭、区间倒置或缺配方的阶不模拟。
 * - 失败后果：配了失败结果就按它走；没配的一律留在本阶（design-fixes#141：不再让玩家选；引擎仍支持 restart）。
 * - 没有资料的数不当 0：普通强化的 Ely、没填单价的材料都报「未接入／未定价」。
 */
import type { ItemRef, RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import {
  ENHANCE_ATTEMPT_LIMIT,
  type FailOutcome,
  type SimConfig,
  type StageConfig,
} from "../../simulation/engine.ts";

/**
 * 没配失败结果的阶怎么算。界面一律传 "stay"：没配失败结果的阶留在本阶——原型去掉了「失败后」
 * 单选（#141），资料里没有失败结果就不替玩家假设主件消失、从头再来。"restart" 只留给引擎和测试。
 */
export type FailChoice = "stay" | "restart";

export type ForgeRecipe = RuleRows["forgeRecipes"];
export type AbyssRecipe = RuleRows["abyssRefiningRecipes"];

/** 一阶的模拟输入；`blocked` 有值就是这阶不能模拟，路线经过它不出模拟按钮。 */
export type StageInput = {
  recipeId: number;
  /** 本阶的主件（路线上这个位置的道具）。 */
  fromId: number;
  /** 配置率区间（百分数）；不能模拟时为 null。 */
  range: { min: number; max: number } | null;
  blocked: string | null;
  /** 每次尝试的 Ely；null＝本版资料没有这项（不按 0 计）。 */
  ely: number | null;
  /** 另投材料（每次）；`key` 是材料道具 ID，同一道具的多个槽相加。 */
  materials: { key: string; count: number }[];
  /** 配置的失败结果：unset＝没配；item＝失败后得到的道具（null＝非公开或缺失，不在路线上）。 */
  failure: { kind: "unset" } | { kind: "item"; id: number | null };
};

const BLOCK_NO_RECORD = (id: number, what: string) => `${what} #${id} 在资料中没有记录`;

export function materialKey(item: ItemRef, scope: string): string {
  return item.id === null ? `excluded:${scope}` : String(item.id);
}

function sumMaterials(
  slots: readonly { slot: number; item: ItemRef; count: number }[],
  scope: string,
): StageInput["materials"] {
  const sums = new Map<string, number>();
  for (const slot of slots) {
    const key = materialKey(slot.item, `${scope}:${slot.slot}`);
    sums.set(key, (sums.get(key) ?? 0) + slot.count);
  }
  return [...sums].map(([key, count]) => ({ key, count }));
}

/** 普通强化／升阶的配置率区间：只有「开放且区间有效」才是百分数，否则 null。 */
export function forgeRange(probability: ForgeRecipe["probability"]): { min: number; max: number } | null {
  const range = probability.configuredRangePercent;
  if (probability.state !== "open" || !range) return null;
  const { min, max } = range;
  return Number.isFinite(min) && Number.isFinite(max) && min >= 0 && max <= 100 && min <= max
    ? { min, max }
    : null;
}

export function forgeStageInput(
  recipeId: number,
  fromId: number,
  recipe: ForgeRecipe | undefined,
): StageInput {
  if (!recipe) {
    return {
      recipeId,
      fromId,
      range: null,
      blocked: BLOCK_NO_RECORD(recipeId, "配方"),
      ely: null,
      materials: [],
      failure: { kind: "unset" },
    };
  }
  const range = forgeRange(recipe.probability);
  const { probability, failure } = recipe;
  return {
    recipeId,
    fromId,
    range,
    blocked: range
      ? null
      : probability.state === "closed"
        ? "未开放，只列配置原值"
        : "区间异常，只列配置原值",
    ely: null,
    materials: sumMaterials(recipe.materials, String(recipeId)),
    failure: failure.result ? { kind: "item", id: failure.result.id } : { kind: "unset" },
  };
}

export function refineStageInput(
  recipeId: number,
  fromId: number,
  recipe: AbyssRecipe | undefined,
): StageInput {
  if (!recipe) {
    return {
      recipeId,
      fromId,
      range: null,
      blocked: BLOCK_NO_RECORD(recipeId, "燃练方案"),
      ely: null,
      materials: [],
      failure: { kind: "unset" },
    };
  }
  const percent = recipe.basePercent;
  const ely = Number(recipe.feeEly);
  const valid = Number.isFinite(percent) && percent >= 0 && percent <= 100;
  return {
    recipeId,
    fromId,
    range: valid ? { min: percent, max: percent } : null,
    blocked: valid ? (Number.isFinite(ely) ? null : "单次 Ely 不是有效数字") : "基础成功率不在 0～100",
    ely: Number.isFinite(ely) ? ely : null,
    materials: sumMaterials(recipe.materials, String(recipeId)),
    // 燃练表没有失败结果列：失败后果一律由玩家选。
    failure: { kind: "unset" },
  };
}

/** 玩家在配置区间内选的成功率（百分数）：默认下限，超出区间按区间截。 */
export function chosenPercent(
  range: { min: number; max: number },
  picked: number | undefined,
): number {
  if (picked === undefined || !Number.isFinite(picked)) return range.min;
  return Math.min(range.max, Math.max(range.min, picked));
}

export type SimBuild =
  | {
      ok: true;
      config: SimConfig;
      /** 路线上用到的材料键（道具 ID 字符串，非公开的为 `excluded:…`）。 */
      materialKeys: string[];
      /** 每阶实际用的成功率（百分数），与路线表同序。 */
      percents: number[];
      /** 所有阶都有 Ely 资料；false 时结果不报 Ely 合计。 */
      elyKnown: boolean;
      /** 有几阶没配失败结果、按玩家选择算。 */
      unsetStages: number[];
    }
  | { ok: false; stage: number; reason: string };

/**
 * 把路线的前 `target` 阶变成引擎配置。`stages[i]` 是第 i+1 阶，位置 i 的道具是它的主件。
 * 失败得到的道具在路线上：回到那一阶（就是本阶则留在本阶）；不在路线上则本次模拟结束，
 * 不假装还能继续。
 */
export function buildSimulation(
  stages: readonly StageInput[],
  target: number,
  options: {
    unset: FailChoice;
    /** 配方 ID → 玩家选的成功率（百分数）。 */
    percents?: Readonly<Record<number, number>>;
    /** 成功率加成，0～1 小数。 */
    bonus?: number;
  },
): SimBuild {
  if (!Number.isInteger(target) || target < 1 || target > stages.length) {
    return { ok: false, stage: 0, reason: "目标阶不在路线范围内" };
  }
  const route = stages.slice(0, target);
  for (const [index, stage] of route.entries()) {
    if (stage.blocked || !stage.range) {
      return { ok: false, stage: index + 1, reason: stage.blocked ?? "没有可用的成功率" };
    }
  }
  const positions = route.map((stage) => stage.fromId);
  const keys = new Set<string>();
  const percents: number[] = [];
  const unsetStages: number[] = [];
  const configs: StageConfig[] = route.map((stage, index) => {
    const percent = chosenPercent(stage.range!, options.percents?.[stage.recipeId]);
    percents.push(percent);
    const materials: Record<string, number> = {};
    for (const { key, count } of stage.materials) {
      materials[key] = (materials[key] ?? 0) + count;
      keys.add(key);
    }
    let onFail: FailOutcome;
    if (stage.failure.kind === "unset") {
      unsetStages.push(index + 1);
      onFail = options.unset === "restart" ? { kind: "restart" } : { kind: "stay" };
    } else {
      const at = stage.failure.id === null ? -1 : positions.indexOf(stage.failure.id);
      onFail =
        at === index
          ? { kind: "stay" }
          : at >= 0 && at < index
            ? { kind: "fallback", to: at }
            : { kind: "destroy" }; // 失败后得到路线外的道具：本次结束
    }
    return {
      chance: percent / 100,
      materials,
      ely: stage.ely ?? 0,
      onFail,
    };
  });
  return {
    ok: true,
    config: { stages: configs, bonus: options.bonus ?? 0, limit: ENHANCE_ATTEMPT_LIMIT },
    materialKeys: [...keys],
    percents,
    elyKnown: route.every((stage) => stage.ely !== null),
    unsetStages,
  };
}
