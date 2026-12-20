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
 * Panel colours (`panelColors`, global row id 1) come from the client's tooltip code. An entry
 * that is `unknown` has no value: the page then sets no colour at all (never a default shade).
 */
export type PanelColors = RuleRows["panelColors"];
type ColorEntry = PanelColors["kind"];

export function colorCss(entry: ColorEntry | undefined) {
  if (!entry || entry.status === "unknown") return undefined;
  const { red, green, blue } = entry.value;
  return `rgb(${red}, ${green}, ${blue})`;
}

/** The quality tier's colour; tiers the package does not carry (0, 6 and up) have none. */
export function qualityColorCss(colors: PanelColors | undefined, quality: number | null) {
  if (quality === null) return undefined;
  return colorCss(colors?.quality.find((tier) => tier.quality === quality)?.color);
}

/**
 * Name colour: the item's own `_NameColor` when it has one; otherwise it follows the quality
 * tier colour (`panelColors.nameDefault`, inferred). No evidence either way → no colour.
 */
export function itemNameColorCss(
  panel: Pick<Panel, "nameColor" | "quality">,
  colors: PanelColors | undefined,
) {
  const own = nameColorCss(panel.nameColor);
  if (own) return own;
  return colors?.nameDefault.follows === "quality"
    ? qualityColorCss(colors, panel.quality)
    : undefined;
}

