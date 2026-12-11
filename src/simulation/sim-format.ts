/**
 * 试算界面的数字写法（原型 e3SF1／P65FsS／Z9CeQ7）：
 * - KPI：千分位，最多一位小数（826.7、615、5,479）。
 * - 表格：满 1 万写「x 万」（三位有效数字）；1,000～9,999 写整数；其余三位有效数字（62.9、1.08）。
 * 没有数（NaN／无穷）一律写「—」。
 */

const finite = (value: number) => Number.isFinite(value);

export function kpiNumber(value: number): string {
  if (!finite(value)) return "—";
  return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

/** 三位有效数字、去掉多余的尾零（62.9、1.08、4.96）。 */
function sig3(value: number): string {
  const text = Number(value.toPrecision(3)).toString();
  return text.includes("e") ? Number(text).toLocaleString("en-US") : text;
}

export function tableNumber(value: number): string {
  if (!finite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 10_000) return `${sig3(value / 10_000)} 万`;
  if (abs >= 1_000) return Math.round(value).toLocaleString("en-US");
  if (abs === 0) return "0";
  return sig3(value);
}

/** 一位小数的百分比（59.9%）。 */
export function percentText(fraction: number): string {
  if (!finite(fraction)) return "—";
  return `${Number((fraction * 100).toFixed(1))}%`;
}

/** 分布图的横轴刻度：取 1、2、5 × 10ⁿ 的整齐步长，返回落在 [min, max] 内的刻度。 */
export function niceTicks(min: number, max: number, want = 4): number[] {
  if (!finite(min) || !finite(max) || max <= min) return [];
  const raw = (max - min) / want;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * power).find((candidate) => candidate >= raw) ?? raw;
  const ticks: number[] = [];
  for (let at = Math.ceil(min / step) * step; at <= max + step * 1e-9; at += step) ticks.push(Number(at.toPrecision(12)));
  return ticks;
}

/** 刻度文字：满 1 万写「x 万」，否则千分位。 */
export function tickText(value: number): string {
  return Math.abs(value) >= 10_000 ? `${Number((value / 10_000).toPrecision(3))} 万` : value.toLocaleString("en-US");
}
