import test from "node:test";
import assert from "node:assert/strict";
import {
  REQUIRED_COLLECTIONS,
  TAB_EVIDENCE,
  resolveTabs,
  tabStatus,
  tabsForNativeType,
} from "../src/detail-tabs.ts";
import type { RuleSnapshot } from "../src/detail-tabs.ts";
import { groupUses, isUseListed } from "../src/tabs/consume/use-groups.ts";
import type { UseEntry } from "../src/tabs/consume/use-groups.ts";
import { grantTitleLabel, titleRate } from "../src/tabs/consume/title-book.ts";
import { activationRows, beautyStyleIds } from "../src/tabs/consume/beauty.ts";
import {
  enchantKindLines,
  enchantOperationIds,
  mergeOperations,
  operationLabel,
  prerequisiteText,
  splitMaterials,
} from "../src/tabs/other/enchant-material.ts";
import type { Operation, SeriesRow } from "../src/tabs/other/enchant-material.ts";
import { fragmentStages, stagesLine } from "../src/tabs/other/dreamling.ts";

const use = (
  slot: number,
  kind: UseEntry["use"],
  role: UseEntry["role"] = "material",
  source: UseEntry["source"] = "craftingRecipes",
): UseEntry => ({ slot, use: kind, source, sourceId: slot, role, count: 1, evidence: "verified" });

test("消耗品栏用途：四组按固定顺序，主件角色与镶嵌材料不列", () => {
  const entries = [
    use(1, "indunFarmCost", "material", "dungeonFarms"),
    use(2, "upgradeMaterial", "material", "forgeRecipes"),
    use(3, "questSubmit", "material", "quests"),
    use(4, "craftingMaterial"),
    use(5, "exchangeConsume", "material", "npcExchangeGoods"),
    use(6, "upgradeMaterial", "main", "forgeRecipes"),
    use(7, "enchantMaterial", "material", "enchantOperations"),
  ];
  const groups = groupUses("consumables", entries);
  assert.deepEqual(
    groups.map((group) => [group.label, group.rows.map((row) => row.slot)]),
    [
      ["任务提交", [3]],
      ["兑换消耗", [5]],
      ["制作与升级材料", [2, 4]],
      ["超能探索消耗", [1]],
    ],
  );
  assert.equal(groups.find((group) => group.key === "indun")?.unproven, true);
});

test("其他栏用途：制造材料／兑换材料；任务提交与镶嵌不在这里", () => {
  const groups = groupUses("other", [
    use(1, "exchangeConsume", "material", "npcExchangeGoods"),
    use(2, "craftingMaterial"),
    use(3, "questSubmit", "material", "quests"),
    use(4, "enchantMaterial", "material", "enchantOperations"),
  ]);
  assert.deepEqual(
    groups.map((group) => [group.label, group.rows.map((row) => row.slot)]),
    [
      ["制造材料", [2]],
      ["兑换材料", [1]],
    ],
  );
});

test("用途标签的证据：只有被列出的用途才算有记录；其余背包保持原判断", () => {
  const has = TAB_EVIDENCE.uses!.has as (row: unknown, context: { bag: string | null }) => boolean;
  const onlyEnchant = { id: 1, entries: [use(1, "enchantMaterial", "material", "enchantOperations")] };
  assert.equal(has(onlyEnchant, { bag: "other" }), false);
  assert.equal(has({ id: 1, entries: [use(1, "craftingMaterial")] }, { bag: "other" }), true);
  assert.equal(isUseListed("quests", use(1, "questSubmit", "material", "quests")), false);
  assert.equal(isUseListed("quests", use(2, "craftingMaterial")), true);
  assert.equal(isUseListed("housing", use(3, "questSubmit", "material", "quests")), true);
});

test("称号书：配置成功率 100% 与说明里的 20% 并列，不互相改写", () => {
  const row = {
    id: 186217313,
    description: null,
    statedPercent: 20,
    grants: [
      { slot: 1, effectId: 5, titleId: 77, targetPresent: true, configuredPercent: 100, comparison: "conflict" as const },
    ],
  };
  assert.deepEqual(titleRate(row, row.grants[0]), { configured: "100%", stated: "20%", comparison: "conflict" });
  // 说明没写书面成功率：不写成 0
  assert.equal(titleRate({ ...row, statedPercent: null }, row.grants[0]).stated, null);
  assert.equal(titleRate({ ...row, statedPercent: null }, { ...row.grants[0], configuredPercent: 0.1 }).configured, "0.1%");
});

test("称号书：目标称号缺失只留编号", () => {
  const grant = { slot: 1, effectId: 5, titleId: 1012, targetPresent: false, configuredPercent: 0.1, comparison: "notComparable" as const };
  assert.equal(grantTitleLabel(grant, null), "称号 #1012（目标缺失）");
  assert.equal(grantTitleLabel({ ...grant, targetPresent: true }, "某称号"), "某称号");
  assert.equal(grantTitleLabel({ ...grant, targetPresent: true }, null), "称号 #1012");
});

