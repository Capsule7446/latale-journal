import test from "node:test";
import assert from "node:assert/strict";
import {
  SETTINGS_STORAGE_KEY,
  bonusFormula,
  bonusKey,
  bonusOptions,
  chooseBonus,
  chosenOption,
  createSettingsStore,
  elyToRmb,
  emptySettings,
  hundredths,
  isPriced,
  listBonuses,
  mergeKey,
  parsePriceInput,
  priceTable,
  readSettings,
  sanitizeSettings,
  searchPriceCandidates,
  setDiplomacy,
  setFashionValue,
  setPrice,
  setRate,
  toggleBonus,
  totalBonus,
  type BonusRow,
} from "./settings.ts";
import { compileModel, createSeries, effectiveChance, runRounds } from "./engine.ts";
import { summarizeSeries } from "./stats.ts";
import { createRng } from "./rng.ts";

/** 内存里的 localStorage：两个“标签”各自 createSettingsStore，共用同一个对象就等于同一台浏览器。 */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    data,
  };
}

const row = (over: Partial<BonusRow> & Pick<BonusRow, "id" | "source">): BonusRow => ({
  appliesTo: "both",
  addedPercent: "5",
  evidence: "verified",
  statedText: null,
  exclusion: { state: "none", text: null },
  exclusiveGroup: { status: "unknown", value: null },
  appliesToEvidence: "verified",
  ...over,
});
// 与契约样例同形：称号 720 +5%（锻造镶嵌通用）、效果 13005701 +1%（只锻造）、道具 +2.5%（只镶嵌，原文互斥）、未证项。
const title720 = row({ id: 1, source: { kind: "title", sourceId: 720 } });
const effectForge = row({
  id: 2,
  source: { kind: "effect", sourceId: 13005701 },
  appliesTo: "forge",
  addedPercent: "1",
  exclusion: { state: "unknown", text: null },
});
const itemEnchant = row({
  id: 3,
  source: { kind: "item", item: { id: 170171328, state: "resolved" }, mergedEffectId: null },
  appliesTo: "enchant",
  addedPercent: "2.5",
  statedText: "<原文占位>",
  exclusion: { state: "stated", text: "<互斥原文占位>" },
});
const unverified = row({
  id: 4,
  source: { kind: "effect", sourceId: 13005702 },
  addedPercent: "2",
  evidence: "unverified",
});
const rows = [title720, effectForge, itemEnchant, unverified];

test("加成列表：未证来源不出现，按场景过滤，觉醒为空", () => {
  assert.deepEqual(listBonuses(rows, "forge").map(bonusKey), ["title:720", "effect:13005701"]);
  assert.deepEqual(listBonuses(rows, "enchant").map(bonusKey), ["title:720", "item:170171328"]);
  assert.deepEqual(listBonuses(rows, "awakening"), []);
  assert.ok(!listBonuses(rows, "forge").some((r) => r.evidence !== "verified"));
});

test("加成：十进制按百分之一整数累加，无浮点误差", () => {
  assert.equal(hundredths("2.5"), 250);
  assert.equal(hundredths("0.07"), 7);
  assert.equal(hundredths("5"), 500);
  assert.equal(hundredths("1.234"), null);
  assert.equal(hundredths("-1"), null);
  const many = Array.from({ length: 3 }, (_, i) =>
    row({ id: 10 + i, source: { kind: "effect", sourceId: 900 + i }, addedPercent: "0.1" }),
  );
  const total = totalBonus(many, "forge", many.map(bonusKey));
  assert.equal(total.percentagePoints, 0.3);
  assert.equal(total.fraction, 0.003);
});

test("加成合计：只算当前场景里存在的勾选项，其余记入 ignored", () => {
  const total = totalBonus(rows, "forge", ["title:720", "effect:13005701", "item:170171328", "effect:13005702", "gone:1"]);
  assert.equal(total.percentagePoints, 6);
  assert.deepEqual(total.applied, ["title:720", "effect:13005701"]);
  assert.deepEqual(total.ignored, ["item:170171328", "effect:13005702", "gone:1"]);
  assert.equal(totalBonus(rows, "forge", []).fraction, 0);
});

