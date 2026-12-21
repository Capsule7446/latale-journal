import type {
  ItemRef,
  RuleRows,
} from "../contracts/reading-rules-v1/types.d.ts";
import { normalize, values } from "./catalog.ts";
import { compareShare, formatShare } from "./fashion/chance.ts";
import type { Share } from "./fashion/chance.ts";

/** One BEAUTY_SHOP style as exported by `reading-rules-v1` (BEAUTY.md). */
export type BeautyStyle = RuleRows["beautyStyles"];
export type BeautyColor = BeautyStyle["colors"][number];

/** 三个子类以 `_PosID`（契约字段 `position`）区分：发型 3、脸型 4、肤色 5（评审记录第二十六节）。 */
export const BEAUTY_PARTS = [
  { key: "hair", position: 3, label: "发型" },
  { key: "face", position: 4, label: "脸型" },
  { key: "skin", position: 5, label: "肤色" },
] as const;
export type PartKey = (typeof BEAUTY_PARTS)[number]["key"];

export const partLabel = (position: number) =>
  BEAUTY_PARTS.find((part) => part.position === position)?.label ?? "—";

/** 肤色不分性别，性别筛选只在发型、脸型出现。 */
export const hasGender = (key: PartKey) => key !== "skin";

/** `category`（`_CategoryDetail`）3＝闪耀；只有闪耀发型有抽取权重。 */
export const SHINING = 3;

export type GenderFilter = "" | "1" | "2";
export type SortMode = "" | "asc" | "desc";
export type BeautyQuery = {
  part: PartKey;
  q: string;
  /** 品质（`category` 的数值），多选，空＝全部。 */
  levels: string[];
  gender: GenderFilter;
  sort: SortMode;
};

/** 排序只在品质只选「闪耀」时出现（评审记录第三十一节）。 */
export const canSort = (levels: string[]) => levels.length === 1 && levels[0] === String(SHINING);

export function beautyQuery(params: URLSearchParams): BeautyQuery {
  const requested = params.get("part");
  const part = BEAUTY_PARTS.find((entry) => entry.key === requested)?.key ?? "hair";
  const gender = params.get("gender");
  const sort = params.get("sort");
  const levels = values(params, "lv");
  return {
    part,
    q: params.get("q") ?? "",
    levels,
    gender: hasGender(part) && (gender === "1" || gender === "2") ? gender : "",
    sort: canSort(levels) && (sort === "asc" || sort === "desc") ? sort : "",
  };
}

/** `_Gender`：1 男、2 女、0 不限。选「男」显示 1 和 0，选「女」显示 2 和 0；其他码只在「全部」出现。 */
export const genderMatches = (code: number, filter: GenderFilter) =>
  filter === "" || code === 0 || String(code) === filter;

/** 码 0＝不限是界面固定文字，不进资料；其他码标签缺失写「—」，不按款式名猜。 */
export const genderText = (style: Pick<BeautyStyle, "gender" | "genderLabel">) =>
  style.gender === 0 ? "不限" : (style.genderLabel ?? "—");

/** 多色＝至少有一个非零 `_ColorIndexNN`；契约只导出非零槽，所以单色款 `colors` 为空。 */
export const isMultiColor = (style: BeautyStyle) => style.colors.length > 0;
/** 染色标签两色以上才有（评审记录第二十七节第 9 条）。 */
export const hasDyeTab = (style: BeautyStyle) => style.colors.length >= 2;

/** 品质名取资料原文（普通／专家／特殊／闪耀）；缺失写「—」。 */
export const levelText = (style: Pick<BeautyStyle, "categoryName">) => style.categoryName ?? "—";

/** 默认款（`isDefault`）不列（评审记录第二十八节）。 */
export const listedStyles = (styles: BeautyStyle[]) => styles.filter((style) => !style.isDefault);

/** 只列本子类实有的品质，按 `_CategoryDetail`（契约字段 `category`）排。 */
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
 * 默认顺序：品质 → 性别 → 游戏列表顺序（`listOrder`，没有的排后）→ 款式编号。
 * 评审记录第二十七节第 21 条：不放排序控件，按游戏列表顺序。`listOrder` 是游戏美容店每页（性别、子类、品质）里的
 * 名次，取自 `_PositionIndex`，wiki-data#90 起每款都有、每页 1..n；「全部」性别先男后女，各自按它排。
 */
export const compareStyles = (a: BeautyStyle, b: BeautyStyle) =>
  a.category - b.category ||
  a.gender - b.gender ||
  (a.listOrder ?? Infinity) - (b.listOrder ?? Infinity) ||
  a.id - b.id;

/** 本款抽取占比；没有权重（不在抽取池）返回 undefined。 */
export const styleShare = (style: BeautyStyle): Share | undefined =>
  style.styleDraw.state === "weighted"
    ? { numerator: style.styleDraw.weightRaw, denominator: style.styleDraw.groupWeightSum }
    : undefined;

/**
 * 在本子类的全部款式里筛，不是只筛当前页。不同筛选同时满足；同一筛选里多选任一满足即可。
 * 名称搜索：款式名和颜色名，去首尾空白，NFKC 与英文大小写归一，字面包含（同道具搜索）。
 * 概率排序只在品质只选闪耀时生效；没有概率的款排在最后。
 */