/** Colour of one of the three permission states (交易／破坏／存仓) and the auction state. */
export function stateColorCss(
  colors: PanelColors | undefined,
  state: "allowed" | "forbidden" | "unknown",
) {
  return state === "unknown" ? undefined : colorCss(colors?.state[state]);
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
 * The whole quality row is the client string of that tier (`panelStrings.quality`, "品质：传说");
 * `qualityLabel` is only the tier name. Quality is exported for every item (J#53). A quality or
 * string the package could not read is "—", never a guess and never 0.
 */
export function qualityText(
  panel: Pick<Panel, "quality">,
  strings: RuleRows["panelStrings"] | undefined,
) {
  if (panel.quality === null) return "—";
  return strings?.quality.find((tier) => tier.quality === panel.quality)?.text ?? "—";
}

type Strings = RuleRows["panelStrings"];
export type RequirementRow = Panel["requirements"]["rows"][number];
const MISSING = "—";

/**
 * A level range in the client's spelling: lower "N ▲", upper "M ▼", both "N ▲ ~ M ▼" (the
 * strings are `panelStrings.limits`, placeholders `%I64d`). `value2` 0 means no upper limit
 * (the package writes `max: null`). A string the package could not read is "—".
 */
export function limitText(
  range: { min: number; max: number | null },
  limits: Strings["limits"] | undefined,
) {
  const lower = limits?.lower?.replace("%I64d", String(range.min));
  const upper = range.max === null ? null : limits?.upper?.replace("%I64d", String(range.max));
  if (range.max === null) return lower ?? MISSING;
  if (range.min === 0) return upper ?? MISSING; // only an upper limit
  return lower && upper && limits?.between ? lower + limits.between + upper : MISSING;
}

/** The paragon (超越2) level name goes through `paragonLower` (`%s ▲`); no name → "—". */
export function paragonText(name: string | null, limits: Strings["limits"] | undefined) {
  return name === null || !limits?.paragonLower ? MISSING : limits.paragonLower.replace("%s", name);
}

/** From this value on a `1／578` requirement is a 超越2 level (a key of a table not in the package). */
export const PARAGON_FROM = 10000;

export type RequirementText =
  | { kind: "text"; text: string }
  /** `类型：%s` row: the class names come from the classes rows, rendered by the component. */
  | { kind: "classes"; before: string; after: string; classIds: number[] };

/**
 * One requirement row of the client panel, in slot order, from its own label template
 * (`rows[].label`). `null` = no row: the game does not draw it (`notDrawn`), the package could
 * not say (`unknown`), or the game draws it but the name table has no text (`noText`: a row of
 * only "—" without its label says nothing; ruled 2026-12-10, same rule as `unknown`).
 * Placeholders whose meaning is not proven (skill ids, quest ids, gender…) are "—"; nothing is
 * guessed from the name or the number.
 */
export function requirementText(
  row: RequirementRow,
  context: {
    strings: Strings | undefined;
    /** Class ids of `requirements.classes` when it is `required`. */
    classIds: number[] | null;
    /** `requirements.transcendII` text when it is `required` (the 超越2 level name). */
    paragonName: string | null;
  },
): RequirementText | null {
  if (row.label.status !== "ok") return null;
  const template = row.label.value;
  const fill = (value: string) =>
    template.replace("%s", value).replace(/%[sd]/g, MISSING);
  const { range } = row.value;
  if (range !== null) {
    const paragon = row.type === 1 && row.code === 578 && range.min >= PARAGON_FROM;
    const limits = context.strings?.limits;
    return {
      kind: "text",
      text: fill(paragon ? paragonText(context.paragonName, limits) : limitText(range, limits)),
    };
  }
  if (row.type === 1 && row.code === 1 && template.includes("%s")) {
    if (context.classIds === null || context.classIds.length === 0)
      return { kind: "text", text: fill(MISSING) };
    const [before = "", after = ""] = template.split("%s", 2);
    return { kind: "classes", before, after: after.replace(/%[sd]/g, MISSING), classIds: context.classIds };
  }
  return { kind: "text", text: fill(MISSING) };
}

/**
 * Info rows under the requirements, in the client's order: 强化耐久度, 属性强化最高等级,
 * 可封印次数. The whole line is the client template of `panelStrings.info` ("强化耐久度：%d",
 * "可封印次数: %d次"; punctuation is the client's, not unified), with `%d` replaced by the value.
 * A template the package could not read (`null`, or no `panelStrings` row) → the line is "—".
 * 耐久度 is the generated RANGE (the item instance's current value is not data). 已觉醒 and the time
 * limit are instance state: never drawn. `unknown` / not drawn → no row.
 */
export type InfoRow = { key: "durability" | "enhanceMax" | "seal"; text: string };

/** One info line: the template with its single `%d` replaced; no template → "—". */
function infoText(template: string | null | undefined, value: string | number) {
  return template ? template.replace("%d", String(value)) : MISSING;
}

export function infoRows(panel: Panel, strings: Strings | undefined): InfoRow[] {
  const info = strings?.info;
  const rows: InfoRow[] = [];
  // 没有范围资料时整行不画（原型 fYxkg 的时装没有这一行），不写「强化耐久度：—」。
  if (panel.durability.row === "drawn" && panel.durability.range.status === "inferred") {
    const { min, max } = panel.durability.range.value;
    const value = min === max ? String(min) : `${min}${strings?.limits.between ?? " ~ "}${max}`;
    rows.push({ key: "durability", text: infoText(info?.durability, value) });
  }
  // 时装（装备栏 1/2、1/3）不画「属性强化最高等级」：原型 fYxkg 的时装展示没有这一行（df155 B-N9）。
  const fashion = panel.typeCode === 1 && (panel.subtypeCode === 2 || panel.subtypeCode === 3);
  if (!fashion && panel.maxEnchantLevel.status === "ok")
    rows.push({ key: "enhanceMax", text: infoText(info?.enhanceMax, panel.maxEnchantLevel.value) });
  if (panel.sealBaseCount.status === "ok")
    rows.push({ key: "seal", text: infoText(info?.sealCount, panel.sealBaseCount.value) });
  return rows;
}

export type StateSlot = {
  key: "trade" | "breakdown" | "storage" | "auction";
  text: string;
  state: "allowed" | "forbidden";
};

/**
 * The grey four-state block, two lines. Line 1: 交易, 破坏, 存仓; line 2: 拍卖. Wording is
 * `panelStrings` ("不能", not the prototype's "不可"). The auction line is the forbidden string, or the
 * category template with the MAJOR category only ("拍卖分类：综合"). A state the package marks
 * `unknown` is not drawn; a string it could not read is "—".
 */
export function stateLines(
  statuses: Panel["statuses"],
  auctionCategory: Panel["auctionCategory"],
  strings: Strings | undefined,
) {
  const permissions: StateSlot[] = [];
  for (const key of ["trade", "breakdown", "storage"] as const) {
    const state = statuses[key];
    if (state === "unknown") continue;
    permissions.push({ key, state, text: strings?.statuses[key][state] ?? MISSING });
  }
  let auction: StateSlot | null = null;
  if (statuses.auction === "forbidden")
    auction = { key: "auction", state: "forbidden", text: strings?.auction.forbidden ?? MISSING };
  else if (statuses.auction === "allowed")
    auction = {
      key: "auction",
      state: "allowed",
      text:
        strings?.auction.categoryTemplate
          ? strings.auction.categoryTemplate.replace("%s", auctionCategory?.majorName ?? MISSING)
          : MISSING,
    };
  return { permissions, auction };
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
