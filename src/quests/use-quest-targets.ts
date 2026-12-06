import type { QuestIndexRow } from "../../contracts/quests-v1/types.d.ts";
import { openingCategory } from "./quest-catalog.ts";
import { useQuestsQuery } from "./use-quests.ts";
import type { QuestsResult } from "./use-quests.ts";

/** Where a quest id opens in the quests area: its category key and the name the quests package gives it. */
export type QuestTarget = { categoryKey: string; name: string };

/**
 * Link targets for the quests an item mentions (道具 → 任务). Only the quests package decides: a quest
 * with no row in it, or with no category the package lists, gets no entry, so no link is made. Opens
 * the first category in table order the quest belongs to (用户 2026-12-05 确认). Each id reads only its
 * own shard; the 18 category rows are tiny.
 */
export function useQuestTargets(
  ids: readonly number[],
): QuestsResult<ReadonlyMap<number, QuestTarget>> {
  const unique = [...new Set(ids)].sort((a, b) => a - b);
  return useQuestsQuery(
    `quest-targets:${unique.join(",")}`,
    async (source) => {
      const [categories, rows] = await Promise.all([
        source.all("categories"),
        Promise.all(unique.map((id) => source.find("questIndex", id))),
      ]);
      const targets = new Map<number, QuestTarget>();
      for (const row of rows as (QuestIndexRow | undefined)[]) {
        const category = row && openingCategory(categories, row);
        if (row && category) targets.set(row.id, { categoryKey: category.key, name: row.name });
      }
      return targets;
    },
    unique.length > 0,
  );
}
