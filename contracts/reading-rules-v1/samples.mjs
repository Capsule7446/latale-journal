// 契约自带的结构样本：只用于校验器与类型测试，证明每个集合的描述符能接受一行合法数据、拒绝典型错误。
// ID 与数值取自 PANELS 验收样例或为占位；文字字段一律用 null，不含任何游戏描述。
// 这些不是游戏资料，不得进入可浏览测试包；可浏览正例仍须来自资料仓库同版本真实输出。
const ref = id => ({ id, state: 'resolved' });
const hidden = { id: null, state: 'excluded' };
const required = value => ({ state: 'required', value });
const none = { state: 'none', value: null };
const unknown = { state: 'unknown', value: null };

// 每个集合一行合法样本；键为集合名。
export const validSamples = {
  itemDisplayPanels: { id: 51000644, nameColor: { red: 255, green: 200, blue: 0 }, typeCode: 1, subtypeCode: 1, kindLabel: null,
    quality: 4, qualityLabel: null,
    requirements: { classes: none, level: required(290), transcendI: unknown, transcendII: required('12.5') },
    statuses: { trade: 'allowed', breakdown: 'unknown', storage: 'forbidden', auction: 'allowed' },
    auctionCategory: { majorId: 1, majorName: null, minorId: 2, minorName: null },
    equipmentEffects: [{ slot: 1, effectId: 250111000 }] },
  equipmentSetMembers: { id: 1, members: [{ slot: 1, item: ref(51000644) }, { slot: 2, item: hidden }] },
  itemAffixCandidates: { id: 160501101, statedMaxLines: null, pools: [{ slot: 1, groupId: 7, lineOrdinal: null, optionIds: [1, 2] }],
    // 体力：锤子 183～1222，重洗卷轴 300～2000，85% = 300 + 1700 × 0.85 = 1745。
    lines: [{ slot: 1, group: 'initial', optionIds: [1], nameTemplate: null, rangeTemplate: null, range: null,
      hammerRange: { min: 183, max: 1222 }, rerollRange: { min: 300, max: 2000 },
      reference85: { value: 1745, basis: 'rerollRangeOfAffix' } }] },
  abyssWashPools: { id: 15, optionIds: [101, 102, 103] },
  itemGrowthLinks: { id: 1224101, refiningRecipeIds: [], routes: [{ slot: 1, recipeId: 9001, kind: 'strengthen', partChange: 'same' }],
    specialUpgrades: [{ slot: 1, result: ref(1224102), probabilityRaw: 5000 }] },
  itemSources: { id: 1224102, entries: [{ slot: 1, how: 'strengthen', source: 'forgeRecipes', sourceId: 9001, count: null, evidence: 'verified' },
    { slot: 2, how: 'mallShop', source: 'clientShopBundles', sourceId: 3, count: 1, evidence: 'unverified' }] },
  itemUses: { id: 1224101, entries: [{ slot: 1, use: 'upgradeMaterial', source: 'forgeRecipes', sourceId: 9001, role: 'material', count: 10, evidence: 'verified' }] },
  breakdownRuleGroups: { id: 404, rules: [{ quality: 1, ruleId: 982 }] },
  gemItemPositions: { id: 160501101, position: 3, linkedPositions: [4, 5], openOrder: 'unverified' },
  gemPositionMembers: { id: 3, gems: [{ slot: 1, item: ref(160501101) }] },
  puppetFashionPacks: { id: 5001, parts: [{ slot: 1, part: 2, item: ref(5002), name: null }, { slot: 2, part: 3, item: null, name: null }] },
  itemEnchantSettings: { id: 160100501, enchantableCount: 5, baseSealCount: 2 },
  itemUseEffects: { id: 186217313, cooldownTenthsOfSecond: 1200, validityHours: 720, grantedSkills: [{ slot: 1, skillId: 10, level: 10 }],
    effects: [{ slot: 1, effectId: 1, effectType: 3, cancelsSameKind: false }, { slot: 2, effectId: 2, effectType: 54, cancelsSameKind: true }],
    statedDurations: [{ slot: 1, statedTenthsOfSecond: 600, comparison: 'conflict' }] },
  battlePetProfiles: { id: 700151842, quality: 3, levelCap: 60, statedLevelCap: 50, growthType: 2, growthTypeLabel: null },
  petPotentials: { id: 700151842, activationMaterials: [{ slot: 1, item: ref(4001), count: 3 }],
    tiers: [{ slot: 1, mode: 'normal', level: 1, attributes: [{ slot: 1, code: 7, unit: 'points', min: 1, max: 5 }] },
      { slot: 2, mode: 'aliceArrow', level: 3, attributes: [] }] },
  petCodexEntries: { id: 88, name: null, attributes: [{ slot: 1, code: 7, unit: 'percentagePoints', value: 3 }], effects: [{ slot: 1, id: 5 }],
    unlockItems: [{ slot: 1, item: ref(4002), count: 1 }] },
  petCodexLinks: { id: 700151842, codexIds: [88] },
  petFormationLinks: { id: 700151842, formations: [{ slot: 1, source: 'petFixedFormations', formationId: 88 }] },
  spiritGrowthForms: { id: 8001, forms: [{ slot: 1, level: 1, formClassId: 11 }, { slot: 2, level: 50, formClassId: 12 }] },
  spiritRebirthSources: { id: 8003, sources: [{ slot: 1, configurationId: 8001 }] },
  itemQuestLinks: { id: 13000035, ownerQuestRaw: null, links: [{ slot: 1, questId: 100, role: 'reward', count: 1, rewardTierId: 7 },
    { slot: 2, questId: 101, role: 'holdRequirement', count: null, rewardTierId: null }] },
  openBoxContents: { id: 4101, keys: [{ slot: 1, item: ref(4102), count: 1 }],
    results: [{ slot: 1, item: ref(4103), count: 2, ely: null }, { slot: 2, item: null, count: 0, ely: 5000 }] },
  itemExchangeResults: { id: 4601, result: ref(4602), count: 1 },
  seedStages: { id: 100001, levels: [{ slot: 1, levelId: 12, gateIds: [3, 4], limit: 20 }] },
  dreamlingFragments: { id: 3101, dreamlingId: 31 },
};

