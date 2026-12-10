import test from "node:test";
import assert from "node:assert/strict";
import {
  fillRange,
  fillTemplate,
  formatCooldown,
  formatCount,
  formatDuration,
  formatEffectDuration,
  formatPercentRange,
  formatStat,
  limitRows,
  piecesForPartialSlot,
  templateName,
} from "../src/tabs/shared/format.ts";
import { SOURCE_GROUPS, SOURCE_LIMIT, groupSources } from "../src/tabs/shared/source-groups.ts";
import type { SourceEntry } from "../src/tabs/shared/source-groups.ts";
import { MATERIAL_GROUPS, materialEntries } from "../src/tabs/equip/material-groups.ts";
import type { UseEntry } from "../src/tabs/equip/material-groups.ts";
import {
  alternativeSlots,
  seriesOperations,
} from "../src/tabs/equip/enchant-rules.ts";
import type { Operation, SeriesRow } from "../src/tabs/equip/enchant-rules.ts";
import { walkChain } from "../src/tabs/equip/growth-chain.ts";
import { TAB_EVIDENCE } from "../src/detail-tabs.ts";

test("时间读法：原值÷10，自动进位到分钟、小时，瞬间生效写 —，冷却为 0 写 —", () => {
  assert.equal(formatDuration(1205), "2 分 0.5 秒");
  assert.equal(formatDuration(100), "10 秒");
  assert.equal(formatDuration(600), "1 分钟");
  assert.equal(formatDuration(1200), "2 分钟");
  assert.equal(formatDuration(25), "2.5 秒");
  assert.equal(formatDuration(12345), "20 分 34.5 秒");
  assert.equal(formatDuration(1800), "3 分钟");
  assert.equal(formatDuration(36000), "1 小时");
  assert.equal(formatDuration(54000), "1 小时 30 分");
  assert.equal(formatDuration(36600), "1 小时 1 分");
  assert.equal(formatDuration(36010), "1 小时 1 秒");
  assert.equal(formatCooldown(0), "—");
  assert.equal(formatCooldown(null), "—");
  assert.equal(formatCooldown(100), "10 秒");
  assert.equal(formatEffectDuration(1), "—");
  assert.equal(formatEffectDuration(50), "5 秒");
});

test("85% 值与 Ely 的千分位；成功率只有 0–100 内的区间才写 %", () => {
  assert.equal(formatCount(1745), "1,745");
  assert.equal(formatCount("100000"), "100,000");
  assert.equal(formatPercentRange(60, 60), "60%");
  assert.equal(formatPercentRange(10, 100), "10～100%");
  // 区间倒置或超出百分比范围：不报百分比，只报原值
  assert.equal(formatPercentRange(45, 40), "原值 45～40");
  assert.equal(formatPercentRange(9000, 9500), "原值 9000～9500");
});

test("模板：有占位符按顺序填，没有占位符不改写；‰ 照写", () => {
  assert.equal(fillRange("力量 +%d～%d", 3, 6), "力量 +3～6");
  assert.equal(fillRange("%d", 183, 1222), "183～1222");
  assert.equal(fillRange("{0}～{1}", 1, 2), "1～2");
  assert.equal(fillRange(null, 5, 5, "perMille"), "5‰");
  assert.equal(fillRange("范围", 1, 3, "percent"), "范围 1～3%");
  assert.equal(templateName("体力 +%d"), "体力");
  assert.equal(templateName("技能冷却时间减少 +%d‰"), "技能冷却时间减少");
  assert.equal(templateName("无占位"), "无占位");
  assert.equal(templateName(null), null);
  assert.equal(
    formatStat({ template: "技能冷却时间减少 +%d‰", unit: "perMille" }, 40),
    "技能冷却时间减少 +40‰",
  );
  assert.equal(formatStat(undefined, 40), null);
});

