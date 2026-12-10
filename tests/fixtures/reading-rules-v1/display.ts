import { readFileSync } from "node:fs";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { buildRulesPackage, slice } from "./package.ts";

type Rows = { [K in keyof RuleRows]?: RuleRows[K][] };
/**
 * Real producer rows for the 展示 panel, copied by slice-display.mjs (never edited by hand).
 * `items` are the item ids they were taken for; 51000644 is the PANELS acceptance item.
 */
export const display: {
  source: { gameVersion: string; databaseSha256: string };
  scope: string;
  items: number[];
  collections: Required<
    Pick<
      Rows,
      | "itemDisplayPanels"
      | "itemEconomyDetails"
      | "equipmentSetRules"
      | "equipmentStatFormats"
      | "growthEffects"
      | "classes"
      | "panelColors"
      | "panelStrings"
    >
  >;
} = JSON.parse(
  readFileSync(new URL("display-rows.json", import.meta.url), "utf8"),
);

export const displayRow = <K extends keyof typeof display.collections>(
  name: K,
  id: number,
) =>
  (display.collections[name] as Array<{ id: number }>).find(
    (row) => row.id === id,
  ) as RuleRows[K] | undefined;

/**
 * A reading-rules package holding the producer rows above, paired with the items fixture by
 * database identity. `edit` may remove or add rows for one test (the package is rebuilt, the
 * shared slice is restored), e.g. to drop a row to get 无记录 or to key a set to a fixture item.
 */
export function buildDisplayPackage(
  databaseSha256: string,
  edit: (rows: typeof display.collections) => void = () => {},
) {
  const collections = slice.collections as Record<string, unknown[]>;
  const before = { ...collections };
  const rows = Object.fromEntries(
    Object.entries(display.collections).map(([name, list]) => [
      name,
      structuredClone(list),
    ]),
  ) as unknown as typeof display.collections;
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
