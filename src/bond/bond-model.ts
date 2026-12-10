import type { RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";

/**
 * 羁绊：把 reading-rules-v1 的 diplomacy* 集合整理成列表要用的形状。纯函数，不读网络，也不引入 React，
 * 便于 node 直接测试。口径见 docs/design/journal-bond-design.md 第 3～4 节。
 */
export type SupportRow = RuleRows["diplomacySupports"];
export type AreaRow = RuleRows["diplomacyAreas"];
export type RewardRow = RuleRows["diplomacyRewards"];
export type RewardGroupRow = RuleRows["diplomacyRewardGroups"];

export type Supporter = {
  /** `diplomacySupports.personType`，网址里的 `supporter`。 */
  personType: number;
  name: string;
  /** 所属地区；不在任何地区里的 7 位是 null，格子不带地区标签。 */
  area: { id: number; name: string } | null;
  /** 各羁绊等级一行，按等级升序。 */
  levels: SupportRow[];
};

const compare = (a: number, b: number) => a - b;

/**
 * 56 位支援者：先按地区编号、地区内按槽位，最后是不在任何地区里的人，按人物类型升序。
 * 没有名称的人（资料缺）名称写「—」。同一人物的各等级行按等级升序。
 */
export function buildSupporters(
  areas: readonly AreaRow[],
  supports: readonly SupportRow[],
): Supporter[] {
  const byPerson = new Map<number, SupportRow[]>();
  for (const row of supports) {
    const list = byPerson.get(row.personType);
    if (list) list.push(row);
    else byPerson.set(row.personType, [row]);
  }
  const placed = new Set<number>();
  const ordered: Supporter[] = [];
  const toSupporter = (
    personType: number,
    area: Supporter["area"],
  ): Supporter | undefined => {
    const levels = byPerson.get(personType);
    if (!levels) return undefined;
    levels.sort((a, b) => a.level - b.level || a.id - b.id);
    return {
      personType,
      name: levels.find((row) => row.name)?.name ?? "—",
      area,
      levels,
    };
  };
  for (const area of [...areas].sort((a, b) => a.id - b.id)) {
    const name = area.name ?? "—";
    for (const slot of [...area.supports].sort((a, b) => a.slot - b.slot)) {
      if (placed.has(slot.personType)) continue;
      const supporter = toSupporter(slot.personType, { id: area.id, name });
      if (!supporter) continue;
      placed.add(slot.personType);
      ordered.push(supporter);
    }
  }
  const rest = [...byPerson.keys()].filter((id) => !placed.has(id)).sort(compare);
  for (const personType of rest) ordered.push(toSupporter(personType, null)!);
  return ordered;
}

/** 地区芯片：「全部」之外按地区编号。名称缺的地区写「—」。 */
export const regionChips = (areas: readonly AreaRow[]) =>
  [...areas]
    .sort((a, b) => a.id - b.id)
    .map((area) => ({ id: area.id, name: area.name ?? "—" }));

/* ---- 网址里的筛选 ------------------------------------------------------------------------ */

/** 本页用到的网址参数；离开本页时都要清掉（`viewPatch` 会清掉全部参数）。 */
export const BOND_KEYS = ["bq", "bregion", "supporter", "lv", "tab", "gq", "gpage", "gsize"] as const;

/** `bregion=1,5` → [1, 5]；只认已有地区，去重，其余忽略。 */
export function parseRegions(value: string | null, known: readonly number[]) {
  if (!value) return [];
  const valid = new Set(known);
  const picked = new Set<number>();
  for (const part of value.split(",")) {
    if (/^[1-9]\d*$/.test(part) && valid.has(Number(part))) picked.add(Number(part));
  }
  return [...picked].sort(compare);
}

export const regionsParam = (ids: readonly number[]) =>
  ids.length ? [...ids].sort(compare).join(",") : null;

/* ---- 搜索 ------------------------------------------------------------------------------- */

/** 比较用的写法：去首尾空白、全半角统一、不分大小写。 */
export const normalize = (text: string) =>
  text.normalize("NFKC").trim().toLocaleLowerCase("zh-CN");

/**
 * 每位支援者全部等级的奖励道具编号（去重）。奖励行 → 奖励组 → 档里的道具；
 * `missing`／`excluded` 的档没有可查的道具名，不计入。
 */
export function rewardItemIdsBySupporter(
  supporters: readonly Supporter[],
  rewards: readonly RewardRow[],
  groups: readonly RewardGroupRow[],
) {
  const rewardById = new Map(rewards.map((row) => [row.id, row]));
  const groupById = new Map(groups.map((row) => [row.id, row]));
  const result = new Map<number, Set<number>>();
  for (const supporter of supporters) {
    const ids = new Set<number>();
    for (const level of supporter.levels) {
      const reward = level.rewardId === null ? undefined : rewardById.get(level.rewardId);
      for (const slot of reward?.groups ?? []) {
        for (const entry of groupById.get(slot.groupId)?.entries ?? []) {
          if (entry.item?.state === "resolved") ids.add(entry.item.id);
        }
      }
    }
    result.set(supporter.personType, ids);
  }
  return result;
}

/** 所有人的奖励道具编号合集，用来读道具名。 */
export const allRewardItemIds = (byPerson: ReadonlyMap<number, ReadonlySet<number>>) =>
  [...new Set([...byPerson.values()].flatMap((ids) => [...ids]))].sort(compare);

/**
 * 筛选：地区（多选，空＝全部）和搜索词（人物名或支援奖励的道具名，包含即中）。
 * 顺序沿用 `supporters` 的固定顺序。选了地区后，不在任何地区里的人不显示。
 * `itemNames` 读到之前（还在加载或没读到）只按人物名搜，不会把没读到当成「没有奖励」。
 */
export function filterSupporters(
  supporters: readonly Supporter[],
  query: {
    regions: readonly number[];
    q: string;
    rewardItems: ReadonlyMap<number, ReadonlySet<number>>;
    itemNames: ReadonlyMap<number, string> | undefined;
  },
) {
  const regions = new Set(query.regions);
  const needle = normalize(query.q);
  return supporters.filter((supporter) => {
    if (regions.size && !(supporter.area && regions.has(supporter.area.id))) return false;
    if (!needle) return true;
    if (normalize(supporter.name).includes(needle)) return true;
    const names = query.itemNames;
    if (!names) return false;
    for (const id of query.rewardItems.get(supporter.personType) ?? []) {
      const name = names.get(id);
      if (name && normalize(name).includes(needle)) return true;
    }
    return false;
  });
}

/** 列表上方的计数「共 56 位」。 */
export const supporterCountText = (count: number) =>
  `共 ${count.toLocaleString("zh-CN")} 位`;
