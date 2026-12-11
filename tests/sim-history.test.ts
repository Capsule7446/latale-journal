import test from "node:test";
import assert from "node:assert/strict";
import {
  HISTORY_KEY_PREFIX,
  HISTORY_LIMIT,
  appendHistory,
  createHistoryStore,
  sanitizeHistory,
} from "../src/simulation/history-store.ts";
import type { HistoryEntry } from "../src/simulation/history-store.ts";
import { bonusText, multiSummary, settingsSignature } from "../src/simulation/record.ts";
import { emptySettings, setPrice, toggleBonus } from "../src/simulation/settings.ts";

function memoryStorage(initial: Record<string, string> = {}, full = false) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) {
      if (full) throw new Error("quota");
      data.set(key, value);
    },
    removeItem: (key: string) => void data.delete(key),
  };
}
const entry = (n: number): Omit<HistoryEntry, "id" | "at"> => ({
  scene: "forge",
  mode: n % 2 ? "single" : "multi",
  rounds: n % 2 ? 1 : 1000,
  target: `+${n}`,
  bonus: "无加成",
  plan: "配方 #9001",
  summary: `第 ${n} 条`,
});

test("历史：新记录在最前，每件道具最多 50 条，超出丢最旧的", () => {
  const storage = memoryStorage();
  const store = createHistoryStore(storage, () => 1_000);
  for (let n = 1; n <= HISTORY_LIMIT + 5; n += 1) store.add("1224101", entry(n));
  const list = store.read("1224101");
  assert.equal(list.length, HISTORY_LIMIT);
  assert.equal(list[0]!.summary, `第 ${HISTORY_LIMIT + 5} 条`);
  assert.equal(list.at(-1)!.summary, "第 6 条");
  // ID 唯一，即使同一毫秒
  assert.equal(new Set(list.map((row) => row.id)).size, HISTORY_LIMIT);
});

test("历史：每件道具各自保存，清空只清这一件", () => {
  const store = createHistoryStore(memoryStorage());
  store.add("1", entry(1));
  store.add("2", entry(2));
  store.clear("1");
  assert.equal(store.read("1").length, 0);
  assert.equal(store.read("2").length, 1);
});

test("历史：写进本机存储，换一个 store（相当于刷新）仍读得到", () => {
  const storage = memoryStorage();
  createHistoryStore(storage).add("1224101", entry(3));
  assert.ok(storage.data.has(HISTORY_KEY_PREFIX + "1224101"));
  const reopened = createHistoryStore(storage);
  assert.equal(reopened.read("1224101")[0]!.target, "+3");
  assert.equal(reopened.read("999").length, 0);
  reopened.clear("1224101");
  assert.equal(storage.data.has(HISTORY_KEY_PREFIX + "1224101"), false, "清空后不留空键");
});

test("历史：存储满或不可用时仍保留本次页面内的记录，并标记未持久化", () => {
  const full = createHistoryStore(memoryStorage({}, true));
  full.add("1", entry(1));
  assert.equal(full.read("1").length, 1);
  assert.equal(full.persisted(), false);
  const none = createHistoryStore(null);
  none.add("1", entry(1));
  assert.equal(none.read("1").length, 1);
  assert.equal(none.persisted(), false);
});

test("历史：损坏的本机数据只丢坏项，不抛错", () => {
  const good = { ...entry(1), id: "a", at: 5 };
  assert.deepEqual(sanitizeHistory([good, { ...good, scene: "other" }, null, "x", { ...good, rounds: 0 }]), [good]);
  assert.deepEqual(sanitizeHistory({ not: "a list" }), []);
  const store = createHistoryStore(memoryStorage({ [HISTORY_KEY_PREFIX + "1"]: "{broken" }));
  assert.deepEqual(store.read("1"), []);
});

test("历史：订阅者在新增与清空时收到通知", () => {
  const store = createHistoryStore(memoryStorage());
  let calls = 0;
  const off = store.subscribe(() => (calls += 1));
  store.add("1", entry(1));
  store.clear("1");
  off();
  store.add("1", entry(2));
  assert.equal(calls, 2);
});

test("appendHistory 是纯函数：不改原数组", () => {
  const base = [{ ...entry(1), id: "a", at: 1 }];
  const next = appendHistory(base, { ...entry(2), id: "b", at: 2 }, 1);
  assert.equal(base.length, 1);
  assert.deepEqual(next.map((row) => row.id), ["b"]);
});

test("记录用的文字：加成、设置签名（改单价或加成就变）", () => {
  assert.equal(bonusText(0), "无加成");
  assert.equal(bonusText(5.000000000000001), "成功率加成 +5%");
  const base = emptySettings();
  const priced = setPrice(base, "180190113", 100);
  assert.notEqual(settingsSignature(base), settingsSignature(priced));
  assert.notEqual(settingsSignature(base), settingsSignature(toggleBonus(base, "item:1", true)));
  // 键的顺序不影响签名
  assert.equal(
    settingsSignature(setPrice(setPrice(base, "b", 1), "a", 2)),
    settingsSignature(setPrice(setPrice(base, "a", 2), "b", 1)),
  );
});

test("多次摘要：折算总值齐全按总值，否则按 Ely 并注明未含未定价材料", () => {
  const summary = (min: number, median: number, p90: number, max: number) => ({ min, median, p90, max, mean: median });
  const base = {
    rounds: 100,
    status: { completed: 100, destroyed: 0, limit: 0 },
    hitLimit: false,
    attempts: summary(1, 3, 9, 20),
    successes: summary(1, 1, 1, 1),
    downgrades: summary(0, 0, 0, 0),
    stageAttempts: [],
    ely: summary(10, 30, 90, 200),
    materials: {},
    unpriced: [],
    costBuckets: [],
    attemptBuckets: [],
  };
  const priced = multiSummary({ ...base, value: summary(100, 300, 900, 2000), valueComplete: true, costBasis: "value" });
  assert.match(priced, /折算总值 最少 100 · 中位数 300 · 90% 分位 900 · 最多 2,000/);
  const unpriced = multiSummary({ ...base, value: summary(1, 1, 1, 1), valueComplete: false, costBasis: "ely" });
  assert.match(unpriced, /Ely（未含未定价材料） 最少 10/);
  assert.match(multiSummary({ ...base, value: null, valueComplete: false, costBasis: "ely" }, false), /没有可比的花费/);
});
