import { I, N, S, B, Dec, item, opt, list, obj, enm } from './shape.mjs';

const row = fields => obj({ id: I, ...fields });
const slotted = fields => list(obj({ slot: I, ...fields }));
const id = opt(I), text = opt(S), maybeItem = opt(item);
const ids = slotted({ targetId: I });
const requirements = slotted({ type: I, code: I, value1: text, value2: text, itemValue: maybeItem });
const costs = slotted({ item, count: I });
const rewards = slotted({ item, count: I, rarity: I });
const pointRewards = slotted({ item, count: I, rarity: I, point: I });
const goals = slotted({ type: I, targetId: id, count: I });
const icon = obj({ resourceId: id, index: I });
const beautyPart = opt(obj({ category: I, number: I, color: I, position: I }));
const fragment = { stage: I, group: I, piece: I };
const point = { x: I, y: I, full: opt(obj({ x: I, y: I })) };
const location = obj({ ...fragment, ...point });
const spawn = { monsterId: id, ...fragment, start: obj(point), end: obj(point), count: I, respawnMinRaw: I, respawnMaxRaw: I };

export default {
  dungeons: row({ name: text, category: I, entryStage: I, entryGroup: I, portalId: id, sharedGroupId: id,
    memberLimit: I, countLimit: I, timeLimit: I, openLevel: I, openUltraLevel: I, previewLevel: I, previewUltraLevel: I,
    requirements, costItem: maybeItem, costEly: I, farmGroupId: id,
    difficulties: slotted({ ratioId: id, description: text, lootHintId: id, requiredUltraLevel: I }) }),
  dungeonLimitGroups: row({ name: text, countLimit: I }),
  // Ratios and *_Add parameters are kept separate from monster base values. Only the documented
  // nonnegative display model scales them; having two HP inputs does not establish a boss branch.
  dungeonDifficultyRatios: row({ mobHp: I, bossHp: I, attack: I, element: I, defense: I, luck: I, armor: I, parry: I, physicalMin: I, physicalMax: I,
    magicMin: I, magicMax: I, guardAdd: I, physicalDodgeAdd: I, magicDodgeAdd: I, tenacity: I }),
  monsters: row({ name: text, level: I, hp: Dec, damageType: I, attack: I, element: I, defense: I, luck: I, guard: I,
    armor: I, parry: I, tenacity: I, physicalMin: I, physicalMax: I, magicMin: I, magicMax: I, physicalDodge: I, magicDodge: I, freezeResistance: I }),
  dungeonLootHints: row({ dungeonId: id, entries: slotted({ item, description: text }) }),
  dungeonMissions: row({ dungeonId: id, mapGroup: I, gate: I, requirements, goals, results: slotted({ type: I, targetId: id }) }),
  dungeonFarms: row({ farmGroupId: I, difficulty: I, monsterGroupId: id, characterCount: I, points: I, requirements }),
  dungeonFarmMonsters: row({ groupId: I, monsterId: id, count: I }),
  questMonsterDrops: row({ entries: slotted({ item, probabilityRaw: I }) }),

  mapGroups: row({ name: text, stage: I, group: I, width: I, height: I, count: I, link: I }),
  mapEvents: row({ name: text, type: I, subtype: I, targetId: id, location,
    entranceBounds: obj({ left: I, top: I, right: I, bottom: I }), landingId: id, requirements, costItem: maybeItem,
    dungeonId: id, activityId: id, dynamicCreate: I, serverChange: I, portalTimeCount: I, countRaw: I }),
  portalLandings: row({ location }),
  stoneTowers: row({ savePointId: I, location, prompt: text, accept: text, decline: text, waypoint: opt(obj({ id: I, name: text,
    ranks: slotted({ requirements, costItem: maybeItem, count: I }),
    effects: slotted({ effectId: I, configured: B, description: text, requirements: opt(requirements) }) })) }),
  fixedMonsterSpawns: row({ ...spawn, difficultyType: I }), randomMonsterSpawns: row(spawn),
  npcPortalLists: row({ entries: ids }), npcPortalOptions: row({ name: text, destinationId: id, requirements, costItem: maybeItem, costEly: I }),

  quests: row({ name: text, completeNpcId: id, remote: I, conditions: requirements,
    questChecks: slotted({ targetId: id, count: id, kind: enm('self','state','prerequisite','unresolved') }), prerequisiteIds: list(I),
    acquisition: rewards, acquisitionEffects: ids, goals: slotted({ type: I, targetId: id, item: maybeItem, count: I }),
    consumption: costs, rewardRanks: slotted({ targetId: id, conditions: requirements }) }),
  explicitQuestSuccessors: row({ successorId: I, sourceExists: B, targetExists: B }),
  npcQuestLists: row({ quests: ids }), questRewardTiers: row({ experienceRaw: text, ely: I, items: rewards, effects: ids }),
  npcs: row({ name: text, menus: slotted({ type: I, targetId: id, kind: enm('talk','trade','quest','portal','exchange','other'), label: text }) }),
  npcDialogues: row({ speaker: text, message: text }),
  npcTradeLists: row({ groups: ids }), npcTradeGroups: row({ entries: ids, buyFactor: N }),
  npcTradeGoods: row({ item: maybeItem, count: I, rarity: I, sellFactor: N }),
  npcExchangeLists: row({ groups: ids }), npcExchangeGroups: row({ rewardType: I, name: text, conditions: requirements,
    materials: costs, costEly: I, entries: opt(ids) }),
  npcExchangeGoods: row({ item: maybeItem, count: I, rarity: I, materials: costs, costElyRaw: text, conditions: requirements }),

  // 任务栏与种子（wiki-data#7、#9）。id 为道具 ID。holdRequirement 是持有要求，不等于扣除，界面不并入四组。
  itemQuestLinks: row({ ownerQuestRaw: id, links: slotted({ questId: I,
    role: enm('acquireOnAccept','goal','consume','reward','holdRequirement'), count: opt(I), rewardTierId: id }) }),
  // 开包只给内容，不含机率；钥匙有才有行。
  openBoxContents: row({ keys: costs, results: slotted({ item: maybeItem, count: I, ely: id }) }),
  itemExchangeResults: row({ result: maybeItem, count: I }),
  // 种子关卡（PLANTTOLLGATE）：编号为原值。
  seedStages: row({ levels: slotted({ levelId: I, gateIds: list(I), limit: id }) }),

  worldBosses: row({ name: text, mode: text, mechanic: text, monsterId: id, eventId: id, portalId: id, dungeonId: id, weekRaw: text, weight: I, bossEffects: ids, playerEffects: ids, rewards: pointRewards }),
  worldBossRanks: row({ rank: I, rewards }),
  towerFloors: row({ name: text, floor: I, dungeonId: I, goals, entryEffects: ids, clearRewards: pointRewards, weeklyRewards: pointRewards }),
  towerRanks: row({ rank: I, seasonRewards: rewards, weeklyRewards: rewards }),
  weeklyChallengeSteps: row({ difficultyType: I, step: I, candidates: slotted({ detailId: I, weight: I }) }),
  weeklyChallengeDetails: row({ name: text, levelText: text, description: text, detail: text, type: I, goals, points: I, bonusPoints: I, rewards: pointRewards }),

  beautyStyles: row({ name: text, gender: I, part: I, position: I, category: I, categoryName: text, mainItem: maybeItem, mainAppearance: beautyPart, icon, quality: I, probabilityRaw: I,
    shiningHairDisplayScore: id, colors: slotted({ item, appearance: beautyPart, name: text, weightRaw: I }), dItems: costs, pItems: costs, randomColorItem: maybeItem, randomColorId: id }),
  beautyDyeOptions: row({ name: text, mainItem: maybeItem, requiredItem: maybeItem, randomRequiredItem: maybeItem,
    colors: slotted({ item, name: text, showFlag: I, mayRandom: I, weightRaw: I }) }),
  decorations: row({ name: text, type: I, subtype: I, quality: I, icon, activationItem: maybeItem, count: I, footEffectId: id }),
  motionDecorations: row({ name: text, description: text, type: I, icon, activationItem: maybeItem, eventItem: maybeItem, count: I, quality: I,
    motions: list(obj({ action: enm('SIT_DOWN','SIT_DOWN_WAIT','STAND_UP','STAND','STANDLOOP'), motionId: id, effectGroupId: id })) }),
  nameCardAppearances: row({ category: I, randomType: I, view: I, icon, quality: I, probabilityRaw: I, dItems: costs, pItems: costs }),
  mountAppearances: row({ name: text, description: text, icon, activationItem: maybeItem, eventItem: maybeItem, count: I,
    gradeId: id, motionTypeId: id, skills: slotted({ skillId: I, level: I }) }),
  mountGrades: row({ name: text, attributes: slotted({ type: I, value: I }) }),
  weaponAppearances: row({ name: text, icon, groupId: id, category: I, activationItem: maybeItem, count: I,
    eventItem: maybeItem, extraItem: maybeItem, motionTypes: ids, quality: I }),
  fashionCollectionRewards: row({ category: I, missionKind: I, missionIds: ids, goal: text, threshold: I, statusType: I, statusValue: I, rewards }),
  fashionStageRewards: row({ name: text, threshold: I, statusType: I, statusValue: I, rewards }),
};
