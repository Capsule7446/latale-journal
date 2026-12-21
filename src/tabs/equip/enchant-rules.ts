import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";

export type Operation = RuleRows["enchantOperations"];
export type SeriesRow = RuleRows["enchantOperationSeries"];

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
