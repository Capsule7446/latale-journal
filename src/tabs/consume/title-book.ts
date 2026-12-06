import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";

type Row = RuleRows["titleBookGrants"];
export type Grant = Row["grants"][number];

export type TitleRate = {
  /** 配置成功率（百分点原值，来自效果槽配置）。 */
  configured: string;
  /** 说明里写的书面成功率；说明没写时为 null，不写成 0。 */
  stated: string | null;
  /** 两者并列时是否一致；说明没写或口径不可比时为 notComparable。 */
  comparison: Grant["comparison"];
};

const percent = (value: number) => `${Number(value.toFixed(4))}%`;

/**
 * Configured and stated rate side by side (PANELS 四: 称号书在使用效果列所授称号，书面成功率与配置成功率并列).
 * Neither is rewritten into the other: the stated one is the book text, the configured one the effect slot.
 */
export function titleRate(row: Row, grant: Grant): TitleRate {
  return {
    configured: percent(grant.configuredPercent),
    stated: row.statedPercent === null ? null : percent(row.statedPercent),
    comparison: grant.comparison,
  };
}

/**
 * 称号目标缺失（`targetPresent` 为 false）时只留编号，不造链接也不造名称；
 * 目标在场但名称读不出时由调用方写「名称未收录」。
 */
export const grantTitleLabel = (grant: Grant, name: string | null | undefined) =>
  grant.targetPresent ? (name ?? `称号 #${grant.titleId}`) : `称号 #${grant.titleId}（目标缺失）`;
