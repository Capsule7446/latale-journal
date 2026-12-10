import { I, N, S, B, Dec, item, opt, list, obj, enm, textSegments } from './shape.mjs';

const row = fields => obj({ id: I, ...fields });
const text = opt(S), slotIds = list(obj({ slot: I, id: I }));
const unit = opt(enm('points', 'percentagePoints', 'tenthsOfPercentagePoint'));
const attribute = { slot: I, code: I, unit, value: I };
const attributes = list(obj(attribute)), rankAttributes = list(obj({ ...attribute, perLevel: I }));
const modelPool = enm('basic', 'advanced');

export default {
  levelExperience: row({ lowerThreshold: Dec, upperThreshold: Dec }),
  // Prefixes are inclusive, in row order, within ONE progression. SLv lookup uses the literal display string.
  transcendLevels: row({ experience: Dec, experienceThroughRow: Dec, sharedPoints: I, sharedBudget: I }),
  secondTranscendLevels: row({ experience: Dec, experienceThroughRow: Dec, displayLevel: S, points: list(I), budgets: list(I) }),
  guideGroups: row({ label: text, missions: slotIds, hints: slotIds }),
  guideMissions: row({ name: text, goals: list(obj({ slot: I, description: text, kind: I, targetCode: I, count: I })),
    rewards: list(obj({ tier: I, experience: opt(Dec), ely: I, items: list(obj({ slot: I, item, count: I })) })), modelPool }),
  // Aggregate keyed by its first member mission ID. These are display-model inputs, not player rewards.
  hormoneExperiencePools: row({ pool: modelPool, missionCount: I, modelExperience: Dec, modelStartingExperienceInLevel: Dec, modelMaximumFirstStageLevel: I }),
  transcendPointSkills: row({ name: text, description: text, pool: enm('shared', 'perseverance', 'greed', 'fightingSpirit'), modelStageUnlockUlv: opt(I),
    maxRank: I, firstCost: I, costPerPriorRank: I, firstRequiredUlv: I, requiredUlvPerPriorRank: I, attributes: rankAttributes, effects: slotIds }),

  petCategories: row({ category: opt(I), groupIds: list(I) }),
  petCategoryFormations: row({ bonusId: I, required: list(obj({ category: I, count: I })) }),
  petFixedFormations: row({ bonusId: I, required: list(obj({ item, count: I })) }),
  petBaseFormations: row({ count: I, bonusId: I }),
  petFormationBonuses: row({ attributes, effects: slotIds }),
  petFormationGuidance: row({ qualificationText: text, modelMaximumPets: I }),
  petLevelExperience: row({ level: I, maximumExperience: I, limitExperience: I }),
  superPetForms: row({ forms: list(obj({ slot: I, level: I, formClassId: I })) }),
  spiritPetForms: row({ initialSpirit: I }), spiritFood: row({ spiritPerEffectiveFeeding: I }),
  spiritFeedingGuidance: row({ description: text, modelMaxEffectiveFeedingsPerStage: I }),
  spiritRebirthConfigurations: row({ form: item, level: I, material: opt(item), tiers: list(obj({ slot: I, modelScoreExclusiveLowerBound: I, result: item })) }),
  partnerTaming: row({ partnerId: I, level: I, quests: slotIds }),
  partnerStages: row({ type: I, stage: I, name: text, upgradeExperience: Dec, durationMinutes: I, cooldownMinutes: I,
    summonItem: opt(item), summonCount: I, forcedSummonItem: opt(item), forcedSummonCount: I, skills: slotIds }),
  partnerSkills: row({ name: text, description: text, maxRank: I, configuredBasePercent: N, cooldownSeconds: N,
    upgradeItem: opt(item), upgradeItemCount: I, upgradeEly: I, attributes: rankAttributes, effects: slotIds }),
  partnerAwakeningStages: row({ type: I, stage: I, passiveMasteries: slotIds, activeMasteries: slotIds }),
  partnerMasteries: row({ name: text, description: text, maxRank: I, attributes: rankAttributes }),
  partnerAwakeningExperience: row({ experience: Dec, points: I }),

  classes: row({ name: text }),
  classLevelStats: row({ classId: I, level: I, baseHp: I, baseSp: I }),
  classPotentialStats: row({ classId: I, level: I, extraHp: I, extraSp: I }),
  classChangeConfigurations: row({ sourceClassIds: list(I), targetClassId: I, requiredLevels: list(I),
    requiredItems: list(obj({ slot: I, item, count: I })), consumptionItem: opt(item), otherConditionSlots: list(I) }),
  classSkillMenus: row({ classId: I, name: text, sections: list(obj({ slot: I, subId: I, skills: list(obj({ grid: I, skillId: I })) })) }),
  classAwakeningQuests: row({ classId: I, quests: slotIds, otherConditionSlots: list(I) }),
  classAwakeningAttributes: row({ name: text, attributes }),
  skills: row({ name: text, description: text, baseRank: I, maxRank: I, attributes: rankAttributes, useStageIds: list(I) }),
  skillUseStages: row({ skillId: I, stage: I, cooldownConfigured: I, cooldownPerRankConfigured: I, maxTargets: I, maxTargetsPerRank: I,
    selfEffects: slotIds, targetEffects: slotIds, loopSelfEffects: slotIds, loopTargetEffects: slotIds }),
  titles: row({ name: text, description: text, attributes, effects: list(obj({ slot: I, id: I, description: text })) }),
  titleBookGrants: row({ description: text, statedPercent: opt(N), grants: list(obj({ slot: I, effectId: I, titleId: I, targetPresent: B,
    configuredPercent: N, comparison: enm('notComparable','agrees','conflict') })) }),
  petSkillItems: row({ skills: slotIds }), spiritSkillBooks: row({ configuredSpiritThreshold: Dec, description: text,
    skills: list(obj({ slot: I, id: I, configuredSkillScore: opt(I) })) }),
  itemDirectAttributes: row({ attributes }), growthAttributeTypes: row({ template: S, unit }),
  consumableBuffSlots: row({ description: text, slots: list(obj({ slot: I, id: I, kind: enm('randomAlternative','directAttribute','otherEffect') })),
    // Present only for randomAlternative rows: an inferred display model, not an official or sampled rate.
    randomDraw: opt(obj({ model: enm('sequentialOverride'), basis: enm('inferred'),
      outcomes: list(obj({ slot: I, effectId: I, configuredRaw: I, inferredPercent: N })) })) }),
  // 使用效果（wiki-data#5 装备、#7 消耗品）。冷却原值 ÷10 = 秒；有效期单位小时；cancelsSameKind 对应效果类型 54「用于取消」，界面不列该槽。
  // effects 含非 Buff 槽（consumableBuffSlots 只收 Buff 槽）；statedDurations 是说明文字另写的持续，与 growthEffects 配置并列比较。
  // J#52（wiki-data#63）：cooldownGroupId＝ITEM._ItemCoolTimeID（本件所在的冷却组）；cooldownApplyGroupId＝ITEM._CoolTimeApplyID1（使用本件后锁住的组）。
  // 原表 0＝没有组，写 null（这是读到了「没有」，不是未知；itemUseEffects 行只在读到道具行时才出，所以 null 不会混进未读出）。组编号是正整数。
  // 同组＝一件的 cooldownApplyGroupId 等于另一件的 cooldownGroupId：用了本件，cooldownGroups[cooldownApplyGroupId].members 里的道具都进入冷却。
  // 两个都是 null（有冷却时间但无组，11.2.1.1 共 612 件：消耗品栏 457＋装备栏 1／3 155）或只有 cooldownApplyGroupId（8 件只锁别的组，自己不在任何组）时界面按「没有同组道具」处理。
  // 第二冷却槽：_CoolTime2 全空；_CoolTimeApplyID2 有 1 件非零（170196724，值 5），不导出。
  itemUseEffects: row({ cooldownTenthsOfSecond: opt(I), cooldownGroupId: opt({ ...I, minimum: 1 }), cooldownApplyGroupId: opt({ ...I, minimum: 1 }), validityHours: opt(I),
    grantedSkills: list(obj({ slot: I, skillId: I, level: I })),
    effects: list(obj({ slot: I, effectId: I, effectType: I, cancelsSameKind: B })),
    statedDurations: list(obj({ slot: I, statedTenthsOfSecond: I, comparison: enm('notComparable','agrees','conflict') })) }),
  // J#52：冷却组成员。id＝冷却组编号（＝成员的 _ItemCoolTimeID）；members＝该组全部成员，按道具编号升序，前端不扫全表。
  // cooldownTenthsOfSecond＝成员自己的 _CoolTime1（0.1 秒），没有或为 0 写 null（界面写「—」，不写 0）。搜索、分页、「冷却时间小于本件」筛选都在前端对 members 做。
  cooldownGroups: row({ members: list(obj({ item, cooldownTenthsOfSecond: opt(I) })) }),
  // 宠物栏（wiki-data#10）。战斗宠物段、潜力、图鉴、阵容入口、灵宠成长与转生来源。
  // growthType／growthTypeLabel＝表值（FIGHTPET_INFO._Up_Attribute 及 FIGHTPET_UPATTRIBUTE._Name）；
  // statedGrowthType／statedGrowthTypeLabel＝道具说明里写的成长类型（仿 levelCap／statedLevelCap），两者都导出、不互相覆盖：
  // 291 只里 144 只不同（蛋形态 120 只表值都是攻击型）。statedGrowthType 由生产者在 FIGHTPET_UPATTRIBUTE 里按（本只品质、说明所写名称）
  // 取行号（同名行按品质区分），说明没写类型或找不到同名行时为 null；statedGrowthTypeLabel 保留说明原文，没写为 null。
  // 比较与取舍是界面口径，契约不裁决哪个对（journal#31）。
  battlePetProfiles: row({ quality: I, levelCap: I, statedLevelCap: opt(I), growthType: I, growthTypeLabel: text,
    statedGrowthType: opt(I), statedGrowthTypeLabel: text }),
  // 宠物乐园收集数量加成（COLLECT_PETBOUNS，13 行：宠物乐园 I～XIII）。id＝_RowId；collectCount＝_Collect_Count 原值（累计收集数量）。
  // 加成槽：类型 1＝属性（code＝_Bouns_ID，value＝_Bouns_Value 原值，unit 由属性类型表决定、查不到写 null），空槽（类型 0）不出。
  // 11.2.1.1 的 13 行槽位类型只有 0 和 1；出现其他类型时生产者应报错停止，不猜读法（所以这里没有 effects）。
  petCollectionBonuses: row({ label: text, collectCount: I, attributes }),
  petPotentials: row({ activationMaterials: list(obj({ slot: I, item, count: I })),
    tiers: list(obj({ slot: I, mode: enm('normal','aliceArrow'), level: I,
      attributes: list(obj({ slot: I, code: I, unit, min: I, max: I })) })) }),
  petCodexEntries: row({ name: text, attributes, effects: slotIds, unlockItems: list(obj({ slot: I, item, count: I })) }),
  petCodexLinks: row({ codexIds: list(I) }),
  petFormationLinks: row({ formations: list(obj({ slot: I, source: enm('petFixedFormations','petCategoryFormations'), formationId: I })) }),
  spiritGrowthForms: row({ forms: list(obj({ slot: I, level: I, formClassId: I })) }),
  spiritRebirthSources: row({ sources: list(obj({ slot: I, configurationId: I })) }),

  // buffName／buffDescription＝EFFECT._Buff_Name／_Buff_Description 原文（Buff 自己的名称与说明），可为 null；与效果本身的 name／description 分开，不互相补。
  // J#40（wiki-data#43）：descriptionSegments／buffDescriptionSegments＝说明文字里颜色标记解析后的文字段（见 shape.mjs textSegments）；
  // 文字没有任何颜色标记写 null（11.2.1.1 的 EFFECT 说明全部如此），全文仍取 description／buffDescription。
  growthEffects: row({ name: text, description: text, buffName: text, buffDescription: text,
    descriptionSegments: opt(textSegments), buffDescriptionSegments: opt(textSegments), buffId: opt(I),directAttribute: opt(obj({ code: I, unit, value: I })),
    configuredProbabilityRaw: I, durationTenthsOfSecond: opt(I), saveCheck: opt(I),
    conditions: list(obj({ slot: I, kind: I, code: I, firstValue: S, secondValue: S, firstPerLevel: S, secondPerLevel: S })),
    configuredAttack: opt(obj({ baseCoefficient: I, perRankCoefficient: I, configuredPercent: N })) }),
};
