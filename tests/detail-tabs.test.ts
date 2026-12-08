import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EVIDENCE_COLLECTIONS,
  FALLBACK_TABS,
  TABS_BY_NATIVE_TYPE,
  TAB_EVIDENCE,
  TAB_LABELS,
  activeTab,
  resolveTabs,
  tabsForNativeType,
  visibleTabs,
} from "../src/detail-tabs.ts";
import type { RuleReader, RuleSnapshot, TabKey } from "../src/detail-tabs.ts";
import { readFixture } from "./fixture-package.ts";

const labels = (nativeType: string | null) =>
  tabsForNativeType(nativeType).tabs.map((key) => TAB_LABELS[key]);
const every = (status: RuleSnapshot["status"]): RuleReader => (): RuleSnapshot =>
  status === "error"
    ? { status, error: "读取失败" }
    : status === "ready"
      ? { status, value: {} }
      : ({ status } as RuleSnapshot);

test("战斗物品最多 11 个标签，顺序与 PANELS 第三节一致", () => {
  assert.deepEqual(labels("1/1"), [
    "展示",
    "套装",
    "普通候选词条",
    "镶嵌",
    "使用效果",
    "觉醒词条",
    "获取方式",
    "强化",
    "升阶",
    "分解",
    "材料",
  ]);
  const longest = Math.max(
    ...Object.values(TABS_BY_NATIVE_TYPE).map((tabs) => tabs.length),
  );
  assert.equal(longest, 11);
});

test("时装、特效物品没有觉醒词条，其余顺序同战斗物品", () => {
  for (const type of ["1/2", "1/3"]) {
    const tabs = tabsForNativeType(type).tabs;
    assert.ok(!tabs.includes("awakening"));
    assert.deepEqual(
      tabs,
      tabsForNativeType("1/1").tabs.filter((key) => key !== "awakening"),
    );
  }
});

test("宝石最后是装备位置；觉醒石、圣石、傀儡时装包按 PANELS", () => {
  const gem = tabsForNativeType("1/4").tabs;
  assert.equal(gem.at(-1), "position");
  assert.equal(gem.filter((key) => key === "position").length, 1);
  assert.deepEqual(labels("1/5"), [
    "展示",
    "普通候选词条",
    "镶嵌",
    "获取方式",
    "强化",
    "分解",
  ]);
  assert.deepEqual(labels("1/6"), ["展示", "普通候选词条", "获取方式"]);
  assert.deepEqual(labels("1/22"), ["展示", "包含部件", "获取方式"]);
});

test("灵宠只有 展示、转生、获取方式；宠物装备有潜力、图鉴、阵容", () => {
  assert.deepEqual(labels("8/1"), ["展示", "转生", "获取方式"]);
  assert.deepEqual(labels("5/1"), [
    "展示",
    "潜力",
    "宠物图鉴",
    "获取方式",
    "配合的阵容",
  ]);
});

test("消耗品栏、其他栏、任务栏、房屋装饰栏的标签表", () => {
  assert.deepEqual(labels("2/1"), ["展示", "使用效果", "获取方式", "用途", "分解"]);
  // 2/3 shares the merged type 消耗 with 2/1 but is its own table.
  assert.deepEqual(labels("2/3"), ["展示", "获取方式"]);
  for (const type of ["2/0", "2/2", "2/8", "2/9", "2/10"])
    assert.deepEqual(labels(type), ["展示", "使用效果", "获取方式", "用途"]);
  for (const type of ["2/5", "2/6", "2/7"])
    assert.deepEqual(labels(type), ["展示", "使用效果", "获取方式"]);
  for (const type of ["100/0", "101/0"])
    assert.deepEqual(labels(type), ["展示", "关卡"]);
  assert.deepEqual(labels("3/1"), [
    "展示",
    "镶嵌（作材料时）",
    "获取方式",
    "用途",
    "分解",
  ]);
  assert.deepEqual(labels("3/0"), ["展示", "获取方式", "用途", "分解"]);
  assert.deepEqual(labels("3/2"), ["展示", "梦灵", "获取方式"]);
  assert.deepEqual(labels("4/1"), ["展示", "关联任务", "获取方式", "用途", "分解"]);
  for (const type of ["4/0", "4/2", "4/3"])
    assert.deepEqual(labels(type), [
      "展示",
      "开包内容",
      "关联任务",
      "获取方式",
      "用途",
      "分解",
    ]);
  assert.deepEqual(labels("4/6"), ["展示", "兑换成", "获取方式"]);
  assert.deepEqual(labels("4/4"), ["展示", "使用效果", "图鉴", "获取方式"]);
  for (const type of ["6/0", "6/1"])
    assert.deepEqual(labels(type), ["展示", "获取方式", "用途"]);
});

