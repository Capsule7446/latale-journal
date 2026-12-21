/**
 * 模拟共用设置：成功率加成勾选、外交等级、时尚值、人民币比例；材料单价只在本次页面里。
 *
 * 强化、镶嵌、觉醒三种模拟共用同一份，存在本机浏览器（localStorage）。
 * 约定：
 * - 单价按“材料键”存，键就是道具 ID 字符串；没填的材料没有键，界面显示“未定价”，绝不当 0。
 *   填 `0` 是玩家明确写的“0 Ely”，与没填不同。**单价只放内存，不写本机、不导出**
 *   （2026-12-09 定：先不缓存道具价格；试算里当场填）。
 * - 人民币比例＝**1 元人民币兑多少 Ely**（`elyPerRmb`）；没填则不折算人民币。
 * - 加成只列资料包里 `evidence: "verified"` 的来源；是否叠加不在此推断，合计按勾选项相加，
 *   超过 100% 的部分由引擎截到 100%。
 * - 外交（巴尔特、玛丽）只存等级 1～5，默认 1；各级加成资料未证，不参与合计。
 * - 时尚值是玩家自填的数；资料没有已证的加成，不参与合计。
 * - 保底石、人品爆发资料未证，不在这里存任何状态。
 */

import { useSyncExternalStore } from "react";
import type { RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";

export type BonusRow = RuleRows["successRateBonusSources"];
/** 模拟场景：加成来源只适用于强化（forge）与镶嵌（enchant）；觉醒没有已证加成。 */
export type SimScene = "forge" | "enchant" | "awakening";

export const SETTINGS_STORAGE_KEY = "journal-sim-settings-v1";
/** 本机存储里的数据版本。1 版多存了材料单价，读到时丢掉单价、其余照收。 */
export const SETTINGS_VERSION = 2;

export type DiplomacyLevel = 1 | 2 | 3 | 4 | 5;
export const DIPLOMACY_LEVELS: readonly DiplomacyLevel[] = [1, 2, 3, 4, 5];

export interface SimSettings {
  version: typeof SETTINGS_VERSION;
  /** 已勾选的加成来源键（见 `bonusKey`）。 */
  bonuses: string[];
  /** 外交等级：巴尔特管强化（锻造），玛丽管镶嵌。 */
  diplomacy: { balt: DiplomacyLevel; mary: DiplomacyLevel };
  /** 时尚值；null＝没填。 */
  fashionValue: number | null;
  /** 1 元人民币兑多少 Ely；null＝没填。 */
  elyPerRmb: number | null;
  /** 材料键（道具 ID）→ 单价（Ely，≥ 0）。没有键＝未定价。只在本次页面里，不写入本机。 */
  prices: Record<string, number>;
}

/** 写进本机、也是导出文件里的部分：不含材料单价。 */
export type StoredSettings = Omit<SimSettings, "prices">;

export const emptySettings = (): SimSettings => ({
  version: SETTINGS_VERSION,
  bonuses: [],
  diplomacy: { balt: 1, mary: 1 },
  fashionValue: null,
  elyPerRmb: null,
  prices: {},
});

export const storedPart = (settings: SimSettings): StoredSettings => ({
  version: SETTINGS_VERSION,
  bonuses: settings.bonuses,
  diplomacy: settings.diplomacy,
  fashionValue: settings.fashionValue,
  elyPerRmb: settings.elyPerRmb,
});

/* ───────── 校验与存取 ───────── */

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const validPrice = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;
const validRate = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;
const validFashion = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
export const isDiplomacyLevel = (value: unknown): value is DiplomacyLevel =>
  typeof value === "number" && (DIPLOMACY_LEVELS as readonly number[]).includes(value);

/**
 * 把存储里读到的任意值整理成合法设置：坏字段丢弃、其余保留；版本不符或不是对象则回到空设置。
 * 不抛错——损坏的本机数据不应让页面打不开。材料单价一律不读（`prices` 恒为空）。
 */
export function sanitizeSettings(raw: unknown): SimSettings {
  if (!isPlainObject(raw) || (raw.version !== SETTINGS_VERSION && raw.version !== 1)) return emptySettings();
  const bonuses = Array.isArray(raw.bonuses)
    ? [...new Set(raw.bonuses.filter((key): key is string => typeof key === "string"))]
    : [];
  const diplomacy = isPlainObject(raw.diplomacy) ? raw.diplomacy : {};
  return {
    version: SETTINGS_VERSION,
    bonuses,
    diplomacy: {
      balt: isDiplomacyLevel(diplomacy.balt) ? diplomacy.balt : 1,
      mary: isDiplomacyLevel(diplomacy.mary) ? diplomacy.mary : 1,
    },
    fashionValue: validFashion(raw.fashionValue) ? raw.fashionValue : null,
    elyPerRmb: validRate(raw.elyPerRmb) ? raw.elyPerRmb : null,
    prices: {},
  };
}

/** 内存里的整理：同 `sanitizeSettings`，但保留玩家这次填的有效单价。 */
function normalize(settings: SimSettings): SimSettings {
  const clean = sanitizeSettings({ ...settings, version: SETTINGS_VERSION });
  const prices: Record<string, number> = {};
  if (isPlainObject(settings.prices)) {
    for (const [key, value] of Object.entries(settings.prices)) {
      if (key && validPrice(value)) prices[key] = value;
    }
  }
  return { ...clean, prices };
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function readSettings(storage: StorageLike | null): SimSettings {
  if (!storage) return emptySettings();
  try {
    const text = storage.getItem(SETTINGS_STORAGE_KEY);
    return text === null ? emptySettings() : sanitizeSettings(JSON.parse(text));
  } catch {
    return emptySettings();
  }
}

/** 写入本机（不含材料单价）；存储不可用或已满时返回 false，调用方继续用内存里的值。 */
export function writeSettings(storage: StorageLike | null, settings: SimSettings): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(storedPart(settings)));
    return true;
  } catch {
    return false;
  }
}