// 真实包（S-20261207）的属性模板写 `%+d`（printf 带正负号标志），不是 `+%d`；整链验收时
// 套装／镶嵌／觉醒页签曾把 `%+d` 原样输出再追加数值。
test("模板：真实包的 %+d 带正负号填入，%% 写成 %；范围与名称都认 %+d", () => {
  assert.equal(
    formatStat({ template: "最大生命值 %+d", unit: "points" }, 15392),
    "最大生命值 +15392",
  );
  assert.equal(
    formatStat({ template: "技能冷却时间减少 %+d‰", unit: "perMille" }, 40),
    "技能冷却时间减少 +40‰",
  );
  assert.equal(formatStat({ template: "所有属性 %+d％", unit: "percent" }, 40), "所有属性 +40％");
  assert.equal(fillRange("力量 %+d ~ %+d", 22, 45), "力量 +22 ~ +45");
  assert.equal(fillRange("力量 %+d", 22, 45), "力量 +22～45");
  assert.equal(fillRange("最大生命值 %+d%% ~ %+d%%", 1, 3), "最大生命值 +1% ~ +3%");
  assert.equal(fillTemplate("物理减伤 %+d", [-5]), "物理减伤 -5");
  assert.equal(templateName("体力 %+d"), "体力");
  assert.equal(templateName("最大生命值 %+d%%"), "最大生命值");
  assert.equal(templateName("技能冷却时间减少 %+d‰"), "技能冷却时间减少");
});

test("套装部分档：第 k 档＝k+1 件", () => {
  assert.deepEqual([1, 2, 3, 4].map(piecesForPartialSlot), [2, 3, 4, 5]);
});

const entry = (
  how: SourceEntry["how"],
  slot: number,
  source: SourceEntry["source"] = "forgeRecipes",
): SourceEntry => ({ slot, how, source, sourceId: slot, count: null, evidence: "verified" });

test("获取方式：按固定顺序分组，没有记录的类别不出现，每类先列 3 条", () => {
  const groups = groupSources([
    entry("openBox", 1, "openBoxContents"),
    entry("strengthen", 2),
    entry("openBox", 3, "openBoxContents"),
    entry("mallShop", 4, "clientShopBundles"),
  ]);
  assert.deepEqual(
    groups.map((group) => group.how),
    ["strengthen", "openBox", "mallShop"],
  );
  assert.deepEqual(
    groups.find((group) => group.how === "openBox")!.rows.map((row) => row.slot),
    [1, 3],
  );
  // 商城读法待证，标签带标记；顺序与 PANELS 一致
  assert.equal(groups.at(-1)!.unproven, true);
  assert.deepEqual(
    SOURCE_GROUPS.slice(0, 8).map((group) => group.label),
    ["由上一阶强化", "由升阶得到", "奈落燃练", "制作", "开包", "任务奖励", "NPC 商店", "商城"],
  );
  assert.equal(SOURCE_LIMIT, 3);
  const five = Array.from({ length: 5 }, (_, index) => index);
  assert.deepEqual(limitRows(five, SOURCE_LIMIT, false), { shown: [0, 1, 2], rest: 2 });
  assert.deepEqual(limitRows(five, SOURCE_LIMIT, true), { shown: five, rest: 0 });
  assert.deepEqual(limitRows([0, 1], SOURCE_LIMIT, false), { shown: [0, 1], rest: 0 });
});

test("材料：本件当主件的不算材料；三组按固定顺序", () => {
  const use = (
    use: UseEntry["use"],
    role: UseEntry["role"],
    slot: number,
  ): UseEntry => ({
    slot,
    use,
    role,
    source: "forgeRecipes",
    sourceId: slot,
    count: 1,
    evidence: "verified",
  });
  const groups = materialEntries([
    use("upgradeMaterial", "main", 1),
    use("craftingMaterial", "material", 2),
    use("upgradeMaterial", "material", 3),
    use("questSubmit", "material", 4),
  ]);
  assert.deepEqual(
    groups.map((group) => [group.use, group.rows.map((row) => row.slot)]),
    [
      ["upgradeMaterial", [3]],
      ["craftingMaterial", [2]],
    ],
  );
  assert.equal(MATERIAL_GROUPS.length, 3);
});

const operation = (id: number, optionType: number): Operation => ({
  id,
  label: null,
  type: 1,
  action: "accumulate",
  prerequisite: { optionType, optionClass: 0, group: 0, level: 0, groupCheck: 0 },
  changeGroupCode: 0,
  materials: [],
  ely: 0,
  probabilityRange: { min: 90, max: 95 },
  failureCode: 0,
  failureText: null,
  resultOptionId: null,
  resultState: "none",
  probability: { basis: "unverified", modifierRaw: 0, shape: "durabilityBand" },
  durabilityCost: { status: "unknown", value: null },
});