test("PANELS 第二节列出的每个道具类型都有标签表，未知类型只有展示", () => {
  const listed = [
    ...["1/1", "1/2", "1/3", "1/4", "1/5", "1/6", "1/22"],
    ...["2/0", "2/1", "2/2", "2/3", "2/5", "2/6", "2/7", "2/8", "2/9", "2/10"],
    ...["100/0", "101/0", "3/0", "3/1", "3/2"],
    ...["4/0", "4/1", "4/2", "4/3", "4/4", "4/6"],
    ...["5/1", "8/1", "6/0", "6/1"],
  ];
  for (const type of listed) assert.ok(tabsForNativeType(type).known, type);
  assert.deepEqual(Object.keys(TABS_BY_NATIVE_TYPE).sort(), listed.sort());
  for (const type of ["1/99", "7/1", "", null]) {
    const result = tabsForNativeType(type);
    assert.equal(result.known, false);
    assert.deepEqual(result.tabs, FALLBACK_TABS);
  }
});

test("每张表以展示开头、不重复，标签与资料依据齐全", () => {
  for (const [type, tabs] of Object.entries(TABS_BY_NATIVE_TYPE)) {
    assert.equal(tabs[0], "display", type);
    assert.equal(new Set(tabs).size, tabs.length, type);
    for (const key of tabs) {
      assert.ok(TAB_LABELS[key], key);
      if (key !== "display") assert.ok(key in TAB_EVIDENCE, key);
    }
  }
});

test("资料依据只引用契约里存在的集合", () => {
  const schema = JSON.parse(
    readFileSync(
      new URL("../contracts/reading-rules-v1/schema.json", import.meta.url),
      "utf8",
    ),
  );
  const names: string[] =
    schema.$defs.manifest.properties.collections.items.properties.name.enum;
  for (const name of EVIDENCE_COLLECTIONS) assert.ok(names.includes(name), name);
  assert.deepEqual([...EVIDENCE_COLLECTIONS], [...EVIDENCE_COLLECTIONS].sort());
});

test("展示永远在；没有资料依据的标签写未接入，不写无记录", () => {
  const unconnected = resolveTabs("1/1", every("unconnected"), { bag: "equipment" });
  assert.equal(unconnected[0].status, "ready");
  assert.deepEqual(
    unconnected.slice(1).map((tab) => tab.status),
    Array(10).fill("unconnected"),
  );
  // 镶嵌（作材料时）needs the producer's enchantOperations: not exported yet → 未接入 (J#23).
  const material = resolveTabs("3/1", every("absent"), { bag: "other" }, (name) =>
    name === "enchantOperations" ? false : undefined,
  );
  assert.deepEqual(
    material.map((tab) => [tab.key, tab.status]),
    [
      ["display", "ready"],
      ["enchant-material", "unconnected"],
      ["sources", "absent"],
      ["uses", "absent"],
      ["breakdown", "absent"],
    ],
  );
});

test("有记录才出现：无记录隐藏、读取中不闪现、失败可见", () => {
  const absent = resolveTabs("1/1", every("absent"), { bag: "equipment" });
  assert.deepEqual(
    visibleTabs(absent).map((tab) => tab.key),
    ["display"],
  );
  const loading = resolveTabs("1/1", every("loading"), { bag: "equipment" });
  assert.deepEqual(
    visibleTabs(loading).map((tab) => tab.key),
    ["display"],
  );
  // The tab a shared link asked for stays while its record loads.
  assert.deepEqual(
    visibleTabs(loading, "sources").map((tab) => tab.key),
    ["display", "sources"],
  );
  const failed = resolveTabs("8/1", every("error"), { bag: "pets" });
  assert.deepEqual(
    visibleTabs(failed).map((tab) => [tab.key, tab.status, tab.error]),
    [
      ["display", "ready", undefined],
      ["rebirth", "error", "读取失败"],
      ["sources", "error", "读取失败"],
    ],
  );
});