/* ───────── 外部存储：多个标签、多个组件共用同一份 ───────── */

export interface SettingsStore {
  getSnapshot(): SimSettings;
  subscribe(listener: () => void): () => void;
  update(change: (current: SimSettings) => SimSettings): void;
  /** 清空本机设置（回到默认；材料单价也回到“未定价”）。 */
  reset(): void;
  /** 最近一次写入是否成功；存储不可用时为 false，界面据此提示“仅本次有效”。 */
  persisted(): boolean;
  /** 重新从存储读取（另一个浏览器标签改了设置时调用）；本次填的单价保留。 */
  reload(): void;
  /** 清掉当场填的材料单价（换道具、重新进入试算时用）；加成和人民币比例不动。 */
  clearPrices(): void;
}

export function createSettingsStore(storage: StorageLike | null): SettingsStore {
  let current = readSettings(storage);
  let persisted = true;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());
  const commit = (next: SimSettings) => {
    current = next;
    persisted = writeSettings(storage, next);
    emit();
  };
  return {
    getSnapshot: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update: (change) => commit(normalize(change(current))),
    reset() {
      try {
        storage?.removeItem(SETTINGS_STORAGE_KEY);
        persisted = true;
      } catch {
        persisted = false;
      }
      current = emptySettings();
      emit();
    },
    persisted: () => persisted,
    reload() {
      current = { ...readSettings(storage), prices: current.prices };
      emit();
    },
    clearPrices() {
      if (Object.keys(current.prices).length === 0) return;
      current = { ...current, prices: {} };
      emit();
    },
  };
}

function browserStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

let shared: SettingsStore | undefined;
/** 整个页面共用的那一份；第一次用到时才读 localStorage，并监听其他浏览器标签的改动。 */
export function sharedSettingsStore(): SettingsStore {
  if (!shared) {
    shared = createSettingsStore(browserStorage());
    if (typeof addEventListener === "function") {
      addEventListener("storage", (event) => {
        if (event.key === null || event.key === SETTINGS_STORAGE_KEY) shared!.reload();
      });
    }
  }
  return shared;
}

/** 供强化／镶嵌／觉醒三种模拟读取与修改共用设置。 */
export function useSimSettings(store: SettingsStore = sharedSettingsStore()) {
  const settings = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return { settings, store };
}

/* ───────── 单价与人民币 ───────── */

/** 解析输入框文字：空白＝清除（未定价）；非负有限数字＝单价；其他无效。 */
export type PriceInput = { kind: "clear" } | { kind: "value"; value: number } | { kind: "invalid" };

export function parsePriceInput(text: string): PriceInput {
  const trimmed = text.trim().replaceAll(",", "").replaceAll("，", "");
  if (trimmed === "") return { kind: "clear" };
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return { kind: "invalid" };
  const value = Number(trimmed);
  return Number.isFinite(value) ? { kind: "value", value } : { kind: "invalid" };
}

export function setPrice(settings: SimSettings, material: string, value: number | null): SimSettings {
  const prices = { ...settings.prices };
  if (value === null) delete prices[material];
  else prices[material] = value;
  return { ...settings, prices };
}

export function setRate(settings: SimSettings, elyPerRmb: number | null): SimSettings {
  return { ...settings, elyPerRmb };
}

export function setDiplomacy(settings: SimSettings, who: "balt" | "mary", level: DiplomacyLevel): SimSettings {
  return { ...settings, diplomacy: { ...settings.diplomacy, [who]: level } };
}

