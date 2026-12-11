/**
 * Pure display helpers for the detail tabs (no React). Numbers keep their game meaning:
 * units follow the value, raw values stay raw, nothing is converted without a proven reading.
 */

export type StatUnit = "points" | "percent" | "perMille" | "percentagePoints" | "tenthsOfPercentagePoint" | null | undefined;

/** ‰ stays ‰ (PANELS 一: 千分比模板照写，不改成 %). */
export function unitSuffix(unit: StatUnit): string {
  if (unit === "percent" || unit === "percentagePoints") return "%";
  if (unit === "perMille") return "‰";
  return "";
}

export const formatCount = (value: number | string) =>
  typeof value === "number" ? value.toLocaleString("en-US") : value.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const formatEly = (value: number | string) => `${formatCount(value)} Ely`;

/** One value, or `min～max` when they differ. */
export function formatRange(min: number, max: number): string {
  return min === max ? String(min) : `${min}～${max}`;
}

/**
 * Configured success rates are percent values. A pair outside 0–100 is not a percentage we can
 * vouch for, so it is shown as raw values and never with a % sign.
 */
export function formatPercentRange(min: number, max: number): string {
  const valid = min >= 0 && max >= 0 && min <= 100 && max <= 100 && min <= max;
  return valid ? `${formatRange(min, max)}%` : `原值 ${min}～${max}`;
}

const trimSeconds = (value: number) => Number(value.toFixed(2));

/**
 * 原值 ÷10 = 秒，最多两位小数，自动进位：不满 60 秒写「N 秒」；整分写「N 分钟」，否则「N 分 M 秒」；
 * 满一小时写「N 小时」「N 小时 M 分」（有零头再接「S 秒」）。
 */
export function formatDuration(tenthsOfSecond: number): string {
  const seconds = trimSeconds(tenthsOfSecond / 10);
  if (seconds < 60) return `${seconds} 秒`;
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60);
    const rest = trimSeconds(seconds - minutes * 60);
    return rest === 0 ? `${minutes} 分钟` : `${minutes} 分 ${rest} 秒`;
  }
  const hours = Math.floor(seconds / 3600);
  const afterHours = trimSeconds(seconds - hours * 3600);
  const minutes = Math.floor(afterHours / 60);
  const rest = trimSeconds(afterHours - minutes * 60);
  return [`${hours} 小时`, minutes > 0 ? `${minutes} 分` : "", rest > 0 ? `${rest} 秒` : ""]
    .filter(Boolean)
    .join(" ");
}

/** 冷却时间：0 或没有写「—」，其余同 {@link formatDuration}。 */
export const formatCooldown = (tenthsOfSecond: number | null) =>
  tenthsOfSecond === null || tenthsOfSecond <= 0 ? "—" : formatDuration(tenthsOfSecond);

/** Effect duration: raw 1 means "takes effect instantly" and is written as — (PANELS 一). */
export const formatEffectDuration = (tenthsOfSecond: number) =>
  tenthsOfSecond === 1 ? "—" : formatDuration(tenthsOfSecond);

export const formatValidity = (hours: number) => `${formatCount(hours)} 小时`;

/** Set bonus tier k (slot, 1-based) needs k+1 pieces (PANELS 三 套装). */
export const piecesForPartialSlot = (slot: number) => slot + 1;

// Value placeholders seen in client templates: printf-style (`%d`, `%+d` with the sign flag, which
// the real client strings use) and brace-style.
const TOKEN = /%(?:\d+\$)?\+?[dsfi]|\{\d+\}/g;
const countTokens = (template: string) => template.match(TOKEN)?.length ?? 0;

/** `%+d` always writes the sign: a non-negative number (or a range starting with a digit) gets "+". */
const withSign = (token: string, value: number | string) => {
  const text = String(value);
  return token.includes("+") && /^\d/.test(text) ? `+${text}` : text;
};

/**
 * Fills a client template with values in order. A template without placeholders is not
 * rewritten: the values follow it unchanged. Template/unit absence is reported by the caller.
 * `%%` after substitution is a literal percent sign (printf), so `%+d%%` reads `+3%`.
 */
export function fillTemplate(template: string, values: readonly (number | string)[]): string {
  const tokens = countTokens(template);
  if (tokens === 0) return `${template} ${values.join("～")}`;
  let next = 0;
  return template
    .replace(TOKEN, (token) => withSign(token, values[Math.min(next++, values.length - 1)]))
    .replace(/%%/g, "%");
}

/** `rangeTemplate` with min/max; one placeholder carries the whole range, none appends it. */
export function fillRange(
  rangeTemplate: string | null,
  min: number,
  max: number,
  unit?: StatUnit,
): string {
  if (!rangeTemplate) return `${formatRange(min, max)}${unitSuffix(unit)}`;
  const tokens = countTokens(rangeTemplate);
  if (tokens >= 2) return fillTemplate(rangeTemplate, [min, max]);
  if (tokens === 1) return fillTemplate(rangeTemplate, [formatRange(min, max)]);
  return `${rangeTemplate} ${formatRange(min, max)}${unitSuffix(unit)}`;
}

/** Name part of a stat template: the trailing value placeholder (and its sign/unit) is removed. */
export function templateName(template: string | null): string | null {
  if (!template) return null;
  const name = template
    .replace(/\s*[+\-－]?\s*(?:%(?:\d+\$)?\+?[dsfi]|\{\d+\})\s*(?:%%|[%％‰])?\s*$/u, "")
    .trim();
  return name || template;
}

/** Stat line for a set/attribute entry: template filled with the value, ‰ kept. */
export function formatStat(
  format: { template: string; unit: StatUnit } | undefined,
  value: number,
): string | null {
  if (!format) return null;
  const tokens = countTokens(format.template);
  if (tokens === 0) return `${format.template} ${value}${unitSuffix(format.unit)}`;
  return fillTemplate(format.template, [value]);
}

export const REFERENCE_BASIS: Record<string, string> = {
  rerollRangeOfAffix: "该词条的重洗卷轴范围",
  candidateRangeOfWholeItem: "整件重洗卷轴的候选范围",
};

export function groupBy<T, K>(rows: readonly T[], key: (row: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const row of rows) {
    const bucket = groups.get(key(row));
    if (bucket) bucket.push(row);
    else groups.set(key(row), [row]);
  }
  return groups;
}

/** First `limit` rows and how many are left ("每类最多 3 条，多出写「等 N 条」"). */
export function limitRows<T>(rows: readonly T[], limit: number, expanded: boolean) {
  return expanded || rows.length <= limit
    ? { shown: rows, rest: 0 }
    : { shown: rows.slice(0, limit), rest: rows.length - limit };
}
