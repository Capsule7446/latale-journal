import type { Manifest } from "../../contracts/items-v1/types.d.ts";
import type { RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";
import type { RuleName, RulesSource } from "../load-reading-rules.ts";
import { useRuleQuery } from "../use-reading-rules.ts";
import { COLLECTION, toEntries } from "./categories.ts";
import type { Entry, FashionKind, WeaponGroup } from "./categories.ts";
import { buildExchangeIndex, dungeonRows, exchangeRows } from "./exchange.ts";
import type { DungeonRow, ExchangeIndex, ExchangeRow } from "./exchange.ts";

/** 一个集合的全部页；清单里没有这个集合或它是空的，就是没有行（不是读取失败）。 */
export async function allRows<K extends RuleName>(source: RulesSource, name: K) {
  const collection = (await source.reader()).manifest.collections.find((entry) => entry.name === name);
  if (!collection?.parts.length) return [] as RuleRows[K][];
  return (await Promise.all(collection.parts.map((_, ordinal) => source.page(name, ordinal)))).flat();
}

/** 按编号取一行；集合不在清单里当作没有这一行。 */
async function findRow<K extends RuleName>(source: RulesSource, name: K, id: number) {
  const exported = (await source.reader()).manifest.collections.some(
    (entry) => entry.name === name && entry.parts.length > 0,
  );
  return exported ? source.find(name, id) : undefined;
}

export type KindData = { entries: Entry[]; groups: WeaponGroup[] };

/** 一类装扮的全部款（已去掉默认款）；集合是空的返回 undefined，界面写「—」。 */
export async function loadKind(source: RulesSource, kind: FashionKind): Promise<KindData | undefined> {
  const name = COLLECTION[kind];
  const rows = await allRows(source, name);
  if (!rows.length) return undefined;
  return {
    entries: toEntries(kind, { [name]: rows }),
    groups: kind === "weaponSkin" ? await allRows(source, "weaponSkinGroups") : [],
  };
}

/** 筛选要覆盖整类，不是当前页：全部页读一次，由共享资料源留在内存里。读取失败是 error，不是空列表。 */
export function useFashion(kind: FashionKind, manifest: Manifest | undefined) {
  return useRuleQuery<KindData>(
    manifest,
    `fashion\n${kind}`,
    (source) => loadKind(source, kind),
    (data) => data.entries.length === 0,
  );
}

export type Acquisition = {
  exchange: ExchangeRow[];
  dungeons: Array<DungeonRow & { name: string | null }>;
};

const indexes = new WeakMap<RulesSource, Promise<ExchangeIndex>>();
/** 兑换索引（组、表、NPC）只在第一次要看兑换时建，之后同一资料源共用。 */
function exchangeIndex(source: RulesSource) {
  let index = indexes.get(source);
  if (!index) {
    index = Promise.all([
      allRows(source, "npcExchangeGroups"),
      allRows(source, "npcExchangeLists"),
      allRows(source, "npcs"),
    ]).then(([groups, lists, npcs]) => buildExchangeIndex({ groups, lists, npcs }));
    indexes.set(source, index);
    index.catch(() => indexes.delete(source));
  }
  return index;
}

async function loadAcquisition(source: RulesSource, items: number[]): Promise<Acquisition> {
  const sources = await Promise.all(items.map((id) => findRow(source, "itemSources", id)));
  const goodsIds = [
    ...new Set(
      sources.flatMap(
        (row) =>
          row?.entries
            .filter((entry) => entry.how === "eventExchange" && entry.source === "npcExchangeGoods")
            .map((entry) => entry.sourceId) ?? [],
      ),
    ),
  ];
  const goods = (
    await Promise.all(goodsIds.map((id) => findRow(source, "npcExchangeGoods", id)))
  ).flatMap((row) => (row ? [row] : []));
  const exchange = goods.length ? exchangeRows(await exchangeIndex(source), goods) : [];
  const passes = (
    await Promise.all(items.map((id) => findRow(source, "dungeonPassRewards", id)))
  ).flatMap((row) => (row ? [row] : []));
  const dungeons = await Promise.all(
    dungeonRows(passes).map(async (row) => ({
      ...row,
      name: (await findRow(source, "dungeons", row.dungeonId))?.name ?? null,
    })),
  );
  return { exchange, dungeons };
}

/**
 * 一款的兑换和副本来源（激活道具等的 `itemSources`、`dungeonPassRewards`）。两样都没有就是 absent，
 * 弹窗里这两节不画。
 */
export function useAcquisition(manifest: Manifest | undefined, items: number[]) {
  return useRuleQuery<Acquisition>(
    manifest,
    `acquire\n${items.join(",")}`,
    (source) => loadAcquisition(source, items),
    (data) => data.exchange.length === 0 && data.dungeons.length === 0,
  );
}