test("加成合计算式：按勾选顺序列出参与的来源；没选或都不适用时没有项", () => {
  const forge = bonusFormula(rows, "forge", ["effect:13005701", "title:720", "item:170171328"]);
  assert.deepEqual(forge.terms.map((term) => [term.key, term.points]), [
    ["effect:13005701", 1],
    ["title:720", 5],
  ]);
  assert.equal(forge.percentagePoints, 6);
  const enchant = bonusFormula(rows, "enchant", ["title:720", "item:170171328"]);
  assert.deepEqual(enchant.terms.map((term) => term.points), [5, 2.5]);
  assert.equal(enchant.percentagePoints, 7.5);
  assert.deepEqual(bonusFormula(rows, "forge", []), { terms: [], percentagePoints: 0 });
  // 只选了镶嵌专用的来源：强化没有项，镶嵌有——设置页据此分成两行。
  assert.equal(bonusFormula(rows, "forge", ["item:170171328"]).terms.length, 0);
  assert.equal(bonusFormula(rows, "enchant", ["item:170171328"]).terms.length, 1);
});

test("互斥：同时勾选且原文写有互斥才提示，不自行裁决", () => {
  const both = totalBonus(rows, "enchant", ["title:720", "item:170171328"]);
  assert.equal(both.percentagePoints, 7.5);
  assert.deepEqual(both.exclusionNotes, [{ key: "item:170171328", text: "<互斥原文占位>" }]);
  const alone = totalBonus(rows, "enchant", ["item:170171328"]);
  assert.deepEqual(alone.exclusionNotes, []);
});

test("加成超过 100% 由引擎按 100% 算", () => {
  const big = row({ id: 20, source: { kind: "title", sourceId: 1 }, addedPercent: "60" });
  const big2 = row({ id: 21, source: { kind: "title", sourceId: 2 }, addedPercent: "60" });
  const total = totalBonus([big, big2], "forge", [bonusKey(big), bonusKey(big2)]);
  assert.equal(total.fraction, 1.2);
  assert.equal(effectiveChance(0.5, total.fraction), 1);
});

// 三种 +2% 妙药：同一个互斥组、同一个合并效果 13005701、同样 2%；神药是另一个效果，不合并。
const tonic = (id: number, item: number, over: Partial<BonusRow> = {}) =>
  row({
    id,
    source: { kind: "item", item: { id: item, state: "resolved" }, mergedEffectId: 13005701 },
    appliesTo: "enchant",
    addedPercent: "2",
    exclusiveGroup: { status: "ok", value: "enchantTonic" },
    ...over,
  });
const tonicA = tonic(31, 170171201);
const tonicB = tonic(32, 170171204);
const tonicC = tonic(33, 170171251);
const tonicBig = tonic(34, 170171207, {
  source: { kind: "item", item: { id: 170171207, state: "resolved" }, mergedEffectId: 13005703 },
  addedPercent: "3",
});
const elixir = tonic(35, 170171328, {
  source: { kind: "item", item: { id: 170171328, state: "resolved" }, mergedEffectId: 13005701 },
  addedPercent: "2",
  exclusiveGroup: { status: "ok", value: "enchantElixir" },
});

test("合并：同互斥组里合并效果和加成都相同的来源合成一项，按资料规则而不是名称", () => {
  const options = bonusOptions([tonicA, tonicB, tonicC, tonicBig]);
  assert.deepEqual(
    options.map((o) => [o.key, o.keys]),
    [
      ["item:170171201", ["item:170171201", "item:170171204", "item:170171251"]],
      ["item:170171207", ["item:170171207"]],
    ],
  );
  assert.deepEqual(options[0].rows.map((r) => r.id), [31, 32, 33]);
  // 加成不同、效果不同、没有互斥组、没有合并效果、不是道具来源：都不合并
  assert.equal(mergeKey(tonic(40, 1, { addedPercent: "3" })), "enchantTonic|13005701|300");
  assert.notEqual(mergeKey(tonicA), mergeKey(tonic(41, 1, { addedPercent: "3" })));
  assert.notEqual(mergeKey(tonicA), mergeKey(elixir)); // 同效果同加成，但不在同一互斥组
  assert.equal(mergeKey(tonic(42, 1, { exclusiveGroup: { status: "unknown", value: null } })), null);
  assert.equal(mergeKey(itemEnchant), null);
  assert.equal(mergeKey(title720), null);
  assert.equal(bonusOptions([tonic(43, 1, { exclusiveGroup: { status: "unknown", value: null } }), tonic(44, 2, { exclusiveGroup: { status: "unknown", value: null } })]).length, 2);
});

