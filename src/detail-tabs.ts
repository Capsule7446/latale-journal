import type { Manifest } from "../contracts/items-v1/types.d.ts";
import type { RuleRows } from "../contracts/reading-rules-v1/types.d.ts";
import type { Item } from "./item-data.ts";
import type { Update } from "./navigation.ts";
import { isUseListed } from "./tabs/consume/use-groups.ts";

/**
 * Detail tabs by 道具类型 (PANELS 三～八). Pure data and rules: no React, no requests, so the
 * tab list is testable on its own. This module only decides which tabs an item has, in which
 * order, and whether each one has data; tab content lives in `src/tabs/*`, and the simulation
 * URL parameters are `SIM_PARAMS` in routes.ts.
 */

/** URL parameter that carries the active tab; the tab is never encoded elsewhere. */
export const TAB_PARAM = "tab";

export type TabKey =
  | "display"
  | "set"
  | "candidates"
  | "enchant"
  | "enchant-material"
  | "effects"
  | "awakening"
  | "sources"
  | "strengthen"
  | "advance"
  | "breakdown"
  | "materials"
  | "position"
  | "parts"
  | "uses"
  | "dreamling"
  | "quests"
  | "openbox"
  | "exchange"
  | "codex"
  | "stages"
  | "potential"
  | "petcodex"
  | "formations"
  | "rebirth";

/** Labels are fixed UI text from PANELS; no game wording is invented here. */
export const TAB_LABELS: Record<TabKey, string> = {
  display: "展示",
  set: "套装",
  candidates: "普通候选词条",
  enchant: "镶嵌",
  "enchant-material": "镶嵌（作材料时）",
  effects: "使用效果",
  awakening: "觉醒词条",
  sources: "获取方式",
  strengthen: "强化",
  advance: "升阶",
  breakdown: "分解",
  materials: "材料",
  position: "装备位置",
  parts: "包含部件",
  uses: "用途",
  dreamling: "梦灵",
  quests: "关联任务",
  openbox: "开包内容",
  exchange: "兑换成",
  codex: "图鉴",
  stages: "关卡",
  potential: "潜力",
  petcodex: "宠物图鉴",
  formations: "配合的阵容",
  rebirth: "转生",
};

const FASHION: TabKey[] = [
  "display",
  "set",
  "candidates",
  "enchant",
  "effects",
  "sources",
  "strengthen",
  "advance",
  "breakdown",
  "materials",
];
const OTHER_CONSUMABLE: TabKey[] = ["display", "effects", "sources", "uses"];
const QUEST_EVENT: TabKey[] = [
  "display",
  "openbox",
  "quests",
  "sources",
  "uses",
  "breakdown",
];

/**
 * Game Type/SubType (`placement.nativeType`) → ordered tabs. Keyed by the native pair, not by
 * the merged `typeKey`: 2/3 (beauty voucher) shares the name 消耗 with 2/1 but has its own tabs.
 * Lists are the maximum; a tab with no record is dropped at run time (`resolveTabs`).
 */
export const TABS_BY_NATIVE_TYPE: Readonly<Record<string, readonly TabKey[]>> = {
  // 装备栏
  "1/1": [
    "display",
    "set",
    "candidates",
    "enchant",
    "effects",
    "awakening",
    "sources",
    "strengthen",
    "advance",
    "breakdown",
    "materials",
  ],
  "1/2": FASHION,
  "1/3": FASHION,
  "1/4": [
    "display",
    "candidates",
    "enchant",
    "awakening",
    "sources",
    "strengthen",
    "advance",
    "breakdown",
    "materials",
    "position",
  ],
  "1/5": [
    "display",
    "candidates",
    "enchant",
    "sources",
    "strengthen",
    "breakdown",
  ],
  "1/6": ["display", "candidates", "sources"],
  "1/22": ["display", "parts", "sources"],
  // 消耗品栏
  "2/1": ["display", "effects", "sources", "uses", "breakdown"],
  "2/3": ["display", "sources"],
  "2/0": OTHER_CONSUMABLE,
  "2/8": OTHER_CONSUMABLE,
  "2/9": OTHER_CONSUMABLE,
  "2/10": OTHER_CONSUMABLE,
  "2/2": OTHER_CONSUMABLE,
  "2/5": ["display", "effects", "sources"],
  "2/6": ["display", "effects", "sources"],
  "2/7": ["display", "effects", "sources"],
  "100/0": ["display", "stages"],
  "101/0": ["display", "stages"],
  // 其他栏
  "3/1": ["display", "enchant-material", "sources", "uses", "breakdown"],
  "3/0": ["display", "sources", "uses", "breakdown"],
  "3/2": ["display", "dreamling", "sources"],
  // 任务栏
  "4/1": ["display", "quests", "sources", "uses", "breakdown"],
  "4/0": QUEST_EVENT,
  "4/2": QUEST_EVENT,
  "4/3": QUEST_EVENT,
  "4/6": ["display", "exchange", "sources"],
  "4/4": ["display", "effects", "codex", "sources"],
  // 宠物栏
  "5/1": ["display", "potential", "petcodex", "sources", "formations"],
  "8/1": ["display", "rebirth", "sources"],
  // 房屋装饰栏（整栏不进搜索，详情只为链接保留）
  "6/0": ["display", "sources", "uses"],
  "6/1": ["display", "sources", "uses"],
};

