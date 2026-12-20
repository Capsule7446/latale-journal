import { useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { ItemRef } from "../../contracts/reading-rules-v1/types.d.ts";
import { MaterialRow } from "../tabs/shared/RecipeBlock";
import { SubBack } from "../tabs/equip/sub-pages";
import type { Bucket, Summary } from "./stats.ts";
import { kpiNumber, niceTicks, tableNumber, tickText } from "./sim-format.ts";
import "./sim.css";

/* ---------------------------------------------------------------------------------------------
 * 试算子页的共用零件（原型 e3SF1／P65FsS／Z9CeQ7／c1IYiH）：「‹ 返回 + 标题」、编号卡片、
 * 计算次数、KPI 卡、平均每次、条形图、分布图、材料表。界面只放标签与数值，不放说明句。
 * ------------------------------------------------------------------------------------------- */

export function SimHead({ title, aside }: { title: string; aside?: ReactNode }) {
  return (
    <div className="sx-head">
      <SubBack arrow />
      <h3>{title}</h3>
      {aside && <div className="sx-head-aside">{aside}</div>}
    </div>
  );
}

/** 编号卡片：圆形黑底数字 + 标题。 */
export function SimCard({
  step,
  title,
  children,
  testId,
  narrowField,
}: {
  step?: number | string;
  title: string;
  children: ReactNode;
  testId?: string;
  /** 卡里的单个下拉不拉满整行（普通洗练的「品质」）。 */
  narrowField?: boolean;
}) {
  return (
    <section className="sx-card" data-testid={testId} data-narrow-field={narrowField || undefined}>
      <h4 className="sx-card-title">
        {step !== undefined && <span className="sx-step">{step}</span>}
        {title}
      </h4>
      {children}
    </section>
  );
}

export function SimField({ label, children, wide }: { label: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className="sx-field" data-wide={wide || undefined}>
      <span className="sx-label">{label}</span>
      <div>{children}</div>
    </div>
  );
}

/** 下拉：原生 select，外观按原型（浅灰底、右侧箭头）。 */
export function SimSelect({
  label,
  value,
  onChange,
  options,
  disabled,
  testId,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <span className="sx-select">
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        data-testid={testId}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" />
    </span>
  );
}

/** 分段选择（外交 Lv1～5、非洗练／洗练）：当前项黑底白字。 */
export function SimSegmented<T extends string | number>({
  label,
  value,
  onChange,
  options,
  testId,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  testId?: string;
}) {
  return (
    <div className="sx-segmented" role="radiogroup" aria-label={label} data-testid={testId}>
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** 开关（耐久度「无视」「补到 100%」）：只放标签。 */
export function SimToggle({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="sx-toggle" data-disabled={disabled || undefined}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span className="sx-toggle-track" aria-hidden="true" />
      {label}
    </label>
  );
}

export const ROUND_CHOICES = [10, 100, 300] as const;
export const DEFAULT_SIM_ROUNDS = 100;
export const MAX_SIM_ROUNDS = 1000;

/** 自定义次数是否合法：1～1000 的整数。 */
export const validRounds = (value: number) => Number.isInteger(value) && value >= 1 && value <= MAX_SIM_ROUNDS;

/**
 * 「计算次数」：10／100／300 三个胶囊、自定义 1～1000、蓝色「开始计算」；计算中同一位置变成「停止」。
 * `unit` 是次数的单位词（强化写「轮」，卡片标题仍写「计算次数」）。
 */
export function RoundsCard({
  step,
  rounds,
  onRounds,
  onStart,
  onStop,
  running,
  canStart = true,
}: {
  step: number | string;
  rounds: number;
  onRounds: (rounds: number) => void;
  onStart: () => void;
  onStop?: () => void;
  running: boolean;
  canStart?: boolean;
}) {
  const [draft, setDraft] = useState(String(rounds));
  const id = useId();
  const parsed = Number(draft);
  const invalid = draft.trim() === "" || !validRounds(parsed);
  const choose = (value: number) => {
    setDraft(String(value));
    onRounds(value);
  };
  return (
    <SimCard step={step} title="计算次数" testId="sim-rounds">
      <div className="sx-rounds">
        <div className="sx-chips" role="radiogroup" aria-label="计算次数">
          {ROUND_CHOICES.map((choice) => (
            <button
              key={choice}
              type="button"
              role="radio"
              aria-checked={rounds === choice}
              disabled={running}
              onClick={() => choose(choice)}
            >
              {choice} 次
            </button>
          ))}
        </div>
        <div className="sx-field sx-rounds-custom">
          <label htmlFor={id} className="sx-label">
            自定次数（1～1000）
          </label>
          <input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            value={draft}
            disabled={running}
            aria-invalid={invalid}
            onChange={(event) => {
              const text = event.target.value;
              setDraft(text);
              const next = Number(text);
              if (text.trim() !== "" && validRounds(next)) onRounds(next);
            }}
          />
        </div>
        {running && onStop ? (
          <button type="button" className="sx-primary sx-stop" onClick={onStop}>
            停止
          </button>
        ) : (
          <button type="button" className="sx-primary" disabled={running || !canStart || invalid} onClick={onStart}>
            开始计算
          </button>
        )}
      </div>
    </SimCard>
  );
}

/** 计算中的进度条：「第 N 阶段 · 词条 · 已跑 / 总轮数」等，由调用方给文字。 */
export function SimProgress({ done, total, text }: { done: number; total: number; text: string }) {
  return (
    <div className="sx-progress" data-testid="sim-progress">
      <span data-testid="sim-progress-text">{text}</span>
      <progress aria-label="计算进度" value={done} max={Math.max(1, total)} />
    </div>
  );
}

/** 结果区标题「结果」，可带编号。 */
export function ResultHeading({ step }: { step?: number | string }) {
  return (
    <h4 className="sx-result-title">
      {step !== undefined && <span className="sx-step">{step}</span>}
      结果
    </h4>
  );
}

/** 可折叠条：「逐阶规则 ｜ 摘要 ˅」。 */
export function SimFold({ title, summary, children, testId }: { title: string; summary?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <details className="sx-fold" data-testid={testId}>
      <summary>
        <strong>{title}</strong>
        {summary && <span className="sx-fold-summary">{summary}</span>}
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className="sx-fold-body">{children}</div>
    </details>
  );
}

export type KpiItem = { value: string; label: string; testId?: string };

/** 一排 KPI 卡：大数字 + 小标签。 */
export function KpiRow({ title, items, testId }: { title?: string; items: readonly KpiItem[]; testId?: string }) {
  return (
    <div className="sx-block" data-testid={testId}>
      {title && <h5 className="sx-block-title">{title}</h5>}
      <div className="sx-kpis" style={{ gridTemplateColumns: `repeat(${Math.min(items.length, 6)}, minmax(0, 1fr))` }}>
        {items.map((item) => (
          <div key={item.label} className="sx-kpi" data-testid={item.testId}>
            <strong>{item.value}</strong>
            <span>{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 「平均每次」：灰底，标签在上、数值在下。 */
export function AverageGrid({ items, testId }: { items: readonly KpiItem[]; testId?: string }) {
  return (
    <div className="sx-block" data-testid={testId}>
      <h5 className="sx-block-title">平均每次</h5>
      <dl className="sx-avg">
        {items.map((item) => (
          <div key={item.label} data-testid={item.testId}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** 各阶平均尝试次数：标签｜蓝色条｜数值。 */
export function BarsCard({ title, rows, testId }: { title: string; rows: readonly { label: string; value: number }[]; testId?: string }) {
  const peak = Math.max(0, ...rows.map((row) => row.value));
  return (
    <figure className="sx-chart" data-testid={testId}>
      <figcaption>{title}</figcaption>
      <ul className="sx-bars">
        {rows.map((row, index) => (
          <li key={`${row.label}-${index}`}>
            <span className="sx-bar-label">{row.label}</span>
            <span className="sx-bar-track">
              <i style={{ width: `${peak > 0 ? Math.max(1, (row.value / peak) * 100) : 0}%` }} />
            </span>
            <span className="sx-bar-value">{kpiNumber(row.value)}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** 分布图的绘图宽度跟容器走（轴字固定 12px，不随宽度缩放）；量不到时用这个宽度。 */
const DEFAULT_W = 520;
const MIN_W = 260;
const H = 300;
const LEFT = 44;
const RIGHT = 12;
const TOP = 44;
const BOTTOM = 52;

/**
 * 分布图：纵轴是占比（轮数占比），横轴由调用方命名；虚线＝平均、点线＝中位数，顶部写「中位 x · 平均 y」。
 * 计算中每来一批新的统计就重画。
 */
export function HistogramCard({
  title,
  buckets,
  rounds,
  mean,
  median,
  xLabel,
  testId,
}: {
  title: string;
  buckets: readonly Bucket[];
  rounds: number;
  mean: number;
  median: number;
  xLabel: string;
  testId?: string;
}) {
  const holder = useRef<HTMLElement>(null);
  const [measured, setMeasured] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = holder.current;
    if (!element) return;
    const update = () => {
      const style = getComputedStyle(element);
      const width = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      if (width > 0) setMeasured(Math.round(width));
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const W = Math.max(MIN_W, measured ?? DEFAULT_W);
  const min = buckets[0]?.from ?? 0;
  const max = buckets[buckets.length - 1]?.to ?? 0;
  const span = max > min ? max - min : 1;
  const plotW = W - LEFT - RIGHT;
  const plotH = H - TOP - BOTTOM;
  const peakShare = Math.max(0.0001, ...buckets.map((bucket) => bucket.count / Math.max(1, rounds)));
  const yTop = Math.max(0.05, Math.ceil(peakShare / 0.05) * 0.05);
  const yStep = yTop > 0.4 ? 0.2 : yTop > 0.2 ? 0.1 : 0.05;
  const yTicks: number[] = [];
  for (let at = 0; at <= yTop + 1e-9; at += yStep) yTicks.push(Number(at.toFixed(4)));
  const x = (value: number) => LEFT + (max > min ? ((value - min) / span) * plotW : plotW / 2);
  const y = (share: number) => TOP + plotH - (share / yTop) * plotH;
  const barW = max > min ? plotW / buckets.length : Math.min(40, plotW);
  const label = `${title}：平均 ${kpiNumber(mean)}，中位 ${kpiNumber(median)}`;
  const xTicks = niceTicks(min, max);
  return (
    <figure className="sx-chart" data-testid={testId} ref={holder}>
      <figcaption>{title}</figcaption>
      <svg style={{ width: W, height: H }} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="sx-histogram">
        <text className="sx-axis-title" x={4} y={TOP - 14}>
          占比
        </text>
        {yTicks.map((tick) => (
          <g key={tick}>
            <line className="sx-grid-line" x1={LEFT} x2={W - RIGHT} y1={y(tick)} y2={y(tick)} />
            <text className="sx-tick" x={LEFT - 6} y={y(tick) + 4} textAnchor="end">
              {Math.round(tick * 100)}%
            </text>
          </g>
        ))}
        {buckets.map((bucket, index) => {
          const share = bucket.count / Math.max(1, rounds);
          const left = max > min ? LEFT + (index / buckets.length) * plotW : LEFT + (plotW - barW) / 2;
          return (
            <rect
              key={index}
              className="sx-hist-bar"
              data-count={bucket.count}
              x={left + 0.5}
              y={y(share)}
              width={Math.max(1, barW - 1)}
              height={TOP + plotH - y(share)}
            >
              <title>
                {tableNumber(bucket.from)}～{tableNumber(bucket.to)}：{bucket.count}
              </title>
            </rect>
          );
        })}
        {xTicks.map((tick) => (
          <text key={tick} className="sx-tick" x={x(tick)} y={TOP + plotH + 16} textAnchor="middle">
            {tickText(tick)}
          </text>
        ))}
        <text className="sx-axis-title" x={LEFT + plotW / 2} y={H - 22} textAnchor="middle">
          {xLabel}
        </text>
        <line className="sx-mark sx-mark-mean" x1={x(mean)} x2={x(mean)} y1={TOP - 6} y2={TOP + plotH} />
        <line className="sx-mark sx-mark-median" x1={x(median)} x2={x(median)} y1={TOP - 6} y2={TOP + plotH} />
        <text className="sx-mark-text" x={Math.min(W - RIGHT - 70, Math.max(LEFT + 70, x(median)))} y={TOP - 12} textAnchor="middle">
          中位 {kpiNumber(median)} · 平均 {kpiNumber(mean)}
        </text>
        <g className="sx-legend" transform={`translate(${LEFT}, ${H - 6})`}>
          <line className="sx-mark sx-mark-mean" x1={0} x2={18} y1={-4} y2={-4} />
          <text x={24} y={0}>
            平均
          </text>
          <g transform={`translate(${plotW - 54}, 0)`}>
            <line className="sx-mark sx-mark-median" x1={0} x2={18} y1={-4} y2={-4} />
            <text x={24} y={0}>
              中位数
            </text>
          </g>
        </g>
      </svg>
    </figure>
  );
}

export type TableRow = {
  key: string;
  head: ReactNode;
  /** 平均／中位数／下限／上限；null 写「—」。 */
  stats: Summary | null;
  price?: ReactNode;
  value?: ReactNode;
  strong?: boolean;
  /** 标签下的小字（如「失败获得」）。 */
  sub?: string;
};

/** 材料与 Ely 表：项目｜平均｜中位数｜下限｜上限｜单价（Ely）｜折算 Ely。 */
export function ResultTable({ title, rows, foot, testId }: { title: string; rows: readonly TableRow[]; foot?: string; testId?: string }) {
  const cell = (row: TableRow, pick: (summary: Summary) => number) => (row.stats ? tableNumber(pick(row.stats)) : "—");
  return (
    <div className="sx-block" data-testid={testId}>
      <h5 className="sx-block-title">{title}</h5>
      <div className="sx-table-wrap">
        <table className="sx-table">
          <thead>
            <tr>
              <th scope="col">项目</th>
              <th scope="col">平均</th>
              <th scope="col">中位数</th>
              <th scope="col">下限</th>
              <th scope="col">上限</th>
              <th scope="col">单价（Ely）</th>
              <th scope="col">折算 Ely</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} data-row={row.key} data-strong={row.strong || undefined}>
                <th scope="row">
                  {row.head}
                  {row.sub && <small>{row.sub}</small>}
                </th>
                <td data-label="平均">{cell(row, (s) => s.mean)}</td>
                <td data-label="中位数">{cell(row, (s) => s.median)}</td>
                <td data-label="下限">{cell(row, (s) => s.min)}</td>
                <td data-label="上限">{cell(row, (s) => s.max)}</td>
                <td className="sx-price" data-label="单价（Ely）">
                  {row.price ?? "—"}
                </td>
                <td data-label="折算 Ely">{row.value ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {foot && <p className="sx-foot">{foot}</p>}
    </div>
  );
}

/** 材料表里的「图标 + 名称链接」单元。 */
export function MaterialHead({ item }: { item: ItemRef }) {
  return (
    <ul className="material-rows sx-material">
      <MaterialRow item={item} />
    </ul>
  );
}

/** 结果上方的一行摘要：「起点 → 目标 · 100 轮」。 */
export function ResultCaption({ children }: { children: ReactNode }) {
  return (
    <p className="sx-caption" data-testid="sim-caption">
      {children}
    </p>
  );
}
