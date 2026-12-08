import type { RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";

/**
 * Pure formatting for the 展示 game panel (PANELS 一). No React, no requests. Every sentence
 * the game itself would print comes from the package (attribute templates, effect text,
 * quality names, category names); the only wording written here is fixed interface text.
 */

type Panel = RuleRows["itemDisplayPanels"];
type SetRule = RuleRows["equipmentSetRules"];
export type SetEntry = SetRule["partial"][number] | SetRule["full"][number];

/** `rgb()` for the game name colour; null (default colour) leaves the page colour alone. */
export function nameColorCss(color: Panel["nameColor"]) {
  return color ? `rgb(${color.red}, ${color.green}, ${color.blue})` : undefined;
}

/**
 * One attribute line from the client template (`" 所有属性 %+d"`, `" 技能冷却时间减少 %+d‰"`).
 * The template already carries its unit, so a per-mille value stays ‰ and a percentage stays
 * the client's ％; nothing is converted. Only the single integer placeholder is replaced.
 * No template (not exported) → null: the caller says so instead of guessing a name.
 */
export function formatStat(template: string | undefined, value: number) {
  if (template === undefined || !/%\+?d/.test(template)) return null;
  const text = template.replace(
    /%(\+?)d/,
    (_, plus: string) => (plus && value >= 0 ? "+" : "") + String(value),
  );
  return text.trim();
}

/** `[类型 - 种类]`: type name from the items package, kind from the panel row; no dash without a kind. */
export function typeKindLabel(typeLabel: string | null, kindLabel: string | null) {
  if (typeLabel === null) return kindLabel === null ? null : `[${kindLabel}]`;
  return kindLabel === null ? `[${typeLabel}]` : `[${typeLabel} - ${kindLabel}]`;
}

/**
 * Quality exists only for the equipment bag. `null` quality: not shown at all. A quality code
 * whose client name could not be read is shown as such rather than invented.
 */
export function qualityText(panel: Pick<Panel, "quality" | "qualityLabel">) {
  if (panel.quality === null) return null;
  return panel.qualityLabel ?? `品质 ${panel.quality}（名称未读出）`;
}

export type RequirementLine =
  | { key: "classes"; label: string; state: "required"; classIds: number[] }
  | {
      key: "level" | "transcendI" | "transcendII";
      label: string;
      state: "required";
      text: string;
    }
  | { key: RequirementKey; label: string; state: "unknown" };
export type RequirementKey = "classes" | "level" | "transcendI" | "transcendII";

/**
 * Red requirement lines. 有要求 → a line with the value; 没有要求 → no line (the game prints
 * nothing); 未知 → a line that says unknown, so it is never read as "no requirement".
 */
export function requirementLines(requirements: Panel["requirements"]) {
  const lines: RequirementLine[] = [];
  const classes = requirements.classes;
  if (classes.state === "required")
    lines.push({ key: "classes", label: "职业", state: "required", classIds: classes.value });
  else if (classes.state === "unknown")
    lines.push({ key: "classes", label: "职业", state: "unknown" });
  const numeric: Array<
    [
      "level" | "transcendI" | "transcendII",
      string,
      { state: "required" | "none" | "unknown"; value: number | string | null },
    ]
  > = [
    ["level", "等级", requirements.level],
    ["transcendI", "超越Ⅰ", requirements.transcendI],
    ["transcendII", "超越Ⅱ", requirements.transcendII],
  ];
  for (const [key, label, requirement] of numeric) {
    if (requirement.state === "required")
      lines.push({ key, label, state: "required", text: String(requirement.value) });
    else if (requirement.state === "unknown")
      lines.push({ key, label, state: "unknown" });
  }
  return lines;
}

const permissionWords = {
  trade: ["可以交易", "不可交易"],
  storage: ["可以存仓", "不可存仓"],
  breakdown: ["可以破坏", "不可破坏"],
} as const;

/**
 * The grey four-state line. 拍卖: when the panel carries an auction category it is written as
 * `拍卖分类：大类 > 小类`, a forbidden auction as `不能拍卖`; an unknown state stays unknown.
 * Names missing from the package are written as ids, never dropped.
 */
export function stateParts(
  statuses: Panel["statuses"],
  auctionCategory: Panel["auctionCategory"],
) {
  const parts: string[] = [];
  for (const key of ["trade", "storage", "breakdown"] as const) {
    const state = statuses[key];
    parts.push(
      state === "unknown"
        ? `${permissionWords[key][0].slice(2)}未知`
        : permissionWords[key][state === "allowed" ? 0 : 1],
    );
  }
  if (statuses.auction === "unknown") parts.push("拍卖未知");
  else if (statuses.auction === "forbidden") parts.push("不能拍卖");
  else if (auctionCategory === null) parts.push("可以拍卖（分类未读出）");
  else
    parts.push(
      `拍卖分类：${auctionCategory.majorName ?? `大类 ${auctionCategory.majorId}`} > ${auctionCategory.minorName ?? `小类 ${auctionCategory.minorId}`}`,
    );
  return parts;
}

/**
 * Set tiers (PANELS 三): the k-th partial entry is the (k+1)-piece tier, counted from the
 * source slot, not from the position in the list. The full-set entries are separate.
 */
export const tierPieces = (slot: number) => slot + 1;

export type SetLine =
  | { kind: "stat"; slot: number; code: number; value: number }
  | { kind: "effect"; slot: number; effectId: number }
  | { kind: "unrecognized"; slot: number; type: number; code: number; value: number };

/** Type 1 = attribute (code is the attribute type), type 2 = effect (code is the EFFECT id). */
export function setLine(entry: SetEntry): SetLine {
  if (entry.type === 1)
    return { kind: "stat", slot: entry.slot, code: entry.code, value: entry.value };
  if (entry.type === 2)
    return { kind: "effect", slot: entry.slot, effectId: entry.code };
  return {
    kind: "unrecognized",
    slot: entry.slot,
    type: entry.type,
    code: entry.code,
    value: entry.value,
  };
}
