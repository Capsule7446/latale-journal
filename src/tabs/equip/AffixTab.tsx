import { useState } from "react";
import { ArrowRight } from "lucide-react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { REFERENCE_BASIS, formatCount, groupBy } from "../shared/format";
import { AffixSimulation } from "./AffixSimulation";
import { percentText, plainName, plainRange, plainValue, spawnText } from "./affix-format";
import { SubLink, useSubPage } from "./sub-pages";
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
  plainName(line.nameTemplate) ?? `词条 #${line.optionIds[0] ?? "?"}`;

const range = (line: Line, value: { min: number; max: number } | null) =>
  value ? plainRange(line.nameTemplate, value.min, value.max) : "—";

type TierRow = {
  key: number | string;
  /** 档：来自该选项的镶嵌词条等级；没有对应记录写「—」。 */
  tier: string;
  range: string;
  /** 85% 参考：该档的 `tiers[].reference85`（生产者算好的整数），带词条模板的单位；读不到写「—」。 */
  reference: string;
  /** 档内占比：`tiers[].listSharePercent`，两位小数；读不到写「—」。 */
  share: string;
  /** 刷出：`tiers[].spawnPercent.value`，≈ 加两位小数；读法未证时生产者写 null，写「—」。 */
  spawn: string;
};

/**
 * 普通候选词条的一个词条拆成各档（原型 BQyZM）：`optionIds` 逐个对应镶嵌词条定义（`enchantOptions`），
 * 档取其 `level`，初始范围取其 `initialRange`；85% 参考、档内占比、刷出取同一 `optionId` 的 `line.tiers`（J#128），没有就写「—」。
 */
function tierRows(line: Line, options: Map<number, RuleRows["enchantOptions"]>): TierRow[] {
  const found = line.optionIds.flatMap((optionId, index): TierRow[] => {
    const option = options.get(optionId);
    const stats = line.tiers.find((tier) => tier.optionId === optionId);
    const values = {
      reference:
        stats?.reference85 == null ? "—" : plainValue(line.nameTemplate, stats.reference85),
      share: percentText(stats?.listSharePercent),
      spawn: spawnText(stats?.spawnPercent?.value),
    };
    return option
      ? [
          {
            key: optionId,
            tier: `Lv${option.level}`,
            range: plainRange(line.nameTemplate, option.initialRange.min, option.initialRange.max),
            ...values,
          },
        ]
      : [{ key: `${optionId}-${index}`, tier: "—", range: "—", ...values }];
  });
  if (found.some((row) => row.range !== "—")) return found;
  // 没有一档读得到：保留整条词条自己的范围，不丢数据。
  return [
    {
      key: "line",
      tier: "—",
      range: range(line, line.range),
      reference: line.reference85 ? formatCount(line.reference85.value) : "—",
      share: "—",
      spawn: "—",
    },
  ];
}

function TierTable({ lines }: { lines: Line[] }) {
  const { manifest } = useTabEnv();
  const optionIds = [...new Set(lines.flatMap((line) => line.optionIds))];
  const result = useRuleRowsByIds("enchantOptions", optionIds, manifest);
  return (
    <Gate result={result} what="词条的各档范围">
      {(options) => (
        <table className="rule-table affix-lines affix-tiers">
          <thead>
            <tr>
              <th scope="col">词条</th>
              <th scope="col">档</th>
              <th scope="col" className="num">
                初始范围（最小 ~ 最大）
              </th>
              <th scope="col" className="num">
                85% 参考
              </th>
              <th scope="col" className="num">
                档内占比
              </th>
              <th scope="col" className="num">
                刷出
              </th>
            </tr>
          </thead>
          {lines.map((line) => {
            const rows = tierRows(line, options);
            return (
              <tbody key={line.slot} data-slot={line.slot}>
                {rows.map((row, index) => (
                  <tr key={row.key} data-tier={row.tier}>
                    {index === 0 && (
                      <th scope="rowgroup" rowSpan={rows.length} className="affix-name">
                        {lineName(line)}
                      </th>
                    )}
                    <td className="affix-tier">{row.tier}</td>
                    <td className="num affix-range">{row.range}</td>
                    <td className="num affix-ref" data-label="85% 参考">
                      {row.reference}
                    </td>
                    <td className="num affix-share" data-label="占比">
                      {row.share}
                    </td>
                    <td className="num affix-spawn" data-label="刷出">
                      {row.spawn}
                    </td>
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
      )}
    </Gate>
  );
}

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
                      ? (plainName(option.template) ?? `词条 #${optionId}`)
                      : `词条 #${optionId}`}
                  </th>
                  <td>{option ? plainRange(option.template, option.min, option.max) : "—"}</td>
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
      {row.statedMaxLines !== null && (
        <dl className="requirements" data-testid="affix-max-lines">
          <div>
            <dt>最多条数</dt>
            <dd>{row.statedMaxLines}</dd>
          </div>
        </dl>
      )}
      {(["initial", "designated"] as const).map((group) => {
        const lines = groups.get(group);
        if (!lines) return null;
        // 宝石行带锤子／重洗卷轴范围，沿用多列表；其余按档拆开。
        const gem = lines.some((line) => line.hammerRange || line.rerollRange);
        return (
          <Section key={group} title={GROUP_LABEL[group]}>
            {gem ? <LineTable lines={lines} /> : <TierTable lines={lines} />}
          </Section>
        );
      })}
      {row.pools.length > 0 && (
        <Section title="候选词条池">
          {row.pools.map((pool) => (
            <Pool key={pool.slot} pool={pool} />
          ))}
        </Section>
      )}
    </>
  );
}

/**
 * 「洗练试算 →」入口（原型 c1IYiH）：右上角白底描边胶囊。只有本件有拼图重置候选组、原说明没有明确禁用时才出现；
 * 读取中、没有记录都不占位。
 */
function AffixEntry() {
  const result = useRelated("puzzleResetCandidates", useItemId());
  if (result.status !== "ready") return null;
  const { groupId, eligibility } = result.value;
  if (groupId === null || eligibility === "disabledByText") return null;
  return (
    <div className="awakening-entry affix-entry">
      <SubLink sub="sim" testId="entry-affix-sim" className="sub-link sub-link-capsule">
        洗练试算
        <ArrowRight aria-hidden="true" />
      </SubLink>
    </div>
  );
}

/** 普通候选词条：初始／指定附加词条（范围、锤子与重洗卷轴范围、85% 参考值），候选池折叠；右上角进洗练试算。 */
export function AffixTab() {
  const id = useItemId();
  const result = useRelated("itemAffixCandidates", id);
  if (useSubPage() === "sim") return <AffixSimulation />;
  return (
    <>
      <AffixEntry />
      <AffixList result={result} />
    </>
  );
}

function AffixList({ result }: { result: ReturnType<typeof useRelated<"itemAffixCandidates">> }) {
  return (
    <Gate result={result} what="本件的候选词条">
      {(link) => (
        // The item has a link row, so a missing set is a broken package, not "no candidates".
        <Rule
          name="affixCandidateSets"
          id={link.setId}
          missing={
            <p role="alert" className="muted">
              —
            </p>
          }
        >
          {(row) => <AffixBody row={row} />}
        </Rule>
      )}
    </Gate>
  );
}
