import { readFileSync } from "node:fs";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { buildRulesPackage, slice } from "./package.ts";

type Rows = { [K in keyof RuleRows]?: RuleRows[K][] };
/**
 * The full producer `beautyStyles` collection (11.2.1.1, 1,631 public styles: hair 1,211 with the
 * 20 普通 styles of journal#173, face 401, skin 19) plus the `publicItems` rows it resolves, copied by
 * slice-beauty.mjs from the producer's rules package (never edited by hand; 普通 included by wiki-data#89).
 *
 * The four common fashion fields are the producer's own values (J#96, re-sliced after wiki-data#61):
 * `fashionScore` is set on every row, `renewal` is always null for beauty (counted per ticket),
 * `listOrder` is the beauty-shop rank within one page (gender, part, quality) taken from `BEAUTY_SHOP._PositionIndex`,
 * set on every row since wiki-data#90 and 1..n in every page (the two 特殊 hair pages skip the unlisted styles at
 * positions 2, 3, so their later styles are 2 lower), and `isDefault` is false (beauty has no default row).
 */
export const beauty: {
  source: { gameVersion: string; databaseSha256: string };
  scope: string;
  collections: Required<Pick<Rows, "beautyStyles" | "publicItems">>;
} = JSON.parse(readFileSync(new URL("beauty-rows.json", import.meta.url), "utf8"));

export const beautyRow = (id: number) =>
  beauty.collections.beautyStyles.find((row) => row.id === id)!;

/**
 * A reading-rules package holding the producer rows above, paired with the items fixture by
 * database identity. `edit` may change clones of the rows for one test (the shared slice is
 * restored), e.g. to give a style an absent gender label.
 */
export function buildBeautyPackage(
  databaseSha256: string,
  edit: (rows: typeof beauty.collections) => void = () => {},
) {
  const collections = slice.collections as Record<string, unknown[]>;
  const before = { ...collections };
  const rows = Object.fromEntries(
    Object.entries(beauty.collections).map(([name, list]) => [name, structuredClone(list)]),
  ) as unknown as typeof beauty.collections;
  edit(rows);
  for (const list of Object.values(rows))
    (list as Array<{ id: number }>).sort((a, b) => a.id - b.id);
  Object.assign(collections, rows);
  try {
    return buildRulesPackage({ databaseSha256 });
  } finally {
    for (const name of Object.keys(rows))
      if (name in before) collections[name] = before[name]!;
      else delete collections[name];
  }
}
