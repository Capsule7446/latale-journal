// Reserved for the unconnected advanced-detail/route UI. Real basic records use items-v1 directly.
export type Category =
  | "equipment"
  | "consumable"
  | "material"
  | "quest"
  | "pet";
export type Stat = { label: string; value: string | null; unit?: string };
export type Reference = {
  id: string;
  name: string;
  quantity?: string;
  available?: boolean;
};
// Explicit identities for display grouping; these are not the production schema.
export type RouteIdentity = { id: string | null; name: string | null };
export type RelationRoute =
  | { kind: "exchange" | "purchase"; npc: RouteIdentity | null }
  | {
      kind: "life-skill";
      category: RouteIdentity | null;
      level: number | null;
      path: RouteIdentity[] | null;
    }
  | { kind: "decomposition" | "upgrade" };
export type Relation = {
  id: string;
  group: string;
  title: string;
  route?: RelationRoute;
  note?: string;
  input?: Reference;
  materials?: Reference[];
  products?: Reference[];
  cost?: string | null;
  condition?: string;
  location?: string;
};
export type ItemView = {
  id: string;
  name: string;
  category: Category;
  path: { key: string; label: string }[];
  color?: string;
  icon?: string;
  description: string;
  initial?: boolean;
  form?: string;
  stage?: string;
  versions?: string[];
  jobs?: string[];
  levels?: { normal?: number; transcend1?: number; transcend2?: number };
  flags: {
    trade: boolean | null;
    storage: boolean | null;
    destroy: boolean | null;
    auction: boolean | null;
  };
  stats?: Stat[];
  effects?: string[];
  affixes?: {
    name: string;
    min?: string;
    max?: string;
    unit?: string;
    reference?: string;
  }[];
  awakening?: { stage: string; candidates: string[] }[];
  set?: {
    name: string;
    id: string;
    tiers: { count: number; effects: string[] }[];
    members: Reference[];
  };
  buffs?: { name: string | null; description: string | null; target: string }[];
  title?: {
    name: string;
    chance: string | null;
    stats: Stat[];
    effect: string;
  };
  sources?: Relation[];
  uses?: Relation[];
  quests?: { id: string; name: string; role: string; quantity: string }[];
  formations?: { id: string; name: string; stats: Stat[]; effect: string }[];
};
export type CategoryNode = {
  key: string;
  label: string;
  children: CategoryNode[];
};
export const categories: Record<Category, string> = {
  equipment: "装备",
  consumable: "消耗",
  material: "其他",
  quest: "任务",
  pet: "宠物",
};
export const flagLabels = {
  trade: "交易",
  storage: "存仓",
  destroy: "破坏",
  auction: "拍卖",
} as const;
export const levelFields = [
  ["lv", "normal", "普通等级"],
  ["li", "transcend1", "超越Ⅰ"],
  ["lii", "transcend2", "超越Ⅱ"],
] as const;

/* ---- 强化／燃练路线：按「主件 → 成品」逐阶连接（J#9） ---- */
// 路线只由配方的主件与成品相连，名称、后缀和编号不连边。同一主件有多个方案时由玩家选，
// 没选就停在该阶（end: "choose"），不替玩家挑分支或品质方案。
export type RouteEnd =
  | "end" // 最后一件之后没有同类方案
  | "choose" // 本阶有多个方案，等玩家选
  | "unresolved" // 所选方案的成品缺失或没有记录，路线无法继续
  | "cycle"
  | "limit";
/** 一条配方：`id` 是配方 ID（URL 里的方案标识），`result` 是成功后的道具 ID。 */
export type RouteOption<T> = { id: number; result: number | null; data: T };
export type RouteStage<T> = {
  fromId: number;
  options: RouteOption<T>[];
  /** 玩家选中（或唯一）的方案；`end: "choose"` 的最后一阶为 null。 */
  picked: RouteOption<T> | null;
};
export type RoutePlan<T> = { stages: RouteStage<T>[]; end: RouteEnd };
