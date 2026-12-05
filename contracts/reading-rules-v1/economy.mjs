import { I, S, B, Dec, Dec2, item, opt, list, obj, enm, requirement } from './shape.mjs';

const row = fields => obj({ id: I, ...fields });
const slots = fields => list(obj({ slot: I, ...fields }));
const materials = slots({ item, count: I });
const qualityMaterials = slots({ item, count: I, quality: I });
const conditions = slots({ type: I, code: I, value1: I, value2: I });
const attributes = slots({ type: I, value: I });
const named = obj({ id: I, name: opt(S), resolved: B });
const craft = row({ name: opt(S), theme: opt(named), category: opt(named), kind: I, conditions,
  baseLevel: I, materials: qualityMaterials, feeEly: Dec, fatigue: I, cooldownRaw: I,
  baseSuccessPercent: I, successMinRaw: I, successMaxRaw: I, successRevisionRaw: I,
  previewItem: opt(item), previewCount: I, resultPoolId: opt(I) });
const breakdown = slots({ item, count: I, probabilityRaw: I });
const setEffect = { type: I, code: I, value: I };
const catalog = row({ name: opt(S), category: I, position: I, costPoints: Dec, outputs: qualityMaterials });
const option = { template: opt(S), rangeTemplate: opt(S), type: I, code: I, min: I, max: I };
const moment = obj({ year: I, month: I, day: I, hour: I, minute: I });

// —— 道具详情标签（PANELS）补充集合 ——
// 以下集合除特别说明外，id 为公开道具 ID；没有记录的道具不出行（行不存在 ≠ 游戏里没有）。
const range = obj({ min: I, max: I }), maybeItem = opt(item);
const permission = enm('allowed', 'forbidden', 'unknown');
const evidence = enm('verified', 'unverified');
const affixLine = obj({ slot: I, group: enm('initial', 'designated'), optionIds: list(I), nameTemplate: opt(S), rangeTemplate: opt(S),
  // range 为 null：武器只给词条名，或范围未知；不写 0。锤子打出范围与重洗卷轴范围分开保存。
  range: opt(range), hammerRange: opt(range), rerollRange: opt(range),
  reference85: opt(obj({ value: I, basis: enm('rerollRangeOfAffix', 'candidateRangeOfWholeItem') })) });
// 组与第几条词条的对应未证：lineOrdinal 为 null 表示未证，不是第 0 条。
const affixPool = obj({ slot: I, groupId: I, lineOrdinal: opt(I), optionIds: list(I) });
const sourceNamespace = enm('forgeRecipes', 'abyssRefiningRecipes', 'craftingRecipes', 'specialCraftingRecipes', 'openBoxContents', 'quests',
  'npcTradeGoods', 'npcExchangeGoods', 'magicHouseOffers', 'magicHouseLegacyOffers', 'breakdownRules', 'abyssBreakdownRules', 'beautyStyles', 'clientShopBundles');

