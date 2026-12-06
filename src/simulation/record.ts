import type { SeriesStats } from "./stats.ts";
import type { SimSettings } from "./settings.ts";

/** 历史里的「加成」文字。 */
export const bonusText = (percentagePoints: number): string =>
  percentagePoints > 0 ? `成功率加成 +${Math.round(percentagePoints * 100) / 100}%` : "无加成";

/**
 * 本次结果是按哪份设置算的（勾选的加成、材料单价）。设置在结果出来之后改了，结果不重算，
 * 界面据此提示「按运行时的设置，重新模拟以更新」。
 */
export const settingsSignature = (settings: SimSettings): string =>
  JSON.stringify([[...settings.bonuses].sort(), Object.entries(settings.prices).sort(([a], [b]) => a.localeCompare(b))]);

const whole = (value: number) => Math.round(value).toLocaleString("zh-CN");

/** 多次结果的一句摘要：按分布用的那个横轴（折算总值或 Ely）。 */
export function multiSummary(stats: SeriesStats, hasEly = true): string {
  const useValue = stats.costBasis === "value" && stats.value;
  const basis = useValue ? stats.value! : hasEly ? stats.ely : null;
  const attempts = `操作次数 中位数 ${whole(stats.attempts.median)}`;
  if (!basis) return `${attempts} · 未定价，没有可比的花费`;
  const unit = useValue ? "折算总值" : "Ely（未含未定价材料）";
  return `${attempts} · ${unit} 最少 ${whole(basis.min)} · 中位数 ${whole(basis.median)} · 90% 分位 ${whole(basis.p90)} · 最多 ${whole(basis.max)}`;
}
