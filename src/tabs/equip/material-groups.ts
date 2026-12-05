import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { groupBy } from "../shared/format.ts";

export type UseEntry = RuleRows["itemUses"]["entries"][number];

/** Each group lists this many rows first (PANELS 三「材料」每组先列 5 条). */
export const MATERIAL_LIMIT = 5;

export const MATERIAL_GROUPS: readonly { use: UseEntry["use"]; label: string }[] = [
  { use: "upgradeMaterial", label: "强化／升阶时另投" },
  { use: "craftingMaterial", label: "制作材料" },
  { use: "exchangeConsume", label: "活动 NPC 兑换时交出" },
];

/** Material rows only: when the item is the main piece (role main) it belongs to 强化／升阶, not here. */
export function materialEntries(entries: readonly UseEntry[]) {
  const groups = groupBy(
    entries.filter((entry) => entry.role === "material"),
    (entry) => entry.use,
  );
  return MATERIAL_GROUPS.flatMap((group) => {
    const rows = groups.get(group.use);
    return rows?.length ? [{ ...group, rows }] : [];
  });
}
