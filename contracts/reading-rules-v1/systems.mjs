import { I, N, S, B, Dec, item, opt, list, obj, enm, graded, bonusGroup } from './shape.mjs';

const nullableId = opt(I), label = opt(S), maybeItem = opt(item);
const row = fields => obj({ id: I, ...fields });
const statValue = obj({ statId: I, value: I });
const stats = list(obj({ slot: I, statId: I, value: I }));
const items = list(obj({ slot: I, item, count: I }));
const refs = list(obj({ slot: I, groupId: I }));
const effects = list(obj({ slot: I, effectId: I }));
const zodiac = { name: label, page: I, level: I, ely: Dec, points: I, requiredPage: nullableId, requiredStep: nullableId,
  conditions: list(obj({ slot: I, type: I, code: I, value1: opt(Dec), value2: opt(Dec) })), attributes: list(obj({ statId: I, template: label })) };
const star = { slot: I, positionId: nullableId, size: I, points: I };
const calendar = obj({ year: I, month: I, day: I, hour: I, minute: I });
const reward = obj({ exp: Dec, ely: Dec, points: I, items });
// 来源：道具（经本包公开道具字典引用）｜称号 TITLE.ID｜外交支持 DIPLOMACY_SUP.ID｜效果 ID｜时尚收集阶段 FASHION_STATE_REWARD.ID。命名空间由 kind 决定。
// J#47（wiki-data#57）：外交支持与时尚收集阶段开始出行，数值只有旁证时 evidence 写 unverified；时尚阶段没有适用范围原文，appliesTo 写 unknown。
// J#40（wiki-data#51）：道具来源的 mergedEffectId＝该药水授予的同一增益的效果 ID（itemUseEffects 的 13005701／02／04／05）。药水与它的「效果」是同一个增益，
// 导出时只留道具一行，不再另列 kind＝effect 的来源；没有合并的效果写 null（13005706 没有道具来源，仍以 kind＝effect 单列）。
const bonusSource = { anyOf: [obj({ kind: enm('item'), item, mergedEffectId: opt({ ...I, minimum: 1 }) }),
  obj({ kind: enm('title', 'diplomacySupport', 'effect', 'fashionStage'), sourceId: { ...I, minimum: 1 } })] };
const positiveDec2 = { type: 'string', pattern: '^([1-9][0-9]*(\\.[0-9]{1,2})?|0\\.(0[1-9]|[1-9][0-9]?))$' };
// 互斥关系：stated 带原文；none＝原文没有互斥描述；unknown＝未读出。三者不可混用，none 不是 unknown。
const exclusion = { anyOf: [obj({ state: enm('stated'), text: S }), obj({ state: enm('none'), text: { type: 'null' } }), obj({ state: enm('unknown'), text: { type: 'null' } })] };