test("美容券获取方式：暂时激活／永久激活两行，两张券都保留，未证关系标出", () => {
  const ref = (id: number) => ({ id, state: "resolved" as const });
  const style = {
    dItems: [{ slot: 1, item: ref(5), count: 1 }],
    pItems: [
      { slot: 1, item: ref(6), count: 1 },
      { slot: 2, item: ref(7), count: 2 },
    ],
    activationRelations: {
      temporary: { kind: "single" as const, conRaw: 1 },
      permanent: { kind: "unverified" as const, conRaw: null },
    },
  } as unknown as Parameters<typeof activationRows>[0];
  const rows = activationRows(style);
  assert.deepEqual(rows.map((row) => [row.label, row.vouchers.length, row.unproven]), [
    ["暂时激活", 1, false],
    ["永久激活", 2, true],
  ]);
  assert.deepEqual(
    beautyStyleIds([
      { slot: 1, how: "beautyShop", source: "beautyStyles", sourceId: 11585, count: null, evidence: "verified" },
      { slot: 2, how: "beautyShop", source: "beautyStyles", sourceId: 11585, count: null, evidence: "verified" },
      { slot: 3, how: "crafting", source: "craftingRecipes", sourceId: 9, count: null, evidence: "verified" },
    ]),
    [11585],
  );
});

const ref = (id: number) => ({ id, state: "resolved" as const });
const operation = (id: number, optionType: number, over: Partial<Operation> = {}): Operation => ({
  id,
  label: null,
  type: 1,
  action: "accumulate",
  prerequisite: { optionType, optionClass: 0, group: 0, level: 0, groupCheck: 0 },
  changeGroupCode: 0,
  materials: [
    { slot: 1, item: ref(100), count: 1 },
    { slot: 2, item: ref(200), count: 2 },
  ],
  ely: 2500,
  probabilityRange: { min: 95, max: 95 },
  failureCode: 0,
  failureText: null,
  resultOptionId: 5001,
  resultState: "resolved",
  probability: { basis: "unverified", modifierRaw: 0, shape: "fixed" },
  durabilityCost: { status: "unknown", value: null },
  ...over,
});
const choice = (id: number): SeriesRow => ({
  id,
  series: "puzzleBlockLv1To10",
  materialChoice: { state: "eitherOfSlots", slots: [1, 2] },
});

test("镶嵌材料：只差装备类型的规则合并一行，适用装备取规则表的类型码", () => {
  const rows = mergeOperations(
    [operation(1, 4), operation(2, 11), operation(3, 4, { ely: 3000, probabilityRange: { min: 90, max: 95 } })],
    new Map([[1, choice(1)], [2, choice(2)], [3, choice(3)]]),
  );
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].ids, [1, 2, 3]);
  assert.deepEqual(rows[0].optionTypes, [4, 11]);
  assert.deepEqual(rows[0].ely, { min: 2500, max: 3000 });
  assert.deepEqual(rows[0].probability, { min: 90, max: 95 });
  assert.equal(rows[0].label, "追加");
});

test("镶嵌材料：材料、结果或前置不同就分行；二选一按系列标记拆分", () => {
  const rows = mergeOperations(
    [
      operation(1, 4),
      operation(2, 4, { resultOptionId: 5002 }),
      operation(3, 4, { prerequisite: { optionType: 4, optionClass: 0, group: 100, level: 2, groupCheck: 0 } }),
      operation(4, 4, { materials: [{ slot: 1, item: ref(100), count: 5 }] }),
    ],
    new Map([[1, choice(1)]]),
  );
  assert.equal(rows.length, 4);
  assert.deepEqual(
    rows.map((row) => row.label),
    ["追加", "追加", "强化", "追加"],
  );
  const split = splitMaterials(rows[0].operation, rows[0].series);
  assert.deepEqual(split.choice.map((m) => m.slot), [1, 2]);
  assert.deepEqual(split.required, []);
  // 没有系列标记：不当二选一
  const plain = splitMaterials(operation(9, 4), undefined);
  assert.deepEqual(plain.choice, []);
  assert.equal(plain.required.length, 2);
});

test("镶嵌材料：操作用词只套用类型 1，其余写原类型", () => {
  assert.equal(operationLabel(operation(1, 4)), "追加");
  assert.equal(operationLabel(operation(1, 4, { prerequisite: { optionType: 4, optionClass: 3, group: 0, level: 2, groupCheck: 0 } })), "强化");
  assert.equal(operationLabel(operation(1, 4, { type: 4 })), "操作类型 4");
  assert.equal(prerequisiteText(operation(1, 4).prerequisite), "无前置");
  assert.equal(
    prerequisiteText({ optionType: 4, optionClass: 0, group: 100, level: 2, groupCheck: 0 }),
    "属性组 100、Lv.2",
  );
});