/** Type not proven, or a type the table does not list: only the shared 展示 tab. */
export const FALLBACK_TABS: readonly TabKey[] = ["display"];

export function tabsForNativeType(nativeType: string | null) {
  const tabs = nativeType ? TABS_BY_NATIVE_TYPE[nativeType] : undefined;
  return { known: !!tabs, tabs: tabs ?? FALLBACK_TABS };
}

export type ItemDetailsProps = {
  item: Item;
  /** Items release the record came from; rule lookups are paired with it. */
  manifest: Manifest | undefined;
  params: URLSearchParams;
  update: Update;
  back: () => void;
};
/** Props every tab panel receives (`tabPanels` in ItemDetails.tsx). */
export type DetailPanelProps = ItemDetailsProps & { tab: TabKey };

export type RuleName = keyof RuleRows;
/** Structural subset of `RuleResult` (use-reading-rules.ts), so this module needs no React. */
export type RuleSnapshot =
  | { status: "loading" | "unconnected" | "absent" }
  | { status: "error"; error: string }
  | { status: "ready"; value: unknown };
export type RuleReader = (name: RuleName) => RuleSnapshot;

type Row<K extends RuleName> = RuleRows[K];
type Context = { bag: string | null };
type Evidence<K extends RuleName = RuleName> = {
  name: K;
  /** The row exists; does it actually hold something this tab would show? */
  has: (row: Row<K>, context: Context) => boolean;
  /**
   * Collections that must hold at least one row anywhere in the package before this tab can
   * answer. A collection the package declares but leaves empty means its data is not wired in
   * (资料未接入) for every item, which is not the same as "this item has no record".
   */
  requires?: readonly RuleName[];
};
/** One `Evidence<K>` per collection, as a union: each entry keeps its own row type. */
type AnyEvidence = { [K in RuleName]: Evidence<K> }[RuleName];
const evidence = <K extends RuleName>(
  name: K,
  has: Evidence<K>["has"] = () => true,
  requires?: readonly RuleName[],
): Evidence<K> => ({ name, has, requires });

/**
 * The reading-rules collection (keyed by public item id) that proves a tab has data.
 * A missing row is "no record" (tab hidden); it is never read as "the game has none".
 */
export const TAB_EVIDENCE: Record<Exclude<TabKey, "display">, AnyEvidence> = {
  set: evidence("itemEconomyDetails", (row) => row.setId !== null),
  // R2: the row is only the item → `setId` link, and the producer exports a link only for a set that
  // has lines or pools (README「R2」), so the row's existence is the evidence. The payload is read from
  // `affixCandidateSets` by the tab; a link whose set is missing is reported there as a broken package.
  candidates: evidence("itemAffixCandidates"),
  enchant: evidence("itemEnchantSettings"),
  // Reverse view of the enchant rules: the item is a material of some operation (itemUses →
  // enchantOperations); while the package's enchantOperations is empty the tab is 资料未接入.
  "enchant-material": evidence(
    "itemUses",
    (row) => row.entries.some((entry) => entry.use === "enchantMaterial"),
    ["enchantOperations"],
  ),
  effects: evidence(
    "itemUseEffects",
    (row) =>
      row.cooldownTenthsOfSecond !== null ||
      row.validityHours !== null ||
      row.grantedSkills.length > 0 ||
      row.effects.length > 0,
  ),
  awakening: evidence("equipmentAwakenings", (row) => row.stageIds.length > 0),
  sources: evidence("itemSources", (row) => row.entries.length > 0),
  strengthen: evidence(
    "itemGrowthLinks",
    (row) =>
      row.routes.some((route) => route.kind === "strengthen") ||
      row.refiningRecipeIds.length > 0,
  ),
  advance: evidence(
    "itemGrowthLinks",
    (row) =>
      row.routes.some((route) => route.kind === "advance") ||
      row.specialUpgrades.length > 0,
  ),
  // Only the item's own group link is checked; the group's rules are the content ticket's read.
  breakdown: evidence("itemEconomyDetails", (row) => row.breakGroupId !== null),
  materials: evidence("itemUses", (row) =>
    row.entries.some(
      (entry) =>
        entry.role === "material" &&
        (entry.use === "upgradeMaterial" ||
          entry.use === "craftingMaterial" ||
          entry.use === "exchangeConsume"),
    ),
  ),
  position: evidence("gemItemPositions"),
  parts: evidence("puppetFashionPacks", (row) => row.parts.length > 0),
  // PANELS 六: 任务栏的用途不含任务提交（在关联任务）；四: 消耗品栏、其他栏只列各自的用途分组。
  uses: evidence("itemUses", (row, { bag }) =>
    row.entries.some((entry) => isUseListed(bag, entry)),
  ),
  dreamling: evidence("dreamlingFragments", () => true, [
    "dreamlingFragments",
    "dreamlings",
  ]),
  // A package that declares itemQuestLinks but leaves it empty has not wired quest links in: the
  // tab is 资料未接入 (disabled), not 无记录 (hidden).
  quests: evidence(
    "itemQuestLinks",
    (row) => row.links.length > 0 || row.ownerQuestRaw !== null,
    ["itemQuestLinks"],
  ),
  openbox: evidence("openBoxContents", (row) => row.results.length > 0),
  exchange: evidence("itemExchangeResults", (row) => row.result !== null),
  codex: evidence("monsterCards", (row) => row.effects.length > 0),
  stages: evidence("seedStages", (row) => row.levels.length > 0, ["seedStages"]),
  potential: evidence(
    "petPotentials",
    (row) => row.tiers.length > 0 || row.activationMaterials.length > 0,
  ),
  petcodex: evidence("petCodexLinks", (row) => row.codexIds.length > 0),
  formations: evidence("petFormationLinks", (row) => row.formations.length > 0),
  rebirth: evidence("spiritRebirthSources", (row) => row.sources.length > 0),
};

