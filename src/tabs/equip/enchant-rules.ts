import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";

export type Operation = RuleRows["enchantOperations"];
export type SeriesRow = RuleRows["enchantOperationSeries"];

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
