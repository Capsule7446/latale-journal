import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { formatCount, formatPercentRange } from "../shared/format";
import { MaterialList } from "../shared/parts";
import { ItemRefView, Unproven } from "../shared/rule-data";
import { useRuleQuery } from "../../use-reading-rules";
import { CHAIN_LIMIT, walkChain, walkRoute } from "./growth-chain";
import type { RoutePlan } from "../../display-model.ts";
import type { Chain } from "./growth-chain";
import type { Manifest } from "../../../contracts/items-v1/types.d.ts";

export type ForgeRecipe = RuleRows["forgeRecipes"];
export type AbyssRecipe = RuleRows["abyssRefiningRecipes"];
type Route = RuleRows["itemGrowthLinks"]["routes"][number];

/** One recipe on a route: the link row and the recipe it names (undefined = no record for that id). */
export type ForgeCandidate = { route: Route; recipe: ForgeRecipe | undefined };
export type AbyssCandidate = { recipeId: number; recipe: AbyssRecipe | undefined };

const resolvedId = (ref: { id: number | null; state: string } | null | undefined) =>
  ref && ref.state === "resolved" ? ref.id : null;

/**
 * Normal route of one kind from `startId`. `limit` 1 reads only the next step (升阶 is one step; the
 * 强化 tab walks the whole line). Item-to-item links come only from recipes, never from names.
 */
export function useForgeChain(
  kind: Route["kind"],
  startId: number,
  limit: number,
  items: Manifest | undefined,
) {
  return useRuleQuery<Chain<ForgeCandidate>>(
    items,
    `chain\n${kind}\n${startId}\n${limit}`,
    (source) =>
      walkChain<ForgeCandidate>(
        startId,
        async (id) => {
          const links = await source.find("itemGrowthLinks", id);
          const routes = (links?.routes ?? []).filter((route) => route.kind === kind);
          const recipes = await Promise.all(
            routes.map((route) => source.find("forgeRecipes", route.recipeId)),
          );
          return routes.map((route, index) => ({ route, recipe: recipes[index] }));
        },
        (candidate) => resolvedId(candidate.recipe?.result),
        limit,
      ),
  );
}

/**
 * 强化＋升阶的整条路线（J#9）：每一阶取该主件的全部强化、升阶方案；`picks` 是玩家已选的配方 ID。
 * 一个主件有多个方案（分叉、按品质分）时停在该阶等玩家选，不替玩家挑。
 */
export function useForgeRoute(
  startId: number,
  picks: readonly number[],
  items: Manifest | undefined,
) {
  return useRuleQuery<RoutePlan<ForgeCandidate>>(
    items,
    `route\nforge\n${startId}\n${picks.join(",")}`,
    (source) =>
      walkRoute<ForgeCandidate>(
        startId,
        async (id) => {
          const links = await source.find("itemGrowthLinks", id);
          const routes = links?.routes ?? [];
          const recipes = await Promise.all(
            routes.map((route) => source.find("forgeRecipes", route.recipeId)),
          );
          return routes.map((route, index) => ({
            id: route.recipeId,
            result: resolvedId(recipes[index]?.result),
            data: { route, recipe: recipes[index] },
          }));
        },
        picks,
      ),
  );
}

/**
 * 本件之前的阶（强化各级详情要列整条路线，J#58）：从 `itemSources` 的「强化／升阶」来源倒着找，
 * 每一步只在能唯一确定上一件时继续（来源的主件不止一个就停，不替玩家挑）。返回按路线顺序排列，
 * 最后一项是紧挨着本件的那一阶。链接仍只来自配方，不看名称。
 */
