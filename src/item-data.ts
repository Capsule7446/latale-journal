import type { Item, Manifest, State } from "../contracts/items-v1/types.d.ts";
import type { RuleManifest } from "../contracts/reading-rules-v1/types.d.ts";
export type { Item } from "../contracts/items-v1/types.d.ts";

/**
 * Same-release check between the items package and the reading-rules package: both must
 * come from the same source database (and game version when the items manifest names one).
 * Items manifests carry `databaseSha256`/`gameVersion` once the contract adds them; until
 * then the producer's input hash is the same database identity.
 */
export function rulesMatchItems(items: Manifest, rules: RuleManifest) {
  const named = items as Manifest & {
    databaseSha256?: string;
    gameVersion?: string;
  };
  const database = named.databaseSha256 ?? items.producer.inputSha256;
  return (
    database === rules.databaseSha256 &&
    (named.gameVersion === undefined || named.gameVersion === rules.gameVersion)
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
export function categoryLabel(item: Item) {
  return item.category.segments
    .map((part, index) =>
      index === 0
        ? dataCategories[part.key]
        : (part.label ?? categoryStates[part.status]),
    )
    .join(" / ");
}
