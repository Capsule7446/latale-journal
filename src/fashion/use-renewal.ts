import type { Manifest } from "../../contracts/items-v1/types.d.ts";
import { useRuleQuery } from "../use-reading-rules.ts";

/**
 * 按券计的焕新值（`fashionRenewalItems`，J#50 新集合）：道具编号 → 焕新值。
 * 美容和个人名片的焕新值放在获取方式里每张券那一行；查不到（集合没导出、这张券不在表里）写「—」，
 * 所以读取中、读取失败、没有这个集合都按空表处理，不挡住弹窗。
 */
export function useRenewalByItem(items: Manifest | undefined) {
  const result = useRuleQuery<Map<number, number>>(items, "fashion\nrenewal-items", async (source) => {
    const collection = (await source.reader()).manifest.collections.find(
      (entry) => entry.name === "fashionRenewalItems",
    );
    if (!collection?.parts.length) return undefined;
    const pages = await Promise.all(
      collection.parts.map((_, ordinal) => source.page("fashionRenewalItems", ordinal)),
    );
    const byItem = new Map<number, number>();
    for (const row of pages.flat()) if (row.item.id !== null) byItem.set(row.item.id, row.renewal);
    return byItem;
  });
  return result.status === "ready" ? result.value : undefined;
}
