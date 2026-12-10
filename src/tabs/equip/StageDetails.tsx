import { readSimParams } from "../../routes.ts";
import { RecipeBlock, RecipeStageHead } from "../shared/RecipeBlock";
import { Gate, useTabEnv } from "../shared/rule-data";
import { useForgeBackStages, useForgeRoute } from "./growth";
import type { ForgeCandidate } from "./growth";
import { SubBack } from "./sub-pages";

type StageView = { key: string; options: ForgeCandidate[]; current: boolean };

/**
 * 强化各级详情（评审第十六节）：整条路线每阶一块，包括本件之前的阶；表头只出一次。
 * 以本件为主件的那一阶底色 #faedf2 并标「本件」，跨升阶的那一阶标「升阶」；没有晶石列。
 * 一阶有几个方案就并排列几块，选哪一个由试算页定。
 */
export function StageDetails({ id }: { id: number }) {
  const { manifest, params } = useTabEnv();
  const picks = readSimParams(params, "forge").picks;
  const back = useForgeBackStages(id, manifest);
  const forward = useForgeRoute(id, picks, manifest);
  return (
    <section className="sub-page" data-testid="stage-details">
      <div className="sub-head">
        <SubBack />
        <h3>各级详情</h3>
      </div>
      <Gate result={back} what="本件之前的阶">
        {(before) => (
          <Gate result={forward} what="强化路线">
            {(plan) => {
              const stages: StageView[] = [
                ...before.map((options, index) => ({ key: `b${index}`, options, current: false })),
                ...plan.stages.map((stage) => ({
                  key: `f${stage.fromId}`,
                  options: stage.options.map((option) => option.data),
                  current: stage.fromId === id,
                })),
              ];
              return (
                <div className="recipe-stages" data-testid="recipe-stages" data-count={stages.length}>
                  <RecipeStageHead />
                  {stages.map((stage, index) => (
                    <div className="recipe-stage" key={stage.key} data-stage={index + 1} data-current={stage.current}>
                      {stage.options.map(({ route, recipe }) =>
                        recipe ? (
                          <RecipeBlock
                            key={route.recipeId}
                            recipe={recipe}
                            target={recipe.result}
                            marks={{ current: stage.current, advance: route.kind === "advance" }}
                          />
                        ) : (
                          <p className="recipe-empty" key={route.recipeId}>
                            —
                          </p>
                        ),
                      )}
                    </div>
                  ))}
                </div>
              );
            }}
          </Gate>
        )}
      </Gate>
    </section>
  );
}
