import { I, N, S, B, item, opt, list, obj, enm, graded, bonusGroup } from './shape.mjs';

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
    resultOptionId: opt(I), resultState: enm('none', 'resolved', 'missing'),
    // J#40（wiki-data#46）：probabilityRange 保留，名称仍是「配置区间」，**不是随机区间**，也不是「只用 max」。
    // 客户端镶嵌窗口显示的成功率是物品实例强化耐久度的函数（见 enchantRateModel），这里给公式的规则行输入：
    // basis＝clientDisplayFormula 时 probabilityRange 的 min／max 与 modifierRaw 按该公式读；其余写 unverified。
    // modifierRaw＝_Probability_Modifier 原值（可为负）；shape＝fixed（min 等于 max，无共用加成时对任何耐久度都是 max）｜
    // durabilityBand（min 小于 max，需要个体输入「当前强化耐久度」，界面不做下限／中点／上限三选一，也不默认取 max）。min 大于 max 是非法行，生产者阻断，不修正。
    probability: obj({ basis: enm('clientDisplayFormula', 'unverified'), modifierRaw: I, shape: enm('fixed', 'durabilityBand') }),
    // 每次操作消耗的强化耐久度（_Consumption_OP_Min／Max 原值）。读法是推定（未证失败时是否同样扣、耐久度到 0 以后怎样）：
    // status 只有 inferred 或 unknown。降级行的值为负且 min 大于 max（如 −1、−5），不排序、不取绝对值。
    durabilityCost: graded(range, { ok: false, inferred: true }) }),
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
  // —— 强化晶石、屏蔽标志与成功率显示模型（J#40：wiki-data#46、#50、#51）——
  // 强化晶石定义（UPGRADE_JEW）。id＝晶石道具 ID（公开道具；没有行 ≠ 不是晶石）。sortRaw＝_Upgrade_sort 原值；
  // sort 是其语义：1 enchant（镶嵌）｜2 forge（装备强化）｜3 refine（燃炼）｜4 spiritTransfer（移灵），其他值（含 0）写 unverified，不猜。
  // enchantBonusRaw＝_Upgrade_proba1（镶嵌加成），forgeBonusRaw＝_Upgrade_proba2（强化加成），都是原值（0 就是 0），单位为百分点是旁证。
  // levelLimit＝_Level_SET；读法「主件自身的角色等级要求不超过它」是推定（status 只有 inferred 或 unknown）。
  enhanceCrystals: obj({ id: I, sortRaw: I, sort: enm('enchant', 'forge', 'refine', 'spiritTransfer', 'unverified'),
    enchantBonusRaw: I, forgeBonusRaw: I, levelLimit: graded(I, { ok: false, inferred: true }) }),
  // 屏蔽标志（DANGER_UP）。id＝主件道具 ID（公开道具）。flagRaw＝_DangerFlag 原值，按位拆成 blocks：value 为 true＝该位置位（屏蔽）。
  // 位 1＝镶嵌窗口屏蔽晶石，位 2＝镶嵌窗口屏蔽共用加成，位 4＝强化窗口不计晶石，位 8＝强化窗口不计共用加成（0x29 号加成）；
  // 每位的证据等级由生产者按核验结果写 ok／inferred（L 节记录位 1、2 的含义当时未证），读不出写 unknown。出现 1／2／4／8 以外的位，生产者应报错，不猜读法。
  // 不在 DANGER_UP 表里的道具没有行：含义见 enchantRateModel.crystals.shieldAbsence。
  itemShieldFlags: obj({ id: I, flagRaw: I, blocks: obj({ enchantStones: graded(B, { inferred: true }), enchantSharedBonus: graded(B, { inferred: true }),
    forgeStones: graded(B, { inferred: true }), forgeSharedBonus: graded(B, { inferred: true }) }) }),
  // 成功率显示模型：**全局一份**，id 恒为 1。已证的是客户端界面显示公式（model／status）；服务端掷骰是否等于显示值**未证**，
  // server 只能是 unproven（必带出，界面须标「按客户端界面显示公式推算」）。
  // 公式：raw＝耐久度 − modifier ＋ b；base＝raw<min 取 min，否则 min(raw, max ＋ b)；shown＝min(100, base ＋ 另一路加成 ＋ 晶石加成)。
  // stages 按顺序给出阶段枚举，不放表达式字符串；b（0x29 号）进入夹取并抬高上限，另一路（0xf 号）与晶石在夹取后加算，封顶 cap。
  // 称号／药水／外交支持各走哪一路未证（bonusRouting＝unproven）：界面不得把 successRateBonusSources 映射到某一路。
  // durabilityInput：区间行需要个体输入——物品实例的强化耐久度（面板文字 ID＝panelLabelStringId）；静态只有生成范围
  // （itemDisplayPanels.durability.range，推定），staticRangeStatus 与它一致。
  // crystals：maxPerWindow＝每次最多放几颗，stacking＝晶石加成相加，consumedOnSuccess＝成功时是否消耗晶石，
  // shieldAbsence＝不在 itemShieldFlags 里的道具视为无屏蔽（DANGER_UP 是完整配置表；不是 0，也不是未接入）；均为推定时写 inferred，读不出写 unknown。
  // bonusGroups.stackablePairs：只列有原文或实测依据、可以叠加的两组（神药组与妙药组）；**没有列出的两组之间不代表可叠加**，也不代表互斥。
  enchantRateModel: obj({ id: enm(1), model: enm('client-display-v1'), status: enm('ok'), server: enm('unproven'),
    durabilityInput: obj({ source: enm('itemInstance'), panelLabelStringId: { ...I, minimum: 1 }, staticRangeStatus: enm('inferred', 'unknown') }),
    stages: { ...list(enm('clampWithBonusInside', 'addBonusAfter', 'addStones', 'cap')), minItems: 1 },
    cap: enm(100), bonusRouting: enm('unproven'),
    crystals: obj({ maxPerWindow: graded({ ...I, minimum: 1 }, { inferred: true }), stacking: graded(enm('additive'), { inferred: true }),
      consumedOnSuccess: graded(B, { inferred: true }), shieldAbsence: graded(enm('noShield'), { inferred: true }) }),
    bonusGroups: obj({ stackablePairs: list(obj({ a: bonusGroup, b: bonusGroup, status: enm('ok', 'inferred') })) }) }),
  // 圣域只列有条件的逐件候选；书只列系列路线，不把形态与规则作笛卡尔积。
  sanctuaryEnchantCandidates: obj({ id: I, operationIds: list(I) }),
  proofBookEnchantFamilies: obj({ id: I, forms: list(item), operationIds: list(I) }),
  equipmentAwakenings: obj({ id: I, kind: I, stageIds: list(I) }),
  equipmentAwakeningStages: obj({ id: I, step: I, poolId: I, countThresholdPercents: list(N), ely: I,
    materials: list(obj({ slot: I, item, count: I, rarityCode: I })) }),
  // reference85（journal#146）：该候选初始范围「最小＋(最大−最小)×0.85，有小数进一位」，整数，生产者算好写入，前端不再算。
  // 它只是对已证范围做算术，不依赖抽取规则，不是几率；范围倒置时为 null。
  equipmentAwakeningPools: obj({ id: I, candidates: list(obj({ id: I, checkCode: I, weight: I,
    type: I, attributeId: I, range, reference85: opt(I), nameTemplate: opt(S), rangeTemplate: opt(S) })) }),
  // 候选配置，不是可执行报价；个体没有通用列表的概率字段。
  puzzleResetCandidates: obj({ id: I, definitionLevel: I, groupId: opt(I), feeBandIds: list(I),
    eligibility: enm('disabledByText', 'listedByText', 'unverified'), fixedLevel: opt(I) }),
  puzzleResetGroups: obj({ id: I, lists: list(slotRef) }),
  puzzleResetLists: obj({ id: I, tiers: list(obj({ slot: I, optionId: I, state: enm('resolved', 'missing'),
    weight: I, listSharePercent: opt(N) })) }),
  puzzleResetFeeBands: obj({ id: I, levels: range, material: opt(item), count: I, elyFactor: I }),
};
