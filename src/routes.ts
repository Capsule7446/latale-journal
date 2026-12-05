import type { Relation } from "./display-model.ts";

export type RelationDirection = "sources" | "uses";
export type RouteGroup = {
  key: string;
  description: string;
  incomplete: boolean;
  schemes: Relation[];
};

const hasId = (id: string | null | undefined): id is string =>
  typeof id === "string" && id.trim().length > 0;

function describeRoute(relation: Relation) {
  const { route, input } = relation;
  let identity: unknown[] | undefined;
  let description: string;
  switch (route?.kind) {
    case "exchange":
    case "purchase": {
      const name = route.npc?.name || "NPC姓名未收录";
      description =
        route.kind === "exchange" ? `[兑换]${name}` : `[购买][${name}]`;
      if (hasId(route.npc?.id)) identity = [route.kind, "npc", route.npc.id];
      break;
    }
    case "life-skill": {
      const labels =
        route.path?.map((node) => node.name || "分类名称未收录") || [];
      description = `[${route.category?.name || "生活技能类别未收录"}][Lv${route.level ?? "-"}]${labels.join(" > ") || "制造分类路径未收录"}`;
      if (
        hasId(route.category?.id) &&
        route.level !== null &&
        Number.isFinite(route.level) &&
        route.path?.length &&
        route.path.every((node) => hasId(node.id))
      ) {
        identity = [
          route.kind,
          route.category.id,
          route.level,
          route.path.map((node) => node.id),
        ];
      }
      break;
    }
    case "decomposition":
    case "upgrade": {
      const kind = route.kind === "decomposition" ? "分解" : "升级";
      description = `[${kind}][${input?.name || "主输入未收录"}]`;
      if (hasId(input?.id)) identity = [route.kind, "item", input.id];
      break;
    }
    default:
      description = `[${relation.group}]${relation.title || "途径名称未收录"}`;
  }
  return {
    description,
    incomplete: !identity,
    // A missing route identity never permits title-based grouping.
    identity: identity || [route?.kind || "other", "record", relation.id],
  };
}

/** Group whole schemes before pagination; never merge their fields or quantities. */
export function groupRoutes(
  itemId: string,
  direction: RelationDirection,
  rows: Relation[],
): RouteGroup[] {
  const groups = new Map<string, RouteGroup>();
  for (const relation of rows) {
    const route = describeRoute(relation);
    const key = JSON.stringify(["item", itemId, direction, ...route.identity]);
    const group = groups.get(key);
    if (group) group.schemes.push(relation);
    else
      groups.set(key, {
        key,
        description: route.description,
        incomplete: route.incomplete,
        schemes: [relation],
      });
  }
  return [...groups.values()];
}

export function expandedRoutes(params: URLSearchParams): string[] {
  try {
    const value: unknown = JSON.parse(params.get("open-routes") || "[]");
    return Array.isArray(value)
      ? [
          ...new Set(
            value.filter((key): key is string => typeof key === "string"),
          ),
        ]
      : [];
  } catch {
    return [];
  }
}

export function toggleRoute(
  params: URLSearchParams,
  key: string,
): string | null {
  const current = expandedRoutes(params);
  const next = current.includes(key)
    ? current.filter((value) => value !== key)
    : [...current, key];
  return next.length ? JSON.stringify(next) : null;
}

/* ---- 强化标签的目标阶与所选方案（J#9）：写进 URL，刷新、前进后退都能还原 ---- */
export type SimGroup = "forge" | "refine";
export type FailChoice = "stay" | "restart";

/** 每个模拟组用 `<组>-target`（目标阶，1 起）、`<组>-plan`（所选配方 ID，逗号分隔）、`<组>-fail`。 */
export const simParamNames = (group: SimGroup) => ({
  target: `${group}-target`,
  plan: `${group}-plan`,
  fail: `${group}-fail`,
});
/** 换道具时要清掉的参数：别的道具的方案没有意义。 */
export const SIM_PARAMS = (["forge", "refine"] as const).flatMap((group) =>
  Object.values(simParamNames(group)),
);

const positiveInteger = (value: string | null) =>
  value !== null && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : null;

export function readSimParams(params: URLSearchParams, group: SimGroup) {
  const names = simParamNames(group);
  const picks = (params.get(names.plan) ?? "")
    .split(",")
    .map(positiveInteger)
    .filter((id): id is number => id !== null);
  return {
    target: positiveInteger(params.get(names.target)),
    picks: [...new Set(picks)],
    // 默认留在本阶；其他取值都按默认。
    fail: (params.get(names.fail) === "restart" ? "restart" : "stay") as FailChoice,
  };
}

/** 在某一阶改选方案：先去掉该阶所有选项，再放入新选的；其他阶已选的保留。 */
export function pickRecipe(
  picks: readonly number[],
  stageOptionIds: readonly number[],
  chosen: number,
): string {
  return [...picks.filter((id) => !stageOptionIds.includes(id)), chosen].join(",");
}
