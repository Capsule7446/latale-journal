import type {
  ItemRef,
  RuleRows,
} from "../../contracts/reading-rules-v1/types.d.ts";
import { buildRulesPackage, slice } from "../fixtures/reading-rules-v1/package";

/**
 * STRUCTURAL rows for the browser tests of the equipment tabs. The producer package that exists today
 * only has `forgeRecipes`/`consumableBuffSlots` rows (tests/fixtures/reading-rules-v1/rows.json), so the
 * collections the tabs read are built here for the test only, exactly as detail-tabs.spec.ts does for
 * `itemSources`: contract-shaped (the loader validates every shard), numbers taken from PANELS 十 and
 * I04/I05/I06/I09 acceptance samples, every text field null or a `<…>` placeholder. They are not game
 * data and never leave the test. Replace with real wiki-data#3–#8 rows when those are exported.
 */
export const BATTLE = 9776001; // 吴刚猛男斧头 (1/1) in the items fixture
export const GEM = 162300006; // 闪亮的 无视防御 红色宝石 6+ (1/4)

const ref = (id: number): ItemRef => ({ id, state: "resolved" });
const hidden: ItemRef = { id: null, state: "excluded" };

// Real item identities from the same fixtures: public names for link text.
const CHAIN = [40101901, 40101902, 40101903, 40101904, 40101905];
const MATERIAL_A = 180190113;
const MATERIAL_B = 180190130;

type Rows = { [K in keyof RuleRows]?: RuleRows[K][] };
const realForge = (slice.collections.forgeRecipes ?? [])[0]!;

const probability = (percent: number): RuleRows["forgeRecipes"]["probability"] => ({
  openCode: 1,
  minRaw: percent,
  maxRaw: percent,
  modifierRaw: 0,
  state: "open",
  configuredRangePercent: { min: percent, max: percent },
});
const recipe = (
  id: number,
  main: number,
  result: number,
  percent: number,
  failureResult: number | null,
): RuleRows["forgeRecipes"] => ({
  id,
  mainItem: ref(main),
  mainQualityCheck: 1,
  requirements: { characterLevel: { status: "none", value: null }, transcend: { status: "none", stage: null, value: null } },
  result: ref(result),
  materials: [
    { slot: 1, item: ref(main), count: 1, quality: 0 },
    { slot: 2, item: ref(MATERIAL_A), count: 10, quality: 0 },
  ],
  conditions: [],
  probability: probability(percent),
  failure: {
    hintCode: 6,
    hint: id === 9001 ? realForge.failure.hint : null,
    result: failureResult === null ? null : ref(failureResult),
    extra: null,
    losses: {
      mainItem: { status: "unknown", value: null },
      materials: { status: "unknown", value: null },
      crystals: { status: "unknown", value: null },
    },
  },
});
const link = (
  id: number,
  routes: RuleRows["itemGrowthLinks"]["routes"],
  specialUpgrades: RuleRows["itemGrowthLinks"]["specialUpgrades"] = [],
): RuleRows["itemGrowthLinks"] => ({ id, routes, refiningRecipeIds: [], specialUpgrades });
const route = (slot: number, recipeId: number, kind: "strengthen" | "advance", partChange: "same" | "changed" | "unknown" = "same") => ({
  slot,
  recipeId,
  kind,
  partChange,
});

