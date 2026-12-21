import type { ItemRef, RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";
import { normalize, values } from "../catalog.ts";
import { formatShare } from "./chance.ts";
import type { Share } from "./chance.ts";

/**
 * 装扮七类里 J#65 负责的六类（美容见 `beauty.ts`）：伤害数字、个人名片、坐骑、动作美化、武器皮肤、脚底特效。
 * 六类的行形状各不相同，这里统一成一种 `Entry`，列表页、筛选、卡片和弹窗都只认它。
 * 约定见 docs/features/H25-fashion/SPEC.md；证据等级、推算口径只写在文档，不进界面。
 */
export type FashionKind =
  | "damage"
  | "card"
  | "mount"
  | "motion"
  | "weaponSkin"
  | "footEffect";

type Icon = { resourceId: number | null; index: number };
type Level = { key: number; label: string };

export type CategoryDef = {
  kind: FashionKind;
  label: string;
  /** 名字搜索框的占位字；没有名字搜索的类别（个人名片）不写。 */
  search?: string;
  /** 子类，单选必选，默认第一个；只有一个也照样显示（动作美化「坐下」）。 */
  subs?: Level[];
  /** 品质，多选，不勾＝全部；只列当前子类实有的。 */
  levels: Level[];
  /** 武器类型下拉（武器皮肤）。 */
  group?: boolean;
  /** 卡片是否写名称；个人名片没有名称。 */
  named: boolean;
};

const TIERS: Level[] = [
  { key: 1, label: "普通" },
  { key: 2, label: "稀有" },
  { key: 3, label: "闪耀" },
];

/**
 * 名片子类顺序、武器皮肤品质页签取游戏页签原文（GLOBAL_STRING 33000014～17：普通、副本、特殊、闪耀）；
 * 键与 `_CategoryDetail`／`_Category_type` 的对应按数值顺序读，写在 SPEC，不进界面。
 */
export const CATEGORIES: Record<FashionKind, CategoryDef> = {
  damage: { kind: "damage", label: "伤害数字", search: "搜索名称", levels: [], named: true },
  card: {
    kind: "card",
    label: "个人名片",
    subs: [
      { key: 1, label: "名片背景" },
      { key: 2, label: "名片装饰" },
      { key: 3, label: "动态名片" },
      { key: 4, label: "聊天泡泡" },
    ],
    levels: [
      { key: 1, label: "基本" },
      { key: 2, label: "闪耀" },
    ],
    named: false,
  },
  mount: { kind: "mount", label: "坐骑", search: "搜索名称", levels: TIERS, named: true },
  motion: {
    kind: "motion",
    label: "动作美化",
    search: "搜索名称",
    subs: [{ key: 1, label: "坐下" }],
    levels: TIERS,
    named: true,
  },
  weaponSkin: {
    kind: "weaponSkin",
    label: "武器皮肤",
    search: "搜索名称",
    levels: [
      { key: 0, label: "普通" },
      { key: 1, label: "副本" },
      { key: 2, label: "特殊" },
      { key: 3, label: "闪耀" },
    ],
    group: true,
    named: true,
  },
  footEffect: { kind: "footEffect", label: "脚底特效", search: "搜索名称", levels: [], named: true },
};

export const KIND_BY_AREA: Record<string, FashionKind> = {
  damage: "damage",
  card: "card",
  mount: "mount",
  motion: "motion",
  weaponSkin: "weaponSkin",
  footEffect: "footEffect",
};

export type WeaponGroup = RuleRows["weaponSkinGroups"];

/** 获取方式表的一行：永久激活／暂时激活（名片）或激活道具（其余五类）。 */
export type AcquireRow = {
  key: string;
  method: string;
  item: ItemRef | null;
  /** 数量；资料里没有数量的写 null，界面留空。 */
  count: number | null;
  /** 名片抽到本款的占比，只放在暂时激活行。 */
  share?: Share;
};

export type Entry = {
  kind: FashionKind;
  id: number;
  name: string | null;
  description: string | null;
  icon: Icon;
  /** 子类键：名片 1～4，动作美化 1（坐下），其余 0。 */
  sub: number;
  /** 品质键；伤害数字、脚底特效没有品质。 */
  level: number | null;
  groupId: number | null;
  fashionScore: number | null;
  renewal: number | null;
  listOrder: number | null;
  /** 名片抽到本款的占比；只有闪耀名片池里的款有。 */
  share: Share | undefined;
  acquire: AcquireRow[];
  /** 兑换、副本按这些道具查来源（激活、活动、附加道具）。名片按券计，不查。 */
  sourceItems: number[];
};

const resolvedId = (ref: ItemRef | null | undefined) => (ref?.state === "resolved" ? ref.id : null);
const sourceIds = (...refs: Array<ItemRef | null | undefined>) => [
  ...new Set(refs.flatMap((ref) => resolvedId(ref) ?? [])),
];

type Common = Pick<Entry, "fashionScore" | "renewal" | "listOrder">;
const common = (row: Common): Common => ({
  fashionScore: row.fashionScore,
  renewal: row.renewal,
  listOrder: row.listOrder,
});

/** 获取方式的「方式」列：照资料列名直译，不新增游戏含义（SPEC 记各字段的读法证据）。 */
export const METHOD = {
  activation: "激活道具",
  event: "活动道具",
  extra: "附加道具",
  permanent: "永久激活",
  temporary: "暂时激活",
} as const;

function itemRows(
  row: {
    activationItem: ItemRef | null;
    count: number;
    eventItem?: ItemRef | null;
    extraItem?: ItemRef | null;
  },
): AcquireRow[] {
  return [
    ...(row.activationItem
      ? [{ key: "activation", method: METHOD.activation, item: row.activationItem, count: row.count }]
      : []),
    ...(row.eventItem
      ? [{ key: "event", method: METHOD.event, item: row.eventItem, count: null }]
      : []),
    ...(row.extraItem
      ? [{ key: "extra", method: METHOD.extra, item: row.extraItem, count: null }]
      : []),
  ];
}

export type FashionRows = {
  decorations?: RuleRows["decorations"][];
  nameCardAppearances?: RuleRows["nameCardAppearances"][];
  mountAppearances?: RuleRows["mountAppearances"][];
  motionDecorations?: RuleRows["motionDecorations"][];
  weaponAppearances?: RuleRows["weaponAppearances"][];
};

/** 每类读哪个集合。 */
export const COLLECTION: Record<FashionKind, keyof FashionRows> = {
  damage: "decorations",
  footEffect: "decorations",
  card: "nameCardAppearances",
  mount: "mountAppearances",
  motion: "motionDecorations",
  weaponSkin: "weaponAppearances",
};

/** 伤害数字是 `DECORATE._Type` 1，脚底特效是 2。 */
const DECORATION_TYPE = { damage: 1, footEffect: 2 } as const;

/**
 * 把一个集合的行变成本类的款。默认款（`isDefault`：基本、基础）不列、不计数；
 * 名片 `view` 不是 1 的行游戏里不显示，也不列。
 */
export function toEntries(kind: FashionKind, rows: FashionRows): Entry[] {
  switch (kind) {
    case "damage":
    case "footEffect":
      return (rows.decorations ?? [])
        .filter((row) => !row.isDefault && row.type === DECORATION_TYPE[kind])
        .map((row) => ({
          kind,
          id: row.id,
          name: row.name,
          description: row.description,
          icon: row.icon,
          sub: 0,
          level: null,
          groupId: null,
          ...common(row),
          share: undefined,
          acquire: itemRows(row),
          sourceItems: sourceIds(row.activationItem),
        }));
    case "card":
      return (rows.nameCardAppearances ?? [])
        .filter((row) => !row.isDefault && row.view === 1)
        .map((row) => {
          const share: Share | undefined =
            row.draw.state === "weighted"
              ? { numerator: row.draw.weightRaw, denominator: row.draw.groupWeightSum }
              : undefined;
          return {
            kind,
            id: row.id,
            name: null,
            description: null,
            icon: row.icon,
            sub: row.category,
            level: row.randomType,
            groupId: null,
            ...common(row),
            share,
            acquire: [
              ...row.pItems.map((entry) => ({
                key: `p-${entry.slot}`,
                method: METHOD.permanent,
                item: entry.item,
                count: entry.count,
              })),
              ...row.dItems.map((entry) => ({
                key: `d-${entry.slot}`,
                method: METHOD.temporary,
                item: entry.item,
                count: entry.count,
                ...(share ? { share } : {}),
              })),
            ],
            sourceItems: [],
          };
        });
    case "mount":
      return (rows.mountAppearances ?? [])
        .filter((row) => !row.isDefault)
        .map((row) => ({
          kind,
          id: row.id,
          name: row.name,
          description: row.description,
          icon: row.icon,
          sub: 0,
          level: row.tab,
          groupId: null,
          ...common(row),
          share: undefined,
          acquire: itemRows(row),
          sourceItems: sourceIds(row.activationItem, row.eventItem),
        }));
    case "motion":
      return (rows.motionDecorations ?? [])
        .filter((row) => !row.isDefault)
        .map((row) => ({
          kind,
          id: row.id,
          name: row.name,
          description: row.description,
          icon: row.icon,
          sub: row.motionTab,
          level: row.subtype,
          groupId: null,
          ...common(row),
          share: undefined,
          acquire: itemRows(row),
          sourceItems: sourceIds(row.activationItem, row.eventItem),
        }));
    case "weaponSkin":
      return (rows.weaponAppearances ?? [])
        .filter((row) => !row.isDefault)
        .map((row) => ({
          kind,
          id: row.id,
          name: row.name,
          description: row.description,
          icon: row.icon,
          sub: 0,
          level: row.category,
          groupId: row.groupId,
          ...common(row),
          share: undefined,
          acquire: itemRows(row),
          sourceItems: sourceIds(row.activationItem, row.eventItem, row.extraItem),
        }));
  }
}

export type FashionQuery = {
  sub: number;
  q: string;
  /** 品质键，多选，空＝全部。 */
  levels: string[];
  /** 武器类型编号，空＝全部。 */
  group: string;
};

/** 网址参数 → 查询。不属于本类的参数一律忽略，所以串类别的旧链接不会误筛。 */
export function fashionQuery(kind: FashionKind, params: URLSearchParams): FashionQuery {
  const def = CATEGORIES[kind];
  const subs = def.subs ?? [];
  const requested = Number(params.get("sub"));
  const sub = subs.find((entry) => entry.key === requested)?.key ?? subs[0]?.key ?? 0;
  const known = new Set(def.levels.map((level) => String(level.key)));
  const group = params.get("wt") ?? "";
  return {
    sub,
    q: def.search ? (params.get("q") ?? "") : "",
    levels: values(params, "lv").filter((key) => known.has(key)),
    group: def.group && /^[1-9]\d*$/.test(group) ? group : "",
  };
}

/** 本子类实有的品质，按键排序。 */
export function levelOptions(kind: FashionKind, entries: Entry[], sub: number): Level[] {
  const present = new Set(entries.filter((entry) => entry.sub === sub).map((entry) => entry.level));
  return CATEGORIES[kind].levels.filter((level) => present.has(level.key));
}

/** 默认顺序：品质 → 游戏列表顺序（没有的排后）→ 编号。不放排序控件。 */
export const compareEntries = (a: Entry, b: Entry) =>
  (a.level ?? 0) - (b.level ?? 0) ||
  (a.listOrder ?? Infinity) - (b.listOrder ?? Infinity) ||
  a.id - b.id;

/**
 * 在本子类的全部款里筛，不只是当前页。不同筛选同时满足；同一筛选里多选任一满足即可。
 * 第一个参数（种类）不参与筛选；现有测试按三个参数调用，所以保留。
 */
export function filterEntries(_kind: FashionKind, entries: Entry[], query: FashionQuery) {
  const needle = normalize(query.q);
  return entries
    .filter((entry) => {
      if (entry.sub !== query.sub) return false;
      if (query.levels.length && !query.levels.includes(String(entry.level))) return false;
      if (query.group && String(entry.groupId) !== query.group) return false;
      return !needle || normalize(entry.name ?? "").includes(needle);
    })
    .sort(compareEntries);
}

/** 本款抽取占比的显示；只有闪耀名片池里的款有。 */
export const shareText = (entry: Entry) =>
  entry.share ? formatShare(entry.share.numerator, entry.share.denominator) : undefined;

export const levelLabel = (kind: FashionKind, level: number | null) =>
  level === null ? null : (CATEGORIES[kind].levels.find((entry) => entry.key === level)?.label ?? null);

export const subLabel = (kind: FashionKind, sub: number) =>
  CATEGORIES[kind].subs?.find((entry) => entry.key === sub)?.label ?? null;

/** 卡片第三行：名片「品质 · 概率」，坐骑、动作美化「品质」，武器皮肤「武器类型 · 品质」，伤害数字、脚底特效没有。 */
export function cardCaption(entry: Entry, groups: ReadonlyMap<number, WeaponGroup>) {
  const level = levelLabel(entry.kind, entry.level) ?? "—";
  switch (entry.kind) {
    case "damage":
    case "footEffect":
      return undefined;
    case "card": {
      const share = shareText(entry);
      return share ? `${level} · ${share}` : level;
    }
    case "mount":
    case "motion":
      return level;
    case "weaponSkin":
      return `${entry.groupId === null ? "—" : (groups.get(entry.groupId)?.name ?? "—")} · ${level}`;
  }
}

/** 武器类型下拉的顺序：游戏下拉顺序 `listOrder`。 */
export const orderedGroups = (groups: WeaponGroup[]) =>
  [...groups].sort((a, b) => a.listOrder - b.listOrder || a.id - b.id);