export function setFashionValue(settings: SimSettings, value: number | null): SimSettings {
  return { ...settings, fashionValue: value };
}

/** 交给 `summarizeSeries({ prices })` 的单价表：只含玩家填过的材料。 */
export const priceTable = (settings: SimSettings): Record<string, number> => ({ ...settings.prices });

/** 某材料是否已定价（填过 0 也算已定价）。 */
export const isPriced = (settings: SimSettings, material: string): boolean =>
  Object.hasOwn(settings.prices, material);

/** Ely 折成人民币（元）；没填比例或比例无效时返回 null，界面显示“未填比例”。 */
export function elyToRmb(ely: number, elyPerRmb: number | null): number | null {
  if (!validRate(elyPerRmb) || !Number.isFinite(ely)) return null;
  return ely / elyPerRmb;
}

/* ───────── 加成来源 ───────── */

/** 来源的稳定键：类型＋来源 ID。`row.id` 只是分页序号，不跨版本稳定，不能存。 */
export function bonusKey(row: BonusRow): string {
  const source = row.source;
  return source.kind === "item" ? `item:${source.item.id ?? "excluded"}` : `${source.kind}:${source.sourceId}`;
}

/**
 * 合并键：同一个互斥组里，`mergedEffectId` 和 `addedPercent` 都相同的道具来源是同一个增益（用哪个结果一样），
 * 设置里合成一项。没有互斥组或没有合并效果的来源不合并（返回 null）。规则只看资料，不按名称。
 */
export function mergeKey(row: BonusRow): string | null {
  const group = row.exclusiveGroup.value;
  const source = row.source;
  if (group === null || source.kind !== "item" || source.mergedEffectId === null) return null;
  return `${group}|${source.mergedEffectId}|${hundredths(row.addedPercent) ?? row.addedPercent}`;
}

/** 设置里的一个选项：一个或几个同增益来源。选项键＝第一个成员的键；存储里只存这一个键。 */
export interface BonusOption {
  key: string;
  /** 全部成员的键（含选项键）；旧本机配置里选了其中任何一个，都算选中这一项。 */
  keys: string[];
  rows: BonusRow[];
}

/** 把一组（同互斥组）来源按合并键合成选项，顺序按第一次出现。 */
export function bonusOptions(rows: readonly BonusRow[]): BonusOption[] {
  const options: BonusOption[] = [];
  const byMerge = new Map<string, BonusOption>();
  for (const row of rows) {
    const merge = mergeKey(row);
    const existing = merge === null ? undefined : byMerge.get(merge);
    if (existing) {
      existing.keys.push(bonusKey(row));
      existing.rows.push(row);
      continue;
    }
    const option: BonusOption = { key: bonusKey(row), keys: [bonusKey(row)], rows: [row] };
    options.push(option);
    if (merge !== null) byMerge.set(merge, option);
  }
  return options;
}

/** 已勾选的选项（成员里任何一个在勾选里就算）。 */
export const chosenOption = (options: readonly BonusOption[], selected: readonly string[]): BonusOption | undefined =>
  options.find((option) => option.keys.some((key) => selected.includes(key)));

