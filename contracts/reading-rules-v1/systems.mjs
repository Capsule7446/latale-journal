import { I, N, S, B, Dec, item, opt, list, obj, enm } from './shape.mjs';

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
// 来源：道具（经本包公开道具字典引用）｜称号 TITLE.ID｜外交支持 DIPLOMACY_SUP.ID｜效果 ID。命名空间由 kind 决定。
const bonusSource = { anyOf: [obj({ kind: enm('item'), item }), obj({ kind: enm('title', 'diplomacySupport', 'effect'), sourceId: { ...I, minimum: 1 } })] };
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
  diplomacyRewards: row({ groups: refs }),
  diplomacyRewardGroups: row({ totalWeight: I, itemShares: list(obj({ item, weight: I, withinGroupPercent: opt(N) })), entries: list(row({ item: maybeItem, minCount: I, maxCount: I, weight: I, withinGroupPercent: opt(N) })) }),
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
  successRateBonusSources: row({ source: bonusSource, appliesTo: enm('forge', 'enchant', 'both'),
    // 加算的百分点，十进制字符串（5＝+5%），必须大于 0 且至多两位小数；是否可叠加、叠加后封顶 100% 由界面口径决定，不在此推断。
    addedPercent: positiveDec2, evidence: enm('verified', 'unverified'),
    // 原说明里写加成的那句原文；没有则 null。
    statedText: label, exclusion }),
};
