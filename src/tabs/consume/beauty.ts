import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";

type Style = RuleRows["beautyStyles"];
type Voucher = Style["dItems"][number];
type Relation = Style["activationRelations"]["temporary"];

export type ActivationRow = {
  key: "temporary" | "permanent";
  label: string;
  vouchers: readonly Voucher[];
  relation: Relation;
  /** 有第二张券，「都要」还是「任选一」未证。 */
  unproven: boolean;
};

/**
 * 美容店两行：暂时激活（`dItems`）｜永久激活（`pItems`），各列所需券 × 数量。
 * 两张券都保留，不合并，也不把「都要」写成已证。`kind: none` 才是「没有激活券」；
 * 券列表为空但关系不是 none 时不改写，由调用方照原样说明。
 */
export function activationRows(style: Style): ActivationRow[] {
  const { temporary, permanent } = style.activationRelations;
  return [
    {
      key: "temporary",
      label: "暂时激活",
      vouchers: style.dItems,
      relation: temporary,
      unproven: temporary.kind === "unverified",
    },
    {
      key: "permanent",
      label: "永久激活",
      vouchers: style.pItems,
      relation: permanent,
      unproven: permanent.kind === "unverified",
    },
  ];
}

/** The `beautyStyles` ids among an item's source rows (the beauty shop, PANELS 四 消耗 2/3). */
export function beautyStyleIds(
  entries: readonly RuleRows["itemSources"]["entries"][number][],
): number[] {
  return [
    ...new Set(
      entries
        .filter((entry) => entry.source === "beautyStyles")
        .map((entry) => entry.sourceId),
    ),
  ];
}