export function filterStyles(styles: BeautyStyle[], query: BeautyQuery) {
  const position = BEAUTY_PARTS.find((part) => part.key === query.part)!.position;
  const needle = normalize(query.q);
  const rows = listedStyles(styles)
    .filter((style) => {
      if (style.position !== position) return false;
      if (hasGender(query.part) && !genderMatches(style.gender, query.gender)) return false;
      if (query.levels.length && !query.levels.includes(String(style.category))) return false;
      if (!needle) return true;
      return (
        normalize(style.name ?? "").includes(needle) ||
        style.colors.some((color) => normalize(color.name ?? "").includes(needle))
      );
    })
    .sort(compareStyles);
  if (!query.sort || !canSort(query.levels)) return rows;
  const direction = query.sort === "asc" ? 1 : -1;
  return rows.sort((a, b) => {
    const [left, right] = [styleShare(a), styleShare(b)];
    if (left && right) return direction * compareShare(left, right) || compareStyles(a, b);
    if (left) return -1;
    if (right) return 1;
    return compareStyles(a, b);
  });
}

export type Chance =
  | { state: "weighted"; text: string; share: Share }
  | { state: "noWeight" }
  | { state: "unknown" };

const chanceOf = (share: Share): Chance => ({
  state: "weighted",
  text: formatShare(share.numerator, share.denominator),
  share,
});

/** 抽到这款：权重 ÷ 同部位、同品质、同性别全部配置行的权重和（只有闪耀发型有权重）。 */
export function styleChance(style: BeautyStyle): Chance {
  const share = styleShare(style);
  return share ? chanceOf(share) : { state: style.styleDraw.state === "unknown" ? "unknown" : "noWeight" };
}

/** 换色概率：本色权重 ÷ 本款各色权重和；没有颜色权重的款式不显示。 */
export function colorChance(style: BeautyStyle, color: BeautyColor): Chance {
  const draw = style.colorDraw;
  if (draw.state !== "weighted") return { state: draw.state };
  return chanceOf({ numerator: color.weightRaw, denominator: draw.weightSumRaw });
}

/** 卡片第三行「品质 · 概率」：只有闪耀发型有概率，其余只写品质。 */
export function cardLabel(style: BeautyStyle) {
  const chance = styleChance(style);
  return chance.state === "weighted" ? `${levelText(style)} · ${chance.text}` : levelText(style);
}

export type RefView =
  | { kind: "hidden" }
  | { kind: "unset" }
  | { kind: "item"; id: number; name: string | null }
  | { kind: "missing"; id: number };

/**
 * 道具引用的展示形态。不公开的道具（`excluded`）不含编号和名称，写「—」；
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

export type DyeRow = {
  key: string;
  label: string;
  /** 本色换色概率；款式没有颜色权重时为 undefined，整列不画。 */
  chance?: Chance & { state: "weighted" };
};

/** 染色表：按换色概率从低到高，同概率保持原顺序（评审记录第三十一节）。没有颜色名写「颜色 N」。 */
export function dyeRows(style: BeautyStyle): DyeRow[] {
  const rows = style.colors.map((color) => {
    const chance = colorChance(style, color);
    return {
      key: `color-${color.slot}`,
      label: color.name ?? `颜色 ${color.slot}`,
      chance: chance.state === "weighted" ? chance : undefined,
    } satisfies DyeRow;
  });
  if (!rows.every((row) => row.chance)) return rows;
  return rows
    .map((row, order) => ({ row, order }))
    .sort(
      (a, b) =>
        compareShare(a.row.chance!.share, b.row.chance!.share) || a.order - b.order,
    )
    .map(({ row }) => row);
}

export type TicketRow = {
  key: string;
  method: "抽取" | "永久激活" | "暂时激活" | "换色";
  item: ItemRef | null;
  count: number | null;
  /** 抽新款的款式概率：只放在抽取（创意美发券）那几行。 */
  chance?: Chance & { state: "weighted" };
};

/**
 * 获取方式表（评审记录第二十七节：抽取 → 永久激活 → 换色）：
 * 闪耀发型有款式概率的那几张券（创意美发券）是「抽取」，带概率；
 * 永久激活券各一行一张；没有款式概率的暂时激活券原型没画，写「暂时激活」，排在永久激活后面；
 * 有染色权重的款式最后加一行「换色」创意染色券（概率格留空，换色概率在染色标签）。
 */
export function ticketRows(style: BeautyStyle): TicketRow[] {
  const chance = styleChance(style);
  const draw = chance.state === "weighted";
  const temporary = style.dItems.map((entry) => ({
    key: `d-${entry.slot}`,
    method: draw ? ("抽取" as const) : ("暂时激活" as const),
    item: entry.item,
    count: entry.count,
    ...(chance.state === "weighted" ? { chance } : {}),
  }));
  const permanent = style.pItems.map((entry) => ({
    key: `p-${entry.slot}`,
    method: "永久激活" as const,
    item: entry.item,
    count: entry.count,
  }));
  const rows: TicketRow[] = draw ? [...temporary, ...permanent] : [...permanent, ...temporary];
  if (style.randomColorItem)
    rows.push({ key: "dye", method: "换色", item: style.randomColorItem, count: null });
  return rows;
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
