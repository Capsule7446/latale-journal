import type { ReactNode } from "react";
import { PackageOpen } from "lucide-react";
import type { ItemRef, RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { GameIcon } from "../../icons/GameIcon";
import { useRuleRow } from "../../use-reading-rules";
import { ItemRefView, itemRef, useTabEnv } from "./rule-data";

/* ---------------------------------------------------------------------------------------------
 * 配方块（评审第十五、十六节；J#58）：强化、升阶、强化各级详情、获取方式「由升阶得到」共用。
 * 行依次是：成功率、主件、材料、角色等级、超越等级；配了失败结果的配方多一行「失败后／失败产物」。
 * 空项写「—」。材料行：24px 图标、蓝色名称链接、「× N」，行高 32；配方块浅灰底、无边框。
 * ------------------------------------------------------------------------------------------- */

export type ForgeRecipeRow = RuleRows["forgeRecipes"];

const EMPTY = <span className="recipe-empty">—</span>;

/** 24px 图标 + 蓝色名称链接 +「× N」。没有道具时写「—」。 */
export function MaterialRow({
  item,
  count,
  verb,
}: {
  item: ItemRef | null;
  count?: number | null;
  /** 图标和名称之间的固定动词，如获取方式里的「开启」。 */
  verb?: string;
}) {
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
      {verb && <span className="material-verb">{verb}</span>}
      <ItemRefView item={item} count={count} />
    </li>
  );
}

/** 模拟里的材料键（道具 ID 字符串；非公开道具用 `hidden:<槽>`）转成道具引用，非公开的写「—」。 */
export const keyRef = (key: string): ItemRef =>
  /^\d+$/.test(key) ? itemRef(Number(key)) : { id: null, state: "excluded" };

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

/**
 * 角色等级、超越等级（契约 journal#72 的 `requirements`，读法 inferred）：已推算的写数值，
 * `none`（没有该条件）与 `unknown`（读不出）都写「—」，不拿 `conditions` 原值猜。
 * 超越Ⅱ 的值是原文（如 "0.01"，不去尾零），Ⅰ 是整数文本；界面只写数值，阶与证据等级写进文档。
 */
export function recipeLevels(recipe: ForgeRecipeRow): { characterLevel: string | null; transcend: string | null } {
  const { characterLevel, transcend } = recipe.requirements;
  return {
    characterLevel: characterLevel.status === "inferred" ? String(characterLevel.value) : null,
    transcend: transcend.status === "inferred" ? transcend.value : null,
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
            <span className="recipe-target-name">
              {target?.state === "resolved" ? <ItemTitle id={target.id} /> : EMPTY}
            </span>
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
