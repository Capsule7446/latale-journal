import test from "node:test";
import assert from "node:assert/strict";
import {
  BOX_RESULT_LIMIT,
  HOLD_LABEL,
  QUEST_GROUPS,
  QUEST_LIMIT,
  groupQuestLinks,
  registrationText,
} from "../src/tabs/quest/links.ts";
import type { QuestLink } from "../src/tabs/quest/links.ts";
import {
  FORMATION_SIZES,
  dedupeFormations,
  groupPotentialTiers,
  growthTypeText,
  levelCapLines,
  levelSpan,
  materialCountText,
} from "../src/tabs/pet/logic.ts";
import type { FormationEntry, PotentialTier } from "../src/tabs/pet/logic.ts";
import {
  REQUIRED_COLLECTIONS,
  TABS_BY_NATIVE_TYPE,
  TAB_EVIDENCE,
  tabStatus,
} from "../src/detail-tabs.ts";

const link = (
  slot: number,
  role: QuestLink["role"],
  questId = slot,
  count: number | null = 1,
): QuestLink => ({ slot, questId, role, count, rewardTierId: null, rank: null });

test("关联任务：四组按固定顺序，组内按槽位，空组不画，持有要求单列不并入", () => {
  const { groups, holds } = groupQuestLinks([
    link(5, "reward"),
    link(1, "holdRequirement"),
    link(4, "consume"),
    link(2, "reward"),
    link(3, "acquireOnAccept"),
  ]);
  assert.deepEqual(
    groups.map((group) => [group.label, group.rows.map((row) => row.slot)]),
    [
      ["接任务时得到", [3]],
      ["交任务时扣除", [4]],
      ["完成奖励", [2, 5]],
    ],
  );
  assert.deepEqual(holds.map((row) => row.slot), [1]);
  assert.deepEqual(
    QUEST_GROUPS.map((group) => group.label),
    ["接任务时得到", "任务目标", "交任务时扣除", "完成奖励"],
  );
  assert.equal(HOLD_LABEL, "持有要求");
  assert.equal(QUEST_LIMIT, 10);
});

test("关联任务：同一任务在两个槽位保持两行，不合并；只有持有要求时四组为空", () => {
  const { groups } = groupQuestLinks([link(1, "reward", 7), link(2, "reward", 7)]);
  assert.equal(groups[0].rows.length, 2);
  const onlyHold = groupQuestLinks([link(1, "holdRequirement")]);
  assert.deepEqual(onlyHold.groups, []);
  assert.equal(onlyHold.holds.length, 1);
});

test("收录率是配置率：0–100 内写 %，超出只报原值；开包超过 6 种折叠", () => {
  assert.equal(registrationText(35), "35%");
  assert.equal(registrationText(0), "0%");
  assert.equal(registrationText(3500), "原值 3500～3500");
  assert.equal(BOX_RESULT_LIMIT, 6);
});

const tier = (
  slot: number,
  mode: PotentialTier["mode"],
  level: number,
): PotentialTier => ({ slot, mode, level, attributes: [] });

test("潜力：普通激活在前、爱丽丝之矢在后，每级一行按等级升序，没有的组不出现", () => {
  const groups = groupPotentialTiers([
    tier(1, "aliceArrow", 4),
    tier(2, "normal", 2),
    tier(3, "aliceArrow", 3),
    tier(4, "normal", 1),
  ]);
  assert.deepEqual(
    groups.map((group) => [group.label, group.tiers.map((row) => row.level)]),
    [
      ["普通激活", [1, 2]],
      ["爱丽丝之矢", [3, 4]],
    ],
  );
  assert.equal(levelSpan(groups[1].tiers), "3～4");
  assert.equal(levelSpan([tier(1, "normal", 5)]), "5");
  assert.deepEqual(groupPotentialTiers([tier(1, "normal", 1)]).map((g) => g.mode), ["normal"]);
  assert.deepEqual(groupPotentialTiers([]), []);
});

test("潜力材料数量 0：保留为「数量 0（原值）」，不写成免费也不隐藏", () => {
  assert.equal(materialCountText(0), "数量 0（原值）");
  assert.equal(materialCountText(6), "× 6");
});

