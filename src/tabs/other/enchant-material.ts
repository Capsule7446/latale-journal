import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { alternativeSlots } from "../equip/enchant-rules.ts";

export type Operation = RuleRows["enchantOperations"];
export type SeriesRow = RuleRows["enchantOperationSeries"];
type Material = Operation["materials"][number];

/**
 * 操作（游戏界面用词）：类型 1 无前置＝追加，有前置＝强化（读法 B1）；其余类型证据不足，
 * 显示原类型，不套用词。「无前置」＝没有属性组也没有等级要求（`optionClass` 是材料等级，不算前置）。
 */
export function operationLabel(operation: Pick<Operation, "type" | "prerequisite">) {
  if (operation.type !== 1) return `操作类型 ${operation.type}`;
  const { group, level } = operation.prerequisite;
  return group === 0 && level === 0 ? "追加" : "强化";
}

/** Prerequisite as printed: attribute group and level, 空则「无前置」。装备类型另列在「适用装备」。 */
export function prerequisiteText(prerequisite: Operation["prerequisite"]) {
  const parts = [
    prerequisite.group !== 0 ? `属性组 ${prerequisite.group}` : null,
    prerequisite.level !== 0 ? `Lv.${prerequisite.level}` : null,
  ].filter((part): part is string => part !== null);
  return parts.length ? parts.join("、") : "无前置";
}

/** Materials split into the either-or choice (二选一，只扣所选) and the ones always required. */
export function splitMaterials(
  operation: Pick<Operation, "materials">,
  series: SeriesRow | undefined,
): { choice: Material[]; required: Material[] } {
  const slots = alternativeSlots(series?.materialChoice);
  return {
    choice: operation.materials.filter((material) => slots.includes(material.slot)),
    required: operation.materials.filter((material) => !slots.includes(material.slot)),
  };
}

export type MergedOperation = {
  key: string;
  label: string;
  /** The operation rows folded into this line (the same op/materials/result/prerequisite). */
  ids: number[];
  operation: Operation;
  series: SeriesRow | undefined;
  /** 适用装备：规则表里这些行的前置装备类型码（原值，去重升序）。 */
  optionTypes: number[];
  ely: { min: number; max: number };
  /** 成功率上下界，跨合并行取最小下限与最大上限。 */
  probability: { min: number; max: number };
};

const refKey = (ref: Material["item"]) => (ref.id === null ? ref.state : `${ref.state}:${ref.id}`);

/**
 * 同一操作＋材料＋结果＋前置合并一行，各行只差装备类型码时合并「适用装备」。
 * 装备类型码以规则表为准，不按材料说明文字。
 */
export function mergeOperations(
  operations: readonly Operation[],
  series: ReadonlyMap<number, SeriesRow>,
): MergedOperation[] {
  const merged = new Map<string, MergedOperation>();
  for (const operation of [...operations].sort((a, b) => a.id - b.id)) {
    const { optionType, ...prerequisite } = operation.prerequisite;
    const choice = series.get(operation.id);
    const key = JSON.stringify([
      operation.type,
      operation.action,
      operation.materials.map((m) => [m.slot, refKey(m.item), m.count]),
      alternativeSlots(choice?.materialChoice),
      operation.resultOptionId,
      operation.resultState,
      prerequisite,
    ]);
    const hit = merged.get(key);
    if (!hit) {
      merged.set(key, {
        key,
        label: operationLabel(operation),
        ids: [operation.id],
        operation,
        series: choice,
        optionTypes: [optionType],
        ely: { min: operation.ely, max: operation.ely },
        probability: { ...operation.probabilityRange },
      });
      continue;
    }
    hit.ids.push(operation.id);
    if (!hit.optionTypes.includes(optionType)) hit.optionTypes.push(optionType);
    hit.ely.min = Math.min(hit.ely.min, operation.ely);
    hit.ely.max = Math.max(hit.ely.max, operation.ely);
    hit.probability.min = Math.min(hit.probability.min, operation.probabilityRange.min);
    hit.probability.max = Math.max(hit.probability.max, operation.probabilityRange.max);
  }
  return [...merged.values()].map((row) => ({
    ...row,
    optionTypes: [...row.optionTypes].sort((a, b) => a - b),
  }));
}

/** Ids of the operations that use this item as a material (`itemUses` → `enchantOperations`). */
export function enchantOperationIds(
  entries: readonly RuleRows["itemUses"]["entries"][number][],
): number[] {
  return [
    ...new Set(
      entries
        .filter((entry) => entry.use === "enchantMaterial" && entry.source === "enchantOperations")
        .map((entry) => entry.sourceId),
    ),
  ].sort((a, b) => a - b);
}

/** The lines of the material text that state what it can be used for / added to, as written. */
export function enchantKindLines(description: string | null): string[] {
  if (!description) return [];
  return description
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /可使用的种类|可附加种类/.test(line));
}
