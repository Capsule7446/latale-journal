import { levelFields } from "./display-model.ts";
import type { CategoryNode } from "./display-model.ts";
import type { Item } from "./item-data.ts";
import { categoryKey } from "./item-data.ts";

export const normalize = (text: string) =>
  text.trim().normalize("NFKC").toLocaleLowerCase("en");
export const values = (params: URLSearchParams, key: string) =>
  (params.get(key) || "").split(",").filter(Boolean);

/** Bags that can hold searchable items. The housing bag never enters search or the tree. */
export const bagLabels: Record<string, string> = {
  equipment: "装备栏",
  consumables: "消耗品栏",
  other: "其他栏",
  quests: "任务栏",
  pets: "宠物栏",
};
/** Trade, storage and auction. Destroy and auction category are intentionally absent. */
export const stateFilters = [
  ["trade", "交易"],
  ["storage", "存仓"],
  ["auction", "拍卖"],
] as const;
/** URL value of a state filter: `1` = 可以, `0` = 不可以, absent = 不限. */
export const stateValues = { "1": "yes", "0": "no" } as const;

const requirementOf = {
  lv: "level",
  li: "transcend1",
  lii: "transcend2",
} as const;
type Range = { min: number | null; max: number | null };

function rangeIssue(
  params: URLSearchParams,
  key: (typeof levelFields)[number][0],
  label: string,
): { error: string | null; range: Range | null } {
  const min = params.get(`${key}min`) || "",
    max = params.get(`${key}max`) || "";
  const pattern = key === "lii" ? /^\d+(?:\.\d{1,2})?$/ : /^\d+$/;
  if (
    [min, max].some(
      (value) =>
        value !== "" &&
        (!pattern.test(value) || !Number.isFinite(Number(value))),
    )
  )
    return {
      error: `${label}请输入非负${key === "lii" ? "数，最多两位小数" : "整数"}。`,
      range: null,
    };
  if (min && max && Number(min) > Number(max))
    return {
      error: `${label}最低值不能大于最高值，请修正原条件。`,
      range: null,
    };
  return {
    error: null,
    range:
      min || max
        ? { min: min ? Number(min) : null, max: max ? Number(max) : null }
        : null,
  };
}

/** First invalid level field, or null. The user's text is never rewritten or swapped. */
export function rangeError(params: URLSearchParams): string | null {
  for (const [key, , label] of levelFields) {
    const { error } = rangeIssue(params, key, label);
    if (error) return error;
  }
  return null;
}

/** Invalid level fields by key (`lv`, `li`, `lii`), so the panel can report each in place. */
export function rangeErrors(
  params: URLSearchParams,
): Partial<Record<(typeof levelFields)[number][0], string>> {
  const errors: Partial<Record<(typeof levelFields)[number][0], string>> = {};
  for (const [key, , label] of levelFields) {
    const { error } = rangeIssue(params, key, label);
    if (error) errors[key] = error;
  }
  return errors;
}

/** URL keys the filter panel owns; 「重置筛选」clears exactly these, never the search text. */
export const filterKeys = [
  "cats",
  "job",
  "lvmin",
  "lvmax",
  "limin",
  "limax",
  "liimin",
  "liimax",
  "trade",
  "storage",
  "auction",
  "initial",
  "exact",
] as const;

/**
 * The N in 「分类与条件（N）」: the category selection counts once, then each level range,
 * the class, each state, 只查初始形态 and 精准匹配 count once each when set.
 */
export function filterCount(items: Item[], params: URLSearchParams): number {
  const job = params.get("job");
  return (
    (activeCategories(items, params).length ? 1 : 0) +
    (job && classOptions(items).some((option) => option.key === job) ? 1 : 0) +
    levelFields.filter(
      ([key]) => params.get(`${key}min`) || params.get(`${key}max`),
    ).length +
    stateFilters.filter(([key]) => ["0", "1"].includes(params.get(key) || ""))
      .length +
    (params.get("initial") === "1" ? 1 : 0) +
    (params.get("exact") === "1" ? 1 : 0)
  );
}

/**
 * Page buttons to draw: every page when there are at most 5 (no ellipsis), otherwise the first,
 * the last and the current page with its neighbours, with `null` standing for 「…」.
 */
export function pageWindow(page: number, pages: number): (number | null)[] {
  if (pages <= 5) return Array.from({ length: pages }, (_, i) => i + 1);
  const shown = new Set([1, pages, page - 1, page, page + 1]);
  // 原型：第 1 页写「1 2 3 … 末页」，当前页贴着两端时也留三个页码（A-N6）。
  if (page <= 2) shown.add(3);
  if (page >= pages - 1) shown.add(pages - 2);
  const list = [...shown]
    .filter((value) => value >= 1 && value <= pages)
    .sort((a, b) => a - b);
  const result: (number | null)[] = [];
  list.forEach((value, index) => {
    const previous = list[index - 1];
    if (previous !== undefined && value - previous === 2)
      result.push(previous + 1);
    else if (previous !== undefined && value - previous > 2) result.push(null);
    result.push(value);
  });
  return result;
}

