/* ---- 强化标签的目标阶与所选方案（J#9）：写进 URL，刷新、前进后退都能还原 ---- */
export type SimGroup = "forge" | "refine";

/** 每个模拟组用 `<组>-target`（目标阶，1 起）、`<组>-plan`（所选配方 ID，逗号分隔）。失败后的行为按资料逐阶决定，没有 URL 参数。 */
export const simParamNames = (group: SimGroup) => ({
  target: `${group}-target`,
  /** 起点：路线上第几阶的主件（0 起；缺省从第 1 阶的主件开始）。 */
  start: `${group}-start`,
  plan: `${group}-plan`,
  /** 配置区间内选的成功率：`配方ID:百分数,…`。 */
  rate: `${group}-rate`,
});
/** 镶嵌标签的选择：词条组、起点、目标等级、各级所选规则、材料方案、取值方式、失败后果。 */
export const ENCHANT_PARAMS = {
  group: "enchant-group",
  start: "enchant-start",
  target: "enchant-target",
  rules: "enchant-rules",
  scheme: "enchant-scheme",
  rate: "enchant-rate",
  fail: "enchant-fail",
  /** 初始数值、目标数值（可不填；填了才有数值判断）。 */
  startValue: "enchant-sval",
  targetValue: "enchant-tval",
  /** 强化耐久度、无视耐久度、人品爆发概率（%）。 */
  durability: "enchant-dur",
  ignoreDurability: "enchant-ign",
  burst: "enchant-burst",
} as const;
/** 觉醒标签的选择：阶段、目标词条、目标数值。 */
export const AWAKEN_PARAMS = {
  stage: "awaken-stage",
  attribute: "awaken-attr",
  value: "awaken-value",
  /** 指定词条（可多条）：`属性=最低数值` 用 `;` 连接，数值可空。 */
  targets: "awaken-targets",
} as const;
/** 普通候选词条洗练试算：指定词条（`候选行:最低档:最低数值`，`;` 连接，后两项可空）。 */
export const WASH_PARAMS = {
  targets: "wash-targets",
} as const;

/** 换道具时要清掉的参数：别的道具的方案没有意义。也是分享链接里保留的模拟参数。 */
export const SIM_PARAMS = [
  // 强化／升阶标签里的子页（各级详情、试算），见 tabs/equip/sub-pages.tsx。
  "sub",
  ...(["forge", "refine"] as const).flatMap((group) => Object.values(simParamNames(group))),
  ...Object.values(ENCHANT_PARAMS),
  ...Object.values(AWAKEN_PARAMS),
  ...Object.values(WASH_PARAMS),
];

/** 从 URL 读非负整数（含 0）；缺失或不合法返回 null。 */
export function readInteger(params: URLSearchParams, name: string): number | null {
  const value = params.get(name);
  return value !== null && /^\d{1,9}$/.test(value) ? Number(value) : null;
}

/** 镶嵌「各级所选规则」：`起点等级:规则ID,…` 与 Map 互转。 */
export function readRulePicks(params: URLSearchParams): Record<number, number> {
  const picks: Record<number, number> = {};
  for (const part of (params.get(ENCHANT_PARAMS.rules) ?? "").split(",")) {
    const [from, rule] = part.split(":");
    if (/^\d{1,3}$/.test(from ?? "") && /^\d{1,9}$/.test(rule ?? "")) picks[Number(from)] = Number(rule);
  }
  return picks;
}

export const writeRulePicks = (picks: Readonly<Record<number, number>>): string | null => {
  const text = Object.entries(picks)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([from, rule]) => `${from}:${rule}`)
    .join(",");
  return text || null;
};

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
    start: readInteger(params, names.start) ?? 0,
    picks: [...new Set(picks)],
    percents: readRates(params.get(names.rate)),
  };
}

/** `配方ID:百分数,…` → 配方 ID → 百分数；坏项丢弃。区间截取由模拟构建时处理。 */
export function readRates(text: string | null): Record<number, number> {
  const rates: Record<number, number> = {};
  for (const part of (text ?? "").split(",")) {
    const [id, percent] = part.split(":");
    if (/^[1-9]\d{0,8}$/.test(id ?? "") && /^\d{1,3}(\.\d{1,4})?$/.test(percent ?? "")) {
      rates[Number(id)] = Number(percent);
    }
  }
  return rates;
}

export function writeRates(rates: Readonly<Record<number, number>>): string | null {
  const text = Object.entries(rates)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([id, percent]) => `${id}:${percent}`)
    .join(",");
  return text || null;
}

/** 在某一阶改选方案：先去掉该阶所有选项，再放入新选的；其他阶已选的保留。 */
export function pickRecipe(
  picks: readonly number[],
  stageOptionIds: readonly number[],
  chosen: number,
): string {
  return [...picks.filter((id) => !stageOptionIds.includes(id)), chosen].join(",");
}