test("默认打开展示；请求的标签不存在或确认无记录时回到展示", () => {
  const rows: Record<string, unknown> = {
    itemSources: { entries: [{ how: "crafting" }] },
    itemEnchantSettings: { enchantableCount: 1, baseSealCount: 0 },
  };
  const read: RuleReader = (name) =>
    name in rows
      ? { status: "ready", value: rows[name] }
      : { status: "absent" };
  const resolved = resolveTabs("1/1", read, { bag: "equipment" });
  assert.deepEqual(
    visibleTabs(resolved).map((tab) => tab.key),
    ["display", "enchant", "sources"],
  );
  assert.equal(activeTab(resolved, null), "display");
  assert.equal(activeTab(resolved, "sources"), "sources");
  assert.equal(activeTab(resolved, "enchant"), "enchant");
  assert.equal(activeTab(resolved, "awakening"), "display"); // known, but no record
  assert.equal(activeTab(resolved, "rebirth"), "display"); // not a tab of this type
  assert.equal(activeTab(resolved, "nonsense"), "display");
  const loading = resolveTabs("1/1", every("loading"), { bag: "equipment" });
  assert.equal(activeTab(loading, "set"), "set");
});

test("存在的行不等于有内容：空记录不出标签", () => {
  const only =
    (name: string, value: unknown): RuleReader =>
    (asked) =>
      asked === name ? { status: "ready", value } : { status: "absent" };
  const keys = (type: string, reader: RuleReader, bag = "equipment") =>
    visibleTabs(resolveTabs(type, reader, { bag })).map((tab) => tab.key);

  assert.deepEqual(
    keys("1/1", only("itemEconomyDetails", { setId: null, breakGroupId: null })),
    ["display"],
  );
  assert.deepEqual(
    keys("1/1", only("itemEconomyDetails", { setId: 7, breakGroupId: 3 })),
    ["display", "set", "breakdown"],
  );
  // 强化 and 升阶 split the same growth row by route kind.
  const growth = (kinds: string[]) =>
    only("itemGrowthLinks", {
      routes: kinds.map((kind, slot) => ({ slot, kind })),
      refiningRecipeIds: [],
      specialUpgrades: [],
    });
  assert.deepEqual(keys("1/1", growth(["strengthen"])), ["display", "strengthen"]);
  assert.deepEqual(keys("1/1", growth(["advance"])), ["display", "advance"]);
  assert.deepEqual(keys("1/1", growth([])), ["display"]);
  // 任务栏的用途不含任务提交。
  const submit = only("itemUses", {
    entries: [{ use: "questSubmit", role: "material" }],
  });
  assert.deepEqual(keys("4/1", submit, "quests"), ["display"]);
  assert.deepEqual(keys("2/1", submit, "consumables"), ["display", "uses"]);
  // 材料：本件当主件的不算材料。
  const main = only("itemUses", {
    entries: [{ use: "upgradeMaterial", role: "main" }],
  });
  assert.deepEqual(keys("1/1", main), ["display"]);
  assert.deepEqual(
    keys(
      "1/1",
      only("itemUses", { entries: [{ use: "craftingMaterial", role: "material" }] }),
    ),
    ["display", "materials"],
  );
});

test("契约样本里的每种道具类型都能得到标签表（含不进搜索的类型）", () => {
  for (const name of ["items-v1", "items-v1-b"]) {
    const {
      document: { items },
    } = readFixture(name);
    for (const item of items) {
      const { nativeType } = item.placement;
      const { tabs, known } = tabsForNativeType(nativeType);
      assert.equal(tabs[0], "display", item.id);
      if (item.placement.status === "missing") {
        assert.equal(nativeType, null);
        assert.equal(known, false);
        assert.deepEqual(tabs, ["display"]);
      } else assert.ok(known, `${item.id} ${nativeType}`);
    }
  }
});

test("TabKey、标签文字与资料依据一一对应", () => {
  const keys = Object.keys(TAB_LABELS) as TabKey[];
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(
    keys.filter((key) => key !== "display").sort(),
    Object.keys(TAB_EVIDENCE).sort(),
  );
});
