import { useState } from "react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import {
  REFERENCE_BASIS,
  fillRange,
  formatCount,
  groupBy,
  templateName,
} from "../shared/format";
import {
  Gate,
  Rule,
  Section,
  useItemId,
  useRelated,
  useRuleRowsByIds,
  useTabEnv,
} from "../shared/rule-data";

/** The shared candidate payload (R2): `itemAffixCandidates` only holds the item → `setId` link. */
type Row = RuleRows["affixCandidateSets"];
type Line = Row["lines"][number];

const GROUP_LABEL: Record<Line["group"], string> = {
  initial: "初始附加词条",
  designated: "指定附加词条",
};

export const lineName = (line: Line) =>
  templateName(line.nameTemplate) ??
  `词条 #${line.optionIds[0] ?? "?"}（名称未收录）`;

const range = (line: Line, value: { min: number; max: number } | null) =>
  value ? fillRange(line.rangeTemplate, value.min, value.max) : "—";

function LineTable({ lines }: { lines: Line[] }) {
  // Gem rows carry the hammer and reroll-scroll ranges; the 85% value only exists when proven.
  const showStages = lines.some((line) => line.hammerRange || line.rerollRange);
  const showReference = lines.some((line) => line.reference85);
  return (
    <table className="rule-table affix-lines">
      <thead>
        <tr>
          <th scope="col">词条</th>
          <th scope="col">{showStages ? "候选范围" : "范围"}</th>
          {showStages && (
            <>
              <th scope="col">锤子打出</th>
              <th scope="col">重洗卷轴洗练范围</th>
            </>
          )}
          {showReference && <th scope="col">85% 参考值</th>}
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.slot} data-slot={line.slot}>
            <th scope="row">{lineName(line)}</th>
            <td>{range(line, line.range)}</td>
            {showStages && (
              <>
                <td>{range(line, line.hammerRange)}</td>
                <td>{range(line, line.rerollRange)}</td>
              </>
            )}
            {showReference && (
              <td data-reference85={line.reference85?.value ?? ""}>
                {line.reference85 ? (
                  <>
                    {formatCount(line.reference85.value)}
                    <small className="muted">
                      {" "}
                      · {REFERENCE_BASIS[line.reference85.basis] ?? line.reference85.basis}
                    </small>
                  </>
                ) : (
                  "—"
                )}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function PoolOptions({ optionIds }: { optionIds: number[] }) {
  const { manifest } = useTabEnv();
  const result = useRuleRowsByIds("abyssWashOptions", optionIds, manifest);
  return (
    <Gate result={result} what="该候选池的词条">
      {(options) => (
        <table className="rule-table pool-options">
          <thead>
            <tr>
              <th scope="col">词条</th>
              <th scope="col">范围</th>
            </tr>
          </thead>
          <tbody>
            {optionIds.map((optionId) => {
              const option = options.get(optionId);
              return (
                <tr key={optionId}>
                  <th scope="row">
                    {option
                      ? (templateName(option.template) ?? `词条 #${optionId}`)
                      : `词条 #${optionId}`}
                    {!option && <small className="muted"> · 未收录</small>}
                  </th>
                  <td>
                    {option
                      ? fillRange(option.rangeTemplate, option.min, option.max)
                      : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Gate>
  );
}

function Pool({ pool }: { pool: Row["pools"][number] }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="pool"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        候选池 {pool.groupId}
        <small className="muted">
          {" "}
          · {pool.lineOrdinal === null ? "条序未定" : `第 ${pool.lineOrdinal} 条`} ·{" "}
          {pool.optionIds.length} 个候选
        </small>
      </summary>
      {open && <PoolOptions optionIds={pool.optionIds} />}
    </details>
  );
}

function AffixBody({ row }: { row: Row }) {
  const groups = groupBy(row.lines, (line) => line.group);
  return (
    <>
      <p className="muted">
        候选范围不是镶嵌后的范围；85% 参考值＝最小＋(最大−最小)×0.85，有小数向上进位，是参考位置，不是几率。
        {row.statedMaxLines !== null && ` 原说明写最多 ${row.statedMaxLines} 条。`}
      </p>
      {(["initial", "designated"] as const).map((group) => {
        const lines = groups.get(group);
        return lines ? (
          <Section key={group} title={GROUP_LABEL[group]}>
            <LineTable lines={lines} />
          </Section>
        ) : null;
      })}
      {row.pools.length > 0 && (
        <Section
          title="候选词条池"
          note="按奈落词条表查找各池的词条；表里没有的保留编号，不猜名称。"
        >
          {row.pools.map((pool) => (
            <Pool key={pool.slot} pool={pool} />
          ))}
        </Section>
      )}
    </>
  );
}

/** 普通候选词条：初始／指定附加词条（范围、锤子与重洗卷轴范围、85% 参考值），候选池折叠。 */
export function AffixTab() {
  const id = useItemId();
  const result = useRelated("itemAffixCandidates", id);
  return (
    <Gate result={result} what="本件的候选词条">
      {(link) => (
        // The item has a link row, so a missing set is a broken package, not "no candidates".
        <Rule
          name="affixCandidateSets"
          id={link.setId}
          missing={
            <p role="alert" className="muted">
              词条组 #{link.setId} 缺失，资料包不完整；这不表示本件没有候选词条。
            </p>
          }
        >
          {(row) => <AffixBody row={row} />}
        </Rule>
      )}
    </Gate>
  );
}
