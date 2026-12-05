import type { Manifest } from "../../../contracts/items-v1/types.d.ts";
import { useRuleQuery } from "../../use-reading-rules";
import type { RuleName } from "../../load-reading-rules";

/**
 * Whether the verified package actually holds rows for a whole collection.
 *
 * A collection the contract names but the producer has not exported yet is declared with zero rows.
 * Every item then reads as "no record", which would hide the tab as if the game had nothing.
 * `false` means the collection cannot answer for any item: that is 资料未接入, not 无记录.
 * (`true` says nothing about one item; the per-item row still decides between 有记录 and 无记录.)
 */
export function useCollectionExported(name: RuleName, items: Manifest | undefined) {
  return useRuleQuery<boolean>(items, `exported\n${name}`, async (source) => {
    const collection = (await source.reader()).manifest.collections.find(
      (entry) => entry.name === name,
    );
    return !!collection && collection.count > 0;
  });
}
