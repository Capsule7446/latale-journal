import type { ItemRef, RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";

/**
 * 获取方式里的两条途径（评审记录第二十七节第 16 条）：
 * - 兑换：NPC 名＋地图＋坐标＋要消耗的道具和数量。链是 `itemSources`（`eventExchange`／`npcExchangeGoods`）
 *   → 兑换商品 → 兑换组（`npcExchangeGroups.entries` 里有这件商品）→ 兑换表（`npcExchangeLists.groups`）
 *   → 有该表兑换菜单（`npcs.menus.kind=exchange`）的 NPC → `npcs.locations`。
 * - 副本：`dungeonPassRewards` 的 `sources`，方式和概率资料没到就是「—」。
 * 缺值保留缺值：地图名对不上是 null，大图坐标算不出是 null，界面都写「—」。
 */
type Goods = RuleRows["npcExchangeGoods"];
type Group = RuleRows["npcExchangeGroups"];
type List = RuleRows["npcExchangeLists"];
export type Npc = RuleRows["npcs"];
type PassReward = RuleRows["dungeonPassRewards"];

export type ExchangeIndex = {
  /** 兑换组里列出的商品 → 组。只认 `rewardType` 1（列商品的组）。 */
  groupsByGoods: Map<number, Group[]>;
  /** 兑换组 → 兑换表。 */
  listsByGroup: Map<number, List[]>;
  /** 兑换表 → 有该表兑换菜单的 NPC。 */
  npcsByList: Map<number, Npc[]>;
};

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export function buildExchangeIndex(rows: {
  groups: Group[];
  lists: List[];
  npcs: Npc[];
}): ExchangeIndex {
  const groupsByGoods = new Map<number, Group[]>();
  for (const group of rows.groups)
    if (group.rewardType === 1)
      for (const entry of group.entries ?? []) push(groupsByGoods, entry.targetId, group);
  const listsByGroup = new Map<number, List[]>();
  for (const list of rows.lists)
    for (const entry of list.groups) push(listsByGroup, entry.targetId, list);
  const npcsByList = new Map<number, Npc[]>();
  for (const npc of rows.npcs)
    for (const menu of npc.menus)
      if (menu.kind === "exchange" && menu.targetId !== null) push(npcsByList, menu.targetId, npc);
  return { groupsByGoods, listsByGroup, npcsByList };
}

export type Cost = { key: string; item: ItemRef; count: number };
export type ExchangeRow = {
  key: string;
  /** 兑换得到的道具（激活道具、活动道具……）。 */
  gain: ItemRef | null;
  npc: { id: number; name: string | null };
  /** 地图名对不上写 null，界面「—」。 */
  map: string | null;
  /** 大图坐标算不出写 null，界面「—」。 */
  coordinate: { x: number; y: number } | null;
  /** 要消耗的道具和数量：商品本身加兑换组的材料。 */
  costs: Cost[];
  /** 要消耗的 Ely：商品、兑换组各自的非零值，分开写，不相加。 */
  ely: string[];
};

const positive = (text: string | number | null | undefined) =>
  text !== null && text !== undefined && /^[1-9]\d*$/.test(String(text)) ? String(text) : undefined;

/**
 * 一个道具的兑换行：商品 × 组 × 表 × NPC × 摆放。同一商品在不同组里是不同的兑换，各自一行；
 * 没有摆放的 NPC 写一行，地图和坐标「—」（没有摆放不等于游戏里没有这个 NPC）。
 */
export function exchangeRows(
  index: ExchangeIndex,
  goods: Array<{ id: number; item: ItemRef | null } & Pick<Goods, "materials" | "costElyRaw">>,
): ExchangeRow[] {
  const rows: ExchangeRow[] = [];
  const seen = new Set<string>();
  for (const good of goods) {
    for (const group of index.groupsByGoods.get(good.id) ?? []) {
      const costs: Cost[] = [
        ...good.materials.map((entry) => ({ key: `g${entry.slot}`, item: entry.item, count: entry.count })),
        ...group.materials.map((entry) => ({ key: `m${entry.slot}`, item: entry.item, count: entry.count })),
      ];
      const ely = [positive(good.costElyRaw), positive(group.costEly)].flatMap((value) => value ?? []);
      for (const list of index.listsByGroup.get(group.id) ?? []) {
        for (const npc of index.npcsByList.get(list.id) ?? []) {
          const places = npc.locations.length ? npc.locations : [undefined];
          for (const place of places) {
            const row: ExchangeRow = {
              key: `${good.id}-${group.id}-${list.id}-${npc.id}-${place?.slot ?? 0}`,
              gain: good.item,
              npc: { id: npc.id, name: npc.name },
              map: place?.mapName ?? null,
              coordinate: place?.location.full ?? null,
              costs,
              ely,
            };
            const identity = JSON.stringify([
              row.gain,
              row.npc,
              row.map,
              row.coordinate,
              costs.map((cost) => [cost.item, cost.count]),
              ely,
            ]);
            if (seen.has(identity)) continue;
            seen.add(identity);
            rows.push(row);
          }
        }
      }
    }
  }
  return rows.sort(
    (a, b) =>
      (a.gain?.id ?? 0) - (b.gain?.id ?? 0) ||
      a.npc.id - b.npc.id ||
      a.key.localeCompare(b.key, "en", { numeric: true }),
  );
}

export type DungeonRow = {
  dungeonId: number;
  /** 翻牌表对得上才有方式；只有掉落提示的写 null，界面「—」。 */
  method: "flipCard" | null;
};

/**
 * 一个或几个道具的副本来源，同一副本只写一行（同一副本的各难度翻牌合并）；
 * 概率的原值单位没证（`probabilityRaw`），不换算，界面写「—」。
 */
export function dungeonRows(rewards: PassReward[]): DungeonRow[] {
  const byDungeon = new Map<number, DungeonRow>();
  for (const reward of rewards)
    for (const source of reward.sources) {
      const old = byDungeon.get(source.dungeonId);
      if (!old || (old.method === null && source.method !== null))
        byDungeon.set(source.dungeonId, { dungeonId: source.dungeonId, method: source.method });
    }
  return [...byDungeon.values()].sort((a, b) => a.dungeonId - b.dungeonId);
}
