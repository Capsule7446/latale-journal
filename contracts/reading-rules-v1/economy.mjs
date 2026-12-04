import { I, S, B, Dec, item, opt, list, obj, enm } from './shape.mjs';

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
};
