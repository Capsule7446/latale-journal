import type { ReactNode } from "react";
import type { Manifest } from "../../contracts/items-v1/types.d.ts";
import { Retry } from "../components";
import { useRuleRow } from "../use-reading-rules";
import type { RuleResult } from "../use-reading-rules";
import { formatStat } from "./format";

/**
 * Four reading outcomes stay apart everywhere in the panel (PANELS 九):
 * 未接入 (no rules data root), 读取失败 (retry offered), 无记录 (verified package, no row;
 * not a claim that the game has none) and 有记录. `what` names the piece in fixed UI wording.
 */
export function Gate<T>({
  result,
  what,
  absent,
  children,
}: {
  result: RuleResult<T>;
  what: string;
  /** Replaces the default 无记录 note, for pieces where no row is the normal case. */
  absent?: ReactNode;
  children: (value: T) => ReactNode;
}) {
  switch (result.status) {
    case "loading":
      return (
        <span className="show-note" data-rule-status="loading">
          {what}读取中…
        </span>
      );
    case "unconnected":
      return (
        <span className="show-note" data-rule-status="unconnected">
          {what}资料未接入
        </span>
      );
    case "error":
      return (
        <span className="show-note show-error" role="alert" data-rule-status="error">
          {what}读取失败：{result.error} <Retry onClick={result.retry} />
        </span>
      );
    case "absent":
      return (
        absent ?? (
          <span className="show-note" data-rule-status="absent">
            {what}无记录
          </span>
        )
      );
    case "ready":
      return <>{children(result.value)}</>;
  }
}

/** One attribute line from the client template of its attribute type. */
export function StatLine({
  type,
  value,
  manifest,
}: {
  type: number;
  value: number;
  manifest: Manifest | undefined;
}) {
  const format = useRuleRow("equipmentStatFormats", type, manifest);
  return (
    <li className="show-stat" data-stat-type={type}>
      <Gate
        result={format}
        what={`属性类型 ${type} 的文字模板`}
        absent={
          <span className="show-note" data-rule-status="absent">
            属性类型 {type}：{value}（文字模板无记录）
          </span>
        }
      >
        {(row) =>
          formatStat(row.template, value) ?? (
            <span className="show-note" data-rule-status="unreadable">
              属性类型 {type}：{value}（文字模板无法读出）
            </span>
          )
        }
      </Gate>
    </li>
  );
}

/** One effect line: the client's own effect text, shown as written. */
export function EffectLine({
  effectId,
  manifest,
}: {
  effectId: number;
  manifest: Manifest | undefined;
}) {
  const effect = useRuleRow("growthEffects", effectId, manifest);
  return (
    <li className="show-effect" data-effect-id={effectId}>
      <Gate
        result={effect}
        what={`效果 ${effectId} 的原文`}
        absent={
          <span className="show-note" data-rule-status="absent">
            效果 {effectId}：原文无记录
          </span>
        }
      >
        {(row) =>
          row.name === null && row.description === null ? (
            <span className="show-note" data-rule-status="missing-text">
              效果 {effectId}：原文缺失
            </span>
          ) : (
            <>
              {row.name !== null && <span className="show-effect-name">{row.name}</span>}
              {row.description !== null && (
                <span className="show-effect-description">{row.description}</span>
              )}
            </>
          )
        }
      </Gate>
    </li>
  );
}

/** A required class: its name from the package, the id when the name is not there. */
export function ClassName({
  classId,
  manifest,
}: {
  classId: number;
  manifest: Manifest | undefined;
}) {
  const row = useRuleRow("classes", classId, manifest);
  return (
    <span className="show-class" data-class-id={classId}>
      {row.status === "ready" && row.value.name !== null
        ? row.value.name
        : `职业 ${classId}`}
    </span>
  );
}
