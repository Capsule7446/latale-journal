import type { Manifest } from "../contracts/items-v1/types.d.ts";
import type { BeautyStyle } from "./beauty.ts";
import { useRuleQuery } from "./use-reading-rules.ts";

/**
 * Every `beautyStyles` page of the paired reading-rules package (J#28 reader). Filtering has to
 * cover the whole part, not the page on screen, so all pages are read once and kept in memory
 * by the shared source. A failed read is `error` with retry, never an empty list.
 */
export function useBeautyStyles(items: Manifest | undefined) {
  return useRuleQuery<BeautyStyle[]>(
    items,
    "beauty\nstyles",
    async (source) => {
      const collection = (await source.reader()).manifest.collections.find(
        (entry) => entry.name === "beautyStyles",
      );
      if (!collection?.parts.length) return undefined;
      const pages = await Promise.all(
        collection.parts.map((_, ordinal) => source.page("beautyStyles", ordinal)),
      );
      return pages.flat();
    },
    (rows) => rows.length === 0,
  );
}
