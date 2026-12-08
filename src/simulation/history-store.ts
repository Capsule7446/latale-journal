/**
 * 模拟历史：每次「模拟一次」或「模拟多次」的结果追加一条，存本机，每件道具各自保存，最多 50 条。
 *
 * 只存摘要文字（时间、目标、加成、方案、几个关键数字），不存逐轮数据。写入失败（存储不可用或已满）
 * 时仍保留内存里的记录，界面据此提示“仅本次有效”。
 */

import { useSyncExternalStore } from "react";

export const HISTORY_LIMIT = 50;
export const HISTORY_KEY_PREFIX = "journal-sim-history-v1:";

export type HistoryScene = "forge" | "refine" | "enchant" | "awakening";
export const SCENE_LABEL: Record<HistoryScene, string> = {
  forge: "强化",
  refine: "奈落燃练",
  enchant: "镶嵌",
  awakening: "觉醒洗练",
};

export interface HistoryEntry {
  id: string;
  /** 毫秒时间戳。 */
  at: number;
  scene: HistoryScene;
  mode: "single" | "multi";
  /** 单次为 1。 */
  rounds: number;
  /** 目标，例如「+4」「Lv.3」「攻击力 ≥ 12」。 */
  target: string;
  /** 加成，例如「成功率加成 +5%」或「无加成」。 */
  bonus: string;
  /** 所选方案，例如「方案 9001 → 9006」。 */
  plan: string;
  /** 结果摘要。 */
  summary: string;
}

const isScene = (value: unknown): value is HistoryScene =>
  typeof value === "string" && Object.hasOwn(SCENE_LABEL, value);
const text = (value: unknown): value is string => typeof value === "string" && value.length <= 400;

/** 读到的任意值整理成合法记录；坏记录丢弃，不抛错。 */
export function sanitizeHistory(raw: unknown): HistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: HistoryEntry[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue;
    const row = entry as Record<string, unknown>;
    if (
      text(row.id) &&
      typeof row.at === "number" &&
      Number.isFinite(row.at) &&
      isScene(row.scene) &&
      (row.mode === "single" || row.mode === "multi") &&
      typeof row.rounds === "number" &&
      Number.isInteger(row.rounds) &&
      row.rounds >= 1 &&
      text(row.target) &&
      text(row.bonus) &&
      text(row.plan) &&
      text(row.summary)
    ) {
      out.push({
        id: row.id,
        at: row.at,
        scene: row.scene,
        mode: row.mode,
        rounds: row.rounds,
        target: row.target,
        bonus: row.bonus,
        plan: row.plan,
        summary: row.summary,
      });
    }
  }
  return out.slice(0, HISTORY_LIMIT);
}

/** 新记录放最前；超过上限丢最旧的。 */
export function appendHistory(
  list: readonly HistoryEntry[],
  entry: HistoryEntry,
  limit = HISTORY_LIMIT,
): HistoryEntry[] {
  return [entry, ...list].slice(0, limit);
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface HistoryStore {
  read(itemId: string): readonly HistoryEntry[];
  subscribe(listener: () => void): () => void;
  add(itemId: string, entry: Omit<HistoryEntry, "id" | "at"> & { at?: number }): void;
  clear(itemId: string): void;
  /** 最近一次写入是否成功。 */
  persisted(): boolean;
  /** 另一个浏览器标签改了记录时重新读取。 */
  reload(): void;
}

export function createHistoryStore(storage: StorageLike | null, now: () => number = Date.now): HistoryStore {
  const cache = new Map<string, readonly HistoryEntry[]>();
  const listeners = new Set<() => void>();
  let persisted = true;
  let counter = 0;
  const emit = () => listeners.forEach((listener) => listener());
  const load = (itemId: string): readonly HistoryEntry[] => {
    try {
      const raw = storage?.getItem(HISTORY_KEY_PREFIX + itemId);
      return raw ? sanitizeHistory(JSON.parse(raw)) : [];
    } catch {
      return [];
    }
  };
  const save = (itemId: string, list: readonly HistoryEntry[]) => {
    cache.set(itemId, list);
    try {
      if (!storage) throw new Error("no storage");
      if (list.length === 0) storage.removeItem(HISTORY_KEY_PREFIX + itemId);
      else storage.setItem(HISTORY_KEY_PREFIX + itemId, JSON.stringify(list));
      persisted = true;
    } catch {
      persisted = false;
    }
    emit();
  };
  const read = (itemId: string) => {
    let list = cache.get(itemId);
    if (!list) {
      list = load(itemId);
      cache.set(itemId, list);
    }
    return list;
  };
  return {
    read,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    add(itemId, entry) {
      const at = entry.at ?? now();
      counter += 1;
      save(itemId, appendHistory(read(itemId), { ...entry, at, id: `${at}-${counter}` }));
    },
    clear: (itemId) => save(itemId, []),
    persisted: () => persisted,
    reload() {
      cache.clear();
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

let shared: HistoryStore | undefined;
export function sharedHistoryStore(): HistoryStore {
  if (!shared) {
    shared = createHistoryStore(browserStorage());
    if (typeof addEventListener === "function") {
      addEventListener("storage", (event) => {
        if (event.key === null || event.key?.startsWith(HISTORY_KEY_PREFIX)) shared!.reload();
      });
    }
  }
  return shared;
}

/** 某件道具的历史；三种模拟共用同一份列表。 */
export function useItemHistory(itemId: string, store: HistoryStore = sharedHistoryStore()) {
  const entries = useSyncExternalStore(
    store.subscribe,
    () => store.read(itemId),
    () => store.read(itemId),
  );
  return { entries, store };
}