test("镶嵌规则只取已证系列且类型与本件一致的操作", () => {
  const series = new Map<number, SeriesRow>([
    [1, { id: 1, series: "puzzleBlockLv1To10", materialChoice: { state: "none" } }],
    [
      2,
      {
        id: 2,
        series: "puzzleBlockLv1To10",
        materialChoice: { state: "eitherOfSlots", slots: [1, 2] },
      },
    ],
  ]);
  const operations = [operation(1, 11), operation(2, 11), operation(3, 11), operation(4, 4)];
  // 3 不在已证系列：不能凭类型相同就并入；4 类型不同
  assert.deepEqual(
    seriesOperations(operations, series, 11).map((row) => row.id),
    [1, 2],
  );
  assert.deepEqual(alternativeSlots(series.get(2)!.materialChoice), [1, 2]);
  assert.deepEqual(alternativeSlots(series.get(1)!.materialChoice), []);
  assert.deepEqual(alternativeSlots(undefined), []);
});

test("强化路线：按主件→成品连边，4 阶；失败回前一阶不影响路线", async () => {
  const next = new Map<number, number[]>([
    [1224101, [1224102]],
    [1224102, [1224103]],
    [1224103, [1224104]],
    [1224104, [1224105]],
  ]);
  const chain = await walkChain<number>(
    1224101,
    async (id) => next.get(id) ?? [],
    (result) => result,
  );
  assert.equal(chain.stages.length, 4);
  assert.deepEqual(
    chain.stages.map((stage) => stage.fromId),
    [1224101, 1224102, 1224103, 1224104],
  );
  assert.equal(chain.end, "end");
});

test("强化路线：同成品的多方案继续，通往不同成品则在分叉处停", async () => {
  const sameResult = await walkChain<number>(
    1,
    async (id) => (id === 1 ? [2, 2, 2] : []),
    (result) => result,
  );
  assert.equal(sameResult.stages.length, 1);
  assert.equal(sameResult.stages[0].options.length, 3);
  assert.equal(sameResult.end, "end");

  const fork = await walkChain<number>(
    1,
    async (id) => (id === 1 ? [2, 3] : []),
    (result) => result,
  );
  assert.equal(fork.end, "fork");
  assert.deepEqual(fork.forkResults, [2, 3]);
});

test("强化路线：断链、环和上限都有明确的终止原因", async () => {
  const unresolved = await walkChain<number | null>(
    1,
    async (id) => (id === 1 ? [null] : []),
    (result) => result,
  );
  assert.equal(unresolved.end, "unresolved");
  const cycle = await walkChain<number>(
    1,
    async (id) => [id === 1 ? 2 : 1],
    (result) => result,
  );
  assert.equal(cycle.end, "cycle");
  assert.equal(cycle.stages.length, 2);
  const limit = await walkChain<number>(
    1,
    async (id) => [id + 1],
    (result) => result,
    3,
  );
  assert.equal(limit.end, "limit");
  assert.equal(limit.stages.length, 3);
  // 升阶只读下一步
  const single = await walkChain<number>(1, async (id) => [id + 1], (r) => r, 1);
  assert.equal(single.stages.length, 1);
});

test("装备栏标签的证据集合与本标签读取的集合一致", () => {
  assert.equal(TAB_EVIDENCE.set?.name, "itemEconomyDetails");
  assert.equal(TAB_EVIDENCE.candidates?.name, "itemAffixCandidates");
  assert.equal(TAB_EVIDENCE.enchant?.name, "itemEnchantSettings");
  assert.equal(TAB_EVIDENCE.effects?.name, "itemUseEffects");
  assert.equal(TAB_EVIDENCE.awakening?.name, "equipmentAwakenings");
  assert.equal(TAB_EVIDENCE.sources?.name, "itemSources");
  assert.equal(TAB_EVIDENCE.strengthen?.name, "itemGrowthLinks");
  assert.equal(TAB_EVIDENCE.advance?.name, "itemGrowthLinks");
  assert.equal(TAB_EVIDENCE.materials?.name, "itemUses");
  assert.equal(TAB_EVIDENCE.position?.name, "gemItemPositions");
  assert.equal(TAB_EVIDENCE.parts?.name, "puppetFashionPacks");
});