test("合并项：选中只存一个键、合计只算一次；组里别的键一并取消", () => {
  const group = [tonicA, tonicB, tonicC, tonicBig];
  const options = bonusOptions(group);
  const keys = options.flatMap((o) => o.keys);
  let s = chooseBonus(emptySettings(), keys, options[0].key);
  assert.deepEqual(s.bonuses, ["item:170171201"]);
  assert.equal(totalBonus(group, "enchant", s.bonuses).percentagePoints, 2);
  s = chooseBonus(s, keys, options[1].key); // 换成 +3% 的：合并项被取代
  assert.deepEqual(s.bonuses, ["item:170171207"]);
  assert.equal(totalBonus(group, "enchant", s.bonuses).percentagePoints, 3);
  s = chooseBonus(s, keys, null);
  assert.deepEqual(s.bonuses, []);
});

test("旧本机配置里选的单个药要映射到合并项：选中、可换、合计只算一次", () => {
  const group = [tonicA, tonicB, tonicC, tonicBig];
  const options = bonusOptions(group);
  const keys = options.flatMap((o) => o.keys);
  for (const old of ["item:170171201", "item:170171204", "item:170171251"]) {
    const stored = readSettings(memoryStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify({ ...emptySettings(), bonuses: [old] }) }));
    assert.equal(chosenOption(options, stored.bonuses)?.key, "item:170171201", old);
    assert.equal(totalBonus(group, "enchant", stored.bonuses).percentagePoints, 2, old);
    // 在设置里改选别的：旧键被清掉
    assert.deepEqual(chooseBonus(stored, keys, "item:170171207").bonuses, ["item:170171207"]);
    assert.deepEqual(chooseBonus(stored, keys, null).bonuses, []);
  }
  // 导入文件里同时带了几个成员：只算一次
  const several = ["item:170171201", "item:170171204", "item:170171251"];
  const total = totalBonus(group, "enchant", several);
  assert.equal(total.percentagePoints, 2);
  assert.deepEqual(total.applied, ["item:170171201"]);
  assert.equal(chosenOption(options, []), undefined);
  assert.equal(chosenOption(options, ["title:720"]), undefined);
});

test("勾选切换：重复勾选不重复，取消移除", () => {
  let s = toggleBonus(emptySettings(), "title:720", true);
  s = toggleBonus(s, "title:720", true);
  assert.deepEqual(s.bonuses, ["title:720"]);
  s = toggleBonus(s, "title:720", false);
  assert.deepEqual(s.bonuses, []);
});

test("单价输入：空白清除，0 是已填，负数和文字无效", () => {
  assert.deepEqual(parsePriceInput("  "), { kind: "clear" });
  assert.deepEqual(parsePriceInput("0"), { kind: "value", value: 0 });
  assert.deepEqual(parsePriceInput("1,500"), { kind: "value", value: 1500 });
  assert.deepEqual(parsePriceInput("2.5"), { kind: "value", value: 2.5 });
  for (const bad of ["-1", "abc", "1e3", "Infinity", "1.", ".5"]) {
    assert.deepEqual(parsePriceInput(bad), { kind: "invalid" }, bad);
  }
});

test("单价：未填不是 0；填 0 与未填不同；清除回到未定价", () => {
  let s = emptySettings();
  assert.equal(isPriced(s, "160100501"), false);
  s = setPrice(s, "160100501", 0);
  assert.equal(isPriced(s, "160100501"), true);
  assert.deepEqual(priceTable(s), { "160100501": 0 });
  s = setPrice(s, "160100501", null);
  assert.equal(isPriced(s, "160100501"), false);
  assert.deepEqual(priceTable(s), {});
});

