import type { RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";
import type { RewardGroupRow, RewardRow, SupportRow } from "./bond-model";

/**
 * 羁绊详情：等级、奖励组、支援效果、喜爱礼物。纯函数，不读网络；口径见
 * docs/design/journal-bond-design.md 第 3～5 节和评审记录第十七节。
 */
type ItemRef = RuleRows["diplomacyRewardGroups"]["entries"][number]["item"];
export type EffectRow = RewardRow["effects"][number];
export type GiftRow = RuleRows["diplomacyGifts"];

/* ---- 网址参数 --------------------------------------------------------------------------- */

export type DetailTab = "ability" | "gifts";
/** 详情的网址参数（连同列表的 `supporter`）；离开羁绊时随 `viewPatch` 一并清掉。 */
export const DETAIL_KEYS = ["supporter", "lv", "tab", "gq", "gpage", "gsize"] as const;

/** `lv` 缺省或不是这个人的等级时取最高级。 */
export function pickLevel(param: string | null, levels: readonly SupportRow[]) {
  const wanted = param !== null && /^[1-9]\d*$/.test(param) ? Number(param) : NaN;
  return (
    levels.find((row) => row.level === wanted) ?? levels[levels.length - 1]
  );
}

export const pickTab = (param: string | null, hasGifts: boolean): DetailTab =>
  param === "gifts" && hasGifts ? "gifts" : "ability";

/* ---- 数字写法 --------------------------------------------------------------------------- */

const number = (value: number) => value.toLocaleString("zh-CN");

/** 百分比最多两位小数，末尾的 0 去掉：「2.68%」「100%」。分母读不出写「—」。 */
export function percentText(weight: number, total: number) {
  if (!(total > 0)) return "—";
  return `${Number(((100 * weight) / total).toFixed(2))}%`;
}

/** 范围写全角「～」：「× 5」「× 3～5」。 */
export const quantityText = (min: number, max: number) =>
  min === max ? number(min) : `${number(min)}～${number(max)}`;

/** 持续时间：资料单位是 0.1 秒。读不出（null）或 0 写「—」。 */
export function durationText(tenths: number | null) {
  if (tenths === null || tenths <= 0) return "—";
  const seconds = tenths / 10;
  // 最大单位用分钟（60 分钟不换成 1 小时），和游戏里的写法一致。
  const minutes = Math.floor(seconds / 60);
  const rest = Number((seconds % 60).toFixed(1));
  return (
    [minutes ? `${minutes} 分钟` : "", rest ? `${rest} 秒` : ""].filter(Boolean).join(" ") || "—"
  );
}

/** 效果参数：单位核验前（`evidence` 不是 verified）写「—」，不写「+N%」；核验后只写原值。 */
export const effectParameterText = (effect: EffectRow) =>
  effect.evidence === "verified" ? number(effect.parameterRaw) : "—";

/* ---- 支援奖励 --------------------------------------------------------------------------- */

export type RewardLine = {
  item: NonNullable<ItemRef>;
  minCount: number;
  maxCount: number;
  weight: number;
  /** 合并前的档 ID，备查。 */
  entryIds: number[];
};
export type ShownGroup =
  | { kind: "items"; groupId: number; totalWeight: number; lines: RewardLine[] }
  | { kind: "unknown"; groupId: number };

/**
 * 同一奖励组内道具和数量都相同的档合并成一行，权重相加（备注 N6）；数量范围不同的仍分行。
 * 按权重升序，权重相同时保持资料顺序。没有道具的档（item 为 null）没有可显示的行，跳过。
 */
export function mergeEntries(entries: RewardGroupRow["entries"]): RewardLine[] {
  const lines: RewardLine[] = [];
  const at = new Map<string, RewardLine>();
  for (const entry of entries) {
    if (!entry.item) continue;
    const key = `${entry.item.state}:${entry.item.id}:${entry.minCount}:${entry.maxCount}`;
    const line = at.get(key);
    if (line) {
      line.weight += entry.weight;
      line.entryIds.push(entry.id);
      continue;
    }
    const created = {
      item: entry.item,
      minCount: entry.minCount,
      maxCount: entry.maxCount,
      weight: entry.weight,
      entryIds: [entry.id],
    };
    at.set(key, created);
    lines.push(created);
  }
  // Array#sort 是稳定的：权重相同保持资料顺序。
  return lines.sort((a, b) => a.weight - b.weight);
}

/**
 * 所选等级要显示的奖励组，按奖励行里的槽位顺序。`noItem`（组 999999）整组不画；
 * `unknown` 写「—」；组不在包里（没有记录）也写「—」，不显示原表占位行。
 */
export function shownGroups(
  reward: RewardRow | undefined,
  groupById: ReadonlyMap<number, RewardGroupRow>,
): ShownGroup[] {
  const shown: ShownGroup[] = [];
  for (const slot of [...(reward?.groups ?? [])].sort((a, b) => a.slot - b.slot)) {
    const group = groupById.get(slot.groupId);
    if (!group || group.meaning === "unknown") {
      shown.push({ kind: "unknown", groupId: slot.groupId });
    } else if (group.meaning === "items") {
      shown.push({
        kind: "items",
        groupId: slot.groupId,
        totalWeight: group.totalWeight,
        lines: mergeEntries(group.entries),
      });
    }
  }
  return shown;
}

/** 所选等级的支援效果：只有增益（`buff`）；奖励提示（`rewardHint`）不是增益，不画。 */
export const buffEffects = (reward: RewardRow | undefined) =>
  [...(reward?.effects ?? [])]
    .filter((effect) => effect.kind === "buff")
    .sort((a, b) => a.slot - b.slot);

/** 所选等级奖励里要查名称的道具编号（已解析的）。 */
export const shownItemIds = (groups: readonly ShownGroup[]) =>
  groups.flatMap((group) =>
    group.kind === "items"
      ? group.lines.flatMap((line) => (line.item.state === "resolved" ? [line.item.id] : []))
      : [],
  );

/* ---- 喜爱礼物 --------------------------------------------------------------------------- */

export type Gift = {
  id: number;
  name: string | null;
  base: number;
  extra: number;
  total: number;
};

/** 这个人的喜爱礼物：`specialty.personType` 命中。基础、额外、合计取资料原值。 */
export const giftsOf = (personType: number, gifts: readonly GiftRow[]) =>
  gifts.flatMap((row) =>
    row.specialty?.personType === personType
      ? [{ id: row.id, base: row.basePoints, extra: row.specialty.extraPoints, total: row.specialty.matchedPoints }]
      : [],
  );

/** 名称含「礼盒」的排在前面，其余按道具 ID 升序；各自内部稳定。 */
export function sortGifts(
  gifts: readonly { id: number; base: number; extra: number; total: number }[],
  names: ReadonlyMap<number, string>,
): Gift[] {
  const withName = gifts.map((gift) => ({ ...gift, name: names.get(gift.id) ?? null }));
  const box = (gift: Gift) => (gift.name?.includes("礼盒") ? 0 : 1);
  return withName.sort((a, b) => box(a) - box(b) || a.id - b.id);
}

export const filterGifts = (gifts: readonly Gift[], q: string) => {
  const needle = q.normalize("NFKC").trim().toLocaleLowerCase("zh-CN");
  return needle
    ? gifts.filter((gift) =>
        (gift.name ?? "").normalize("NFKC").toLocaleLowerCase("zh-CN").includes(needle),
      )
    : [...gifts];
};

/* ---- 分页 ------------------------------------------------------------------------------- */

export const GIFT_SIZES = [5, 10, 20] as const;
export const giftSize = (param: string | null) =>
  GIFT_SIZES.find((size) => String(size) === param) ?? GIFT_SIZES[0];

export const pageCount = (total: number, size: number) => Math.max(1, Math.ceil(total / size));

/** 页码超出范围时夹到 1～总页数。 */
export function clampPage(param: string | null, pages: number) {
  const page = param !== null && /^[1-9]\d*$/.test(param) ? Number(param) : 1;
  return Math.min(page, pages);
}

/**
 * 页码条：7 页以内全列；更多时折叠中间成「…」，总是保留首页、末页和当前页前后各一页。
 */
export function pageWindow(current: number, pages: number): Array<number | "…"> {
  if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1);
  const shown = new Set([1, pages, current - 1, current, current + 1]);
  if (current <= 3) for (const page of [2, 3, 4]) shown.add(page);
  if (current >= pages - 2) for (const page of [pages - 3, pages - 2, pages - 1]) shown.add(page);
  const sorted = [...shown].filter((page) => page >= 1 && page <= pages).sort((a, b) => a - b);
  const result: Array<number | "…"> = [];
  for (const page of sorted) {
    const previous = result[result.length - 1];
    if (typeof previous === "number" && page - previous > 1) result.push("…");
    result.push(page);
  }
  return result;
}
