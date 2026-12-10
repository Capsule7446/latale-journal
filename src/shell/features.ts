/**
 * 功能注册表：顶栏的「全部功能」、手机底部弹层、首页卡片都从这里生成。
 *
 * 后续单子上线一个功能（任务、羁绊、装扮各类）时只改这里和 `use-feature-counts.ts`：
 * 1. 把该项的 `online` 改成 `true`（没上线的功能不出入口，整组都没上线时分组也不画）；
 * 2. 在 `use-feature-counts.ts` 补它的条数来源；
 * 3. 在 `App.tsx` 的页面分支里接上页面组件。
 * `id` 同时是 URL 里 `?area=` 的值，所以上线后不要再改。
 * 纯数据、不引入图标组件，便于 node 直接测试；图标见 `feature-icons.ts`。
 */
export type FeatureGroupId = "data" | "growth" | "outfit";
export type FeatureId =
  | "items"
  | "quests"
  | "bond"
  | "beauty"
  | "damage"
  | "card"
  | "mount"
  | "motion"
  | "weaponSkin"
  | "footEffect";
export type AreaId = "home" | FeatureId;

export type Feature = {
  id: FeatureId;
  label: string;
  group: FeatureGroupId;
  /** 条数后面的量词：「84,300 条」「1,611 款」。 */
  unit: string;
  online: boolean;
};

export const FEATURE_GROUPS: readonly { id: FeatureGroupId; label: string }[] = [
  { id: "data", label: "资料" },
  { id: "growth", label: "成长" },
  { id: "outfit", label: "装扮" },
];

/** 装扮七类按评审记录第二十七节排序；「美容美发」是现有页面，装扮单上线时改名「美容」。 */
export const FEATURES: readonly Feature[] = [
  { id: "items", label: "道具图鉴", group: "data", unit: "条", online: true },
  { id: "quests", label: "任务", group: "data", unit: "条", online: true },
  { id: "bond", label: "羁绊", group: "growth", unit: "位支援者", online: false },
  { id: "beauty", label: "美容美发", group: "outfit", unit: "款", online: true },
  { id: "damage", label: "伤害数字", group: "outfit", unit: "款", online: false },
  { id: "card", label: "个人名片", group: "outfit", unit: "款", online: false },
  { id: "mount", label: "坐骑", group: "outfit", unit: "款", online: false },
  { id: "motion", label: "动作美化", group: "outfit", unit: "款", online: false },
  { id: "weaponSkin", label: "武器皮肤", group: "outfit", unit: "款", online: false },
  { id: "footEffect", label: "脚底特效", group: "outfit", unit: "款", online: false },
];

export const onlineFeatures = (): Feature[] => FEATURES.filter((feature) => feature.online);

/** 只含已上线功能的分组；一项都没上线的分组不出现。 */
export function visibleGroups() {
  const online = onlineFeatures();
  return FEATURE_GROUPS.map((group) => ({
    ...group,
    features: online.filter((feature) => feature.group === group.id),
  })).filter((group) => group.features.length > 0);
}

export const featureById = (id: AreaId): Feature | undefined =>
  FEATURES.find((feature) => feature.id === id);

/**
 * 当前页面：
 * - `?area=<已上线功能>` 进该功能；
 * - 没有 `area` 且完全没有查询参数，是首页；
 * - 没有 `area` 但带了别的参数，是改版前的道具链接（`?item=`、`?q=`…），仍进图鉴；
 * - `area` 是未上线或未知的值，回首页。
 */
export function resolveArea(params: URLSearchParams): AreaId {
  const area = params.get("area");
  if (area !== null) {
    return onlineFeatures().some((feature) => feature.id === area) ? (area as FeatureId) : "home";
  }
  return params.size > 0 ? "items" : "home";
}

export const areaHref = (id: AreaId) => (id === "home" ? "/" : `/?area=${id}`);

/** 顶栏上「全部功能」是当前项：所在功能既不是首页也不是顶栏单列的道具图鉴。 */
export const inAllFeatures = (area: AreaId) => area !== "home" && area !== "items";

/** `N 条`；没有资料写「—」，不写 0。 */
export function countText(feature: Feature, count: number | undefined) {
  return count === undefined ? "—" : `${count.toLocaleString("zh-CN")} ${feature.unit}`;
}
