import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { ItemTitle, RecipeBlock } from "../shared/RecipeBlock";
import { Gate, useRuleRowsByIds, useTabEnv } from "../shared/rule-data";

type Route = RuleRows["itemGrowthLinks"]["routes"][number];

/**
 * 强化、升阶的主页：每条配方一张卡，标题只写目标道具全名，下面是配方块（评审第十六节）。
 * 同一件道具有几条同类配方（分叉、按品质分）就几张卡，不替玩家挑。
 */
export function RecipeCards({ routes }: { routes: readonly Route[] }) {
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
          {routes.map((route) => {
            const recipe = rows.get(route.recipeId);
            return (
              <section className="recipe-card" key={route.recipeId} data-recipe={route.recipeId} data-kind={route.kind}>
                <h3 className="recipe-title">
                  {recipe?.result?.state === "resolved" ? <ItemTitle id={recipe.result.id} /> : "—"}
                </h3>
                {recipe ? <RecipeBlock recipe={recipe} /> : <p className="recipe-empty">—</p>}
              </section>
            );
          })}
        </div>
      )}
    </Gate>
  );
}
