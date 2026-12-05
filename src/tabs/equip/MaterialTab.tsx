import type { ReactNode } from "react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { groupBy } from "../shared/format";
import {
  Gate,
  ItemRefView,
  Limited,
  Rule,
  Section,
  Unproven,
  useItemId,
  useRelated,
} from "../shared/rule-data";

type Entry = RuleRows["itemUses"]["entries"][number];

/** Each group lists this many rows first (PANELS 三「材料」每组先列 5 条). */
export const MATERIAL_LIMIT = 5;

export const MATERIAL_GROUPS: readonly { use: Entry["use"]; label: string }[] = [
  { use: "upgradeMaterial", label: "强化／升阶时另投" },
  { use: "craftingMaterial", label: "制作材料" },
  { use: "exchangeConsume", label: "活动 NPC 兑换时交出" },
];

/** Material rows only: when the item is the main piece (role main) it belongs to 强化／升阶, not here. */
export function materialEntries(entries: readonly Entry[]) {
  const groups = groupBy(
    entries.filter((entry) => entry.role === "material"),
    (entry) => entry.use,
  );
  return MATERIAL_GROUPS.flatMap((group) => {
    const rows = groups.get(group.use);
    return rows?.length ? [{ ...group, rows }] : [];
  });
}

function Used({ entry }: { entry: Entry }): ReactNode {
  const id = entry.sourceId;
  switch (entry.source) {
    case "forgeRecipes":
      return (
        <Rule name="forgeRecipes" id={id}>
          {(row) => (
            <span>
              <ItemRefView item={row.mainItem} /> → <ItemRefView item={row.result} />
            </span>
          )}
        </Rule>
      );
    case "abyssRefiningRecipes":
      return (
        <Rule name="abyssRefiningRecipes" id={id}>
          {(row) => (
            <span>
              <ItemRefView item={row.mainItem} /> → <ItemRefView item={row.result} />
              <small className="muted"> · 奈落燃练</small>
            </span>
          )}
        </Rule>
      );
    case "craftingRecipes":
    case "specialCraftingRecipes":
      return (
        <Rule name={entry.source} id={id}>
          {(row) => <span>{row.name ?? `配方 #${id}`}</span>}
        </Rule>
      );
    case "npcExchangeGoods":
      return (
        <Rule name="npcExchangeGoods" id={id}>
          {(row) => (
            <span>
              兑换 <ItemRefView item={row.item} count={row.count} />
            </span>
          )}
        </Rule>
      );
    default:
      return (
        <span>
          {entry.source} #{id}
        </span>
      );
  }
}

/** 材料：本件作为材料用在哪些强化／升阶、制作、活动兑换里，每组先列 5 条。 */
export function MaterialTab() {
  const id = useItemId();
  const result = useRelated("itemUses", id);
  return (
    <Gate result={result} what="本件的材料用途">
      {(row) => {
        const groups = materialEntries(row.entries);
        return groups.length === 0 ? null : (
          <>
            {groups.map((group) => (
              <Section key={group.use} title={group.label}>
                <ul className="source-list" data-use={group.use}>
                  <Limited
                    rows={group.rows.map((entry) => (
                      <li className="source-row" key={`${entry.use}-${entry.slot}`}>
                        <Used entry={entry} />
                        {entry.count !== null && (
                          <small className="quantity"> · 本件 {entry.count} 个</small>
                        )}
                        {entry.evidence === "unverified" && <Unproven>读法待证</Unproven>}
                      </li>
                    ))}
                    limit={MATERIAL_LIMIT}
                    label={group.label}
                  />
                </ul>
              </Section>
            ))}
          </>
        );
      }}
    </Gate>
  );
}
