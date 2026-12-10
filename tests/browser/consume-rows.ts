import type {
  ItemRef,
  RuleRows,
} from "../../contracts/reading-rules-v1/types.d.ts";
import { equipRows } from "./equip-rows";

/**
 * STRUCTURAL rows for the browser tests of the consumable and other-bag tabs (J#23). Same contract as
 * equip-rows.ts: shaped to the contract (the loader validates every shard), numbers taken from PANELS 四、五
 * and the J#23 acceptance samples (小红星 100／50／33／25；称号书 100% 与 20%；一星力量拼图块；种子关卡),
 * every text field null or a `<…>` placeholder. They are not game data and never leave the test; the real
 * rows for these collections arrive with wiki-data#7 / #8.
 *
 * Items are the real identities of tests/fixtures/items-v1: a 2/1 consumable, a 2/3 voucher, a 3/1
 * enhancement material, a 100/0 seed and a 2/5 locator.
 */
export const CONSUME = 1044408; // 名师葡萄药剂 (2/1)
export const VOUCHER = 130117001; // 银色燕尾头_橙红色 (2/3)
export const MATERIAL = 8000003; // 铁心 (3/1)
export const SEED = 911112843; // 棕树爷爷种子 (100/0)
export const LOCATOR = 170200601; // 定位仪 (2/5)

const ref = (id: number): ItemRef => ({ id, state: "resolved" });
const effect = (
  id: number,
  configuredProbabilityRaw: number,
  durationTenthsOfSecond: number | null,
): RuleRows["growthEffects"] => ({
  id,
  name: `<效果占位 ${id}>`,
  description: null,
  buffName: null,
  buffDescription: null,
  descriptionSegments: null,
  buffDescriptionSegments: null,
  buffId: id === 7001 ? 31 : null,
  directAttribute: null,
  configuredProbabilityRaw,
  durationTenthsOfSecond,
  saveCheck: null,
  conditions: [],
  configuredAttack: null,
});
const use = (
  slot: number,
  kind: RuleRows["itemUses"]["entries"][number]["use"],
  source: RuleRows["itemUses"]["entries"][number]["source"],
  sourceId: number,
  count: number | null = 1,
  evidence: "verified" | "unverified" = "verified",
): RuleRows["itemUses"]["entries"][number] => ({
  slot,
  use: kind,
  source,
  sourceId,
  role: "material",
  count,
  evidence,
});
const operation = (id: number, optionType: number): RuleRows["enchantOperations"] => ({
  id,
  label: null,
  type: 1,
  action: "accumulate",
  prerequisite: { optionType, optionClass: 0, group: 0, level: 0, groupCheck: 0 },
  changeGroupCode: 0,
  materials: [
    { slot: 1, item: ref(MATERIAL), count: 1 },
    { slot: 2, item: ref(180190113), count: 2 },
  ],
  ely: 2500,
  probabilityRange: { min: 95, max: 95 },
  failureCode: 0,
  failureText: null,
  resultOptionId: 5001,
  resultState: "resolved",
  probability: { basis: "unverified", modifierRaw: 0, shape: "fixed" },
  durabilityCost: { status: "unknown", value: null },
});

type Rows = { [K in keyof RuleRows]?: RuleRows[K][] };
const base = equipRows as Required<Pick<Rows, "publicItems" | "itemUses" | "itemEconomyDetails" | "enchantOperations" | "enchantOperationSeries" | "growthEffects">>;