/**
 * 按输入数组（一份 release 的 items，或由它建出的分类树）记住的派生结果。调用方只读不改，
 * 所以同一个数组再要一次直接返回同一份结果。
 */
function cachedBy<K extends object, V>(compute: (key: K) => V) {
  const cache = new WeakMap<K, V>();
  return (key: K) => {
    let value = cache.get(key);
    if (value === undefined) {
      value = compute(key);
      cache.set(key, value);
    }
    return value;
  };
}

/** Category key → labels from the bag down, e.g. `["装备栏", "战斗物品", "雨伞"]`, for chips. */
export const categoryTrails = cachedBy((tree: CategoryNode[]) => {
  const trails = new Map<string, string[]>();
  const walk = (nodes: CategoryNode[], trail: string[]) =>
    nodes.forEach((node) => {
      const path = [...trail, node.label];
      trails.set(node.key, path);
      walk(node.children, path);
    });
  walk(tree, []);
  return trails;
});

/** Placement keys of one item, bag first: `bag`, `bag/type`, `bag/type/second`. */
const placementCache = new WeakMap<Item, string[]>();
export function placementKeys(item: Item): string[] {
  let keys = placementCache.get(item);
  if (keys) return keys;
  const { placement } = item;
  keys = [];
  if (placement.status === "success" && placement.bag && placement.typeKey) {
    const type = categoryKey([placement.bag, placement.typeKey]);
    keys.push(placement.bag, type);
    const second = placement.second.nodes[0];
    if (placement.second.status === "success" && second)
      keys.push(categoryKey([placement.bag, placement.typeKey, second.key]));
  }
  placementCache.set(item, keys);
  return keys;
}

const searchable = (item: Item) => item.search.scope === "included";
/** 搜索用的规范化名称，每个道具只算一次。 */
const nameCache = new WeakMap<Item, string>();
function searchName(item: Item) {
  let name = nameCache.get(item);
  if (name === undefined) {
    name = normalize(item.name);
    nameCache.set(item, name);
  }
  return name;
}
const naturalOrder = (a: string, b: string) =>
  a.localeCompare(b, "en", { numeric: true });

/** Category keys that exist in a release; stale keys from old links are ignored. */
const knownCache = new WeakMap<Item[], Set<string>>();
function knownCategoryKeys(items: Item[]) {
  let known = knownCache.get(items);
  if (!known) {
    known = new Set();
    for (const item of items)
      if (searchable(item))
        for (const key of placementKeys(item)) known.add(key);
    knownCache.set(items, known);
  }
  return known;
}

/** Selected category keys that exist in this release, in URL order. */
export function activeCategories(items: Item[], params: URLSearchParams) {
  const known = knownCategoryKeys(items);
  return values(params, "cats").filter((key) => known.has(key));
}

/** Class members across the release, one entry per key, in key order. */
export const classOptions = cachedBy((items: Item[]) => {
  const options = new Map<string, string>();
  for (const item of items)
    for (const member of item.requirements.classes.members)
      if (!options.has(member.key)) options.set(member.key, member.label);
  return [...options]
    .sort(([a], [b]) => naturalOrder(a, b))
    .map(([key, label]) => ({ key, label }));
});

/** A requirement filter: required items must pass `test`; `none` items pass unless exact. */
const requirementHit = (
  status: "required" | "none" | "unknown",
  test: () => boolean,
  exact: boolean,
) => (status === "required" ? test() : status === "none" && !exact);

/** 决定筛选结果的网址参数；其余参数（道具、页签、页码……）变了结果不变。 */
const resultKeys = ["q", ...filterKeys] as const;
/** 每份 items 最近一次的筛选结果：参数相同就返回同一个数组，翻页、开详情不再重筛。 */
const lastFilter = new WeakMap<Item[], { key: string; result: Item[] }>();

export function filterItems(items: Item[], params: URLSearchParams): Item[] {
  const key = JSON.stringify(resultKeys.map((name) => params.get(name)));
  const last = lastFilter.get(items);
  if (last?.key === key) return last.result;
  const result = filterUncached(items, params);
  lastFilter.set(items, { key, result });
  return result;
}

