import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";

export type Operation = RuleRows["enchantOperations"];
export type SeriesRow = RuleRows["enchantOperationSeries"];

/** 规则按 _EnchantType 分四组；超级、降级的含义未证，只列原值。 */
export const ENCHANT_TYPES: readonly { type: number; label: string; unproven?: boolean }[] = [
  { type: 1, label: "普通" },
  { type: 2, label: "超级", unproven: true },
  { type: 3, label: "降级", unproven: true },
  { type: 4, label: "洗练" },
];

export const ACTION_LABEL: Record<Operation["action"], string> = {
  addOption: "添加词条",
  accumulate: "累加",
  replace: "替换",
  changeGroup: "换组",
  advanceOption: "升级词条",
  downgrade: "降级",
  remove: "移除",
  unverified: "含义未证",
};

/**
 * Operations of the proven series whose prerequisite type equals the item's own option type.
 * The item's Type/Class, allow flags, hole or initial affix pool never bind rules (I06).
 */
export function seriesOperations(
  operations: readonly Operation[],
  series: ReadonlyMap<number, SeriesRow>,
  optionType: number,
) {
  return operations.filter(
    (operation) =>
      series.has(operation.id) && operation.prerequisite.optionType === optionType,
  );
}

/** Two material slots that are alternatives (规则 782 style) → the scheme slots; otherwise none. */
export function alternativeSlots(choice: SeriesRow["materialChoice"] | undefined): number[] {
  return choice?.state === "eitherOfSlots" ? choice.slots : [];
}