test("镶嵌材料：规则编号取自用途里的镶嵌材料行；种类说明取原文行", () => {
  assert.deepEqual(
    enchantOperationIds([
      use(1, "enchantMaterial", "material", "enchantOperations"),
      { ...use(1, "enchantMaterial", "material", "enchantOperations"), slot: 2 },
      use(3, "craftingMaterial"),
    ]),
    [1],
  );
  assert.deepEqual(
    enchantKindLines("体力拼图块\n可使用的种类：精灵石\n其他说明\r\n可附加种类：体力"),
    ["可使用的种类：精灵石", "可附加种类：体力"],
  );
  assert.deepEqual(enchantKindLines(null), []);
  assert.deepEqual(enchantKindLines("没有相关行"), []);
});

test("梦灵碎片：三阶段 10／50／200 片，数量缺项不补", () => {
  const stages = fragmentStages([10, 50, 200]);
  assert.deepEqual(stages, [
    { stage: 1, count: 10 },
    { stage: 2, count: 50 },
    { stage: 3, count: 200 },
  ]);
  assert.equal(stagesLine(stages), "10／50／200");
  assert.deepEqual(fragmentStages([]), []);
  assert.equal(fragmentStages([10, 50]).length, 2);
});

test("标签表：美容券只有展示和获取方式；种子是展示和关卡；其他栏标签齐全", () => {
  assert.deepEqual(tabsForNativeType("2/3").tabs, ["display", "sources"]);
  assert.deepEqual(tabsForNativeType("100/0").tabs, ["display", "stages"]);
  assert.deepEqual(tabsForNativeType("101/0").tabs, ["display", "stages"]);
  assert.deepEqual(tabsForNativeType("2/1").tabs, ["display", "effects", "sources", "uses", "breakdown"]);
  assert.deepEqual(tabsForNativeType("3/1").tabs, ["display", "enchant-material", "sources", "uses", "breakdown"]);
  assert.deepEqual(tabsForNativeType("3/2").tabs, ["display", "dreamling", "sources"]);
});

const ready = (value: unknown): RuleSnapshot => ({ status: "ready", value });

test("尚未导出的集合：整个标签写「未接入」，已导出但本件没有行才是无记录", () => {
  assert.deepEqual(
    [...REQUIRED_COLLECTIONS],
    ["dreamlingFragments", "dreamlings", "enchantOperations", "itemQuestLinks", "seedStages"],
  );
  const seed = { id: 1, levels: [{ slot: 1, levelId: 12, gateIds: [3], limit: 20 }] };
  const read = (): RuleSnapshot => ready(seed);
  // 集合没有任何行：未接入，即使别处读到了行也不显示内容
  assert.equal(tabStatus("stages", read, { bag: null }, (name) => (name === "seedStages" ? false : undefined)).status, "unconnected");
  // 已导出：照本件记录
  assert.equal(tabStatus("stages", read, { bag: null }, () => true).status, "ready");
  assert.equal(tabStatus("stages", () => ({ status: "absent" }), { bag: null }, () => true).status, "absent");
  // 还不知道有没有导出（读取中／失败）：不抢先写未接入，按本件记录
  assert.equal(tabStatus("stages", read, { bag: null }, () => undefined).status, "ready");
  assert.equal(tabStatus("stages", read, { bag: null }).status, "ready");
  // 读取失败仍是失败，不装成未接入或无记录
  assert.deepEqual(
    tabStatus("stages", () => ({ status: "error", error: "x" }), { bag: null }, () => true),
    { status: "error", error: "x" },
  );
});

test("尚未导出的集合：梦灵与镶嵌材料同样未接入；不依赖导出的标签不受影响", () => {
  const notExported = (name: string) => (name === "dreamlingFragments" || name === "enchantOperations" ? false : true);
  const read = (): RuleSnapshot => ({ status: "absent" });
  const dream = resolveTabs("3/2", read, { bag: "other" }, notExported);
  assert.deepEqual(dream.map((tab) => [tab.key, tab.status]), [
    ["display", "ready"],
    ["dreamling", "unconnected"],
    ["sources", "absent"],
  ]);
  const material = resolveTabs("3/1", read, { bag: "other" }, notExported);
  assert.equal(material.find((tab) => tab.key === "enchant-material")?.status, "unconnected");
  assert.equal(material.find((tab) => tab.key === "uses")?.status, "absent");
});

test("R2 候选词条：链接行存在即有证据，不要求词条组集合先导出（缺组由标签报资料包不完整）", () => {
  assert.equal(TAB_EVIDENCE.candidates?.name, "itemAffixCandidates");
  assert.equal(TAB_EVIDENCE.candidates?.requires, undefined);
  const read = (): RuleSnapshot => ready({ id: 1, setId: 7 });
  assert.equal(tabStatus("candidates", read, { bag: null }, () => false).status, "ready");
  assert.equal(tabStatus("candidates", () => ({ status: "absent" }), { bag: null }, () => false).status, "absent");
});