/** Every collection some tab reads; the hook subscribes to exactly these. */
export const EVIDENCE_COLLECTIONS: readonly RuleName[] = [
  ...new Set(
    Object.values(TAB_EVIDENCE).map((entry) => entry.name),
  ),
].sort();

/**
 * ready        record found → tab enabled
 * absent       verified package has no record → tab hidden (not "the game has none")
 * loading      request in flight
 * unconnected  no rules data root, or a required collection is empty → 资料未接入, tab disabled
 * error        package could not be read → shown, panel offers retry
 */
export type TabStatus = "ready" | "absent" | "loading" | "unconnected" | "error";
export type ResolvedTab = {
  key: TabKey;
  label: string;
  status: TabStatus;
  error?: string;
};

/** Collections some tab needs the producer to have exported at all (see `Evidence.requires`). */
export const REQUIRED_COLLECTIONS: readonly RuleName[] = [
  ...new Set(
    Object.values(TAB_EVIDENCE).flatMap((entry) => entry.requires ?? []),
  ),
].sort();

/**
 * Whether the verified package holds at least one row of the collection.
 * `false`: declared but empty (data not wired in); `undefined`: not known (still loading, or the
 * package could not be read) — the tab then follows its own record read.
 */
export type ExportedReader = (name: RuleName) => boolean | undefined;

export function tabStatus(
  key: TabKey,
  read: RuleReader,
  context: Context,
  exported?: ExportedReader,
): Pick<ResolvedTab, "status" | "error"> {
  if (key === "display") return { status: "ready" };
  const proof = TAB_EVIDENCE[key];
  if (proof.requires?.some((name) => exported?.(name) === false))
    return { status: "unconnected" };
  const snapshot = read(proof.name);
  if (snapshot.status === "error")
    return { status: "error", error: snapshot.error };
  if (snapshot.status === "ready")
    return {
      status: proof.has(snapshot.value as never, context) ? "ready" : "absent",
    };
  return { status: snapshot.status };
}

/** All tabs the type may have, with their status; hidden ones (`absent`) are still listed. */
export function resolveTabs(
  nativeType: string | null,
  read: RuleReader,
  context: Context,
  exported?: ExportedReader,
): ResolvedTab[] {
  return tabsForNativeType(nativeType).tabs.map((key) => ({
    key,
    label: TAB_LABELS[key],
    ...tabStatus(key, read, context, exported),
  }));
}

/**
 * Tabs to draw. `absent` is dropped (有资料才出现). `loading` is not drawn either, so the bar
 * does not flash tabs that then vanish — except the tab the URL asked for, which stays so a
 * shared link keeps its place while the record loads.
 */
export function visibleTabs(resolved: ResolvedTab[], requested?: string | null) {
  return resolved.filter(
    (tab) =>
      tab.status === "ready" ||
      tab.status === "unconnected" ||
      tab.status === "error" ||
      (tab.status === "loading" && tab.key === requested),
  );
}

/** The tab to show: the requested one if the type has it and it is not known-absent, else 展示. */
export function activeTab(resolved: ResolvedTab[], requested?: string | null) {
  const hit = resolved.find((tab) => tab.key === requested);
  return hit && hit.status !== "absent" ? hit.key : "display";
}