export default {
  growthZodiacLevels: row({ ...zodiac, stars: list(obj({ ...star, values: list(statValue) })), levelStats: list(statValue), cumulativeStats: list(statValue) }),
  luckyZodiacs: row({ ...zodiac, stars: list(obj({ ...star, groups: list(obj({ statId: I, groupId: I })) })), pageRanges: list(obj({ statId: I, min: I, max: I })) }),
  zodiacPositions: row({ page: I, slot: I, left: I, top: I, right: I, bottom: I }),
  zodiacPointExchanges: row({ levelLabel: label, level: I, conversionCount: I }),
  zodiacOptionGroups: row({ min: I, max: I, bands: list(row({ min: I, max: I, percent: N })), exactValues: opt(list(obj({ value: I, percent: N }))) }),
  dreamlings: row({ name: label, position: I, follow: list(obj({ slot: I, statId: I, value: I, level: I })), fragment: maybeItem,
    fragmentCounts: list(I), originalPoolId: nullableId, growthPoolId: nullableId, originalResetEly: Dec, growthResetEly: Dec }),
  dreamlingPools: row({ options: list(obj({ slot: I, effectId: I, statId: nullableId, min: opt(I), max: opt(I) })) }),
  // id 为梦灵碎片道具 ID（FAIRY._UpgradeItem）；三阶段碎片数见 dreamlings.fragmentCounts。
  dreamlingFragments: row({ dreamlingId: I }),
  monsterCards: row({ effects: list(obj({ slot: I, effectId: I, memberId: nullableId, monsterId: nullableId, registrationPercent: N })) }),
  monsterCollectionMembers: row({ monsterId: nullableId, setId: nullableId, stats }),
  monsterCollectionSets: row({ name: label, requiredCount: I, visibleCount: I, memberIds: list(I), bonuses: list(obj({ slot: I, type: I, targetId: I, value: I })) }),
  diplomacyAreas: row({ name: label, supports: list(obj({ slot: I, personType: I, firstSupportId: I })) }),
  diplomacySupports: row({ personType: I, name: label, level: I, nextSupportId: nullableId, upgradePoints: I, supportCost: I, supportCount: I, rewardId: nullableId }),
  // J#51（wiki-data#62）：effects＝DIPLOMACY_REWARD._Reward_EffectID1～4（slot 1～4，空槽不出）。kind：buff＝增益（如「羁绊·玛丽Lv.N」）｜
  // rewardHint＝奖励提示（如「奖励提示：拉达特」，不是增益）。区分依据 11.2.1.1 里未证，所以每条带 evidence，不由界面猜。
  // 效果行只写原值：name＝EFFECT._Name；parameterRaw＝_EffectParameter1 原值（**不换算成百分比**，单位未证）；durationTenthsOfSecond＝_ApplyTime（0.1 秒）。
  // evidence＝kind 与参数单位的证据：unverified 时界面不显示参数（epic 裁决 7：写「—」）；verified 才表示两者都已核验。
  diplomacyRewards: row({ groups: refs, effects: list(obj({ slot: I, effectId: I, kind: enm('buff', 'rewardHint'), name: label,
    parameterRaw: I, durationTenthsOfSecond: opt(I), evidence: enm('verified', 'unverified') })) }),
  // J#51：meaning＝奖励组的含义。items＝有道具奖励（entries／itemShares 照旧）；noItem＝没有道具奖励（组 999999 的表示法：评审记录第十七节「物品组 999999
  // 表示没有道具奖励」，原表它有一行 20200401 × 1、权重 100，只是占位，**不导出成道具**）；unknown＝含义未核验。noItem 与 unknown 的 entries、itemShares
  // 必须为空数组，totalWeight 写 0（结构上不拦，由生产者保证，样本与测试守住）；界面见 noItem 不画道具行，见 unknown 写「—」，都不能显示原表占位行。
  diplomacyRewardGroups: row({ meaning: enm('items', 'noItem', 'unknown'), totalWeight: I, itemShares: list(obj({ item, weight: I, withinGroupPercent: opt(N) })), entries: list(row({ item: maybeItem, minCount: I, maxCount: I, weight: I, withinGroupPercent: opt(N) })) }),
  diplomacyGifts: row({ basePoints: I, specialty: opt(obj({ personType: I, extraPoints: I, matchedPoints: I })) }),
  diplomacyLevels: row({ level: I, name: label, battlePoints: I, socialPoints: I }),
  diplomacyDonations: row({ item: maybeItem, battlePoints: I, socialPoints: I }),
  guildLevels: row({ faction: I, level: I, materials: items, guildFunds: Dec, maxFunds: Dec, guildPointLimit: opt(Dec), maxMembers: I, stats }),
  guildTotems: row({ guildLevel: I, name: label, openingFunds: Dec, claimContribution: I, claimLevel: I, effects: list(obj({ slot: I, effectId: I, name: label, durationRaw: opt(I) })) }),
  adventureExchanges: row({ pointsPerTrade: I, tradeLimit: I, item: maybeItem, countPerTrade: I }),
  treasureStages: row({ stage: I, stats, cells: list(obj({ slot: I, item: maybeItem, count: I, rarity: I })) }),
  treasureSchedules: row({ name: label, start: calendar, end: calendar }),
  passSeasons: row({ name: label, start: calendar, end: calendar }),
  passLevels: row({ seasonId: I, level: I, points: I, normalRewardId: nullableId, premiumRewardId: nullableId }),
  passRewards: row({ items }),
  mentorshipStages: row({ isUltraLevel: B, minLevel: I, maxLevel: I, groups: refs, master: reward, disciple: reward }),
  mentorshipQuestGroups: row({ quests: list(row({ questId: I, name: label })) }),
  mentorshipConditionRewards: row({ condition: label, levelRaw: I, master: reward, disciple: reward }),
  marriageLevels: row({ name: label, weddingDays: I, loveExpRaw: Dec, dailyLoveExpRaw: Dec }),
  marriageAnniversaries: row({ year: I, gift: maybeItem }),
  ultraMissions: row({ name: label, rewardPoints: I, targets: list(obj({ slot: I, kind: enm('item', 'monster'), monsterId: nullableId, item: maybeItem, count: I })) }),
  ultraMemberGrades: row({ memberKind: I, grade: I, name: label, stats, effects, skillId: nullableId, skillName: label, maxSkillLevel: opt(I), levelUpPoints: I, gradeUpPoints: I, gradeUpProbabilityRaw: I }),
  ultraOpeningSeals: row({ name: label, quests: list(obj({ slot: I, questId: I, name: label })) }),
  // 锻造／镶嵌成功率加成来源（J#15，兼容追加）。id 是生产者按（来源类型，来源 ID）排序后的序号，只作分页键，不是游戏 ID。
  // 只收客户端有出处的项；没有行 ≠ 没有加成，数值未读出的来源（如外交支持）不出行，不写 0。
  // J#47：appliesTo 的 unknown＝来源没有任何适用范围原文（时尚收集阶段），不是 both，也不是某一侧；界面不得把它算进任何场景。
  successRateBonusSources: row({ source: bonusSource, appliesTo: enm('forge', 'enchant', 'both', 'unknown'),
    // 加算的百分点，十进制字符串（5＝+5%），必须大于 0 且至多两位小数；是否可叠加、叠加后封顶 100% 由界面口径决定，不在此推断。
    addedPercent: positiveDec2, evidence: enm('verified', 'unverified'),
    // 原说明里写加成的那句原文；没有则 null。
    statedText: label, exclusion,
    // J#40（wiki-data#51）：exclusiveGroup＝同组最多生效一个（界面据此防呆，同组不能同时选中）。status：ok＝原文或规则已证；
    // inferred＝按游戏规则推定、待原文或实测（称号单选）；none＝明确没有互斥（value 为 null）；unknown＝未证（value 为 null，**不等于 none**，也不等于可叠加）。
    // 不同组之间是否可叠加看 enchantRateModel.bonusGroups.stackablePairs，没列出的两组不代表可叠加。
    exclusiveGroup: graded(bonusGroup, { inferred: true, absent: ['none'] }),
    // appliesTo 的证据：verified＝适用范围如 appliesTo 所写已证；unverified＝只证了 appliesTo 所写的那一侧（如称号原文只写「镶嵌成功率」，appliesTo 为 enchant，
    // 是否也作用于锻造未证），界面不得把另一侧当生效。appliesTo＝unknown 时恒为 unverified。
    appliesToEvidence: enm('verified', 'unverified') }),
};