export function useForgeBackStages(itemId: number, items: Manifest | undefined) {
  return useRuleQuery<ForgeCandidate[][]>(
    items,
    `back\nforge\n${itemId}`,
    async (source) => {
      const stages: ForgeCandidate[][] = [];
      const visited = new Set<number>([itemId]);
      let id = itemId;
      for (let step = 0; step < CHAIN_LIMIT; step += 1) {
        const sources = await source.find("itemSources", id);
        const entries = (sources?.entries ?? []).filter(
          (entry) =>
            (entry.how === "strengthen" || entry.how === "advance") && entry.source === "forgeRecipes",
        );
        if (entries.length === 0) break;
        const recipes = await Promise.all(entries.map((entry) => source.find("forgeRecipes", entry.sourceId)));
        const found = entries.flatMap((entry, index) =>
          recipes[index] ? [{ entry, recipe: recipes[index]! }] : [],
        );
        const mains = [...new Set(found.flatMap(({ recipe }) => resolvedId(recipe.mainItem) ?? []))];
        if (mains.length !== 1 || visited.has(mains[0]!)) break;
        const main = mains[0]!;
        visited.add(main);
        const links = await source.find("itemGrowthLinks", main);
        stages.unshift(
          found.map(({ entry, recipe }) => ({
            route: links?.routes.find((route) => route.recipeId === recipe.id) ?? {
              slot: entry.slot,
              recipeId: recipe.id,
              kind: entry.how as Route["kind"],
              partChange: "unknown" as const,
            },
            recipe,
          })),
        );
        id = main;
      }
      return stages;
    },
  );
}

/** 奈落燃练路线：最多 3 阶，同样由玩家选方案；不与普通强化相连。 */
export function useRefineRoute(
  startId: number,
  picks: readonly number[],
  items: Manifest | undefined,
) {
  return useRuleQuery<RoutePlan<AbyssCandidate>>(
    items,
    `route\nrefine\n${startId}\n${picks.join(",")}`,
    (source) =>
      walkRoute<AbyssCandidate>(
        startId,
        async (id) => {
          const links = await source.find("itemGrowthLinks", id);
          const ids = links?.refiningRecipeIds ?? [];
          const recipes = await Promise.all(
            ids.map((recipeId) => source.find("abyssRefiningRecipes", recipeId)),
          );
          return ids.map((recipeId, index) => ({
            id: recipeId,
            result: resolvedId(recipes[index]?.result),
            data: { recipeId, recipe: recipes[index] },
          }));
        },
        picks,
      ),
  );
}

/** 奈落燃练 line (at most 3 steps in the data); never joined to the normal route. */
export function useRefiningChain(startId: number, items: Manifest | undefined) {
  return useRuleQuery<Chain<AbyssCandidate>>(
    items,
    `chain\nrefining\n${startId}`,
    (source) =>
      walkChain<AbyssCandidate>(
        startId,
        async (id) => {
          const links = await source.find("itemGrowthLinks", id);
          const ids = links?.refiningRecipeIds ?? [];
          const recipes = await Promise.all(
            ids.map((recipeId) => source.find("abyssRefiningRecipes", recipeId)),
          );
          return ids.map((recipeId, index) => ({ recipeId, recipe: recipes[index] }));
        },
        (candidate) => resolvedId(candidate.recipe?.result),
      ),
  );
}

/** Configured success rate: only an open, valid range is a percentage. */
export function ForgeProbability({ probability }: { probability: ForgeRecipe["probability"] }) {
  const raw = `${probability.minRaw}～${probability.maxRaw}`;
  if (probability.state === "open" && probability.configuredRangePercent)
    return (
      <span data-probability="open">
        {formatPercentRange(
          probability.configuredRangePercent.min,
          probability.configuredRangePercent.max,
        )}
      </span>
    );
  return (
    <span data-probability={probability.state} className="muted">
      {probability.state === "closed" ? "未开放" : "区间异常"}（配置原值 {raw}，不报百分比）
    </span>
  );
}