/** 十进制字符串（至多两位小数）→ 百分点的百分之一（整数），避免浮点累加误差。 */
export function hundredths(percent: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(percent);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

/**
 * 能列出的加成来源：已证（`verified`）、加值合法、适用于 `scene`；不传 `scene`＝适用于强化或镶嵌之一
 * （设置面板列全部）。未证来源不出现，也就不会计入。
 */
export function isListableBonus(row: BonusRow, scene?: "forge" | "enchant"): boolean {
  const applies = scene
    ? row.appliesTo === "both" || row.appliesTo === scene
    : row.appliesTo === "forge" || row.appliesTo === "enchant" || row.appliesTo === "both";
  return row.evidence === "verified" && hundredths(row.addedPercent) !== null && applies;
}

/** 当前场景能列出的加成（`isListableBonus`）；觉醒场景没有已证加成，返回空。 */
export function listBonuses(rows: readonly BonusRow[], scene: SimScene): BonusRow[] {
  if (scene === "awakening") return [];
  return rows.filter((row) => isListableBonus(row, scene));
}

/** 加成来源的界面分组：称号；妙药组、神药组（`exclusiveGroup`）；其余归「其他」。各处只配自己的文案。 */
export type BonusGroupKey = "title" | "enchantTonic" | "enchantElixir" | "other";

export function bonusGroupOf(row: BonusRow): BonusGroupKey {
  if (row.source.kind === "title") return "title";
  const group = row.exclusiveGroup.value;
  return group === "enchantTonic" || group === "enchantElixir" ? group : "other";
}

export interface BonusTotal {
  /** 合计，单位百分点（5＝+5%）。 */
  percentagePoints: number;
  /** 交给引擎的 `SimConfig.bonus`（0～1 小数）；引擎负责把“基础＋加成”截到 100%。 */
  fraction: number;
  /** 实际参与合计的来源键。 */
  applied: string[];
  /** 勾选了但当前资料包里没有（或不适用此场景）的键，不计入。 */
  ignored: string[];
  /** 同时勾选、且原文写有互斥的来源：合计按相加算，界面提示玩家对照原文。 */
  exclusionNotes: { key: string; text: string }[];
}

/** 按勾选项相加。互斥关系只有原文，不自行判断，也不假装已处理。 */
export function totalBonus(rows: readonly BonusRow[], scene: SimScene, selected: readonly string[]): BonusTotal {
  const available = new Map(listBonuses(rows, scene).map((row) => [bonusKey(row), row]));
  let sum = 0;
  const applied: string[] = [];
  const ignored: string[] = [];
  const exclusionNotes: BonusTotal["exclusionNotes"] = [];
  const counted = new Set<string>();
  for (const key of new Set(selected)) {
    const row = available.get(key);
    if (!row) {
      ignored.push(key);
      continue;
    }
    // 合并项里的几个来源是同一个增益：旧配置或导入文件里同时带了几个，也只算一次。
    const merge = mergeKey(row);
    if (merge !== null) {
      if (counted.has(merge)) continue;
      counted.add(merge);
    }
    sum += hundredths(row.addedPercent)!;
    applied.push(key);
    if (row.exclusion.state === "stated") exclusionNotes.push({ key, text: row.exclusion.text });
  }
  const percentagePoints = sum / 100;
  return {
    percentagePoints,
    fraction: sum / 10000,
    applied,
    ignored,
    // 只有同时勾选了两项及以上，互斥原文才有提示的意义。
    exclusionNotes: applied.length > 1 ? exclusionNotes : [],
  };
}

export interface BonusFormula {
  /** 参与合计的来源，顺序同勾选顺序；每项的 `points` 是该来源的加值（百分点）。 */
  terms: { key: string; row: BonusRow; points: number }[];
  /** 合计，百分点。 */
  percentagePoints: number;
}

/** 设置页「加成合计」的算式：哪些来源、各加多少、合计多少。没选或都不适用时 `terms` 为空。 */
export function bonusFormula(rows: readonly BonusRow[], scene: SimScene, selected: readonly string[]): BonusFormula {
  const total = totalBonus(rows, scene, selected);
  const byKey = new Map(rows.map((row) => [bonusKey(row), row]));
  const terms = total.applied.flatMap((key) => {
    const row = byKey.get(key);
    return row ? [{ key, row, points: hundredths(row.addedPercent)! / 100 }] : [];
  });
  return { terms, percentagePoints: total.percentagePoints };
}

export function toggleBonus(settings: SimSettings, key: string, on: boolean): SimSettings {
  const rest = settings.bonuses.filter((existing) => existing !== key);
  return { ...settings, bonuses: on ? [...rest, key] : rest };
}

/**
 * 单选组：选 `key` 并取消同组的其他项；`key` 为 null 表示这一组都不用。
 * `group` 是同组全部来源键，组外的勾选不动。
 */
export function chooseBonus(settings: SimSettings, group: readonly string[], key: string | null): SimSettings {
  const rest = settings.bonuses.filter((existing) => !group.includes(existing));
  return { ...settings, bonuses: key === null ? rest : [...rest, key] };
}

/* ───────── 按名称或 ID 搜道具填单价 ───────── */

export interface PriceCandidate {
  id: string;
  name: string;
}

const fold = (text: string) => text.trim().normalize("NFKC").toLocaleLowerCase("en");

/**
 * 按道具 ID（完全一致排最前，前缀次之）或名称（包含）搜索，最多 `limit` 条。
 * 空查询返回空数组，不列全库。
 */
export function searchPriceCandidates(
  items: readonly PriceCandidate[],
  query: string,
  limit = 8,
): PriceCandidate[] {
  const needle = fold(query);
  if (!needle) return [];
  const ranked: { item: PriceCandidate; rank: number }[] = [];
  for (const item of items) {
    const id = fold(item.id);
    const name = fold(item.name);
    const rank = id === needle ? 0 : id.startsWith(needle) ? 1 : name === needle ? 2 : name.startsWith(needle) ? 3 : name.includes(needle) ? 4 : -1;
    if (rank >= 0) ranked.push({ item, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank || a.item.name.localeCompare(b.item.name, "zh-Hans-CN") || Number(a.item.id) - Number(b.item.id));
  return ranked.slice(0, limit).map((entry) => entry.item);
}
