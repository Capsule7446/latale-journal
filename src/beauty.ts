import type {
  ItemRef,
  RuleRows,
} from "../contracts/reading-rules-v1/types.d.ts";
import { normalize, values } from "./catalog.ts";

/** One BEAUTY_SHOP style as exported by `reading-rules-v1` (BEAUTY.md). */
export type BeautyStyle = RuleRows["beautyStyles"];
export type BeautyColor = BeautyStyle["colors"][number];

/** 三个分页以 `_PosID`（契约字段 `position`）区分：发型 3、表情 4、皮肤 5。 */
export const BEAUTY_PARTS = [
  { key: "hair", position: 3, label: "发型" },
  { key: "face", position: 4, label: "表情" },
  { key: "skin", position: 5, label: "皮肤" },
] as const;
export type PartKey = (typeof BEAUTY_PARTS)[number]["key"];

export const partLabel = (position: number) =>
  BEAUTY_PARTS.find((part) => part.position === position)?.label ?? "部位未知";

/** 皮肤分页只有名称和性别；等级与颜色筛选只用在发型和表情。 */
export const hasLevelAndColor = (key: PartKey) => key !== "skin";

export type ColorMode = "" | "multi" | "single";
export type GenderFilter = "" | "1" | "2";
export type BeautyQuery = {
  part: PartKey;
  q: string;
  levels: string[];
  color: ColorMode;
  gender: GenderFilter;
};

export function beautyQuery(params: URLSearchParams): BeautyQuery {
  const requested = params.get("part");
  const part =
    BEAUTY_PARTS.find((entry) => entry.key === requested)?.key ?? "hair";
  const color = params.get("color");
  const gender = params.get("gender");
  const levelled = hasLevelAndColor(part);
  return {
    part,
    q: params.get("q") ?? "",
    levels: levelled ? values(params, "lv") : [],
    color: levelled && (color === "multi" || color === "single") ? color : "",
    gender: gender === "1" || gender === "2" ? gender : "",
  };
}

/** `_Gender`：1 男、2 女、0 不限。选「男」显示 1 和 0，选「女」显示 2 和 0；其他码只在「全部」出现。 */
export const genderMatches = (code: number, filter: GenderFilter) =>
  filter === "" || code === 0 || String(code) === filter;

/** 码 0＝不限是界面固定文字，不进资料；其他码标签缺失写「性别未知」，不按款式名猜。 */
export const genderText = (style: Pick<BeautyStyle, "gender" | "genderLabel">) =>
  style.gender === 0 ? "不限" : (style.genderLabel ?? "性别未知");

/** 多色＝至少有一个非零 `_ColorIndexNN`；契约只导出非零槽，所以单色款 `colors` 为空。 */
export const isMultiColor = (style: BeautyStyle) => style.colors.length > 0;
export const colorCountText = (style: BeautyStyle) =>
  isMultiColor(style) ? `${style.colors.length} 色` : "单色";

export const levelText = (style: Pick<BeautyStyle, "category" | "categoryName">) =>
  style.categoryName ?? `等级 ${style.category}`;

/** 只列本分页实有的等级，按 `_CategoryDetail`（契约字段 `category`）排。 */
export function levelOptions(styles: BeautyStyle[], key: PartKey) {
  const position = BEAUTY_PARTS.find((part) => part.key === key)!.position;
  const seen = new Map<number, string>();
  for (const style of styles)
    if (style.position === position && !seen.has(style.category))
      seen.set(style.category, levelText(style));
  return [...seen]
    .sort(([a], [b]) => a - b)
    .map(([category, label]) => ({ key: String(category), label }));
}

/**
 * 默认排序：等级 → 性别 → 款式编号。BEAUTY.md 规定的「游戏美容店顺序」`_PositionIndex`
 * 契约尚未导出，所以不参与排序（见 README 交付说明）。
 */
export const compareStyles = (a: BeautyStyle, b: BeautyStyle) =>
  a.category - b.category || a.gender - b.gender || a.id - b.id;

/**
 * 在本部位的全部款式里筛，不是只筛当前页。不同筛选同时满足；同一筛选里多选任一满足即可。
 * 名称搜索：款式名和颜色名，去首尾空白，NFKC 与英文大小写归一，字面包含（同道具搜索）。
 */
export function filterStyles(styles: BeautyStyle[], query: BeautyQuery) {
  const position = BEAUTY_PARTS.find((part) => part.key === query.part)!.position;
  const needle = normalize(query.q);
  return styles
    .filter((style) => {
      if (style.position !== position) return false;
      if (!genderMatches(style.gender, query.gender)) return false;
      if (query.levels.length && !query.levels.includes(String(style.category)))
        return false;
      if (query.color === "multi" && !isMultiColor(style)) return false;
      if (query.color === "single" && isMultiColor(style)) return false;
      if (!needle) return true;
      return (
        normalize(style.name ?? "").includes(needle) ||
        style.colors.some((color) => normalize(color.name ?? "").includes(needle))
      );
    })
    .sort(compareStyles);
}

