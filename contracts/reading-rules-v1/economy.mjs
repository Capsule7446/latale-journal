import { I, S, B, Dec, Dec2, item, opt, list, obj, enm, requirement, graded, rgb, textSegments } from './shape.mjs';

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

// —— 道具详情标签（PANELS）补充集合 ——
// 以下集合除特别说明外，id 为公开道具 ID；没有记录的道具不出行（行不存在 ≠ 游戏里没有）。
const range = obj({ min: I, max: I }), maybeItem = opt(item);
const permission = enm('allowed', 'forbidden', 'unknown');
const evidence = enm('verified', 'unverified');
// 初始词条的逐档数值（journal#128）：optionIds 里每个等级一项，不在 tiers 里的 optionId 没有这三个值（宝石锤子／重洗行、指定词条行 tiers 为空表）。
//   reference85：该档初始范围「最小＋(最大−最小)×0.85，有小数进一位」，生产者算好写入；范围倒置或未知为 null。它不是几率。
//   listSharePercent（档内占比）：该档权重 ÷ 同一候选列表内全部档权重之和 × 100，不取整；列表有断链、负权重或总和为 0 时为 null。
//     只是配置权重的占比，客户端不读这张表，权重是否就是服务端的抽中几率未证。
//   spawnPercent（刷出）：这一档在整张候选表里出现的百分比＝listSharePercent ÷ 该词条组的候选列表数。basis 记录前提：
//     equalChoiceAmongLists＝先在组内各列表间等概率选一个（推定，未证），再按档权重选档。任一前提缺失（占比为 null、组有断链或空池）为 null。
const affixTier = obj({ optionId: I, reference85: opt(I), listSharePercent: opt({ type: 'number' }),
  spawnPercent: opt(obj({ value: { type: 'number' }, basis: enm('equalChoiceAmongLists') })) });
const affixLine = obj({ slot: I, group: enm('initial', 'designated'), optionIds: list(I), nameTemplate: opt(S), rangeTemplate: opt(S),
  // range 为 null：武器只给词条名，或范围未知；不写 0。锤子打出范围与重洗卷轴范围分开保存。
  range: opt(range), hammerRange: opt(range), rerollRange: opt(range),
  reference85: opt(obj({ value: I, basis: enm('rerollRangeOfAffix', 'candidateRangeOfWholeItem') })),
  tiers: list(affixTier) });
// 组与第几条词条的对应未证：lineOrdinal 为 null 表示未证，不是第 0 条。
const affixPool = obj({ slot: I, groupId: I, lineOrdinal: opt(I), optionIds: list(I) });
// 面板颜色项（panelColors）：unknown 时 value 为 null、source 为 notFound；ok／inferred 带 RGB 与出处类别。
const colorSource = enm('clientToolTipConstant', 'clientQualitySwitch', 'clientGlobalConstant');
const colorEntry = { anyOf: [obj({ status: enm('ok'), value: rgb, source: colorSource }), obj({ status: enm('inferred'), value: rgb, source: colorSource }),
  obj({ status: enm('unknown'), value: { type: 'null' }, source: enm('notFound') })] };
const sourceNamespace = enm('forgeRecipes', 'abyssRefiningRecipes', 'craftingRecipes', 'specialCraftingRecipes', 'openBoxContents', 'quests',
  'npcTradeGoods', 'npcExchangeGoods', 'magicHouseOffers', 'magicHouseLegacyOffers', 'breakdownRules', 'abyssBreakdownRules', 'beautyStyles', 'clientShopBundles',
  // R2（journal#31）：商城隐藏行、GIFT_INFO 礼包事件。
  'clientShopHiddenBundles', 'giftInfoEvents');