const formation = (
  slot: number,
  source: FormationEntry["source"],
  formationId: number,
): FormationEntry => ({ slot, source, formationId });

test("阵容：同一来源表同一编号的方案只列一次，按首次出现的槽位排；不同来源表不互相吞掉", () => {
  const schemes = dedupeFormations([
    formation(3, "petFixedFormations", 89),
    formation(1, "petFixedFormations", 88),
    formation(2, "petFixedFormations", 88),
    formation(4, "petCategoryFormations", 88),
  ]);
  assert.deepEqual(
    schemes.map((entry) => `${entry.source}:${entry.formationId}`),
    ["petFixedFormations:88", "petFixedFormations:89", "petCategoryFormations:88"],
  );
  assert.deepEqual(FORMATION_SIZES, [3, 5, 10]);
});

test("战宠等级上限：说明所写与资料表不同时两者都显示，相同或没写时一行", () => {
  const profile = (levelCap: number, statedLevelCap: number | null) => ({
    id: 1,
    quality: 3,
    levelCap,
    statedLevelCap,
    growthType: 2,
    growthTypeLabel: null,
    statedGrowthType: null,
    statedGrowthTypeLabel: null,
  });
  assert.deepEqual(levelCapLines(profile(60, 50)), [
    ["等级上限（资料表）", 60],
    ["等级上限（说明所写）", 50],
  ]);
  assert.deepEqual(levelCapLines(profile(60, 60)), [["等级上限", 60]]);
  assert.deepEqual(levelCapLines(profile(60, null)), [["等级上限", 60]]);
});

test("成长类型：有导出名称写名称，没有写原值，不自造名称", () => {
  const base = { id: 1, quality: 1, levelCap: 1, statedLevelCap: null, growthType: 2, statedGrowthType: null, statedGrowthTypeLabel: null };
  assert.equal(growthTypeText({ ...base, growthTypeLabel: null }), "类型 2（原值）");
  assert.equal(growthTypeText({ ...base, growthTypeLabel: "<名称>" }), "<名称>");
});

test("任务栏与宠物栏标签的证据集合与本标签读取的集合一致", () => {
  assert.equal(TAB_EVIDENCE.quests?.name, "itemQuestLinks");
  assert.equal(TAB_EVIDENCE.openbox?.name, "openBoxContents");
  assert.equal(TAB_EVIDENCE.exchange?.name, "itemExchangeResults");
  assert.equal(TAB_EVIDENCE.codex?.name, "monsterCards");
  assert.equal(TAB_EVIDENCE.potential?.name, "petPotentials");
  assert.equal(TAB_EVIDENCE.petcodex?.name, "petCodexLinks");
  assert.equal(TAB_EVIDENCE.formations?.name, "petFormationLinks");
  assert.equal(TAB_EVIDENCE.rebirth?.name, "spiritRebirthSources");
});

test("标签表：灵宠只有展示、转生、获取方式；任务栏获取方式与用途沿用共用标签", () => {
  assert.deepEqual(TABS_BY_NATIVE_TYPE["8/1"], ["display", "rebirth", "sources"]);
  assert.deepEqual(TABS_BY_NATIVE_TYPE["5/1"], [
    "display",
    "potential",
    "petcodex",
    "sources",
    "formations",
  ]);
  assert.deepEqual(TABS_BY_NATIVE_TYPE["4/6"], ["display", "exchange", "sources"]);
  assert.ok(TABS_BY_NATIVE_TYPE["4/4"].includes("codex"));
});

test("关联任务要求 itemQuestLinks 已导出：集合整体为空时标签未接入，不是无记录", () => {
  assert.deepEqual(TAB_EVIDENCE.quests?.requires, ["itemQuestLinks"]);
  assert.ok(REQUIRED_COLLECTIONS.includes("itemQuestLinks"));
  const read = () => ({ status: "absent" as const });
  const status = (exported: boolean | undefined) =>
    tabStatus("quests", read, { bag: "quests" }, () => exported);
  assert.equal(status(false).status, "unconnected");
  assert.equal(status(true).status, "absent");
  // 尚未读到清单：不先下结论
  assert.equal(status(undefined).status, "absent");
});
