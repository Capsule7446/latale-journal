import type { Item, Manifest, State } from "../contracts/items-v1/types.d.ts";
import type { RuleManifest } from "../contracts/reading-rules-v1/types.d.ts";
export type { Item } from "../contracts/items-v1/types.d.ts";

/**
 * Same-release check between the items package and the reading-rules package: both must
 * come from the same source database and game version. The items manifest's
 * `databaseSha256` is authoritative; the producer's input hash is only the fallback for a
 * manifest that does not carry it.
 */
export function rulesMatchItems(
  items: Pick<Manifest, "producer"> & {
    databaseSha256?: string;
    gameVersion?: string;
  },
  rules: RuleManifest,
) {
  const database = items.databaseSha256 ?? items.producer.inputSha256;
  return (
    database === rules.databaseSha256 &&
    (items.gameVersion === undefined || items.gameVersion === rules.gameVersion)
  );
}

// Navigation labels are UI text; every non-root label comes from the release.
export const dataCategories: Record<string, string> = {
  equipment: "装备",
  consumables: "消耗",
  other: "其他",
  quests: "任务",
  pets: "宠物",
};
export const categoryStates: Record<State, string> = {
  success: "已辨识",
  missing: "分类缺失",
};
export const categoryKey = (keys: string[]) =>
  keys.map(encodeURIComponent).join("/");
/**
 * 分类路径：从道具类型起，按游戏给的部位、种类往下写，有几层写几层；不写背包，没有名称的层
 * 不写（评审记录第三十节 S14）。道具类型和第二层都没有名称时用放置信息里的类型名，仍没有写「—」。
 */
export function categoryPath(item: Item) {
  const labels = item.category.segments
    .slice(1)
    .flatMap((part) => (part.label ? [part.label] : []))
    .filter((label, index, all) => label !== all[index - 1]);
  if (labels.length) return labels.join(" / ");
  return item.placement.typeLabel ?? "—";
}
export function categoryLabel(item: Item) {
  return item.category.segments
    .map((part, index) =>
      index === 0
        ? dataCategories[part.key]
        : (part.label ?? categoryStates[part.status]),
    )
    .join(" / ");
}
