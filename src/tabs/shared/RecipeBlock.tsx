import type { ReactNode } from "react";
import { PackageOpen } from "lucide-react";
import type { ItemRef, RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { GameIcon } from "../../icons/GameIcon";
import { useRuleRow } from "../../use-reading-rules";
import { ItemRefView, useTabEnv } from "./rule-data";

/* ---------------------------------------------------------------------------------------------
 * 配方块（评审第十五、十六节；J#58）：强化、升阶、强化各级详情、获取方式「由升阶得到」共用。
 * 行依次是：成功率、主件、材料、角色等级、超越等级；配了失败结果的配方多一行「失败后／失败产物」。
 * 空项写「—」。材料行：24px 图标、蓝色名称链接、「× N」，行高 44。
 * ------------------------------------------------------------------------------------------- */

export type ForgeRecipeRow = RuleRows["forgeRecipes"];

const EMPTY = <span className="recipe-empty">—</span>;

/** 24px 图标 + 蓝色名称链接 +「× N」。没有道具时写「—」。 */
export function MaterialRow({ item, count }: { item: ItemRef | null; count?: number | null }) {
  if (!item) return <li className="material-row">{EMPTY}</li>;
  return (
    <li className="material-row">
      {item.id !== null && item.state === "resolved" ? (
        <GameIcon
          target={{ kind: "item", id: item.id }}
          placeholder={<PackageOpen aria-hidden="true" />}
          unconnectedText="图标资料未接入"
          className="material-icon"
          decorative
        />
      ) : (
        <span className="item-icon material-icon" aria-hidden="true" />
      )}
      <ItemRefView item={item} count={count} />
    </li>
  );
}

/** 一列材料行；空列表写「—」。 */
export function MaterialRows({
  materials,
}: {
  materials: readonly { slot: number; item: ItemRef; count: number }[];
}) {
  if (materials.length === 0) return EMPTY;
  return (
    <ul className="material-rows">
      {materials.map((material) => (
        <MaterialRow key={material.slot} item={material.item} count={material.count} />
      ))}
    </ul>
  );
}

/** 配置成功率：开放且区间有效才写百分数，其余写「—」（配置原值不进界面）。 */
export function recipeRateText(probability: ForgeRecipeRow["probability"]): string | null {
  const range = probability.configuredRangePercent;
  if (probability.state !== "open" || !range) return null;
  const { min, max } = range;
  if (!(min >= 0 && max <= 100 && min <= max)) return null;
  return min === max ? `${min}%` : `${min}～${max}%`;
}

type Requirements = {
  characterLevel?: { status: string; value: number | null };
  transcend?: { status: string; stage: "I" | "II" | null; value: string | null };
};

/**
 * 角色等级、超越等级。读法等契约 journal#72 与导出 wiki-data#69：资料里还没有 `requirements`
 * 时两项都写「—」，不拿 `conditions` 原值猜。
 */
export function recipeLevels(recipe: ForgeRecipeRow): { characterLevel: string | null; transcend: string | null } {
  const requirements = (recipe as { requirements?: Requirements }).requirements;
  const character = requirements?.characterLevel;
  const transcend = requirements?.transcend;
  return {
    characterLevel:
      character && character.status === "inferred" && character.value !== null
        ? String(character.value)
        : null,
    transcend:
      transcend && transcend.status === "inferred" && transcend.value !== null ? transcend.value : null,
  };
}

/** 失败后得到的道具或失败产物至少有一项：用「有失败策略」的写法。 */
export const hasFailureStrategy = (recipe: ForgeRecipeRow) =>
  recipe.failure.result !== null || recipe.failure.extra !== null;

/** 道具名（不带链接）；读不到就用编号。 */
export function ItemTitle({ id }: { id: number | null }) {
  const { manifest } = useTabEnv();
  const row = useRuleRow("publicItems", id ?? 0, manifest);
  if (id === null) return <>非公开道具</>;
  return <>{row.status === "ready" ? row.value.name : `道具 #${id}`}</>;
}

function Cell({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  return (
    <div className={`recipe-cell ${className}`}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export type StageMark = { current?: boolean; advance?: boolean };

/**
 * 一块配方。`target` 给了就多出最左一列「目标道具」（各级详情）；`marks` 是各级详情里的「本件」「升阶」标记。
 * 手机上各项竖排，每项一行，标签在左。
 */
export function RecipeBlock({
  recipe,
  target,
  marks,
}: {
  recipe: ForgeRecipeRow;
  target?: ItemRef | null;
  marks?: StageMark;
}) {
  const rate = recipeRateText(recipe.probability);
  const levels = recipeLevels(recipe);
  const failure = hasFailureStrategy(recipe);
  const staged = target !== undefined;
  return (
    <div
      className="recipe-block"
      data-recipe={recipe.id}
      data-failure={failure}
      data-staged={staged}
      data-current={marks?.current ? "true" : undefined}
      data-advance={marks?.advance ? "true" : undefined}
    >
      <dl className="recipe-grid">
        {staged && (
          <Cell label="目标道具" className="recipe-target">
            <ul className="material-rows">
              <MaterialRow item={target} />
            </ul>
            {(marks?.current || marks?.advance) && (
              <span className="recipe-marks">
                {marks.current && <span className="recipe-mark recipe-mark-current">本件</span>}
                {marks.advance && <span className="recipe-mark recipe-mark-advance">升阶</span>}
              </span>
            )}
          </Cell>
        )}
        <Cell label="成功率" className="recipe-rate">
          <span data-probability={recipe.probability.state}>{rate ?? EMPTY}</span>
        </Cell>
        <Cell label="主件" className="recipe-main">
          <ul className="material-rows">
            <MaterialRow item={recipe.mainItem} />
          </ul>
        </Cell>
        <Cell label="材料" className="recipe-materials">
          <MaterialRows materials={recipe.materials} />
        </Cell>
        <Cell label="角色等级" className="recipe-level">
          <span data-testid="recipe-character-level">{levels.characterLevel ?? EMPTY}</span>
        </Cell>
        <Cell label="超越等级" className="recipe-transcend">
          <span data-testid="recipe-transcend-level">{levels.transcend ?? EMPTY}</span>
        </Cell>
      </dl>
      {failure && (
        <dl className="recipe-grid recipe-failure">
          {staged && <div className="recipe-cell recipe-target" aria-hidden="true" />}
          <div className="recipe-cell recipe-rate" aria-hidden="true" />
          <Cell label="失败后" className="recipe-main">
            <ul className="material-rows">
              <MaterialRow item={recipe.failure.result} />
            </ul>
          </Cell>
          <Cell label="失败产物" className="recipe-materials">
            {recipe.failure.extra ? (
              <ul className="material-rows">
                <MaterialRow item={recipe.failure.extra.item} count={recipe.failure.extra.count} />
              </ul>
            ) : (
              EMPTY
            )}
          </Cell>
        </dl>
      )}
    </div>
  );
}

/** 各级详情的表头：只出一次；手机上隐藏（每块自带标签）。 */
export function RecipeStageHead() {
  return (
    <div className="recipe-stage-head" aria-hidden="true">
      {["目标道具", "成功率", "主件", "材料", "角色等级", "超越等级"].map((label) => (
        <span key={label}>{label}</span>
      ))}
    </div>
  );
}
