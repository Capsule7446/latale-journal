import { positionOf } from "./distribution.ts";
import type { DistributionResult } from "./distribution.ts";
import { elyToRmb } from "./settings.ts";

const WIDTH = 640;
const HEIGHT = 230;
const PAD_X = 10;
const TOP = 34;
const BOTTOM = 26;

const full = (value: number) => Math.round(value).toLocaleString("zh-CN");
const compact = (value: number) =>
  value.toLocaleString("zh-CN", { notation: "compact", maximumFractionDigits: 1 });

const MARKERS = [
  ["min", "最少"],
  ["median", "中位数"],
  ["p90", "90% 分位"],
  ["max", "最多"],
] as const;

/**
 * 花费分布图：等宽分桶的柱形，上方标出最少、中位数、90% 分位、最多。
 * 图下面的表格是同一组数字的文字版（含人民币折算）。
 */
export function Distribution({
  result,
  elyPerRmb,
}: {
  result: DistributionResult;
  elyPerRmb: number | null;
}) {
  if (!result.ok) {
    return (
      <p className="sim-warning" role="status" data-testid="sim-distribution-unavailable">
        花费分布：{result.reason}
      </p>
    );
  }
  const { data } = result;
  const { buckets, summary } = data;
  const attempts = data.basis === "attempts";
  const unit = attempts ? "每轮尝试次数" : data.basis === "value" ? "折算总值（Ely）" : "Ely";
  const plotWidth = WIDTH - PAD_X * 2;
  const plotHeight = HEIGHT - TOP - BOTTOM;
  const peak = Math.max(...buckets.map((bucket) => bucket.count));
  const barWidth = plotWidth / buckets.length;
  const x = (value: number) => PAD_X + positionOf(value, summary.min, summary.max) * plotWidth;
  const label = `${attempts ? "次数" : "花费"}分布图，横轴是${unit}：最少 ${full(summary.min)}，中位数 ${full(summary.median)}，90% 分位 ${full(summary.p90)}，最多 ${full(summary.max)}`;
  return (
    <figure className="sim-distribution" data-testid="sim-distribution" data-basis={data.basis}>
      <figcaption>
        {attempts ? "次数分布" : "花费分布"} · {full(data.rounds)} 轮 · 横轴：{attempts ? unit : `总花费（${unit}）`}
      </figcaption>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label} className="distribution-chart">
        {buckets.map((bucket, index) => {
          const height = peak > 0 ? (bucket.count / peak) * plotHeight : 0;
          return (
            <rect
              key={index}
              className="distribution-bar"
              data-count={bucket.count}
              x={PAD_X + index * barWidth + 1}
              y={TOP + plotHeight - height}
              width={Math.max(1, barWidth - 2)}
              height={height}
            >
              <title>
                {full(bucket.from)}～{full(bucket.to)}：{full(bucket.count)} 轮
              </title>
            </rect>
          );
        })}
        <line className="distribution-axis" x1={PAD_X} x2={WIDTH - PAD_X} y1={TOP + plotHeight} y2={TOP + plotHeight} />
        {MARKERS.map(([key, name]) => {
          const at = x(summary[key]);
          // 中位数与 90% 分位可能挨得很近，标签错开高度；两端标签靠边对齐。
          const anchor = key === "min" ? "start" : key === "max" ? "end" : "middle";
          const row = key === "p90" ? 1 : 0;
          return (
            <g key={key} className="distribution-marker" data-marker={key}>
              <line x1={at} x2={at} y1={TOP - 6 - row * 12 + 2} y2={TOP + plotHeight} />
              <text x={at} y={TOP - 10 - row * 12} textAnchor={anchor}>
                {name}
              </text>
            </g>
          );
        })}
        <text className="distribution-tick" x={PAD_X} y={HEIGHT - 8} textAnchor="start">
          {compact(summary.min)}
        </text>
        <text className="distribution-tick" x={WIDTH - PAD_X} y={HEIGHT - 8} textAnchor="end">
          {compact(summary.max)}
        </text>
      </svg>
      <table className="rule-table sim-result-table distribution-table">
        <thead>
          <tr>
            {MARKERS.map(([key, name]) => (
              <th key={key} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr data-testid="sim-distribution-values">
            {MARKERS.map(([key]) => {
              const rmb = attempts ? null : elyToRmb(summary[key], elyPerRmb);
              return (
                <td key={key} data-marker={key}>
                  {full(summary[key])}
                  {rmb !== null && <small className="muted"> ≈ ¥{rmb.toFixed(2)}</small>}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
      {data.notes.map((note) => (
        <p key={note} className="muted" data-testid="sim-distribution-note">
          {note}
        </p>
      ))}
    </figure>
  );
}
