import type { ItemRef, RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";

/** 同组道具（评审第十九节；契约 J#52）：纯函数，不依赖 React。 */
export type GroupMember = RuleRows["cooldownGroups"]["members"][number];
export type GroupFilter = "all" | "shorter";

/** 每页固定 10 条，不能调。 */
export const GROUP_PAGE_SIZE = 10;

export type GroupContext = {
  /** 当前道具；同组里不列本件。 */
  selfId: number;
  /** 本件自己的冷却时间（0.1 秒）；没有或为 0 时「小于本件」没有可比的对象。 */
  selfCooldown: number | null;
  /** 道具表里的名称；查不到（非公开、没有道具表）返回 null。 */
  nameOf: (item: ItemRef) => string | null;
  /** 没有详情页的道具（类型 7）不计入。 */
  hasNoDetail: (item: ItemRef) => boolean;
};

/**
 * 计入「共 N 件」的成员：去掉本件和没有详情页的类型 7 道具（协调裁决，wiki-data#63），
 * 非公开道具照常计入，顺序沿用契约（按道具编号升序）。
 */
export const countedMembers = (members: readonly GroupMember[], context: GroupContext) =>
  members.filter(
    (member) =>
      !(member.item.id === context.selfId) && !context.hasNoDetail(member.item),
  );

/** 先筛冷却时间（严格小于本件；成员没有冷却时间的不算），再按名称包含关系搜索（不分大小写）。 */
export function filterMembers(
  members: readonly GroupMember[],
  context: GroupContext,
  filter: GroupFilter,
  query: string,
): GroupMember[] {
  const needle = query.trim().toLowerCase();
  return countedMembers(members, context).filter((member) => {
    if (filter === "shorter") {
      const own = member.cooldownTenthsOfSecond;
      if (context.selfCooldown === null || context.selfCooldown <= 0) return false;
      if (own === null || own >= context.selfCooldown) return false;
    }
    if (!needle) return true;
    return (context.nameOf(member.item) ?? "").toLowerCase().includes(needle);
  });
}

export const pageCount = (total: number) => Math.max(1, Math.ceil(total / GROUP_PAGE_SIZE));

export const pageSlice = <T,>(rows: readonly T[], page: number): T[] =>
  rows.slice((page - 1) * GROUP_PAGE_SIZE, page * GROUP_PAGE_SIZE);
