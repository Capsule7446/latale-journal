import type { ItemsRelease } from "../load-items";
import { useRuleQuery } from "../use-reading-rules";
import { useQuestsQuery } from "../quests/use-quests";
import { CATEGORIES } from "../fashion/categories";
import type { FashionKind } from "../fashion/categories";
import { loadKind } from "../fashion/use-fashion";
import type { FeatureId } from "./features.ts";

export type FeatureCounts = Partial<Record<FeatureId, number>>;

const KINDS = Object.keys(CATEGORIES) as FashionKind[];

const collectionCount = (
  collections: { name: string; count: number }[],
  name: string,
) => collections.find((entry) => entry.name === name)?.count;

/**
 * 首页卡片和「全部功能」里每项的条数，只读各资料包清单里的计数，与资料包一致。
 * 没接资料、还在读取、读取失败都不出现在结果里，界面写「—」，不写 0。
 * `enabled` 为 false（不在首页、菜单也没打开）时不去读任务和规则资料包。
 * 新功能上线后在这里加一项：键用 `features.ts` 里的 id。
 */
export function useFeatureCounts(
  items: ItemsRelease | undefined,
  enabled: boolean,
): FeatureCounts {
  const quests = useQuestsQuery(
    "shell\ncount",
    async (source) => (await source.reader()).manifest.collections,
    enabled,
  );
  const beauty = useRuleQuery(
    enabled ? items?.manifest : undefined,
    "shell\ncount\nbeauty",
    async (source) =>
      collectionCount((await source.reader()).manifest.collections, "beautyStyles"),
  );
  // 支援者人数＝diplomacySupports 里不同 personType 的个数（清单里的 252 是等级行数，不是人数）。
  const bond = useRuleQuery(
    enabled ? items?.manifest : undefined,
    "shell\ncount\nbond",
    async (source) => {
      const collection = (await source.reader()).manifest.collections.find(
        (entry) => entry.name === "diplomacySupports",
      );
      if (!collection?.parts.length) return undefined;
      const pages = await Promise.all(
        collection.parts.map((_, ordinal) => source.page("diplomacySupports", ordinal)),
      );
      return new Set(pages.flat().map((row) => row.personType)).size;
    },
  );
  // 其余六类装扮：数的是列出的款（默认款不计、名片只数游戏里显示的），所以要读行，不能用清单的总数。
  // 读到的页留在共享资料源里，进入对应页面时不再请求。
  const fashion = useRuleQuery(
    enabled ? items?.manifest : undefined,
    "shell\ncount\nfashion",
    async (source) =>
      Object.fromEntries(
        await Promise.all(
          KINDS.map(async (kind) => [kind, (await loadKind(source, kind))?.entries.length] as const),
        ),
      ) as Partial<Record<FashionKind, number>>,
  );
  const counts: FeatureCounts = {};
  if (items) counts.items = items.manifest.coverage.count;
  if (fashion.status === "ready")
    for (const kind of KINDS) {
      const value = fashion.value[kind];
      if (value !== undefined) counts[kind] = value;
    }
  if (quests.status === "ready") {
    const index = collectionCount(quests.value, "questIndex");
    const points = collectionCount(quests.value, "pointMissions");
    if (index !== undefined && points !== undefined) counts.quests = index + points;
  }
  if (beauty.status === "ready") counts.beauty = beauty.value;
  if (bond.status === "ready") counts.bond = bond.value;
  return counts;
}
