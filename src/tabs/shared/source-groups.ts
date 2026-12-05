import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { groupBy } from "./format.ts";

export type SourceEntry = RuleRows["itemSources"]["entries"][number];

/** 一行一类 (PANELS 三「获取方式」)；顺序固定，只列得到当前形态的途径。 */
export const SOURCE_GROUPS: readonly {
  how: SourceEntry["how"];
  label: string;
  unproven?: boolean;
}[] = [
  { how: "strengthen", label: "由上一阶强化" },
  { how: "advance", label: "由升阶得到" },
  { how: "abyssRefining", label: "奈落燃练" },
  { how: "crafting", label: "制作" },
  { how: "openBox", label: "开包" },
  { how: "questReward", label: "任务奖励" },
  { how: "npcShop", label: "NPC 商店" },
  { how: "mallShop", label: "商城", unproven: true },
  { how: "eventExchange", label: "活动 NPC 兑换" },
  { how: "magicBeautyShop", label: "魔法美容店" },
  { how: "beautyShop", label: "美容店" },
  { how: "breakdown", label: "分解" },
];

/** Per category at most this many rows, the rest behind 「等 N 条」. */
export const SOURCE_LIMIT = 3;

/** Groups entries by category in the fixed order; categories with no entry are left out. */
export function groupSources(entries: readonly SourceEntry[]) {
  const groups = groupBy(entries, (entry) => entry.how);
  return SOURCE_GROUPS.flatMap((group) => {
    const rows = groups.get(group.how);
    return rows?.length ? [{ ...group, rows }] : [];
  });
}