// 典型错误：每条必须被 assertChunk 拒绝。
export const invalidSamples = [
  { collection: 'itemDisplayPanels', why: '没有要求时不能带值',
    row: { ...validSamples.itemDisplayPanels, requirements: { ...validSamples.itemDisplayPanels.requirements, level: { state: 'none', value: 5 } } } },
  { collection: 'itemDisplayPanels', why: '超越Ⅱ最多两位小数',
    row: { ...validSamples.itemDisplayPanels, requirements: { ...validSamples.itemDisplayPanels.requirements, transcendII: required('1.234') } } },
  { collection: 'itemDisplayPanels', why: '四状态缺少破坏',
    row: { ...validSamples.itemDisplayPanels, statuses: { trade: 'allowed', storage: 'allowed', auction: 'allowed' } } },
  { collection: 'itemAffixCandidates', why: '85% 参考值必须是整数并带口径',
    row: { ...validSamples.itemAffixCandidates, lines: [{ ...validSamples.itemAffixCandidates.lines[0], reference85: { value: 1744.5, basis: 'rerollRangeOfAffix' } }] } },
  { collection: 'itemAffixCandidates', why: '85% 口径只能是已定的两种',
    row: { ...validSamples.itemAffixCandidates, lines: [{ ...validSamples.itemAffixCandidates.lines[0], reference85: { value: 1745, basis: 'guess' } }] } },
  { collection: 'itemSources', why: '来源命名空间必须是已声明集合',
    row: { id: 1, entries: [{ slot: 1, how: 'crafting', source: 'monsterDrops', sourceId: 1, count: null, evidence: 'verified' }] } },
  { collection: 'itemSources', why: '读法待证必须明示，不可省略',
    row: { id: 1, entries: [{ slot: 1, how: 'mallShop', source: 'clientShopBundles', sourceId: 3, count: null }] } },
  { collection: 'itemUses', why: '角色只能是主件或材料',
    row: { id: 1, entries: [{ slot: 1, use: 'questSubmit', source: 'quests', sourceId: 1, role: 'reward', count: null, evidence: 'verified' }] } },
  { collection: 'gemItemPositions', why: '开启顺序未证，不能写成已证',
    row: { ...validSamples.gemItemPositions, openOrder: 'verified' } },
  { collection: 'itemUseEffects', why: '说明持续与配置比较结果只能是三种',
    row: { ...validSamples.itemUseEffects, statedDurations: [{ slot: 1, statedTenthsOfSecond: 600, comparison: 'same' }] } },
  { collection: 'itemUseEffects', why: '冷却缺失写 null，不写成字符串',
    row: { ...validSamples.itemUseEffects, cooldownTenthsOfSecond: '' } },
  { collection: 'petPotentials', why: '潜力分组只有普通激活与爱丽丝之矢',
    row: { ...validSamples.petPotentials, tiers: [{ slot: 1, mode: 'other', level: 1, attributes: [] }] } },
  { collection: 'itemQuestLinks', why: '关系角色必须是已定五种',
    row: { id: 1, ownerQuestRaw: null, links: [{ slot: 1, questId: 1, role: 'drop', count: null, rewardTierId: null }] } },
  { collection: 'puppetFashionPacks', why: '非公开部件的道具引用必须是 null，不能带 excluded 之外的空 ID',
    row: { id: 1, parts: [{ slot: 1, part: 1, item: { id: 5, state: 'excluded' }, name: null }] } },
  { collection: 'itemEnchantSettings', why: '次数缺失不能省略字段',
    row: { id: 1, enchantableCount: 5 } },
];