/**
 * 占比由整数相除得出，四舍五入到 `decimals` 位小数，不经过浮点数。
 * 月歌 2/2084 → 0.10%（2 位），橙色 50/122 → 41.0%（1 位）。
 */
export function formatPercent(numerator: number, denominator: number, decimals: number) {
  const scale = 10n ** BigInt(decimals + 2);
  const bottom = BigInt(denominator);
  const scaled = (BigInt(numerator) * scale * 2n + bottom) / (2n * bottom);
  const digits = scaled.toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  return `${whole}.${digits.slice(digits.length - decimals)}%`;
}

export type Chance =
  | { state: "weighted"; percent: string; fraction: string; note?: string }
  | { state: "noWeight" }
  | { state: "unknown" };

/** 随机到这款：权重 ÷ 同部位、同等级、同性别全部配置行的权重和（只有闪耀发型有权重）。 */
export function styleChance(style: BeautyStyle): Chance {
  const draw = style.styleDraw;
  if (draw.state !== "weighted") return { state: draw.state };
  return {
    state: "weighted",
    percent: formatPercent(draw.weightRaw, draw.groupWeightSum, 2),
    fraction: `${draw.weightRaw}/${draw.groupWeightSum}`,
    note: `同组 ${draw.groupCount} 款`,
  };
}

/** 颜色概率：本色权重 ÷ 本款各色权重和；单色款没有颜色权重，不显示。 */
export function colorChance(style: BeautyStyle, color: BeautyColor): Chance {
  const draw = style.colorDraw;
  if (draw.state !== "weighted") return { state: draw.state };
  return {
    state: "weighted",
    percent: formatPercent(color.weightRaw, draw.weightSumRaw, 1),
    fraction: `${color.weightRaw}/${draw.weightSumRaw}`,
  };
}

export type RefView =
  | { kind: "hidden" }
  | { kind: "unset" }
  | { kind: "item"; id: number; name: string | null }
  | { kind: "missing"; id: number };

/**
 * 道具引用的展示形态。不公开的道具（`excluded`）不含编号和名称，写「无公开道具」；
 * 公开道具的名称取自同版道具资料，查不到就只给编号，不猜名称。
 */
export function refView(
  ref: ItemRef | null | undefined,
  nameOf: (id: number) => string | null,
): RefView {
  if (!ref) return { kind: "unset" };
  if (ref.state === "excluded") return { kind: "hidden" };
  if (ref.state === "missing") return { kind: "missing", id: ref.id };
  return { kind: "item", id: ref.id, name: nameOf(ref.id) };
}

export type ColorRow = {
  key: string;
  label: string;
  ref: ItemRef | null;
  chance: Chance | null;
};

/** 颜色表：没有颜色名写「颜色 N」；单色款只列它那一件道具。 */
export function colorRows(style: BeautyStyle): ColorRow[] {
  if (!isMultiColor(style))
    return [{ key: "single", label: "单色", ref: style.mainItem, chance: null }];
  return style.colors.map((color) => ({
    key: `color-${color.slot}`,
    label: color.name ?? `颜色 ${color.slot}`,
    ref: color.item,
    chance: colorChance(style, color),
  }));
}

export type Activation = {
  key: "temporary" | "permanent";
  label: string;
  kind: "none" | "single" | "unverified";
  tickets: { slot: number; item: ItemRef; count: number }[];
};

/** 暂时激活（`dItems`）、永久激活（`pItems`）各列所需券 × 数量；两张券的关系未证。 */
export function activations(style: BeautyStyle): Activation[] {
  return [
    {
      key: "temporary",
      label: "暂时激活",
      kind: style.activationRelations.temporary.kind,
      tickets: style.dItems,
    },
    {
      key: "permanent",
      label: "永久激活",
      kind: style.activationRelations.permanent.kind,
      tickets: style.pItems,
    },
  ];
}

/** Query key that selects the page; absent means the item catalogue. */
export const VIEW_KEY = "area";
export const BEAUTY_VIEW = "beauty";
export const isBeautyView = (params: URLSearchParams) =>
  params.get(VIEW_KEY) === BEAUTY_VIEW;

/**
 * Patch that leaves the current page: every query key of the page being left is cleared (the item
 * catalogue and the beauty page share the keys `q` and `page`) and `patch` is applied on top.
 */
export const viewPatch = (
  params: URLSearchParams,
  patch: Record<string, string | null>,
): Record<string, string | null> => ({
  ...Object.fromEntries([...params.keys()].map((key) => [key, null])),
  ...patch,
});
