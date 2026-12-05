import type { ReactNode } from "react";
import { MaterialList } from "../shared/parts";
import { formatEly } from "../shared/format";
import {
  Gate,
  ItemRefView,
  Limited,
  Rule,
  Section,
  Unproven,
  useAllRuleRows,
  useItemId,
  useRelated,
  useTabEnv,
} from "../shared/rule-data";
import { USE_LIMIT, groupUses } from "./use-groups";
import type { UseEntry } from "./use-groups";

/** 成品：一个道具 × 数量，缺失时照实说。 */
function Product({ children }: { children: ReactNode }) {
  return (
    <span className="use-product">
      <small className="muted">成品 </small>
      {children}
    </span>
  );
}

function DungeonFarm({ id }: { id: number }) {
  const { manifest } = useTabEnv();
  const dungeons = useAllRuleRows("dungeons", manifest);
  return (
    <Rule name="dungeonFarms" id={id}>
      {(farm) => {
        const dungeon =
          dungeons.status === "ready"
            ? dungeons.value.find((row) => row.farmGroupId === farm.farmGroupId)
            : undefined;
        return (
          <span>
            {dungeon?.name ?? `超能探索 #${farm.farmGroupId}`}
            <small className="muted">
              {" "}
              · 难度 {farm.difficulty} · {farm.characterCount} 人
            </small>
          </span>
        );
      }}
    </Rule>
  );
}

/** One use: what it is used for, how many are needed, and the product, linked where the item is public. */
function Target({ entry }: { entry: UseEntry }): ReactNode {
  const id = entry.sourceId;
  switch (entry.source) {
    case "quests":
      return (
        <Rule name="quests" id={id}>
          {(row) => <span>{row.name ?? `任务 #${id}`}</span>}
        </Rule>
      );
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
              <Product>
                <ItemRefView item={row.item} count={row.count} />
              </Product>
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
              <Product>
                {row.previewItem ? (
                  <ItemRefView item={row.previewItem} count={row.previewCount} />
                ) : row.resultPoolId !== null ? (
                  <span className="muted">结果池 #{row.resultPoolId}（未展开）</span>
                ) : (
                  <span className="muted">成品资料缺失</span>
                )}
              </Product>
              <MaterialList materials={row.materials} />
            </>
          )}
        </Rule>
      );
    case "forgeRecipes":
      return (
        <Rule name="forgeRecipes" id={id}>
          {(row) => (
            <>
              <span>
                主件 <ItemRefView item={row.mainItem} />
              </span>
              <Product>
                {row.result ? (
                  <ItemRefView item={row.result} />
                ) : (
                  <span className="muted">成品资料缺失</span>
                )}
              </Product>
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
                奈落燃练 · 主件 <ItemRefView item={row.mainItem} />
              </span>
              <Product>
                {row.result ? (
                  <ItemRefView item={row.result} />
                ) : (
                  <span className="muted">成品资料缺失</span>
                )}
              </Product>
              <MaterialList materials={row.materials} />
            </>
          )}
        </Rule>
      );
    case "dungeonFarms":
      return <DungeonFarm id={id} />;
    case "enchantOperations":
      // 镶嵌材料在「镶嵌（作材料时）」标签，用途列表不收；留一个可读的兜底而不是漏掉。
      return <span>镶嵌规则 #{id}</span>;
  }
}

function UseRow({ entry }: { entry: UseEntry }) {
  return (
    <li className="use-row" data-use={entry.use} data-source={entry.source}>
      <Target entry={entry} />
      {entry.count !== null && (
        <small className="quantity"> 所需 × {entry.count}</small>
      )}
      {entry.evidence === "unverified" && <Unproven>读法待证</Unproven>}
    </li>
  );
}

/**
 * 用途（消耗品栏、其他栏）：先分组，组内一行一条（目标或配方｜所需数量｜成品）。
 * 消耗品栏：任务提交｜兑换消耗｜制作与升级材料｜超能探索消耗；其他栏：制造材料｜兑换材料。
 * 只列已证的关系，不按名称猜用途；没有记录不表示无法使用。
 */
export function UseTab() {
  const id = useItemId();
  const { item } = useTabEnv();
  const result = useRelated("itemUses", id);
  return (
    <Gate result={result} what="本件的用途">
      {(row) => {
        const groups = groupUses(item.placement.bag, row.entries);
        return (
          <div className="use-groups" data-testid="use-groups">
            {groups.map((group) => (
              <Section
                key={group.key}
                title={group.label}
                note={group.unproven ? <Unproven>读法待证</Unproven> : undefined}
                aside={<span className="muted">{group.rows.length} 条</span>}
              >
                <ul className="source-list" data-use-group={group.key}>
                  <Limited
                    rows={group.rows.map((entry) => (
                      <UseRow key={`${entry.use}-${entry.slot}`} entry={entry} />
                    ))}
                    limit={USE_LIMIT}
                    label={group.label}
                  />
                </ul>
              </Section>
            ))}
            <p className="muted">只列已证的关系；没有用途记录不表示无法使用。</p>
          </div>
        );
      }}
    </Gate>
  );
}
