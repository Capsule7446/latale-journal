import { readFileSync } from "node:fs";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { buildRulesPackage, slice } from "./package.ts";

type Rows = { [K in keyof RuleRows]?: RuleRows[K][] };
/**
 * The full producer diplomacy collections the bond page reads (12 areas, 252 support rows, 252 reward
 * rows, 178 reward groups, 5,487 gifts; 11.2.1.1) plus the `publicItems` rows they resolve, copied by
 * slice-bond.mjs from the producer's own projector (never edited by hand).
 *
 * J#51 / wiki-data#62: the rows carry the producer's real `diplomacyRewards.effects` (214 slots) and
 * `diplomacyRewardGroups.meaning` (group 999999 is `noItem`).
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
} = JSON.parse(readFileSync(new URL("bond-rows.json", import.meta.url), "utf8"));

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