export function ForgeFailure({ failure }: { failure: ForgeRecipe["failure"] }) {
  return (
    <ul className="plain-list failure-list">
      <li>
        失败提示：
        {failure.hint ? (
          <span className="original-text">{failure.hint}</span>
        ) : (
          <span className="muted">原文未收录（提示代码 {failure.hintCode}）</span>
        )}
      </li>
      <li>
        失败后得到：
        {failure.result ? (
          <ItemRefView item={failure.result} />
        ) : (
          <span className="muted">未配置独立失败结果</span>
        )}
      </li>
      {failure.extra && (
        <li>
          额外产物：
          <ItemRefView item={failure.extra.item} count={failure.extra.count} />
        </li>
      )}
    </ul>
  );
}

/** "疑似配置错误" marks the 4 advance rows whose part changes (PANELS 三 升阶). */
export function PartChange({ partChange }: { partChange: Route["partChange"] }) {
  if (partChange === "changed") return <Unproven>疑似配置错误：部位改变</Unproven>;
  if (partChange === "unknown") return <small className="muted">部位是否改变未知</small>;
  return null;
}

export function ForgeRows({
  options,
  resultLabel,
  showPartChange = false,
}: {
  options: ForgeCandidate[];
  resultLabel: string;
  showPartChange?: boolean;
}) {
  return (
    <table className="rule-table growth-table" data-kind="forge">
      <thead>
        <tr>
          <th scope="col">{resultLabel}</th>
          <th scope="col">主件</th>
          <th scope="col">另投材料（每次）</th>
          <th scope="col">成功率（配置）</th>
          <th scope="col">失败</th>
        </tr>
      </thead>
      <tbody>
        {options.map(({ route, recipe }) => (
          <tr key={route.recipeId} data-recipe={route.recipeId}>
            {recipe ? (
              <>
                <th scope="row">
                  <ItemRefView item={recipe.result} />
                  {showPartChange && <PartChange partChange={route.partChange} />}
                </th>
                <td>
                  <ItemRefView item={recipe.mainItem} />
                  <small className="muted">
                    {" "}
                    · 品质检查原值 {recipe.mainQualityCheck}
                  </small>
                </td>
                <td>
                  <MaterialList materials={recipe.materials} showQuality />
                </td>
                <td>
                  <ForgeProbability probability={recipe.probability} />
                </td>
                <td>
                  <ForgeFailure failure={recipe.failure} />
                </td>
              </>
            ) : (
              <td colSpan={5} className="muted">
                配方 #{route.recipeId} 在资料中没有记录
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function RefiningRows({ options }: { options: AbyssCandidate[] }) {
  return (
    <table className="rule-table growth-table" data-kind="refining">
      <thead>
        <tr>
          <th scope="col">成品</th>
          <th scope="col">主件</th>
          <th scope="col">另投材料（每次）</th>
          <th scope="col">Ely</th>
          <th scope="col">基础成功率</th>
          <th scope="col">失败</th>
        </tr>
      </thead>
      <tbody>
        {options.map(({ recipeId, recipe }) => (
          <tr key={recipeId} data-recipe={recipeId}>
            {recipe ? (
              <>
                <th scope="row">
                  <ItemRefView item={recipe.result} />
                </th>
                <td>
                  <ItemRefView item={recipe.mainItem} />
                </td>
                <td>
                  <MaterialList materials={recipe.materials} />
                </td>
                <td>{formatCount(recipe.feeEly)}</td>
                <td>{recipe.basePercent}%</td>
                <td className="muted">
                  失败提示代码 {recipe.failureHintCode}（原文未导出）；
                  燃练表没有失败结果列，失败后果不在资料中。
                </td>
              </>
            ) : (
              <td colSpan={6} className="muted">
                燃练方案 #{recipeId} 在资料中没有记录
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const CHAIN_END_NOTE: Record<Chain<unknown>["end"], string> = {
  end: "路线到此为止：本件之后没有同类方案。",
  fork: "此处通往不同的成品，后续由玩家选择；列表不替玩家选分支。",
  unresolved: "此阶的成品是缺失或非公开道具，路线无法继续。",
  cycle: "路线回到了已经出现过的道具，已停止。",
  limit: "已读到本页上限，后续阶段未列出。",
};