test("人民币：比例是 1 元兑多少 Ely；未填或无效不折算", () => {
  assert.equal(elyToRmb(5000, 1000), 5);
  assert.equal(elyToRmb(5000, null), null);
  assert.equal(elyToRmb(5000, 0), null);
  assert.equal(elyToRmb(Number.NaN, 1000), null);
});

test("未定价材料不进总值：交给 summarizeSeries 后 valueComplete 为 false", () => {
  const model = compileModel({
    stages: [{ chance: 1, materials: { "1001": 2, "1002": 1 }, ely: 100, onFail: { kind: "stay" } }],
    limit: 10,
  });
  const series = createSeries(model, 4);
  runRounds(model, createRng(1), series, 4);
  const settings = setPrice(emptySettings(), "1001", 10);
  const partial = summarizeSeries(model, series, { prices: priceTable(settings) });
  assert.equal(partial.valueComplete, false);
  assert.deepEqual(partial.unpriced, ["1002"]);
  const full = summarizeSeries(model, series, { prices: priceTable(setPrice(settings, "1002", 5)) });
  assert.equal(full.valueComplete, true);
  assert.equal(full.value!.mean, 100 + 2 * 10 + 1 * 5);
});

test("本机存储：写入后另一份 store 能恢复（不含单价），清空后全部回到默认", () => {
  const storage = memoryStorage();
  const a = createSettingsStore(storage);
  a.update((s) =>
    setFashionValue(
      setDiplomacy(setPrice(toggleBonus(setRate(s, 1000), "title:720", true), "160100501", 300), "mary", 4),
      1200,
    ),
  );
  assert.ok(a.persisted());
  assert.deepEqual(a.getSnapshot().prices, { "160100501": 300 }, "本次页面里还在");
  assert.equal(storage.data.get(SETTINGS_STORAGE_KEY)!.includes("prices"), false, "单价不写本机");
  const restored = createSettingsStore(storage).getSnapshot();
  assert.deepEqual(restored, {
    version: 2,
    bonuses: ["title:720"],
    diplomacy: { balt: 1, mary: 4 },
    fashionValue: 1200,
    elyPerRmb: 1000,
    prices: {},
  });
  assert.equal(String(storage.data.get(SETTINGS_STORAGE_KEY)).includes("160100501"), false);
  a.reset();
  assert.equal(storage.data.has(SETTINGS_STORAGE_KEY), false);
  assert.deepEqual(createSettingsStore(storage).getSnapshot(), emptySettings());
  assert.deepEqual(a.getSnapshot(), emptySettings());
});

test("外交等级默认 Lv1、只收 1～5；时尚值只收非负整数；单选组互相取代", () => {
  assert.deepEqual(emptySettings().diplomacy, { balt: 1, mary: 1 });
  const bad = sanitizeSettings({ version: 2, diplomacy: { balt: 0, mary: 6 }, fashionValue: -1 });
  assert.deepEqual(bad.diplomacy, { balt: 1, mary: 1 });
  assert.equal(bad.fashionValue, null);
  assert.equal(sanitizeSettings({ version: 2, fashionValue: 1.5 }).fashionValue, null);
  assert.equal(sanitizeSettings({ version: 2, fashionValue: 0 }).fashionValue, 0);
  const group = ["item:1", "item:2"];
  let s = chooseBonus(toggleBonus(emptySettings(), "title:720", true), group, "item:1");
  assert.deepEqual(s.bonuses, ["title:720", "item:1"]);
  s = chooseBonus(s, group, "item:2");
  assert.deepEqual(s.bonuses, ["title:720", "item:2"]);
  s = chooseBonus(s, group, null);
  assert.deepEqual(s.bonuses, ["title:720"]);
});

test("旧的 1 版本机数据：保留加成和比例，丢掉单价", () => {
  const old = sanitizeSettings({ version: 1, bonuses: ["title:720"], prices: { "1": 5 }, elyPerRmb: 800 });
  assert.deepEqual(old, { ...emptySettings(), bonuses: ["title:720"], elyPerRmb: 800 });
});

