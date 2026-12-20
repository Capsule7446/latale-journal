import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Button, Disclosure, DisclosurePanel } from "react-aria-components";
import type { ItemRef } from "../../../contracts/reading-rules-v1/types.d.ts";
import { formatEly } from "./format";
import { SOURCE_LIMIT, groupSources } from "./source-groups";
import type { SourceEntry } from "./source-groups";
import { MaterialRow, MaterialRows, RecipeBlock } from "./RecipeBlock";
import { Gate, Limited, Rule, itemRef, useItemId, useRelated } from "./rule-data";

type Entry = SourceEntry;

/** 一行里的主件：材料行（24px 图标、蓝色名称链接）。 */
const MainItem = ({ item }: { item: ItemRef | null }) => (
  <ul className="material-rows">
    <MaterialRow item={item} />
  </ul>
);

function Recipe({ entry }: { entry: Entry }): ReactNode {
  const id = entry.sourceId;
  switch (entry.source) {
    case "forgeRecipes":
      // 由上一阶强化、由升阶得到：整块配方（成功率、主件、材料、角色等级、超越等级）。
      return (
        <Rule name="forgeRecipes" id={id}>
          {(row) => <RecipeBlock recipe={row} />}
        </Rule>
      );
    case "abyssRefiningRecipes":
      return (
        <Rule name="abyssRefiningRecipes" id={id}>
          {(row) => (
            <>
              <MainItem item={row.mainItem} />
              <small className="muted">
                {formatEly(row.feeEly)} · 基础 {row.basePercent}%
              </small>
              <MaterialRows materials={row.materials} />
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
              <MaterialRows materials={row.materials} />
            </>
          )}
        </Rule>
      );
    case "openBoxContents":
      return (
        // 「[图标] 开启 礼包名」；「× N」由行尾排成一列。
        <span className="source-open">
          <ul className="material-rows material-rows-inline">
            <MaterialRow item={itemRef(id)} verb="开启" />
          </ul>
        </span>
      );
    case "quests":
      return (
        <Rule name="quests" id={id}>
          {(row) => <span>{row.name ?? `任务 #${id}`}</span>}
        </Rule>
      );
    case "npcTradeGoods":
      return <span>NPC 商店</span>;
    case "npcExchangeGoods":
      return (
        <Rule name="npcExchangeGoods" id={id}>
          {(row) => (
            <>
              <span>
                兑换
                {row.costElyRaw !== null && (
                  <small className="muted"> · {formatEly(row.costElyRaw)}</small>
                )}
              </span>
              <MaterialRows materials={row.materials} />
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

/** 默认收起的途径：活动 NPC 兑换（B49，原型只展开其余组）。 */
const COLLAPSED_BY_DEFAULT = "eventExchange";

function SourceRow({ entry }: { entry: Entry }) {
  return (
    <li className="source-row" data-source={entry.source}>
      <Recipe entry={entry} />
      {entry.count !== null && <small className="quantity"> × {entry.count}</small>}
    </li>
  );
}

/**
 * 一组途径：组头是 44 高的折叠按钮（标题｜N 项｜箭头），默认展开（活动 NPC 兑换默认收起），键盘 Enter／空格折叠。
 * 每组最多先列 3 条，其余「等 N 条」展开。
 */
function SourceGroup({ group }: { group: ReturnType<typeof groupSources>[number] }) {
  return (
    <Disclosure
      className="source-group rule-section"
      defaultExpanded={group.how !== COLLAPSED_BY_DEFAULT}
      data-group={group.how}
    >
      <h3 className="source-group-heading">
        <Button slot="trigger" className="source-group-trigger">
          <span className="source-group-title">{group.label}</span>
          <span className="source-group-count">{group.rows.length} 项</span>
          <ChevronDown aria-hidden="true" className="source-group-chevron" />
        </Button>
      </h3>
      <DisclosurePanel className="source-group-panel">
        <ul className="source-list" data-how={group.how}>
          <Limited
            rows={group.rows.map((entry) => (
              <SourceRow key={`${entry.how}-${entry.slot}`} entry={entry} />
            ))}
            limit={SOURCE_LIMIT}
            label={`${group.label}`}
          />
        </ul>
      </DisclosurePanel>
    </Disclosure>
  );
}

/**
 * 获取方式（装备、消耗品、其他、任务、宠物各栏共用）：按途径分组，只列得到当前道具的途径。
 * 没有记录的整个标签不出现；界面只放标签与数值，没有说明句子。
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
              <SourceGroup key={group.how} group={group} />
            ))}
          </div>
        );
      }}
    </Gate>
  );
}
