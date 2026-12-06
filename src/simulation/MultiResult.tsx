import type { ReactNode } from "react";
import { Distribution } from "./Distribution.tsx";
import { distributionOfStats } from "./distribution.ts";
import type { SeriesStats, Summary } from "./stats.ts";

const number1 = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });

export type SummaryRow = { key: string; label: ReactNode; summary: Summary };

export function SummaryTable({ rows }: { rows: SummaryRow[] }) {
  return (
    <table className="rule-table sim-result-table">
      <thead>
        <tr>
          <th scope="col">项目</th>
          <th scope="col">最少</th>
          <th scope="col">中位数</th>
          <th scope="col">90% 分位</th>
          <th scope="col">最多</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, summary, key }) => (
          <tr key={key} data-row={key}>
            <th scope="row">{label}</th>
            <td>{number1(summary.min)}</td>
            <td>{number1(summary.median)}</td>
            <td>{number1(summary.p90)}</td>
            <td>{number1(summary.max)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * 多次模拟的共用结果块：轮数与结束状态、各项统计、花费分布。
 * 强化与镶嵌用它；镶嵌多出的「最终等级／数值」行由 `extraRows` 插在成功次数之后。
 */
export function MultiResult({
  stats,
  statusLine,
  limitNote,
  nameOf,
  hasEly = true,
  elyPerRmb,
  extraRows = [],
}: {
  stats: SeriesStats;
  /** 「共 N 轮：完成……」这一句。 */
  statusLine: ReactNode;
  /** 有轮次达到单轮上限时的提示。 */
  limitNote?: ReactNode;
  nameOf: (key: string) => string;
  /** 本版资料有 Ely；false 时不列 Ely 行（不是 0）。 */
  hasEly?: boolean;
  elyPerRmb: number | null;
  extraRows?: SummaryRow[];
}) {
  const materialKeys = Object.keys(stats.materials);
  return (
    <div className="sim-multi-result" data-testid="sim-multi-result" data-rounds={stats.rounds}>
      {stats.hitLimit && limitNote && (
        <p className="sim-warning" role="status">
          {limitNote}
        </p>
      )}
      <p data-testid="sim-status-counts">{statusLine}</p>
      <SummaryTable
        rows={[
          { key: "attempts", label: "操作次数", summary: stats.attempts },
          { key: "successes", label: "成功次数", summary: stats.successes },
          ...extraRows,
          ...(hasEly ? [{ key: "ely", label: "Ely", summary: stats.ely }] : []),
          ...materialKeys.map((key) => ({
            key: `material-${key}`,
            label: nameOf(key),
            summary: stats.materials[key]!,
          })),
          ...(stats.value && stats.valueComplete
            ? [{ key: "total", label: hasEly ? "折算总值（Ely）" : "折算总值（只含材料）", summary: stats.value }]
            : []),
        ]}
      />
      {stats.value && !stats.valueComplete && (
        <p className="muted" data-testid="sim-unpriced">
          折算总值未给：这些材料没填单价（不按 0 计）：
          {stats.unpriced.map(nameOf).join("、")}
        </p>
      )}
      <Distribution result={distributionOfStats(stats, hasEly)} elyPerRmb={elyPerRmb} />
    </div>
  );
}