export const equipRows: Rows = {
  publicItems: [
    { id: BATTLE, name: "吴刚猛男斧头" },
    { id: GEM, name: "闪亮的 无视防御 红色宝石 6+" },
  ],
  // 强化路线 4 阶：60/50/40/35%，失败回前一阶（第 2 阶起）；另有一条升阶（部位改变）
  forgeRecipes: [
    recipe(9001, BATTLE, CHAIN[0], 60, null),
    recipe(9002, CHAIN[0], CHAIN[1], 50, BATTLE),
    recipe(9003, CHAIN[1], CHAIN[2], 40, CHAIN[0]),
    recipe(9004, CHAIN[2], CHAIN[3], 35, CHAIN[1]),
    recipe(9005, BATTLE, CHAIN[4], 100, null),
  ],
  itemGrowthLinks: [
    link(
      BATTLE,
      [route(1, 9001, "strengthen"), route(2, 9005, "advance", "changed")],
      [
        { slot: 1, material: ref(CHAIN[1]), sourceTable: "UPGRADE", applicableTable: "unknown", result: ref(CHAIN[4]), probabilityRaw: 5000 },
        { slot: 2, material: ref(CHAIN[1]), sourceTable: "EFFECTITEMUPGRADE", applicableTable: "unknown", result: ref(CHAIN[4]), probabilityRaw: 10000 },
      ],
    ),
    link(CHAIN[0], [route(1, 9002, "strengthen")]),
    link(CHAIN[1], [route(1, 9003, "strengthen")]),
    link(CHAIN[2], [route(1, 9004, "strengthen")]),
  ],
  // 套装 (2)～(5)：第 k 档 = k+1 件
  itemEconomyDetails: [
    { id: BATTLE, breakGroupId: 404, setId: 1, attributes: [] },
    { id: GEM, breakGroupId: null, setId: null, attributes: [] },
  ],
  equipmentSetRules: [
    {
      id: 1,
      name: "<套装名占位>",
      partial: [
        { slot: 1, type: 1, code: 7, value: 20, verifiedPieces: 2 },
        { slot: 2, type: 1, code: 7, value: 30, verifiedPieces: 3 },
        { slot: 3, type: 1, code: 7, value: 40, verifiedPieces: 4 },
        { slot: 4, type: 2, code: 31, value: 0, verifiedPieces: 5 },
      ],
      fullCount: 5,
      full: [{ slot: 1, type: 1, code: 7, value: 100 }],
    },
  ],
  equipmentSetMembers: [
    {
      id: 1,
      members: [
        { slot: 1, item: ref(BATTLE) },
        { slot: 2, item: ref(CHAIN[0]) },
        { slot: 3, item: hidden },
      ],
    },
  ],
  equipmentStatFormats: [{ id: 7, template: "<属性占位> +%d‰", unit: "perMille" }],
  growthEffects: [
    {
      id: 1,
      name: "<效果占位>",
      description: null,
      buffName: null,
      buffDescription: null,
      descriptionSegments: null,
      buffDescriptionSegments: null,
      buffId: null,
      directAttribute: null,
      configuredProbabilityRaw: 5000,
      durationTenthsOfSecond: 600,
      saveCheck: null,
      conditions: [],
      configuredAttack: null,
    },
    {
      id: 31,
      name: "<套装效果占位>",
      description: null,
      buffName: null,
      buffDescription: null,
      descriptionSegments: null,
      buffDescriptionSegments: null,
      buffId: null,
      directAttribute: null,
      configuredProbabilityRaw: 10000,
      durationTenthsOfSecond: null,
      saveCheck: null,
      conditions: [],
      configuredAttack: null,
    },
  ],
  // 85% 值与锤子／重洗卷轴范围：183～1222、300～2000、1745（PANELS 十）
  // R2: each item only links to a shared candidate set.
  itemAffixCandidates: [
    { id: BATTLE, setId: 1 },
    { id: GEM, setId: 2 },
  ],
  affixCandidateSets: [
    {
      id: 1,
      statedMaxLines: null,
      pools: [{ slot: 1, groupId: 7, lineOrdinal: null, optionIds: [101, 102] }],
      lines: [
        {
          // 两档都读得到（镶嵌词条定义 5000、5001）：按档拆成两行
          slot: 1,
          group: "initial",
          optionIds: [5000, 5001],
          nameTemplate: "<词条占位> +%d",
          rangeTemplate: "%d～%d",
          range: { min: 100, max: 400 },
          hammerRange: null,
          rerollRange: null,
          reference85: null,
          // 逐档三值（J#128）：第 1 档 85% 与占比齐全，第 2 档占比有；刷出读法未证，一律 null
          tiers: [
            {
              optionId: 5000,
              reference85: 2,
              listSharePercent: 36.9003690036,
              spawnPercent: null,
            },
            { optionId: 5001, reference85: null, listSharePercent: 33.21, spawnPercent: null },
          ],
        },
        {
          // 档读不到：保留整条词条自己的范围，档写「—」
          slot: 2,
          group: "initial",
          optionIds: [1],
          nameTemplate: "<词条乙> +%d％",
          rangeTemplate: "%d％～%d％",
          range: { min: 100, max: 400 },
          hammerRange: null,
          rerollRange: null,
          reference85: null,
          tiers: [],
        },
      ],
    },
    {
      id: 2,
      statedMaxLines: null,
      pools: [],
      lines: [
        {
          slot: 1,
          group: "initial",
          optionIds: [1],
          nameTemplate: "<体力占位> +%d",
          rangeTemplate: "%d～%d",
          range: null,
          hammerRange: { min: 183, max: 1222 },
          rerollRange: { min: 300, max: 2000 },
          reference85: { value: 1745, basis: "rerollRangeOfAffix" },
          tiers: [],
        },
      ],
    },
  ],
  abyssWashOptions: [
    { id: 101, groupId: 7, weightRaw: 1, lineCheck: 0, template: "<奈落词条甲> +%d", rangeTemplate: "%d～%d", type: 1, code: 1, min: 1, max: 5 },
    { id: 102, groupId: 7, weightRaw: 1, lineCheck: 0, template: "<奈落词条乙> +%d", rangeTemplate: "%d～%d", type: 1, code: 2, min: 6, max: 9 },
  ],
  // 镶嵌：次数、系列覆盖、规则 782（二选一）、拼图重置（原说明禁用）
  // 可镶嵌次数没有已证来源：null（界面显示「未知」，不是 0）
  itemEnchantSettings: [{ id: BATTLE, enchantableCount: null, baseSealCount: 2 }],
  itemEnchantEligibility: [
    { id: BATTLE, optionType: 11, rejection: { state: "notStated", text: null } },
  ],
  enchantSeriesEquipment: [
    { id: 1, series: "puzzleBlockLv1To10", equipmentOptionTypes: [1, 4, 11] },
  ],
  enchantOperationSeries: [
    // 规则 781：Lv0→1 添加（无二选一），成功率为区间 5～95
    { id: 781, series: "puzzleBlockLv1To10", materialChoice: { state: "none" } },
    {
      id: 782,
      series: "puzzleBlockLv1To10",
      materialChoice: { state: "eitherOfSlots", slots: [1, 2] },
    },
  ],
  enchantOperations: [
    {
      id: 781,
      label: null,
      type: 1,
      action: "addOption",
      prerequisite: { optionType: 11, optionClass: 1, group: 0, level: 0, groupCheck: 0 },
      changeGroupCode: 0,
      materials: [{ slot: 1, item: ref(MATERIAL_A), count: 1 }],
      ely: 1500,
      probabilityRange: { min: 5, max: 95 },
      failureCode: 0,
      failureText: null,
      resultOptionId: 5000,
      resultState: "resolved",
      probability: { basis: "unverified", modifierRaw: 0, shape: "durabilityBand" },
      durabilityCost: { status: "unknown", value: null },
    },
    {
      id: 782,
      label: null,
      type: 1,
      action: "accumulate",
      prerequisite: { optionType: 11, optionClass: 2, group: 100, level: 1, groupCheck: 1 },
      changeGroupCode: 0,
      materials: [
        { slot: 1, item: ref(MATERIAL_A), count: 1 },
        { slot: 2, item: ref(MATERIAL_B), count: 2 },
      ],
      ely: 2500,
      probabilityRange: { min: 95, max: 95 },
      failureCode: 0,
      failureText: null,
      resultOptionId: 5001,
      resultState: "resolved",
      probability: { basis: "unverified", modifierRaw: 0, shape: "fixed" },
      durabilityCost: { status: "unknown", value: null },
    },
    {
      // Same option type but no series row: never listed on type alone.
      id: 783,
      label: null,
      type: 4,
      action: "replace",
      prerequisite: { optionType: 11, optionClass: 0, group: 0, level: 0, groupCheck: 0 },
      changeGroupCode: 0,
      materials: [],
      ely: 0,
      probabilityRange: { min: 100, max: 100 },
      failureCode: 0,
      failureText: null,
      resultOptionId: null,
      resultState: "none",
      probability: { basis: "unverified", modifierRaw: 0, shape: "fixed" },
      durabilityCost: { status: "unknown", value: null },
    },
  ],
  enchantOptions: [
    {
      id: 5000,
      nameTemplate: "<镶嵌词条占位> +%d",
      rangeTemplate: "%d～%d",
      group: 100,
      level: 1,
      initialRange: { min: 1, max: 2 },
      operationRange: { min: 1, max: 3 },
      enchantLimit: 10,
    },
    {
      id: 5001,
      nameTemplate: "<镶嵌词条占位> +%d",
      rangeTemplate: "%d～%d",
      group: 100,
      level: 2,
      initialRange: { min: 1, max: 2 },
      operationRange: { min: 3, max: 6 },
      enchantLimit: 10,
    },
  ],
  // 称号 720：镶嵌与锻造成功率 +5%（结构测试行，名称不收）
  successRateBonusSources: [
    {
      id: 1,
      source: { kind: "title", sourceId: 720 },
      appliesTo: "both",
      addedPercent: "5",
      evidence: "verified",
      statedText: null,
      exclusion: { state: "none", text: null },
      exclusiveGroup: { status: "unknown", value: null },
      appliesToEvidence: "verified",
    },
  ],
  puzzleResetCandidates: [
    {
      id: BATTLE,
      definitionLevel: 1,
      groupId: 241,
      feeBandIds: [6],
      eligibility: "disabledByText",
      fixedLevel: null,
    },
  ],
  // 使用效果：冷却 120.5 秒、有效 720 小时、授予技能；说明持续与配置不一致
  itemUseEffects: [
    {
      id: BATTLE,
      cooldownTenthsOfSecond: 1205, cooldownGroupId: null, cooldownApplyGroupId: null,
      validityHours: 720,
      grantedSkills: [{ slot: 1, skillId: 10, level: 10 }],
      effects: [
        { slot: 1, effectId: 1, effectType: 3, cancelsSameKind: false },
        { slot: 2, effectId: 2, effectType: 54, cancelsSameKind: true },
      ],
      statedDurations: [{ slot: 1, statedTenthsOfSecond: 300, comparison: "conflict" }],
    },
  ],
  skills: [
    {
      id: 10,
      name: "<技能占位>",
      description: null,
      baseRank: 1,
      maxRank: 10,
      attributes: [],
      useStageIds: [],
    },
  ],
  // 觉醒：阶段 189、190 共用池 36081，费用与材料各自保留
  equipmentAwakenings: [{ id: BATTLE, kind: 1, stageIds: [189, 190] }],
  equipmentAwakeningStages: [
    {
      id: 189,
      step: 1,
      poolId: 36081,
      countThresholdPercents: [100, 50, 3, 0.1],
      ely: 50000000,
      materials: [{ slot: 1, item: ref(MATERIAL_A), count: 1, rarityCode: 0 }],
    },
    {
      id: 190,
      step: 2,
      poolId: 36081,
      countThresholdPercents: [100, 50, 3, 0.1],
      ely: 200000000,
      materials: [{ slot: 1, item: ref(MATERIAL_B), count: 1, rarityCode: 0 }],
    },
  ],
  equipmentAwakeningPools: [
    {
      id: 36081,
      candidates: [
        {
          id: 1,
          checkCode: 0,
          weight: 0,
          type: 1,
          attributeId: 7,
          range: { min: -5, max: 10 },
          reference85: 8,
          nameTemplate: "<觉醒词条占位> +%d",
          rangeTemplate: "%d～%d",
        },
      ],
    },
  ],
  // 获取方式：开包 4 条（先列 3 条）、商城读法待证
  itemSources: [
    {
      id: BATTLE,
      entries: [
        { slot: 1, how: "strengthen", source: "forgeRecipes", sourceId: 9001, count: null, evidence: "verified" },
        ...CHAIN.slice(0, 4).map((box, index) => ({
          slot: index + 2,
          how: "openBox" as const,
          source: "openBoxContents" as const,
          sourceId: box,
          count: null,
          evidence: "verified" as const,
        })),
        { slot: 6, how: "mallShop", source: "clientShopBundles", sourceId: 3, count: 1, evidence: "unverified" },
        // 只用来看组头：活动 NPC 兑换默认收起（B49），不展开所以不读兑换行
        { slot: 7, how: "eventExchange", source: "npcExchangeGoods", sourceId: 9002, count: null, evidence: "verified" },
      ],
    },
  ],
  clientShopBundles: [{ id: 3, name: "<礼包占位>", contents: [] }],
  // 材料：主件不算材料
  itemUses: [
    {
      id: BATTLE,
      entries: [
        { slot: 1, use: "upgradeMaterial", source: "forgeRecipes", sourceId: 9001, role: "main", count: 1, evidence: "verified" },
        { slot: 2, use: "upgradeMaterial", source: "forgeRecipes", sourceId: 9003, role: "material", count: 3, evidence: "verified" },
      ],
    },
  ],
  // 分解：品质 1 方案有三个独立槽，各 100（原值）；品质 2 一个槽
  breakdownRuleGroups: [
    {
      id: 404,
      rules: [
        { quality: 1, ruleId: 982 },
        { quality: 2, ruleId: 983 },
      ],
    },
  ],
  breakdownRules: [
    {
      id: 982,
      groupId: 404,
      quality: 1,
      outputs: [1, 2, 3].map((slot) => ({
        slot,
        item: ref(MATERIAL_A),
        count: 10,
        probabilityRaw: 100,
      })),
    },
    {
      id: 983,
      groupId: 404,
      quality: 2,
      outputs: [{ slot: 1, item: ref(MATERIAL_B), count: 7, probabilityRaw: 0 }],
    },
  ],
  // 宝石位置
  gemItemPositions: [{ id: GEM, position: 3, linkedPositions: [4, 5], openOrder: "unverified" }],
  gemPositionMembers: [
    { id: 3, gems: [{ slot: 1, item: ref(GEM) }, { slot: 2, item: ref(CHAIN[0]) }] },
  ],
};

const sorted = (rows: { id: number }[]) => [...rows].sort((a, b) => a.id - b.id);

/** Builds a rules package of the real producer subset plus these structural rows; restores the slice. */
export function buildEquipPackage(
  databaseSha256: string,
  extra: Rows = {},
  omit: (keyof RuleRows)[] = [],
) {
  const collections = slice.collections as Record<string, { id: number }[] | undefined>;
  const before = { ...collections };
  try {
    for (const [name, rows] of Object.entries({ ...equipRows, ...extra }) as [string, { id: number }[]][]) {
      const real = before[name] ?? [];
      // Never let a structural id replace a real row.
      collections[name] = sorted([
        ...real,
        ...rows.filter((row) => !real.some((existing) => existing.id === row.id)),
      ]);
    }
    for (const name of omit) delete collections[name];
    return buildRulesPackage({ databaseSha256 });
  } finally {
    for (const name of Object.keys(collections)) delete collections[name];
    Object.assign(collections, before);
  }
}
