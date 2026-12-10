import { readFileSync } from "node:fs";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { buildRulesPackage, slice } from "./package.ts";

type Rows = { [K in keyof RuleRows]?: RuleRows[K][] };
/**
 * Real producer rows (11.2.1.1, wiki-data#61 export) for the six fashion pages J#65 builds, copied
 * by slice-fashion.mjs and never edited by hand: the whole decorations, nameCardAppearances,
 * mountAppearances, motionDecorations, weaponAppearances, weaponSkinGroups and fashionRenewalItems
 * collections, plus the itemSources / dungeonPassRewards / dungeons / exchange chain / npcs /
 * publicItems rows reachable from the activation items.
 */
export const fashion: {
  source: { gameVersion: string; databaseSha256: string };
  scope: string;
  collections: Required<
    Pick<
      Rows,
      | "decorations"
      | "nameCardAppearances"
      | "mountAppearances"
      | "motionDecorations"
      | "weaponAppearances"
      | "weaponSkinGroups"
      | "fashionRenewalItems"
      | "itemSources"
      | "dungeonPassRewards"
      | "dungeons"
      | "npcExchangeGoods"
      | "npcExchangeGroups"
      | "npcExchangeLists"
      | "npcs"
      | "publicItems"
    >
  >;
} = JSON.parse(readFileSync(new URL("fashion-rows.json", import.meta.url), "utf8"));

/**
 * A reading-rules package holding the producer rows above, paired with the items fixture by
 * database identity. `edit` may change clones of the rows for one test (the shared slice is
 * restored), e.g. to point a style at an item the items fixture names.
 */
export function buildFashionPackage(
  databaseSha256: string,
  edit: (rows: typeof fashion.collections) => void = () => {},
) {
  const collections = slice.collections as Record<string, unknown[]>;
  const before = { ...collections };
  const rows = Object.fromEntries(
    Object.entries(fashion.collections).map(([name, list]) => [name, structuredClone(list)]),
  ) as unknown as typeof fashion.collections;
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