export const consumeRows: Rows = {
  publicItems: [
    ...base.publicItems,
    { id: CONSUME, name: "名师葡萄药剂" },
    { id: VOUCHER, name: "银色燕尾头_橙红色" },
    { id: MATERIAL, name: "铁心" },
  ],
  // 使用效果：冷却 30 秒、有效 24 小时；四槽 100／50／33／25%，一个取消槽（类型 54）；说明持续与配置不一致
  itemUseEffects: [
    {
      id: CONSUME,
      cooldownTenthsOfSecond: 300, cooldownGroupId: null, cooldownApplyGroupId: null,
      validityHours: 24,
      grantedSkills: [],
      effects: [
        { slot: 1, effectId: 7001, effectType: 3, cancelsSameKind: false },
        { slot: 2, effectId: 7002, effectType: 3, cancelsSameKind: false },
        { slot: 3, effectId: 7003, effectType: 3, cancelsSameKind: false },
        { slot: 4, effectId: 7004, effectType: 3, cancelsSameKind: false },
        { slot: 5, effectId: 7005, effectType: 54, cancelsSameKind: true },
      ],
      statedDurations: [{ slot: 1, statedTenthsOfSecond: 3000, comparison: "conflict" }],
    },
  ],
  growthEffects: [
    ...base.growthEffects,
    effect(7001, 10000, 600),
    effect(7002, 5000, 600),
    effect(7003, 3300, 1),
    effect(7004, 2500, 600),
    effect(7005, 10000, null),
  ],
  // 称号书：配置成功率 100%，说明写 20%（并列）；目标称号 77 在场。MATERIAL 另有一本目标缺失、配置 0.1% 的。
  titleBookGrants: [
    {
      id: CONSUME,
      description: null,
      statedPercent: 20,
      grants: [
        { slot: 1, effectId: 7001, titleId: 77, targetPresent: true, configuredPercent: 100, comparison: "conflict" },
      ],
    },
    {
      id: MATERIAL,
      description: null,
      statedPercent: null,
      grants: [
        { slot: 1, effectId: 7001, titleId: 1012, targetPresent: false, configuredPercent: 0.1, comparison: "notComparable" },
      ],
    },
  ],
  titles: [
    {
      id: 77,
      name: "<称号占位>",
      description: null,
      attributes: [{ slot: 1, code: 7, unit: "points", value: 10 }],
      effects: [],
    },
  ],
  growthAttributeTypes: [{ id: 7, template: "<称号属性占位> +%d", unit: "points" }],
  // 获取方式：美容券 2/3 → 美容店款式 11585
  itemSources: [
    {
      id: VOUCHER,
      entries: [
        { slot: 1, how: "beautyShop", source: "beautyStyles", sourceId: 11585, count: null, evidence: "verified" },
      ],
    },
  ],
  beautyStyles: [
    {
      id: 11585,
      name: "<款式占位>",
      gender: 1,
      genderLabel: null,
      part: 1,
      position: 0,
      category: 0,
      categoryName: null,
      mainItem: null,
      mainAppearance: null,
      icon: { resourceId: null, index: 0 },
      quality: 0,
      probabilityRaw: 0,
      styleDraw: { state: "unknown" },
      shiningHairDisplayScore: null,
      colors: [],
      colorDraw: { state: "unknown" },
      dItems: [{ slot: 1, item: ref(VOUCHER), count: 1 }],
      pItems: [
        { slot: 1, item: ref(VOUCHER), count: 1 },
        { slot: 2, item: ref(MATERIAL), count: 2 },
      ],
      activationRelations: {
        temporary: { kind: "single", conRaw: 1 },
        permanent: { kind: "unverified", conRaw: null },
      },
      randomColorItem: null,
      randomColorId: null,
      // J#50 占位：未读出一律 null（焕新值按券计，美容恒为 null），不写 0。
      fashionScore: null,
      renewal: null,
      listOrder: null,
      isDefault: false,
    },
  ],
  // 用途：2/1 四组（任务提交的任务无记录、兑换、制作、超能探索读法待证）；3/1 镶嵌材料两条规则 + 制作
  itemUses: [
    ...base.itemUses,
    {
      id: CONSUME,
      entries: [
        use(1, "questSubmit", "quests", 501),
        use(2, "exchangeConsume", "npcExchangeGoods", 601, 3),
        use(3, "craftingMaterial", "craftingRecipes", 701, 5),
        use(4, "indunFarmCost", "dungeonFarms", 801, 2, "unverified"),
      ],
    },
    {
      id: MATERIAL,
      entries: [
        use(1, "enchantMaterial", "enchantOperations", 7820),
        use(2, "enchantMaterial", "enchantOperations", 7821),
        use(3, "craftingMaterial", "craftingRecipes", 701, 1),
        use(4, "questSubmit", "quests", 501),
      ],
    },
  ],
  npcExchangeGoods: [
    { id: 601, item: ref(MATERIAL), count: 1, rarity: 0, materials: [{ slot: 1, item: ref(CONSUME), count: 3 }], costElyRaw: "1000", conditions: [] },
  ],
  craftingRecipes: [
    {
      id: 701,
      name: "<配方占位>",
      theme: null,
      category: null,
      kind: 1,
      conditions: [],
      baseLevel: 1,
      materials: [{ slot: 1, item: ref(CONSUME), count: 5, quality: 0 }],
      feeEly: "100",
      fatigue: 0,
      cooldownRaw: 0,
      baseSuccessPercent: 100,
      successMinRaw: 0,
      successMaxRaw: 0,
      successRevisionRaw: 0,
      previewItem: ref(MATERIAL),
      previewCount: 1,
      resultPoolId: null,
    },
  ],
  dungeonFarms: [
    { id: 801, farmGroupId: 12, difficulty: 3, monsterGroupId: null, characterCount: 4, points: 0, requirements: [] },
  ],
  itemEconomyDetails: [
    ...base.itemEconomyDetails,
    { id: CONSUME, breakGroupId: 404, setId: null, attributes: [] },
  ],
  // 镶嵌（作材料时）：规则 7820、7821 只差装备类型码（11、4），合并成一行；二选一
  enchantOperations: [...base.enchantOperations, operation(7820, 11), operation(7821, 4)],
  enchantOperationSeries: [
    ...base.enchantOperationSeries,
    { id: 7820, series: "puzzleBlockLv1To10", materialChoice: { state: "eitherOfSlots", slots: [1, 2] } },
    { id: 7821, series: "puzzleBlockLv1To10", materialChoice: { state: "eitherOfSlots", slots: [1, 2] } },
  ],
  // 种子关卡：两个小关，一个有上限、一个上限缺失
  seedStages: [
    {
      id: SEED,
      levels: [
        { slot: 1, levelId: 12, gateIds: [3, 4], limit: 20 },
        { slot: 2, levelId: 13, gateIds: [4], limit: null },
      ],
    },
  ],
};
