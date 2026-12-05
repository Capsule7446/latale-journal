import type { ReactNode } from "react";
import { formatEly } from "./format";
import { SOURCE_LIMIT, groupSources } from "./source-groups";
import type { SourceEntry } from "./source-groups";
import { MaterialList } from "./parts";
import {
  Gate,
  ItemRefView,
  Limited,
  Rule,
  Section,
  Unproven,
  itemRef,
  useItemId,
  useRelated,
} from "./rule-data";

type Entry = SourceEntry;

function Recipe({ entry }: { entry: Entry }): ReactNode {
  const id = entry.sourceId;
  switch (entry.source) {
    case "forgeRecipes":
      return (
        <Rule name="forgeRecipes" id={id}>
          {(row) => (
            <>
              <span>
                主件 <ItemRefView item={row.mainItem} />
              </span>
              <MaterialList materials={row.materials} />
            </>
          )}
        </Rule>
      );
    case "abyssRefiningRecipes":
      return (
        <Rule name="abyssRefiningRecipes" id={id}>
          {(row) => (
            <>
              <span>
                主件 <ItemRefView item={row.mainItem} />
                <small className="muted">
                  {" "}
                  · {formatEly(row.feeEly)} · 基础 {row.basePercent}%
                </small>
              </span>
              <MaterialList materials={row.materials} />
            </>
          )}
        </Rule>
      );
    case "craftingRecipes":
    case "specialCraftingRecipes":
      return (
        <Rule name={entry.source} id={id}>
          {(row) => (
            <>
              <span>
                {row.name ?? `配方 #${id}`}
                <small className="muted"> · {formatEly(row.feeEly)}</small>
              </span>
              <MaterialList materials={row.materials} />
            </>
          )}
        </Rule>
      );
    case "openBoxContents":
      return (
        <span>
          开启 <ItemRefView item={itemRef(id)} />
        </span>
      );
    case "quests":
      return (
        <Rule name="quests" id={id}>
          {(row) => <span>{row.name ?? `任务 #${id}`}</span>}
        </Rule>
      );
    case "npcTradeGoods":
      return <span>NPC 商店商品 #{id}</span>;
    case "npcExchangeGoods":
      return (
        <Rule name="npcExchangeGoods" id={id}>
          {(row) => (
            <>
              <span>
                兑换商品 #{id}
                {row.costElyRaw !== null && (
                  <small className="muted"> · {formatEly(row.costElyRaw)}</small>
                )}
              </span>
              <MaterialList materials={row.materials} />
            </>
          )}
        </Rule>
      );
    case "magicHouseOffers":
    case "magicHouseLegacyOffers":
      return (
        <Rule name={entry.source} id={id}>
          {(row) => (
            <span>
              {row.name ?? `商品 #${id}`}
              <small className="muted"> · {row.costPoints} 积分</small>
              {entry.source === "magicHouseLegacyOffers" && (
                <small className="muted"> · 旧版</small>
              )}
            </span>
          )}
        </Rule>
      );
    case "beautyStyles":
      return (
        <Rule name="beautyStyles" id={id}>
          {(row) => <span>{row.name ?? `款式 #${id}`}</span>}
        </Rule>
      );
    case "clientShopBundles":
      return (
        <Rule name="clientShopBundles" id={id}>
          {(row) => <span>{row.name ?? `商城礼包 #${id}`}</span>}
        </Rule>
      );
    case "breakdownRules":
      return (
        <Rule name="breakdownRules" id={id}>
          {(row) => (
            <span>
              分解方案 #{id}
              <small className="muted"> · 品质原值 {row.quality}</small>
            </span>
          )}
        </Rule>
      );
    case "abyssBreakdownRules":
      return <span>奈落分解方案 #{id}</span>;
  }
}

function SourceRow({ entry }: { entry: Entry }) {
  return (
    <li className="source-row" data-source={entry.source}>
      <Recipe entry={entry} />
      {entry.count !== null && <small className="quantity"> × {entry.count}</small>}
      {entry.evidence === "unverified" && (
        <Unproven>读法待证</Unproven>
      )}
    </li>
  );
}

/**
 * 获取方式（装备、消耗品、其他、任务、宠物各栏共用）：按途径分组，每组最多 3 条。
 * 只列得到当前道具的途径；没有记录的整个标签不出现，不等于拿不到。
 */
export function SourceTab() {
  const id = useItemId();
  const result = useRelated("itemSources", id);
  return (
    <Gate result={result} what="本件的获取方式">
      {(row) => {
        const groups = groupSources(row.entries);
        return (
          <div className="source-groups" data-testid="source-groups">
            {groups.map((group) => (
              <Section
                key={group.how}
                title={group.label}
                note={group.unproven ? <Unproven>待证</Unproven> : undefined}
              >
                <ul className="source-list" data-how={group.how}>
                  <Limited
                    rows={group.rows.map((entry) => (
                      <SourceRow key={`${entry.how}-${entry.slot}`} entry={entry} />
                    ))}
                    limit={SOURCE_LIMIT}
                    label={`${group.label}`}
                  />
                </ul>
              </Section>
            ))}
            <p className="muted">
              只列得到当前形态的途径；怪物掉落不在此列，没有来源记录不表示无法获得。
            </p>
          </div>
        );
      }}
    </Gate>
  );
}
