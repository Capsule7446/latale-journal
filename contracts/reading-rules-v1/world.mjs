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
// 美容抽取占比（J#14，读法 wiki-data D5～D8）：只给配置权重原值和同组权重和，占比 = 权重 ÷ 权重和，由界面计算。
// 三态分开：weighted（有权重）｜noWeight（配置权重为 0，不在随机池里，不是 0%）｜unknown（权重缺失或分母读不出，不输出占比）。
// basis 恒为 inferred：推算、非公告，不是游戏公告或实测概率；三个假设见 README「美容概率口径」。
const positive = { ...I, minimum: 1 };
const rank3 = { ...I, minimum: 1, maximum: 3 };
const inferredDraw = fields => ({ anyOf: [obj({ state: enm('weighted'), basis: enm('inferred'), ...fields }),
  obj({ state: enm('noWeight') }), obj({ state: enm('unknown') })] });
// J#50（装扮七类公共字段，读法见 README「J#50 修订」）：
// fashionScore＝时尚值（FASHION_BASIC_SCORE 1 型行 _levelscore ＋ 本款 _Quality），null＝查不到，不写 0；
// renewal＝焕新值（2 型行）：美容、名片按券计（见 fashionRenewalItems），本行恒为 null；其余五类查不到也是 null；
// listOrder＝游戏列表顺序（正整数，null＝未读出，界面按 id）；isDefault＝基础款／基本款（装扮页不列）。
const nonnegative = { ...I, minimum: 0 };
const fashionFields = renewal => ({ fashionScore: opt(nonnegative), renewal, listOrder: opt(positive), isDefault: B });
const renewalPerValue = opt(nonnegative), renewalPerCoupon = { type: 'null' };
// 兑换之外的副本获取方式（J#50）：method 只有 flipCard（翻牌表 INDUN_PASSREWARD 对得上）；对不上（只有 INDUN_ITEM 的道具与副本关系，
// 分不出翻牌还是 Boss 掉落，也没有概率）时 method、passRewardId、cardTypeRaw、probabilityRaw 四项都是 null，不写 0。
const dungeonSource = { anyOf: [
  obj({ slot: I, dungeonId: I, method: enm('flipCard'), passRewardId: I, cardTypeRaw: I, probabilityRaw: I }),
  obj({ slot: I, dungeonId: I, method: { type: 'null' }, passRewardId: { type: 'null' }, cardTypeRaw: { type: 'null' }, probabilityRaw: { type: 'null' } })] };