function filterUncached(items: Item[], params: URLSearchParams): Item[] {
  const query = normalize(params.get("q") || "");
  const selected = new Set(activeCategories(items, params));
  const exactMatch = params.get("exact") === "1";
  const job =
    params.get("job") &&
    classOptions(items).some((o) => o.key === params.get("job"))
      ? params.get("job")
      : null;
  const ranges = levelFields.flatMap(([key, , label]) => {
    const { range } = rangeIssue(params, key, label);
    return range ? [{ field: requirementOf[key], range }] : [];
  });
  const states = stateFilters.flatMap(([key]) => {
    const wanted = stateValues[params.get(key) as keyof typeof stateValues];
    return wanted ? [{ key, wanted }] : [];
  });
  const initialOnly = params.get("initial") === "1";
  const exact: Item[] = [],
    rest: Item[] = [];
  for (const item of items) {
    // Items outside search keep their detail page but never appear in results.
    if (item.search.scope === "excluded") continue;
    if (selected.size && !placementKeys(item).some((key) => selected.has(key)))
      continue;
    if (
      job &&
      !requirementHit(
        item.requirements.classes.status,
        () => item.requirements.classes.members.some((m) => m.key === job),
        exactMatch,
      )
    )
      continue;
    if (
      !ranges.every(({ field, range }) => {
        const requirement = item.requirements[field];
        return requirementHit(
          requirement.status,
          () =>
            requirement.value !== null &&
            (range.min === null || requirement.value >= range.min) &&
            (range.max === null || requirement.value <= range.max),
          exactMatch,
        );
      })
    )
      continue;
    if (!states.every(({ key, wanted }) => item.states[key] === wanted))
      continue;
    // Only the equipment bag has an initial form; other bags are searched as usual.
    if (
      initialOnly &&
      item.placement.bag === "equipment" &&
      item.initialForm.value !== true
    )
      continue;
    // 搜索只查名称（H01 Q21）：不查编号、说明、Buff、套装名。
    const name = query ? searchName(item) : "";
    if (query && !name.includes(query)) continue;
    (query && name === query ? exact : rest).push(item);
  }
  // The validated release is already sorted by numeric ID. Keep that order within each rank.
  return exact.concat(rest);
}

/** Bag > item type > second layer, built only from items that enter search. */
export const categoryTree = cachedBy((items: Item[]): CategoryNode[] => {
  const roots = Object.entries(bagLabels).map(([key, label]) => ({
    key,
    label,
    children: [] as CategoryNode[],
  }));
  for (const item of items) {
    if (!searchable(item)) continue;
    const { placement } = item;
    if (placement.status !== "success" || !placement.bag || !placement.typeKey)
      continue;
    const root = roots.find((node) => node.key === placement.bag);
    if (!root) continue;
    const typeId = categoryKey([placement.bag, placement.typeKey]);
    let type = root.children.find((node) => node.key === typeId);
    if (!type) {
      type = {
        key: typeId,
        label: placement.typeLabel ?? placement.typeKey,
        children: [],
      };
      root.children.push(type);
    }
    const second = placement.second.nodes[0];
    if (placement.second.status === "success" && second) {
      const secondId = categoryKey([
        placement.bag,
        placement.typeKey,
        second.key,
      ]);
      if (!type.children.some((node) => node.key === secondId))
        type.children.push({
          key: secondId,
          label: second.label,
          children: [],
        });
    }
  }
  const order = (nodes: CategoryNode[]) => {
    nodes.sort((a, b) => naturalOrder(a.key, b.key));
    nodes.forEach((node) => order(node.children));
  };
  roots.forEach((root) => order(root.children));
  return roots.filter((root) => root.children.length);
});

const isWithin = (key: string, ancestor: string) =>
  key === ancestor || key.startsWith(`${ancestor}/`);

/** `on`: the node or an ancestor is selected; `partial`: only descendants are. */
export function categoryState(selected: string[], key: string) {
  if (selected.some((value) => isWithin(key, value))) return "on";
  return selected.some((value) => value.startsWith(`${key}/`))
    ? "partial"
    : "off";
}

/**
 * Ticking a node equals ticking everything below it; unticking a node under a ticked
 * ancestor keeps its siblings ticked. Selections stay as the shortest list of keys.
 */
export function toggleCategory(
  tree: CategoryNode[],
  selected: string[],
  key: string,
): string[] {
  if (categoryState(selected, key) !== "on")
    return [...selected.filter((value) => !value.startsWith(`${key}/`)), key];
  const ancestor = selected.find((value) => isWithin(key, value))!;
  const next = selected.filter((value) => value !== ancestor);
  const find = (nodes: CategoryNode[]): CategoryNode | undefined => {
    for (const node of nodes) {
      if (node.key === ancestor) return node;
      if (isWithin(ancestor, node.key)) return find(node.children);
    }
  };
  // Walk from the selected ancestor down to the node, keeping every sibling branch.
  let node = find(tree);
  while (node && node.key !== key) {
    const child: CategoryNode | undefined = node.children.find((candidate) =>
      isWithin(key, candidate.key),
    );
    next.push(
      ...node.children
        .filter((sibling) => sibling !== child)
        .map((sibling) => sibling.key),
    );
    node = child;
  }
  return next;
}

/** 道具图鉴每页条数：都是 6 列网格的整行数，默认 24。旧链接里的 10／20／40 一律按 24 处理。 */
export const PAGE_SIZES = [24, 48, 96];

export function pageState(
  params: URLSearchParams,
  total: number,
  prefix = "",
  sizes: number[],
) {
  const requestedSize = Number(params.get(`${prefix}size`));
  const size = sizes.includes(requestedSize) ? requestedSize : sizes[0];
  const pages = Math.max(1, Math.ceil(total / size));
  const requestedPage = Number(params.get(`${prefix}page`));
  const page = Number.isInteger(requestedPage)
    ? Math.max(1, Math.min(requestedPage, pages))
    : 1;
  return { size, page, pages, start: (page - 1) * size };
}
