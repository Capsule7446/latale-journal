/**
 * 强化形态系列（展示标签顶部的胶囊，design-fixes#129）。
 * 系列里的道具一律由强化配方连成（上一件的成品 = 下一件）；名称只用来写胶囊上的字，
 * 不用来连接道具：「初始」是没有 ☆／★ 后缀的那一件，其余形态写各自名称末尾的 ☆／★。
 * 「＋1…＋10」之类的强化等级系列不是形态，不出胶囊。
 */
export type FormEntry = { id: number; label: string };

/** 强化形态最多 7 件（初始、☆、★、★☆、★★、★★☆、★★★）；多读一件用来识别过长的系列。 */
export const FORM_LIMIT = 8;
export const INITIAL_LABEL = "初始";

const STARS = /\s*([☆★]+)\s*$/;

/** 名称拆成「去掉星后缀的名称」和星后缀（没有则为空串）。 */
export function splitFormName(name: string): { base: string; stars: string } {
  const match = STARS.exec(name);
  return match ? { base: name.slice(0, match.index), stars: match[1] } : { base: name, stars: "" };
}

export type BackStage = {
  /** 这一阶的主件（前一件）；成品缺失或非公开时为 null。 */
  main: number | null;
  /** 这一阶的方案都是强化（不含升阶）。 */
  strengthenOnly: boolean;
};

/**
 * 本件所在系列的道具 ID，按强化顺序。`back` 按路线顺序排列（最后一项紧挨本件）；
 * `forward` 是本件之后每一阶的成品（同一阶的品质变体指向同一件，已去重）。
 * 往前遇到升阶或缺主件就从那里截断；往后一阶出现分叉（成品不止一件）则整个系列不成立。
 */
export function seriesIds(
  id: number,
  back: readonly BackStage[],
  forward: readonly (readonly number[])[],
): number[] | null {
  const before: number[] = [];
  for (let index = back.length - 1; index >= 0; index -= 1) {
    const stage = back[index]!;
    if (!stage.strengthenOnly || stage.main === null) break;
    before.unshift(stage.main);
  }
  const ids = [...before, id];
  for (const results of forward) {
    if (results.length !== 1) return results.length === 0 ? ids : null;
    const next = results[0]!;
    if (ids.includes(next)) break;
    ids.push(next);
  }
  return ids;
}

/**
 * 胶囊内容：第一件是「初始」，其后每件名称末尾必须是 ☆／★，且名称去掉后缀后与初始相同、后缀互不重复。
 * 不满足（强化等级系列、名称对不上、缺名称、只有一件）就不出胶囊，返回 null。
 */
export function formEntries(
  ids: readonly number[],
  names: ReadonlyMap<number, string>,
): FormEntry[] | null {
  if (ids.length < 2 || new Set(ids).size !== ids.length) return null;
  const entries: FormEntry[] = [];
  let base: string | null = null;
  for (const [index, id] of ids.entries()) {
    const name = names.get(id);
    if (name === undefined) return null;
    const { base: stem, stars } = splitFormName(name);
    if (index === 0 ? stars !== "" : stars === "") return null;
    if (base !== null && stem !== base) return null;
    base = stem;
    const label = index === 0 ? INITIAL_LABEL : stars;
    if (entries.some((entry) => entry.label === label)) return null;
    entries.push({ id, label });
  }
  return entries;
}
