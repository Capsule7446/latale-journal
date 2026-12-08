import { I, N, S, item, opt, list, obj, enm } from './shape.mjs';

const range = obj({ min: I, max: I });
const material = obj({ slot: I, item, count: I });
const slotRef = obj({ slot: I, listId: I });
// 目前只有拼图块 Lv1～10 有游戏内实测证据；新增系列须先证明、再扩这个枚举（属于契约升级）。
const series = enm('puzzleBlockLv1To10');
// 二选一：state 与 slots 绑定。eitherOfSlots 的 slots 是互为二选一的材料槽编号（至少两个；规则 782 为 [1, 2]），两槽原值都保留，不相加；
// none＝该已证系列规则没有二选一（例如只有第一槽的追加规则），不带 slots。
const materialChoice = { anyOf: [
  obj({ state: enm('eitherOfSlots'), slots: { ...list(I), minItems: 2 } }),
  obj({ state: enm('none') })] };
const rejection = { anyOf: [
  obj({ state: enm('rejectedByText'), text: S }),
  obj({ state: enm('notStated'), text: { type: 'null' } })] };
const action = enm('addOption', 'accumulate', 'replace', 'changeGroup', 'advanceOption', 'downgrade', 'remove', 'unverified');

export default {
  enchantOperations: obj({ id: I, label: opt(S), type: I, action,
    prerequisite: obj({ optionType: I, optionClass: I, group: I, level: I, groupCheck: I }), changeGroupCode: I,
    materials: list(material), ely: I, probabilityRange: range, failureCode: I, failureText: opt(S),
    resultOptionId: opt(I), resultState: enm('none', 'resolved', 'missing') }),
  enchantOptions: obj({ id: I, nameTemplate: opt(S), rangeTemplate: opt(S), group: I, level: I,
    initialRange: range, operationRange: range, enchantLimit: I }),
  // 每件装备的镶嵌次数设置（wiki-data#5）；没有配置的装备不出行。适用操作、二选一与适用装备类型见下方 J#15 增补的四个集合。
  // baseSealCount＝ITEM_SEAL._SealCount（按 _SealedItemID 关联），必填。
  // enchantableCount（可镶嵌次数）在 11.2.1.1 里没有已证来源（装备 _EnchantAllow 只是 0/1 开关，_OptionClass 不是次数）：
  // 未证写 null，**绝不写 0**；有已证来源后才写正整数。null 在界面显示「未知」，不是 0 次、也不是不可镶嵌（journal#30）。
  itemEnchantSettings: obj({ id: I, enchantableCount: opt({ ...I, minimum: 1 }), baseSealCount: I }),
  // —— 模拟字段（J#15，兼容追加；不改上方任何集合）——
  // id＝enchantOperations.id。只给已证系列的规则出行；没有行 ≠ 不属于任何系列，更不代表可用或不可用。
  // 二选一只对已证系列成立（拼图块 Lv1～10，读法 B2 补充），series 枚举即其边界：其他系列无法带此标记。
  enchantOperationSeries: obj({ id: I, series, materialChoice }),
  // id＝系列代码（1＝拼图块 Lv1～10）。equipmentOptionTypes 是该系列全部规则行 _Item_OptionType 的并集（装备 _OptionType 取值），
  // 只用于判断“这件装备属于该系列覆盖的类型”；逐条规则是否适用仍看 enchantOperations.prerequisite.optionType 与装备类型相等。
  enchantSeriesEquipment: obj({ id: I, series, equipmentOptionTypes: { ...list(I), minItems: 1 } }),
  // id＝装备道具 ID。optionType 为装备原 _OptionType；rejection 为原文拒绝镶嵌的限制标记（如 40100101 原文拒绝拼图），
  // 拒绝优先于类型覆盖。notStated＝原文没写拒绝，不等于已证允许；没有行＝资料未接入。
  itemEnchantEligibility: obj({ id: I, optionType: I, rejection }),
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
