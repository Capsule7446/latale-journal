import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { formatCount } from "../shared/format";
import { percentText, plainRange, plainValue, spawnText } from "./affix-format";

type Row = RuleRows["affixCandidateSets"];
export type AffixLine = Row["lines"][number];
type Line = AffixLine;

export const range = (line: Line, value: { min: number; max: number } | null) =>
  value ? plainRange(line.nameTemplate, value.min, value.max) : "—";

export type TierRow = {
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
export function tierRows(line: Line, options: Map<number, RuleRows["enchantOptions"]>): TierRow[] {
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
