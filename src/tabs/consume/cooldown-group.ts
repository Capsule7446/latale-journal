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
 * 成员有没有详情页。类型 7（梦境）没有，也不在道具包里（items-v2 不收录 7/x），所以道具表
 * 已读到而查不到的已解析道具就是它们（真实包组 10001 的 200115、200116）；非公开道具没有编号，
 * 不在此列。道具表还没读到（`catalog` 为空）时不判断；「查不到」只在道具表覆盖全部公开道具
 * （`fullPublic`）时才说明没有详情页，测试子集里查不到只是没选进子集。
 */
export function memberHasNoDetail(
  item: ItemRef,
  catalog: { get(id: string): { placement: { nativeType: string | null } } | undefined } | null,
  fullPublic: boolean,
): boolean {
  if (item.id === null || catalog === null) return false;
  const entry = catalog.get(String(item.id));
  if (entry === undefined) return fullPublic;
  return (entry.placement.nativeType ?? "").startsWith("7/");
}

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

/**
 * 分页条的页码：「‹ 1 2 3 … 13 ›」。最多 5 页全列；更多时列首页、末页、当前页及左右各一页，
 * 并保证首三页（当前在前三页）或末三页（当前在后三页）连着；只缺一页的空隙直接补上。`null` 是「…」。
 */
export function groupPageWindow(current: number, pages: number): (number | null)[] {
  if (pages <= 5) return Array.from({ length: pages }, (_, index) => index + 1);
  const keep = new Set([1, pages, current - 1, current, current + 1]);
  if (current <= 3) for (const page of [2, 3]) keep.add(page);
  if (current >= pages - 2) for (const page of [pages - 2, pages - 1]) keep.add(page);
  const sorted = [...keep].filter((page) => page >= 1 && page <= pages).sort((a, b) => a - b);
  const result: (number | null)[] = [];
  sorted.forEach((page, index) => {
    const before = sorted[index - 1];
    if (before !== undefined && page - before === 2) result.push(before + 1);
    else if (before !== undefined && page - before > 2) result.push(null);
    result.push(page);
  });
  return result;
}

export const pageSlice =<T,>(rows: readonly T[], page: number): T[] =>
  rows.slice((page - 1) * GROUP_PAGE_SIZE, page * GROUP_PAGE_SIZE);
