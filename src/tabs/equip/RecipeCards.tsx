import type { ReactNode } from "react";
import type { ItemRef, RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { ItemTitle, RecipeBlock } from "../shared/RecipeBlock";
import { Gate, useRuleRowsByIds, useTabEnv } from "../shared/rule-data";

type Route = RuleRows["itemGrowthLinks"]["routes"][number];

const titleOf = (ref: ItemRef | null | undefined) =>
  ref?.state === "resolved" ? <ItemTitle id={ref.id} /> : "—";

/**
 * 强化、升阶的主页：每条配方一张卡，标题行 + 配方块（评审第十六节）。强化的标题是目标道具全名；
 * 升阶的标题是「主件 → 成品」加灰色「升阶」标记。`actions`（各级详情、试算入口）放在第一张卡的标题行右边，
 * 手机上落到标题下、配方块上。同一件道具有几条同类配方（分叉、按品质分）就几张卡，不替玩家挑。
 */
export function RecipeCards({ routes, actions }: { routes: readonly Route[]; actions?: ReactNode }) {
  const { manifest } = useTabEnv();
  const recipes = useRuleRowsByIds(
    "forgeRecipes",
    routes.map((route) => route.recipeId),
    manifest,
  );
  return (
    <Gate result={recipes} what="本件的配方">
      {(rows) => (
        <div className="recipe-cards">
          {routes.map((route, index) => {
            const recipe = rows.get(route.recipeId);
            const advance = route.kind === "advance";
            return (
              <section className="recipe-card" key={route.recipeId} data-recipe={route.recipeId} data-kind={route.kind}>
                <div className="recipe-card-head">
                  <h3 className="recipe-title">
                    {advance ? (
                      <>
                        {/* 手机上只在「→」之后断行：主件与箭头一组、成品与「升阶」标记一组，名称中间不断（原型 DOTo0）。 */}
                        <span className="recipe-title-part">
                          {titleOf(recipe?.mainItem)}
                          <span className="recipe-arrow" aria-hidden="true">
                            {" "}
                            →
                          </span>
                        </span>{" "}
                        <span className="recipe-title-part">
                          {titleOf(recipe?.result)}
                          <span className="recipe-kind-mark">升阶</span>
                        </span>
                      </>
                    ) : (
                      titleOf(recipe?.result)
                    )}
                  </h3>
                  {index === 0 && actions}
                </div>
                {recipe ? <RecipeBlock recipe={recipe} /> : <p className="recipe-empty">—</p>}
              </section>
            );
          })}
        </div>
      )}
    </Gate>
  );
}
