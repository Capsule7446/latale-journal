import { formatCount, templateName } from "../shared/format.ts";

/**
 * 候选词条／觉醒词条／镶嵌的数值写法（原型 BQyZM、znKjI、O31jj）：词条名与数值分列，
 * 数值列只写数字和单位，不重复词条名；单位取自词条模板的结尾（％ → %，‰ 照写）。
 */

/** 模板末尾的单位：`%+d％`、`%+d%%` → "%"，`%+d‰` → "‰"，没有 → ""。 */
export function templateUnit(template: string | null): string {
  if (!template) return "";
  const tail = /(?:%%|[%％‰])\s*$/u.exec(template.trim())?.[0].trim();
  if (!tail) return "";
  return tail === "‰" ? "‰" : "%";
}

/** 去掉「2. 」这类序号前缀；去完为空就保留原文。 */
export function stripOrdinal(name: string): string {
  return name.replace(/^\d+\s*[.．、]\s*/u, "").trim() || name;
}

/** 词条名：去掉模板里的数值占位符，也去掉「2. 」这类等级序号前缀。 */
export function plainName(template: string | null): string | null {
  const name = templateName(template);
  return name === null ? null : stripOrdinal(name);
}

/** 「最小 ~ 最大」，带千分位和单位；最小等于最大时只写一个值。 */
export function plainRange(template: string | null, min: number, max: number): string {
  const unit = templateUnit(template);
  return min === max
    ? `${formatCount(min)}${unit}`
    : `${formatCount(min)}${unit} ~ ${formatCount(max)}${unit}`;
}

/** 镶嵌满级累计：只写范围，单位只跟在最大值后面（「28～58」「17～27%」）。 */
export function totalRange(template: string | null, min: number, max: number): string {
  const unit = templateUnit(template);
  return min === max ? `${min}${unit}` : `${min}～${max}${unit}`;
}

/** 单个数值（85% 参考）：千分位加模板单位，与「初始范围」列同一写法。 */
export function plainValue(template: string | null, value: number): string {
  return `${formatCount(value)}${templateUnit(template)}`;
}

/** 百分比两位小数（档内占比：36.90%）；没有值写「—」。 */
export function percentText(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value) ? "—" : `${value.toFixed(2)}%`;
}

/** 刷出：前面加 ≈（原型写「≈3.08%」）；没有值写「—」。 */
export function spawnText(value: number | null | undefined): string {
  const text = percentText(value);
  return text === "—" ? text : `≈${text}`;
}