export default {
  forgeRecipes: row({ mainItem: item, mainQualityCheck: I, result: opt(item), materials: qualityMaterials, conditions,
    probability: obj({ openCode: I, minRaw: I, maxRaw: I, modifierRaw: I,
      state: enm('closed', 'invalid', 'open'), configuredRangePercent: opt(obj({ min: I, max: I })) }),
    // losses（J#40，wiki-data#50）：失败损失位 hintCode 按位拆成语义字段（位 1 原件、位 2 材料、位 4 晶石），value＝该位是否置位（失败时损失）。
    // 位语义的证据等级由生产者按核验结果写 ok／inferred；读不出写 unknown，不写 false。hintCode 原值仍保留。
    failure: obj({ hintCode: I, hint: opt(S), result: opt(item), extra: opt(obj({ item, count: I })),
      losses: obj({ mainItem: graded(B, { inferred: true }), materials: graded(B, { inferred: true }), crystals: graded(B, { inferred: true }) }) }),
    // J#72（wiki-data#65，读法见 wiki-data docs/forge-condition-evidence.md，证据等级 inferred）：requirements＝从 conditions 读出的角色等级与超越等级，
    // conditions 原值照留。读法：条件 1／365＝角色等级（Value1＞0、Value2＝0）；1／578＝超越等级，Value1＜10000 为超越Ⅰ（整数），≥10000 为超越Ⅱ，
    // 取 LIMIT_EXP2 的 _SLv_String 原文（与 itemDisplayPanels.requirements.transcendII 同口径，原样写、不去尾零）。客户端没有读这两列的代码，
    // 读法来自与道具要求共用写法加全量互证，所以只有 inferred，没有 ok。
    // status：inferred＝读出；none＝配方没有该条件槽（不是 0）；unknown＝歧义或读不出（如角色等级槽 Value1＝0，11.2.1.1 里 202 条），**不写 0、不补值**。
    // 非 inferred 时 value（及 stage）一律为 null。其他条件槽（如 4／1）不读，只在 conditions 里保留。
    requirements: obj({
      characterLevel: graded({ ...I, minimum: 1 }, { ok: false, inferred: true, absent: ['none'] }),
      transcend: { anyOf: [
        obj({ status: enm('inferred'), stage: enm('I'), value: Dec }),
        obj({ status: enm('inferred'), stage: enm('II'), value: Dec2 }),
        obj({ status: enm('none', 'unknown'), stage: { type: 'null' }, value: { type: 'null' } })] } }) }),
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
  // R2（journal#31）。id＝CASH_SHOP 行 ID，只收 _CategoryView≠1 的行（商城目录不显示；与 clientShopBundles 的行互不重叠）。
  // 不是商城实价或库存；是否真的在售未证，所以指向这里的 itemSources 条目 evidence 一律 unverified。
  clientShopHiddenBundles: row({ name: opt(S), contents: qualityMaterials }),
  // R2（journal#31）。id＝GIFT_INFO._RowId；eventGroup＝_EventGroup；subject／description＝_Subject／_Description 原文；
  // items＝_ItemID…_ItemID5（空槽不出，quality＝_ItemRare 原值），ely＝_Ely；endTimeRaw＝_EndTime 原值，单位未证，不换算。
  // 这是礼包事件配置，不证明玩家能领取；指向这里的 itemSources 条目 evidence 一律 unverified。
  giftInfoEvents: row({ eventGroup: I, subject: opt(S), description: opt(S), items: qualityMaterials, ely: I, endTimeRaw: I }),

  // 「展示」面板（wiki-data#2）。属性行沿用 itemEconomyDetails.attributes + equipmentStatFormats（含 ‰ 单位）与 itemDirectAttributes，不在此重复。
  // 要求与四状态取自同一快照，和 items-v1 的搜索字段各自独立；两包不拼装。
  itemDisplayPanels: row({
    nameColor: opt(obj({ red: I, green: I, blue: I })),
    typeCode: I, subtypeCode: I, kindLabel: opt(S),
    // J#53（wiki-data#64）：**每件道具**都导出 quality（ITEM._RareLimit 原值，11.2.1.1 只有 1～5；游戏对 [其它] 道具也写「品质：普通」，
    // 非装备类是推定）。不再只限装备栏。null＝_RareLimit 读不出（不是「不显示」，更不是 0），界面写「—」。qualityLabel 是品质名（如「普通」），
    // 完整行文字「品质：普通」取 panelStrings.quality。
    quality: opt(I), qualityLabel: opt(S),
    // J#40（wiki-data#42）：rows＝游戏**按槽序**绘制的全部要求行（没有固定的「职业→等级→超越」顺序，同类重复照实保留），数组顺序即槽序；
    // 含上面四项契约已表达的类型，也含契约未表达但面板仍会画的类型（type／code 是要求类型与要求值原值）。label 是要求原文标签：
    // ok＝名称表有原文（value 为文字）；noText＝名称表缺（面板会画这一行但表里没有文字）；notDrawn＝该类型面板不绘制；unknown＝未读出。
    // transcendII 是 LIMIT_EXP2 的原文（两位小数），**原样写，不去尾零**（"12.50" 不得写成 "12.5"）。
    requirements: obj({ classes: requirement(list(I)), level: requirement(I), transcendI: requirement(I), transcendII: requirement(Dec2),
      // J#53（wiki-data#64）：每行带 value＝ITEM._RequireN_Value1／Value2 **原值**（任何类型都有，类型 1／3 等契约四项没覆盖的行也有）。
      // range 只给「值是等级区间」的行：1／3 与 1／365（限制级别）、1／578（所需超越等级）——客户端对这几类按下限▲、上限▼拼写（评审记录第二十一节，已证）；
      // min＝Value1，max＝Value2（Value2 为 0＝没有上限，写 null，**不是上限 0**；库里 47 个要求槽的 _Value2 是空串，按 0 读，推定）。其他类型（职业、道具、技能……）的 Value1／Value2 含义因类型而异，
      // 契约不解释，range 写 null，界面只能按 label 原文标签显示，取值不明时写「—」。value1／value2 照实保留原值（含 0），不因 range 缺席而丢。
      // 例：22224061 限制级别 40～60 → { value1: 40, value2: 60, range: { min: 40, max: 60 } }，由 panelStrings.limits 拼出「40 ▲ ~ 60 ▼」。
      rows: slots({ type: I, code: I, label: graded(S, { absent: ['noText', 'notDrawn'] }),
        value: obj({ value1: I, value2: I, range: opt(obj({ min: I, max: opt({ ...I, minimum: 1 }) })) }) }) }),
    statuses: obj({ trade: permission, breakdown: permission, storage: permission, auction: permission }),
    auctionCategory: opt(obj({ majorId: I, majorName: opt(S), minorId: I, minorName: opt(S) })),
    equipmentEffects: slots({ effectId: I }),
    // —— J#40（wiki-data#42）新增的面板行。全是静态资料；个体实例值（当前强化耐久度、剩余封印次数、是否已觉醒）不在包里，也不设字段。——
    // maxEnchantLevel＝属性强化最高等级（_OptionClass，非 0 才画）：ok＝正整数；notDrawn＝游戏不画这一行（原值 0，**不是 0 级**）；unknown＝读不出。
    maxEnchantLevel: graded({ ...I, minimum: 1 }, { absent: ['notDrawn'] }),
    // sealBaseCount＝可封印的基础次数（ITEM_SEAL._SealCount）；游戏显示「基础次数 − 已用次数」，已用次数是实例值，不导出。
    // noRecord＝没有 ITEM_SEAL 行（不是 0 次）。与 itemEnchantSettings.baseSealCount 同一来源，两处都有值时必须相等。
    sealBaseCount: graded({ ...I, minimum: 1 }, { absent: ['noRecord'] }),
    // awakeningConfig＝静态只能给「有觉醒配置」：configured＝有 ITEM_AWAKEN* 配置行；none＝没有配置行。**不是「已觉醒」**（已觉醒是实例标志）。
    awakeningConfig: enm('configured', 'none', 'unknown'),
    // durability＝「强化耐久度」行。row：drawn＝面板画这一行（装备 _OptionType≠0，已证）；notDrawn＝不画；unknown＝读不出。
    // range＝道具记录里的耐久**生成范围**（_ItemPointMin／_ItemPointMax，列对应是推定，所以 status 只有 inferred）：不是实例当前值，
    // 也不由它推断面板有没有这一行（两者互不蕴含）。min 等于 max 为定值；noRange＝记录没有范围；min 大于 max（非法）写 unknown，不修正。
    durability: obj({ row: enm('drawn', 'notDrawn', 'unknown'), range: graded(obj({ min: I, max: I }), { ok: false, inferred: true, absent: ['noRange'] }) }),
    // 原说明里颜色标记解析后的文字段；说明没有任何颜色标记（11.2.1.1 全部如此）写 null，全文仍取道具说明原文。
    descriptionSegments: opt(textSegments) }),
  // 展示面板颜色（J#40，wiki-data#43，读法 verified-reading-rules K 节）。**全局一份**：id 恒为 1。颜色常量取自客户端提示框绘制代码（静态反编译，未运行），
  // 不取截图像素。每项 status：ok＝常量与所画行都已证；inferred＝常量已证但「画在哪一行或什么条件」靠结构推断；unknown＝找不到客户端来源，
  // value 为 null、source 为 notFound，**不填默认色**（面板底色与描边是皮肤图片，原说明颜色没有绘制调用）。source 是常量的出处类别，不是界面文案。
  panelColors: row({ id: enm(1),
    panel: obj({ background: colorEntry, border: colorEntry }),
    // 道具名称色：道具记录 _NameColor 为 1 时取 itemDisplayPanels.nameColor；否则（nameColor 为 null）名称色跟随品质档（status＝inferred，品质 0、1、8 以上为黑）。
    nameDefault: obj({ status: enm('inferred', 'unknown'), follows: opt(enm('quality')) }),
    // 品质五档（客户端另有 6、7 档，11.2.1.1 数据 _RareLimit 只有 1～5，不导出）。quality 为 1～5，各一条。
    quality: list(obj({ quality: { ...I, minimum: 1, maximum: 5 }, color: colorEntry })),
    kind: colorEntry,
    requirement: obj({ met: colorEntry, unmet: colorEntry }),
    state: obj({ allowed: colorEntry, forbidden: colorEntry }),
    rows: obj({ durability: colorEntry, enhanceMax: colorEntry, sealCount: colorEntry, awakened: colorEntry, awakenedEntries: colorEntry,
      attributes: colorEntry, equipmentEffects: colorEntry, description: colorEntry,
      randomOption: obj({ normal: colorEntry, special: colorEntry }) }),
    // 套装面板：name 随道具名称色（不是常量）；header＝「全套装属性」标题；tier／effect 的 active／inactive 是选中／未选中色，激活条件只读到形式（inferred）。
    set: obj({ name: obj({ status: enm('ok'), follows: enm('itemNameColor') }), header: colorEntry,
      tierActive: colorEntry, tierInactive: colorEntry, effectActive: colorEntry, effectInactive: colorEntry }) }),
  // J#53（wiki-data#64）：展示面板里的**固定客户端字串**，取自 GLOBAL_STRING，全局一份：id 恒为 1。导出，不写死在前端：字串随客户端版本变，
  // 且两处措辞以数据为准——交易／破坏／存仓是「不能」不是「不可」（15500031～36），拍卖是「不能拍卖」（1000119）。读不到的串写 null，界面写「—」，不自拟。
  // limits：lower＝1200010「%I64d ▲」，upper＝1200011「%I64d ▼」，between＝1200012「 ~ 」（含前后空格，原样保留）；paragonLower／paragonUpper＝28000013／14「%s ▲／▼」
  // （超越2 等级按名称拼）。拼法：只有下限＝lower；上下限＝lower＋between＋upper；只有上限＝upper。%I64d／%s 是占位符，由界面代入数值或名称。
  // quality：20206420～24 的完整串「品质：普通」…「品质：传说」，quality 为 _RareLimit 1～5。statuses：15500031～36（不能／可以 × 交易／破坏／存仓）。
  // auction：forbidden＝1000119「不能拍卖」，categoryTemplate＝1000120「拍卖分类：%s」。
  panelStrings: row({ id: enm(1),
    limits: obj({ lower: opt(S), upper: opt(S), between: opt(S), paragonLower: opt(S), paragonUpper: opt(S) }),
    quality: list(obj({ quality: { ...I, minimum: 1, maximum: 5 }, text: opt(S) })),
    statuses: obj({ trade: obj({ allowed: opt(S), forbidden: opt(S) }), breakdown: obj({ allowed: opt(S), forbidden: opt(S) }), storage: obj({ allowed: opt(S), forbidden: opt(S) }) }),
    auction: obj({ forbidden: opt(S), categoryTemplate: opt(S) }),
    // J#97（wiki-data#97 第 2 步导出）：「展示」面板信息行的三个标签模板，原样取自 GLOBAL_STRING，含占位符，由界面代入数值；读不到写 null，界面写「—」，不自拟。
    // durability＝1030001「强化耐久度：%d」；enhanceMax＝1030002「属性强化最高等级：%d」；sealCount＝13004005「可封印次数: %d次」。
    // 11.2.1.1 里 sealCount 的冒号是**半角冒号加空格**，与另两条的全角冒号不同，照原文，不统一标点。16020001「强化耐久度: %d ~ %d」是耐久范围写法，
    // 范围本身只有推定（durability.range），不导出这条。13004002「可封印次数：」只是前缀，不用；哪一条是面板实际使用的以 wiki-data 核验为准，核验不了写 null。
    info: obj({ durability: opt(S), enhanceMax: opt(S), sealCount: opt(S) }) }),
  // id 为 SETITEM（itemEconomyDetails.setId）；成员按套装顺序，保留来源槽位。
  equipmentSetMembers: row({ members: slots({ item }) }),
  // 普通候选词条与 85% 参考值（wiki-data#3）。奈落专属走 abyssGear.mainOptions，随机候选走 abyssGear.washPoolId → abyssWashPools。
  // R2：按词条组分片。11.2.1.1 里 30,882 件装备只有 114 种不同的候选载荷（约 67 MB → 1 MB 级），
  // 所以每件只存 setId，载荷放进 affixCandidateSets（id＝组号，由生产者分配）。加载方式见 README「R2」。
  itemAffixCandidates: row({ setId: I }),
  // id＝词条组号：按 itemAffixCandidates 的道具 ID 升序，载荷（lines、pools、statedMaxLines 的规范 JSON）首次出现的顺序，从 1 起连续编号。
  // 只是分页与引用键，没有游戏含义；同一载荷只有一行。lines／pools 的含义与 R2 之前的 itemAffixCandidates 完全相同。
  affixCandidateSets: row({ lines: list(affixLine), pools: list(affixPool), statedMaxLines: opt(I) }),
  // id 为 abyssWashOptions.groupId；optionIds 是该组 abyssWashOptions 行 ID。
  abyssWashPools: row({ optionIds: list(I) }),
  // 强化／升阶／燃练／特效升级路线入口（wiki-data#4）。起点为本件；成品再取其自身行。初始形态标记归 items-v1。
  itemGrowthLinks: row({ routes: slots({ recipeId: I, kind: enm('strengthen', 'advance'), partChange: enm('same', 'changed', 'unknown') }),
    refiningRecipeIds: list(I),
    // R3（#29）：特效升级有 5 张布局相同的表，键（_ID，_MaterialID），同一行 _ThirdChance 可能不同；11.2.1.1 没有版本列或引用关系可选表，
    // 所以按表分别保留：每条带材料（material，经公开道具字典）与来源表（sourceTable），不挑最大值、不相加。
    // applicableTable 恒为 unknown：「11.2.1.1 实际使用哪张表」未证；枚举就是已证边界，证明后才能加表名（升级契约）。
    // probabilityRaw 是 _ThirdChance 原值（0 就是 0，不是没有这条）。
    specialUpgrades: slots({ material: item,
      sourceTable: enm('UPGRADE', 'ITEM_UPGRADE2', 'EFFCETITEMUPGRADE', 'EFFECTITEMUPGRADE', 'EFFECTTITEMUPGRAD'),
      applicableTable: enm('unknown'), result: item, probabilityRaw: I }) }),
  // 获取方式／用途的产物与投入反查（wiki-data#6）。how 是 PANELS 分组，source+sourceId 是可跳转的来源行；
  // unverified 表示读法待证（商城、超能探索）。不含开包机率、怪物掉落和玩家价格。
  itemSources: row({ entries: slots({ how: enm('strengthen', 'advance', 'abyssRefining', 'crafting', 'openBox', 'questReward', 'npcShop',
    'mallShop', 'eventExchange', 'magicBeautyShop', 'breakdown', 'beautyShop',
    // R2：mallHidden＝商城隐藏行（clientShopHiddenBundles）；giftEvent＝GIFT_INFO 礼包事件（giftInfoEvents）。读法未证，evidence 标 unverified。
    'mallHidden', 'giftEvent'), source: sourceNamespace, sourceId: I, count: opt(I), evidence }) }),
  // 分页：itemUses 按字节分页（单页 ≤ 1 MiB），见 validate.mjs 的 byteBoundedCollections 与 README「R2」。
  itemUses: row({ entries: slots({ use: enm('questSubmit', 'exchangeConsume', 'craftingMaterial', 'upgradeMaterial', 'indunFarmCost', 'enchantMaterial',
      // R2：exchangeGroupConsume＝兑换分组级材料（NPC_EVENT._RequireItem1/2，538 个分组），sourceId＝npcExchangeGroups 行 ID；与按条目的 exchangeConsume 分开。
      'exchangeGroupConsume'),
    source: enm('quests', 'npcExchangeGoods', 'craftingRecipes', 'specialCraftingRecipes', 'forgeRecipes', 'abyssRefiningRecipes', 'dungeonFarms', 'enchantOperations',
      'npcExchangeGroups'),
    sourceId: I, role: enm('main', 'material'), count: opt(I), evidence }) }),
  // id 为 itemEconomyDetails.breakGroupId；按品质列出 breakdownRules 行。
  breakdownRuleGroups: row({ rules: list(obj({ quality: I, ruleId: I })) }),
  // 宝石装备位置（wiki-data#5）。position 为部位字段原值；开启顺序未证，不推断。
  gemItemPositions: row({ position: I, linkedPositions: list(I), openOrder: enm('unverified') }),
  gemPositionMembers: row({ gems: slots({ item }) }),
  // 傀儡时装包；非公开部件 item 为 null，只保留名称。
  puppetFashionPacks: row({ parts: slots({ part: I, item: maybeItem, name: opt(S) }) }),
};