test("旧版本存下的单价也不读；clearPrices 只清单价，加成和比例不动", () => {
  const old = memoryStorage({
    [SETTINGS_STORAGE_KEY]: JSON.stringify({ version: 1, bonuses: ["title:720"], prices: { "1": 5 }, elyPerRmb: 800 }),
  });
  const store = createSettingsStore(old);
  assert.deepEqual(store.getSnapshot().prices, {});
  store.update((s) => setPrice(s, "2", 9));
  store.clearPrices();
  assert.deepEqual(store.getSnapshot(), { ...emptySettings(), bonuses: ["title:720"], elyPerRmb: 800 });
});

test("共用：一个标签填的单价，同一份 store 的另一个订阅者立刻看到；另一浏览器标签靠 reload 同步加成", () => {
  const storage = memoryStorage();
  const forge = createSettingsStore(storage);
  let socketSeen = 0;
  const unsubscribe = forge.subscribe(() => (socketSeen += 1));
  forge.update((s) => setPrice(s, "1001", 50));
  assert.equal(socketSeen, 1);
  assert.equal(isPriced(forge.getSnapshot(), "1001"), true);
  // 另一个浏览器标签：独立 store，写入后需 reload 才看到；它的单价不进存储，本标签当场填的单价留着。
  const otherTab = createSettingsStore(storage);
  otherTab.update((s) => setPrice(toggleBonus(s, "title:720", true), "1002", 7));
  assert.equal(isPriced(forge.getSnapshot(), "1002"), false);
  forge.reload();
  assert.deepEqual(forge.getSnapshot().prices, { "1001": 50 }, "单价不跨标签，本页填的保留");
  unsubscribe();
  forge.update((s) => setPrice(s, "1003", 1));
  assert.equal(socketSeen, 2, "取消订阅后不再通知（reload 那次算一次）");
});

test("损坏或旧版本的本机数据不抛错，回到空设置；坏字段单独丢弃", () => {
  const read = (text: string) => readSettings(memoryStorage({ [SETTINGS_STORAGE_KEY]: text }));
  assert.deepEqual(read("{不是 JSON"), emptySettings());
  assert.deepEqual(read(JSON.stringify({ version: 3, bonuses: ["x"] })), emptySettings());
  assert.deepEqual(read("null"), emptySettings());
  const mixed = sanitizeSettings({
    version: 2,
    bonuses: ["title:720", 5, "title:720"],
    prices: { "1": 5 },
    elyPerRmb: 0,
  });
  assert.deepEqual(mixed, { ...emptySettings(), bonuses: ["title:720"] });
  const store = createSettingsStore(null);
  store.update((s) => ({ ...s, prices: { "1": 5, "2": -1, "3": "9" as unknown as number, "": 3 } }));
  assert.deepEqual(store.getSnapshot().prices, { "1": 5 }, "内存里的坏单价也丢弃");
});

test("存储不可用：照常在内存里工作，persisted 为 false", () => {
  const broken = {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("quota");
    },
    removeItem: () => {
      throw new Error("denied");
    },
  };
  const store = createSettingsStore(broken);
  assert.deepEqual(store.getSnapshot(), emptySettings());
  store.update((s) => setPrice(s, "1", 2));
  assert.equal(store.persisted(), false);
  assert.deepEqual(store.getSnapshot().prices, { "1": 2 });
  assert.equal(createSettingsStore(null).persisted(), true);
});

test("搜道具填单价：ID 完全一致优先，其次前缀、名称；空查询不列全库", () => {
  const items = [
    { id: "160100501", name: "元素陶瓷结晶" },
    { id: "1601005", name: "陶瓷" },
    { id: "1224101", name: "龙剑士之盔" },
    { id: "5", name: "Ｅｌｙ陶瓷粉" },
  ];
  assert.deepEqual(searchPriceCandidates(items, ""), []);
  assert.deepEqual(searchPriceCandidates(items, "  "), []);
  assert.deepEqual(searchPriceCandidates(items, "1601005").map((i) => i.id), ["1601005", "160100501"]);
  assert.deepEqual(searchPriceCandidates(items, "陶瓷").map((i) => i.id), ["1601005", "160100501", "5"]);
  assert.deepEqual(searchPriceCandidates(items, "ely").map((i) => i.id), ["5"], "全角与大小写归一");
  assert.equal(searchPriceCandidates(items, "陶瓷", 2).length, 2);
  assert.deepEqual(searchPriceCandidates(items, "不存在"), []);
});