// 激活券槽之间的关系：none＝没有非零槽；single＝只有一张；unverified＝有两张，「都要」还是「任选一」未证。
// 枚举就是已证边界：证明后才能加 allOf／anyOf（升级契约）。conRaw 是原表 *_RequireItem_Con 原值，null＝资料没有该列。
const activationKind = obj({ kind: enm('none', 'single', 'unverified'), conRaw: opt(I) });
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
  // J#50：locations＝NPC 摆放位置（MAPEVENT._EventType＝1，按 NPC 编号；同一 NPC 可有多处，没有摆放写空数组，不是「不在游戏里」）。
  // eventId＝mapEvents 行 ID；location 沿用 mapEvents 的坐标；mapName＝地图名，对不上地图名表时为 null（11.2.1.1 里 1,322 处只对上 812 处），不写空串、不按相邻图补。
  npcs: row({ name: text, menus: slotted({ type: I, targetId: id, kind: enm('talk','trade','quest','portal','exchange','other'), label: text }),
    locations: slotted({ eventId: I, location, mapName: text }) }),
  npcDialogues: row({ speaker: text, message: text }),
  npcTradeLists: row({ groups: ids }), npcTradeGroups: row({ entries: ids, buyFactor: N }),
  npcTradeGoods: row({ item: maybeItem, count: I, rarity: I, sellFactor: N }),
  npcExchangeLists: row({ groups: ids }), npcExchangeGroups: row({ rewardType: I, name: text, conditions: requirements,
    materials: costs, costEly: I, entries: opt(ids) }),
  npcExchangeGoods: row({ item: maybeItem, count: I, rarity: I, materials: costs, costElyRaw: text, conditions: requirements }),

  // 任务栏与种子（wiki-data#7、#9）。id 为道具 ID。holdRequirement 是持有要求，不等于扣除，界面不并入四组。
  // R3（#32）：rank＝奖励档次序 1～3（quests-v1 itemLinks 的 rank 同义，来自 QUEST._Rank{n}_ID1 的 n），只有 reward 带，其他角色为 null；
  // rewardTierId 仍是奖励档行号（questRewardTiers 行 ID）。holdRequirement 早已在枚举里，与 consume 分开；见 README「R3 修订」。
  itemQuestLinks: row({ ownerQuestRaw: id, links: slotted({ questId: I,
    role: enm('acquireOnAccept','goal','consume','reward','holdRequirement'), count: opt(I), rewardTierId: id, rank: opt(rank3) }) }),
  // 开包只给内容，不含机率；钥匙有才有行。
  // R3（#32）：results[].group＝来源行组号（同一 GAMBLE_REWARD 行的多件与行内 Ely 同组，从 1 起按来源行序；不同组之间的关系——全得／抽一——未证）。
  // boxCount＝箱子自身在 GAMBLE 消耗槽里的数量（_Consumption_ITEMCount，箱子 ID 与行 ID 相同的那个槽）；没有 GAMBLE 行时 null。
  openBoxContents: row({ keys: costs, boxCount: opt(positive), results: slotted({ group: positive, item: maybeItem, count: I, ely: id }) }),
  // R3（#32）：ITEM_INTERCHANGE 只有（_Item_ExchangeID，_Item_TargetID）两列，没有数量来源。count 可空：null＝未证（11.2.1.1 全部为 null），绝不写占位 1。
  itemExchangeResults: row({ result: maybeItem, count: opt(positive) }),
  // 种子关卡（PLANTTOLLGATE）：编号为原值。
  seedStages: row({ levels: slotted({ levelId: I, gateIds: list(I), limit: id }) }),

  worldBosses: row({ name: text, mode: text, mechanic: text, monsterId: id, eventId: id, portalId: id, dungeonId: id, weekRaw: text, weight: I, bossEffects: ids, playerEffects: ids, rewards: pointRewards }),
  worldBossRanks: row({ rank: I, rewards }),
  towerFloors: row({ name: text, floor: I, dungeonId: I, goals, entryEffects: ids, clearRewards: pointRewards, weeklyRewards: pointRewards }),
  towerRanks: row({ rank: I, seasonRewards: rewards, weeklyRewards: rewards }),
  weeklyChallengeSteps: row({ difficultyType: I, step: I, candidates: slotted({ detailId: I, weight: I }) }),
  weeklyChallengeDetails: row({ name: text, levelText: text, description: text, detail: text, type: I, goals, points: I, bonusPoints: I, rewards: pointRewards }),

  // gender 是原码；genderLabel 只在码 1、2 且有标签时给（GLOBAL_STRING），码 0＝不限是界面固定文字，标签为 null。
  // styleDraw：随机到本款，分母是同（部位、等级、性别）组全部配置行，不只公开款式。colorDraw：本款各色权重和。
  // 不公开的颜色道具 colors[].item 只给 excluded，不含测试名。
  beautyStyles: row({ name: text, gender: I, genderLabel: text, part: I, position: I, category: I, categoryName: text, mainItem: maybeItem, mainAppearance: beautyPart, icon, quality: I, probabilityRaw: I,
    styleDraw: inferredDraw({ weightRaw: positive, groupWeightSum: positive, groupCount: positive }),
    shiningHairDisplayScore: id, colors: slotted({ item, appearance: beautyPart, name: text, weightRaw: I }),
    colorDraw: inferredDraw({ weightSumRaw: positive }),
    dItems: costs, pItems: costs, activationRelations: obj({ temporary: activationKind, permanent: activationKind }),
    randomColorItem: maybeItem, randomColorId: id, ...fashionFields(renewalPerCoupon) }),
  beautyDyeOptions: row({ name: text, mainItem: maybeItem, requiredItem: maybeItem, randomRequiredItem: maybeItem,
    colors: slotted({ item, name: text, showFlag: I, mayRandom: I, weightRaw: I }) }),
  // J#50：decorations 同时装伤害数字与脚底特效（type 区分），description＝DECORATE._Description（空串写 null）。
  decorations: row({ name: text, description: text, type: I, subtype: I, quality: I, icon, activationItem: maybeItem, count: I, footEffectId: id,
    ...fashionFields(renewalPerValue) }),
  // J#50：subtype＝DECORATE_MOTION._SubType（游戏的普通／稀有／闪耀，1～3），motionTab＝_Motion_Tab（11.2.1.1 全是 1＝坐下）。
  motionDecorations: row({ name: text, description: text, type: I, subtype: I, motionTab: I, icon, activationItem: maybeItem, eventItem: maybeItem, count: I, quality: I,
    motions: list(obj({ action: enm('SIT_DOWN','SIT_DOWN_WAIT','STAND_UP','STAND','STANDLOOP'), motionId: id, effectGroupId: id })),
    ...fashionFields(renewalPerValue) }),
  // J#50：draw＝抽取到本款的占比：同子类（category）、闪耀（randomType 2）、view＝1 的池，weightRaw＝本款 _probility，groupWeightSum＝池权重和，groupCount＝池款数。
  // 不在池里（基本款、view 不为 1）写 noWeight；读不出写 unknown。与 beautyStyles.styleDraw 同三态、同口径（推算，不是公告）。
  nameCardAppearances: row({ category: I, randomType: I, view: I, icon, quality: I, probabilityRaw: I, dItems: costs, pItems: costs,
    draw: inferredDraw({ weightRaw: positive, groupWeightSum: positive, groupCount: positive }), ...fashionFields(renewalPerCoupon) }),
  // J#50：tab＝VEHICLE._Vehicle_Tab（1／2／3，游戏页签普通／稀有／闪耀），quality＝VEHICLE._Quality（时尚值加成）。
  mountAppearances: row({ name: text, description: text, icon, activationItem: maybeItem, eventItem: maybeItem, count: I,
    gradeId: id, motionTypeId: id, skills: slotted({ skillId: I, level: I }), tab: I, quality: I, ...fashionFields(renewalPerValue) }),
  mountGrades: row({ name: text, attributes: slotted({ type: I, value: I }) }),
  // J#50：description＝WEAPON_SKIN._Description（空串写 null）。
  weaponAppearances: row({ name: text, description: text, icon, groupId: id, category: I, activationItem: maybeItem, count: I,
    eventItem: maybeItem, extraItem: maybeItem, motionTypes: ids, quality: I, ...fashionFields(renewalPerValue) }),
  // J#50：武器类型 41 组。id＝WEAPON_SKIN_GROUP_ICON._WeaponSkinGroupID（weaponAppearances.groupId 指向它），name＝_WeaponSkinGroup_String，
  // listOrder＝该表 _RowId（下拉顺序）。WEAPON_SKIN_GROUP(_CN) 的数字列是职业可用标记，不是类型名，不导出。
  weaponSkinGroups: row({ name: text, listOrder: positive }),
  // J#50：按券计的焕新值（FASHION_CHANGE_SCORE，45 行）。id＝券道具 ID（经公开道具字典，非公开券不出行），sourceRowId＝原表 _RowId，
  // renewal＝_ItemScore，useWayLabel＝_UseWay 原文（美容发型、美容脸型、美容肤色、美容换色、个人名片、时装幻化）。
  // 没有行＝查不到这张券的焕新值（11.2.1.1 美容用到 72 种券里 35 种不在表里），界面写「—」，不是 0。
  fashionRenewalItems: row({ sourceRowId: positive, item, renewal: nonnegative, useWayLabel: text }),
  // J#50：副本获取（翻牌）。id＝道具 ID；每条 slot 是一个能获得它的副本，method 等字段见 dungeonSource 的说明。
  dungeonPassRewards: row({ sources: list(dungeonSource) }),
  fashionCollectionRewards: row({ category: I, missionKind: I, missionIds: ids, goal: text, threshold: I, statusType: I, statusValue: I, rewards }),
  fashionStageRewards: row({ name: text, threshold: I, statusType: I, statusValue: I, rewards }),
};
