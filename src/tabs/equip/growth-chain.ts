import type { RouteOption, RoutePlan, RouteStage } from "../../display-model.ts";

/**
 * Strengthen route walker (PANELS 三 强化). Pure and request-agnostic: the caller supplies how to
 * read the recipes whose main item is a given item. The route is main item → result, link by link;
 * names, suffixes and numbering never connect two items (I05, I01).
 *
 * A stage with several recipes that lead to the same item (quality variants) continues. A stage whose
 * recipes lead to different items is a fork: the walk stops there, because the player picks the
 * branch (simulation tickets add that choice) and the list does not guess one.
 */
export type ChainEnd =
  | "end" // the last item has no further recipe of this kind
  | "fork" // different results: stop, the player chooses
  | "unresolved" // the only results are missing or non-public items
  | "cycle"
  | "limit";

export type ChainStage<T> = { fromId: number; options: T[] };
export type Chain<T> = {
  stages: ChainStage<T>[];
  end: ChainEnd;
  /** Distinct results at the fork (only for `end: "fork"`). */
  forkResults: number[];
};

export const CHAIN_LIMIT = 40;

export async function walkChain<T>(
  startId: number,
  optionsOf: (id: number) => Promise<T[]>,
  resultOf: (option: T) => number | null,
  limit = CHAIN_LIMIT,
): Promise<Chain<T>> {
  const stages: ChainStage<T>[] = [];
  const visited = new Set<number>([startId]);
  let id = startId;
  for (;;) {
    const options = await optionsOf(id);
    if (options.length === 0) return { stages, end: "end", forkResults: [] };
    stages.push({ fromId: id, options });
    const distinct = [
      ...new Set(options.flatMap((option) => resultOf(option) ?? [])),
    ];
    if (distinct.length === 0) return { stages, end: "unresolved", forkResults: [] };
    if (distinct.length > 1) return { stages, end: "fork", forkResults: distinct };
    id = distinct[0];
    if (visited.has(id)) return { stages, end: "cycle", forkResults: [] };
    if (stages.length >= limit) return { stages, end: "limit", forkResults: [] };
    visited.add(id);
  }
}

/** "+N · 共 k 阶" label for the target-stage heading (stage count only; names come from data). */
export const stageCountLabel = (stages: number) => `共 ${stages} 阶`;

/**
 * 按玩家的选择逐阶连接路线（J#9）。`picks` 是已选的配方 ID：某阶的选项里有被选中的就走它；
 * 只有一个方案就直接走；多个方案又没选，停在该阶（end: "choose"）。主件一律是上一阶的成品。
 */
export async function walkRoute<T>(
  startId: number,
  optionsOf: (id: number) => Promise<RouteOption<T>[]>,
  picks: readonly number[],
  limit = CHAIN_LIMIT,
): Promise<RoutePlan<T>> {
  const chosen = new Set(picks);
  const stages: RouteStage<T>[] = [];
  const visited = new Set<number>([startId]);
  let id = startId;
  for (;;) {
    const options = await optionsOf(id);
    if (options.length === 0) return { stages, end: "end" };
    const picked =
      options.find((option) => chosen.has(option.id)) ??
      (options.length === 1 ? options[0] : null);
    stages.push({ fromId: id, options, picked });
    if (!picked) return { stages, end: "choose" };
    if (picked.result === null) return { stages, end: "unresolved" };
    id = picked.result;
    if (visited.has(id)) return { stages, end: "cycle" };
    if (stages.length >= limit) return { stages, end: "limit" };
    visited.add(id);
  }
}
