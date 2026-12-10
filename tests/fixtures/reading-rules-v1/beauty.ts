import { readFileSync } from "node:fs";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { buildRulesPackage, slice } from "./package.ts";

type Rows = { [K in keyof RuleRows]?: RuleRows[K][] };
/**
 * The full producer `beautyStyles` collection (11.2.1.1, 1,611 public styles) plus the
 * `publicItems` rows it resolves, copied by slice-beauty.mjs (never edited by hand).
 *
 * J#50 exception: the producer does not emit the four common fashion fields yet (wiki-data#61), so each row
 * carries placeholders: `fashionScore` copies `shiningHairDisplayScore`, `renewal`/`listOrder` are null,
 * `isDefault` is false. Re-run slice-beauty.mjs after the re-export to replace the whole file.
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
