import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";

export type UseEntry = RuleRows["itemUses"]["entries"][number];
export type UseKind = UseEntry["use"];

export type UseGroup = {
  key: string;
  label: string;
  uses: readonly UseKind[];
  /** The reading is not proven (超能探索的副本难度与每次消耗〔读法待证〕). */
  unproven?: boolean;
};

/** PANELS 四「用途」：任务提交｜兑换消耗｜制作与升级材料｜超能探索消耗。 */
export const CONSUMABLE_USE_GROUPS: readonly UseGroup[] = [
  { key: "quest", label: "任务提交", uses: ["questSubmit"] },
  { key: "exchange", label: "兑换消耗", uses: ["exchangeConsume"] },
  { key: "material", label: "制作与升级材料", uses: ["craftingMaterial", "upgradeMaterial"] },
  { key: "indun", label: "超能探索消耗", uses: ["indunFarmCost"], unproven: true },
];

/** PANELS 五「用途」：制造材料／兑换材料。镶嵌材料在「镶嵌（作材料时）」，不在这里。 */
export const OTHER_USE_GROUPS: readonly UseGroup[] = [
  { key: "material", label: "制造材料", uses: ["craftingMaterial", "upgradeMaterial"] },
  { key: "exchange", label: "兑换材料", uses: ["exchangeConsume"] },
];

/** The groups a bag lists; `null` for a bag this module does not define (other tickets own those). */
export function useGroupsFor(bag: string | null): readonly UseGroup[] | null {
  if (bag === "consumables") return CONSUMABLE_USE_GROUPS;
  if (bag === "other") return OTHER_USE_GROUPS;
  return null;
}

/**
 * Whether one `itemUses` entry is shown on this bag's 用途 tab. For the bags with their own groups
 * only the main role is excluded (本件当主件的放强化／升阶，不算用途) and only the listed uses count;
 * the quest bag drops 任务提交 (它在关联任务)；其余背包照旧全部列出。
 */
export function isUseListed(bag: string | null, entry: UseEntry): boolean {
  const groups = useGroupsFor(bag);
  if (groups)
    return (
      entry.role === "material" &&
      groups.some((group) => group.uses.includes(entry.use))
    );
  return bag !== "quests" || entry.use !== "questSubmit";
}

/** Entries by group, in the bag's fixed group order; empty groups are left out. */
export function groupUses(bag: string | null, entries: readonly UseEntry[]) {
  const groups = useGroupsFor(bag) ?? [];
  return groups.flatMap((group) => {
    const rows = entries.filter(
      (entry) => isUseListed(bag, entry) && group.uses.includes(entry.use),
    );
    return rows.length ? [{ ...group, rows }] : [];
  });
}

/** Each group lists this many rows first; more behind「等 N 条」(each row is one rule read). */
export const USE_LIMIT = 10;
