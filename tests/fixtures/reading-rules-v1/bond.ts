import { readFileSync } from "node:fs";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { buildRulesPackage, slice } from "./package.ts";

type Rows = { [K in keyof RuleRows]?: RuleRows[K][] };
/**
 * The full producer diplomacy collections the bond page reads (12 areas, 252 support rows, 252 reward
 * rows, 178 reward groups, 5,487 gifts; 11.2.1.1) plus the `publicItems` rows they resolve, copied by
 * slice-bond.mjs from the producer's own projector (never edited by hand).
 *
 * J#51 exception: the producer does not emit the two J#51 fields yet (wiki-data#62), so `load` below fills
 * placeholders the contract requires: `diplomacyRewards.effects` is `[]` (no effect rows yet) and
 * `diplomacyRewardGroups.meaning` is `items`, except group 999999 which the contract defines as `noItem`
 * (no entries, no shares, totalWeight 0). Re-run slice-bond.mjs after the re-export to replace the file;
 * this adapter is then deleted.
 */
export const bond: {
  source: { gameVersion: string; databaseSha256: string };
  scope: string;
  collections: Required<
    Pick<
      Rows,
      | "diplomacyAreas"
      | "diplomacySupports"
      | "diplomacyRewards"
      | "diplomacyRewardGroups"
      | "diplomacyGifts"
      | "publicItems"
    >
  >;
} = load();

function load() {
  const file = JSON.parse(readFileSync(new URL("bond-rows.json", import.meta.url), "utf8"));
  for (const row of file.collections.diplomacyRewards) row.effects ??= [];
  for (const row of file.collections.diplomacyRewardGroups) {
    row.meaning ??= row.id === 999999 ? "noItem" : "items";
    if (row.meaning === "noItem") Object.assign(row, { entries: [], itemShares: [], totalWeight: 0 });
  }
  return file;
}

/**
 * A reading-rules package holding the producer rows above, paired with the items fixture by
 * database identity. `edit` may change clones of the rows for one test (the shared slice is restored).
 * `also` adds another fixture's collections (e.g. the beauty rows, for the home page counts);
 * `publicItems` rows of both are united by id.
 */
export function buildBondPackage(
  databaseSha256: string,
  edit: (rows: typeof bond.collections) => void = () => {},
  also: Rows = {},
) {
  const collections = slice.collections as Record<string, unknown[]>;
  const before = { ...collections };
  const rows = Object.fromEntries(
    Object.entries(bond.collections).map(([name, list]) => [name, structuredClone(list)]),
  ) as unknown as typeof bond.collections;
  edit(rows);
  for (const [name, list] of Object.entries(also)) {
    const extra = structuredClone(list) as Array<{ id: number }>;
    const own = (rows as Record<string, Array<{ id: number }>>)[name];
    (rows as Record<string, Array<{ id: number }>>)[name] =
      name === "publicItems" && own
        ? [...own, ...extra.filter((row) => !own.some((mine) => mine.id === row.id))]
        : extra;
  }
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
