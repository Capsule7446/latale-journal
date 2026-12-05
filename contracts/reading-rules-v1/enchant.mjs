import { I, N, S, item, opt, list, obj, enm } from './shape.mjs';

const range = obj({ min: I, max: I });
const material = obj({ slot: I, item, count: I });
const slotRef = obj({ slot: I, listId: I });
const action = enm('addOption', 'accumulate', 'replace', 'changeGroup', 'advanceOption', 'downgrade', 'remove', 'unverified');

export default {
  enchantOperations: obj({ id: I, label: opt(S), type: I, action,
    prerequisite: obj({ optionType: I, optionClass: I, group: I, level: I, groupCheck: I }), changeGroupCode: I,
    materials: list(material), ely: I, probabilityRange: range, failureCode: I, failureText: opt(S),
    resultOptionId: opt(I), resultState: enm('none', 'resolved', 'missing') }),
  enchantOptions: obj({ id: I, nameTemplate: opt(S), rangeTemplate: opt(S), group: I, level: I,
    initialRange: range, operationRange: range, enchantLimit: I }),
  // 每件装备的镶嵌次数设置（wiki-data#5）；没有配置的装备不出行。适用操作、二选一与适用装备类型归 J#15。
  itemEnchantSettings: obj({ id: I, enchantableCount: I, baseSealCount: I }),
  // 圣域只列有条件的逐件候选；书只列系列路线，不把形态与规则作笛卡尔积。
  sanctuaryEnchantCandidates: obj({ id: I, operationIds: list(I) }),
  proofBookEnchantFamilies: obj({ id: I, forms: list(item), operationIds: list(I) }),
  equipmentAwakenings: obj({ id: I, kind: I, stageIds: list(I) }),
  equipmentAwakeningStages: obj({ id: I, step: I, poolId: I, countThresholdPercents: list(N), ely: I,
    materials: list(obj({ slot: I, item, count: I, rarityCode: I })) }),
  equipmentAwakeningPools: obj({ id: I, candidates: list(obj({ id: I, checkCode: I, weight: I,
    type: I, attributeId: I, range, nameTemplate: opt(S), rangeTemplate: opt(S) })) }),
  // 候选配置，不是可执行报价；个体没有通用列表的概率字段。
  puzzleResetCandidates: obj({ id: I, definitionLevel: I, groupId: opt(I), feeBandIds: list(I),
    eligibility: enm('disabledByText', 'listedByText', 'unverified'), fixedLevel: opt(I) }),
  puzzleResetGroups: obj({ id: I, lists: list(slotRef) }),
  puzzleResetLists: obj({ id: I, tiers: list(obj({ slot: I, optionId: I, state: enm('resolved', 'missing'),
    weight: I, listSharePercent: opt(N) })) }),
  puzzleResetFeeBands: obj({ id: I, levels: range, material: opt(item), count: I, elyFactor: I }),
};
