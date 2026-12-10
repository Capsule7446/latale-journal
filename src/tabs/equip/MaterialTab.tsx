import type { ReactNode } from "react";
import type { ItemRef } from "../../../contracts/reading-rules-v1/types.d.ts";
import { MATERIAL_LIMIT, materialEntries } from "./material-groups";
import type { UseEntry } from "./material-groups";
import { MaterialRow } from "../shared/RecipeBlock";
import { Gate, Limited, Rule, Section, useItemId, useRelated } from "../shared/rule-data";

type Entry = UseEntry;

/** 「主件 → 成品」：两端都是材料行（24px 图标、蓝色名称链接）。 */
function Flow({ from, to, tag }: { from: ItemRef | null; to: ItemRef | null; tag?: string }) {
  return (
    <span className="used-flow">
      <ul className="material-rows material-rows-inline">
        <MaterialRow item={from} />
      </ul>
      <span aria-hidden="true">→</span>
      <ul className="material-rows material-rows-inline">
        <MaterialRow item={to} />
      </ul>
      {tag && <small className="muted"> · {tag}</small>}
    </span>
  );
}

function Used({ entry }: { entry: Entry }): ReactNode {
  const id = entry.sourceId;
  switch (entry.source) {
    case "forgeRecipes":
      return (
        <Rule name="forgeRecipes" id={id}>
          {(row) => <Flow from={row.mainItem} to={row.result} />}
        </Rule>
      );
    case "abyssRefiningRecipes":
      return (
        <Rule name="abyssRefiningRecipes" id={id}>
          {(row) => <Flow from={row.mainItem} to={row.result} tag="奈落燃练" />}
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
            <ul className="material-rows material-rows-inline">
              <MaterialRow item={row.item} count={row.count} />
            </ul>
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

/** 材料：本件作为材料用在哪些强化／升阶、制作、活动兑换里，每组先列 5 条；行用强化的材料行，没有说明句子。 */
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
                        {entry.count !== null && <small className="quantity"> × {entry.count}</small>}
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