export default {
  forgeRecipes: row({ mainItem: item, mainQualityCheck: I, result: opt(item), materials: qualityMaterials, conditions,
    probability: obj({ openCode: I, minRaw: I, maxRaw: I, modifierRaw: I,
      state: enm('closed', 'invalid', 'open'), configuredRangePercent: opt(obj({ min: I, max: I })) }),
    failure: obj({ hintCode: I, hint: opt(S), result: opt(item), extra: opt(obj({ item, count: I })) }) }),
  abyssRefiningRecipes: row({ mainItem: item, result: opt(item), materials, feeEly: Dec,
    basePercent: I, crystalCheck: I, failureHintCode: I }),
  abyssGear: row({ quality: I, mainOptions: slots({ optionId: I }), washPoolId: opt(I),
    washMaterials: materials, washMaterialType: I, washFeeEly: Dec, breakRuleId: opt(I),
    lock: opt(obj({ item, baseCount: I, extraCounts: list(I), feePerLineEly: Dec,
      byLines: list(obj({ lines: I, count: I, lockFeeEly: Dec })) })) }),
  abyssMainOptions: row(option), abyssWashOptions: row({ groupId: I, weightRaw: I, lineCheck: I, ...option }),
  abyssGems: row({ name: opt(S), description: opt(S), type: I, level: I, unlockMaterials: materials,
    skills: slots({ skill: named }), effects: slots({ effect: named }), attributes }),
  abyssDungeons: row({ dungeonId: I, difficultyGroupId: I, name: opt(S), limits: opt(obj({ members: I, count: I, seconds: I })) }),
  abyssDifficultyLevels: row({ groupId: I, level: I, ratioId: opt(I), lootGroupId: opt(I) }),
  abyssAffixWindows: row({ start: moment, end: moment, affixes: slots({ affix: named }) }),
  abyssWeeklyRewards: row({ thresholds: slots({ points: I, item, count: I }) }),
  abyssRankRewards: row({ dungeonId: I, rank: I, item: opt(item), count: I }),
  abyssChoiceLists: row({ selectionCount: I, groups: slots({ groupId: I, weightRaw: I }) }),
  abyssChoiceCandidates: row({ groupId: I, choiceId: I, weightRaw: I }),
  abyssChoices: row({ name: opt(S), description: opt(S), eventType: I, eventCode: opt(I), eventItem: opt(item), value: I }),
  craftingRecipes: craft, specialCraftingRecipes: craft,
  craftingResultPools: row({ outputs: slots({ item, count: I, probabilityRaw: I, successExperience: I }),
    qualityWeights: list(obj({ quality: I, weightRaw: I })) }),
  craftingSkillLevels: row({ themeId: I, level: I, minExperience: Dec, maxExperienceRaw: Dec }),
  itemEconomyDetails: row({ breakGroupId: opt(I), setId: opt(I), attributes }),
  equipmentStatFormats: row({ template: S, unit: opt(enm('points', 'percent', 'perMille')) }),
  equipmentSetRules: row({ name: opt(S), partial: slots({ ...setEffect, verifiedPieces: opt(I) }),
    fullCount: I, full: slots(setEffect) }),
  breakdownRules: row({ groupId: I, quality: I, outputs: breakdown }),
  abyssBreakdownRules: row({ feeEly: Dec, outputs: breakdown }),
  weaponSkinScores: row({ name: opt(S), kind: I, categoryDetail: I, fashionGroup: I, quality: I,
    baseScore: opt(I), displayScore: opt(I), renewal: opt(I) }),
  magicHouseOffers: catalog, magicHouseLegacyOffers: catalog,
  clientShopBundles: row({ name: opt(S), contents: qualityMaterials }),

  // 「展示」面板（wiki-data#2）。属性行沿用 itemEconomyDetails.attributes + equipmentStatFormats（含 ‰ 单位）与 itemDirectAttributes，不在此重复。
  // 要求与四状态取自同一快照，和 items-v1 的搜索字段各自独立；两包不拼装。
  itemDisplayPanels: row({
    nameColor: opt(obj({ red: I, green: I, blue: I })),
    typeCode: I, subtypeCode: I, kindLabel: opt(S),
    quality: opt(I), qualityLabel: opt(S),
    requirements: obj({ classes: requirement(list(I)), level: requirement(I), transcendI: requirement(I), transcendII: requirement(Dec2) }),
    statuses: obj({ trade: permission, breakdown: permission, storage: permission, auction: permission }),
    auctionCategory: opt(obj({ majorId: I, majorName: opt(S), minorId: I, minorName: opt(S) })),
    equipmentEffects: slots({ effectId: I }) }),
  // id 为 SETITEM（itemEconomyDetails.setId）；成员按套装顺序，保留来源槽位。
  equipmentSetMembers: row({ members: slots({ item }) }),
  // 普通候选词条与 85% 参考值（wiki-data#3）。奈落专属走 abyssGear.mainOptions，随机候选走 abyssGear.washPoolId → abyssWashPools。
  itemAffixCandidates: row({ lines: list(affixLine), pools: list(affixPool), statedMaxLines: opt(I) }),
  // id 为 abyssWashOptions.groupId；optionIds 是该组 abyssWashOptions 行 ID。
  abyssWashPools: row({ optionIds: list(I) }),
  // 强化／升阶／燃练／特效升级路线入口（wiki-data#4）。起点为本件；成品再取其自身行。初始形态标记归 items-v1。
  itemGrowthLinks: row({ routes: slots({ recipeId: I, kind: enm('strengthen', 'advance'), partChange: enm('same', 'changed', 'unknown') }),
    refiningRecipeIds: list(I), specialUpgrades: slots({ result: item, probabilityRaw: I }) }),
  // 获取方式／用途的产物与投入反查（wiki-data#6）。how 是 PANELS 分组，source+sourceId 是可跳转的来源行；
  // unverified 表示读法待证（商城、超能探索）。不含开包机率、怪物掉落和玩家价格。
  itemSources: row({ entries: slots({ how: enm('strengthen', 'advance', 'abyssRefining', 'crafting', 'openBox', 'questReward', 'npcShop',
    'mallShop', 'eventExchange', 'magicBeautyShop', 'breakdown', 'beautyShop'), source: sourceNamespace, sourceId: I, count: opt(I), evidence }) }),
  itemUses: row({ entries: slots({ use: enm('questSubmit', 'exchangeConsume', 'craftingMaterial', 'upgradeMaterial', 'indunFarmCost', 'enchantMaterial'),
    source: enm('quests', 'npcExchangeGoods', 'craftingRecipes', 'specialCraftingRecipes', 'forgeRecipes', 'abyssRefiningRecipes', 'dungeonFarms', 'enchantOperations'),
    sourceId: I, role: enm('main', 'material'), count: opt(I), evidence }) }),
  // id 为 itemEconomyDetails.breakGroupId；按品质列出 breakdownRules 行。
  breakdownRuleGroups: row({ rules: list(obj({ quality: I, ruleId: I })) }),
  // 宝石装备位置（wiki-data#5）。position 为部位字段原值；开启顺序未证，不推断。
  gemItemPositions: row({ position: I, linkedPositions: list(I), openOrder: enm('unverified') }),
  gemPositionMembers: row({ gems: slots({ item }) }),
  // 傀儡时装包；非公开部件 item 为 null，只保留名称。
  puppetFashionPacks: row({ parts: slots({ part: I, item: maybeItem, name: opt(S) }) }),
};
