# reading-rules-v1：规则资料静态包

与 `items-v1` 独立的格式。当前是供两仓验证的契约，是否已冻结须看生产者锁中的真实来源提交，不能用工作区内容冒充已发布版本。

- `manifest.json` 描述一个游戏版本、契约与生产内容身份、各集合的总数及分页。`dataVersion=SHA256(UTF8(versionInput(manifest)))`。`workspace-candidate` 不允许作为正式发布依据；只有 `versioned-export` 才携带已提交的契约与生产代码身份。应用不自动切换到候选。
- 集合文件为 `集合名/页序号.json`；一页最多 1024 条，每个集合按数值业务 `id` 严格递增。分页索引按首末 ID 定位，ID 不要求连续。一次读取固定同一版本。`read.mjs` 的 `openRules(readBytes, dataVersion, contractSha256)` 验清单，`find(集合,id)` 与 `page(集合,页序号)` 校验字节长度、哈希、结构和顺序后返回资料；读取失败不能显示为未配置。
- `publicItems` 是**同一快照**的公开道具身份字典，不是对旧 `items-v1` 补行。受类型约束的道具引用中，`resolved` 只能指向本包字典，非零断链 `missing` 保留 ID，被公开过滤的目标 `excluded` 不暴露 ID，未配置的可空槽为 `null`。其他实体 ID 的命名空间由所在集合与字段决定。没有当前状态、没有玩家价格、没有服务端随机判定。
- A–E 的字段描述符分别在 `economy.mjs`、`enchant.mjs`、`growth.mjs`、`world.mjs`、`systems.mjs`；`build.mjs` 由这些描述符生成 `schema.json` 和 `types.d.ts`，`validate.mjs` 在两边共用。封闭结构不接收未声明字段；精确的大整数用十进制字符串。原始材料数量、品质、失败结果和效果配置不替代玩家资格；显示模型不称为服内实际概率。`consumableBuffSlots.randomDraw` 只在四选一随机效果行出现：`basis` 恒为 `inferred`，按“依次判定、后者覆盖”（第 k 项 = 本项原值/10000 × 之后各项失败概率，整数精确计算，四舍五入两位小数）推算，须标“推算”并同时显示 `configuredRaw`，不是官方公示或实测概率。2026-12-05 裁决：该字段保留在契约中但**不在界面展示**（随机效果只显示 `itemUseEffects`/`growthEffects` 的配置率原值），不做破坏性升级。
- `node contracts/reading-rules-v1/build.mjs --check` 检查生成内容。可浏览正例取自生产者同版本真实输出，不能以手写游戏描述充当可浏览测试包。此契约与纯读取接口不代表手札 UI 已接入或已部署。
- [samples.mjs](samples.mjs) 是契约自带的**结构样本**（每个详情标签新增集合一行合法样本，及典型错误样本），只供校验器和类型测试；数值多为占位，文字一律为 null，不是游戏资料，不进可浏览包。它属于契约内容身份清单。

## 道具详情标签集合（2026-12-05 增补，兼容追加）

只追加集合，不改任何既有集合的字段与枚举；格式入口仍是 `reading-rules-v1`，身份以内容哈希为准。新增集合的 `id` 为公开道具 ID（另有说明的除外）；**没有行 ≠ 游戏里没有**，也不是 0。要求与四状态取自本包同一快照，不与 `items-v1` 的搜索字段拼装。

| 集合 | 用途 | 资料仓库单 |
|---|---|---|
| `itemDisplayPanels`、`equipmentSetMembers` | 「展示」：名称色、类型码、品质、三态要求、四状态、拍卖分类、装备特效、套装成员；属性行沿用 `itemEconomyDetails`＋`equipmentStatFormats`（‰） | #2、#5 |
| `itemAffixCandidates`、`abyssWashPools` | 普通候选词条、锤子／重洗卷轴范围、85% 参考值（含口径）、候选池、奈落随机候选池 | #3 |
| `itemGrowthLinks` | 强化／升阶路线入口（含部位改变标记）、燃练、特效升级；初始形态标记归 `items-v1` | #4 |
| `itemEnchantSettings`、`itemUseEffects`、`gemItemPositions`、`gemPositionMembers`、`puppetFashionPacks` | 镶嵌次数；冷却、有效期、授予技能、全部效果槽（含类型 54 取消标记）、说明持续比较；宝石位置；傀儡时装包部件 | #5、#7 |
| `itemSources`、`itemUses`、`breakdownRuleGroups` | 获取方式／用途反查（`how` 为界面分组，`source`+`sourceId` 为可跳转来源行；`unverified`＝读法待证）；分解组到规则 | #6 |
| `dreamlingFragments` | 梦灵碎片 → 梦灵（三阶段数量见 `dreamlings.fragmentCounts`） | #8 |
| `itemQuestLinks`、`openBoxContents`、`itemExchangeResults`、`seedStages` | 关联任务四组（另有持有要求，不并入四组）、所属任务原值、开包内容（无机率）、兑换成、种子关卡 | #7、#9 |
| `battlePetProfiles`、`petPotentials`、`petCodexEntries`、`petCodexLinks`、`petFormationLinks`、`spiritGrowthForms`、`spiritRebirthSources` | 战斗宠物段、潜力、图鉴、阵容入口、灵宠成长形态与转生来源 | #10 |

85% 参考值：`reference85.value` 由生产者按“最小＋(最大−最小)×0.85，有小数向上进一位”算出整数；`basis` 区分宝石单词条重洗范围与整件重洗候选范围；觉醒石、觉醒词条、奈落词条为 `null`。它不是几率。镶嵌适用操作、二选一、适用装备类型和成功率加成来源不在本批，见下节（J#15）；美容券部位／等级／性别归 J#14。

## 锻造／镶嵌模拟字段（2026-12-05 增补，兼容追加，J#15）

按 [数据契约协作](../../docs/data-contract.md) 第 4 条判断：只新增 4 个集合，不改任何既有集合的字段与枚举，旧集合的数据与旧读取方式不受影响；`validate.mjs` 仅给数组节点增加可选 `minItems` 检查（旧描述符没有它，行为不变）。所以**不升格式版本**，入口仍是 `reading-rules-v1`，身份以内容哈希为准。新增集合的覆盖要求写在各集合行里；**没有行 ≠ 游戏里没有或不适用**，也不是 0。读法依据：资料仓库 `verified-reading-rules.md` 的 B1、B2（含「拼图块系列」补充）。

| 集合 | `id` | 内容 | 边界 |
|---|---|---|---|
| `successRateBonusSources` | 生产者按（来源类型，来源 ID）排序的序号，只作分页键 | `source`：`item`（经本包公开道具字典引用）｜`title`／`diplomacySupport`／`effect`（+ `sourceId`）；`appliesTo`：`forge`／`enchant`／`both`；`addedPercent`：加算百分点，十进制字符串，**大于 0**、至多两位小数（`"5"`＝+5%）；`evidence`：`verified`／`unverified`；`statedText`：说明里写加成的原文或 `null`；`exclusion`：`stated`（带互斥原文）｜`none`（原文没写互斥）｜`unknown`（未读出） | 加值缺失、`null`、`0`、数字类型、超过两位小数都拒绝；数值未读出的来源（如外交支持）**不出行**，不写 0；面具、时尚等无出处的来源不收。是否叠加、封顶 100% 是界面口径，不在契约里推断 |
| `enchantOperationSeries` | `enchantOperations.id` | `series`：目前只有 `puzzleBlockLv1To10`（拼图块 Lv1～10，B2 补充）；`materialChoice`：`eitherOfSlots`（`slots` 至少两个，如规则 `782` 为 `[1, 2]`，两槽原值都保留，不相加）｜`none` | 二选一**只能**标在已证系列：`series` 枚举就是边界，其他系列（圣域、证明之书、Lv11 起、锤子等）没有行，也就无法带此标记；新增系列要先证明再升级契约 |
| `enchantSeriesEquipment` | 系列代码（1＝`puzzleBlockLv1To10`） | `equipmentOptionTypes`：该系列全部规则行 `_Item_OptionType` 的并集（装备 `_OptionType` 取值，至少一项） | 只用于判断“该类型被系列覆盖”；逐条规则是否适用仍看 `enchantOperations.prerequisite.optionType` 与装备类型相等。`prerequisite.optionClass` 是材料等级，不拿来比装备 |
| `itemEnchantEligibility` | 装备道具 ID | `optionType`：装备原 `_OptionType`；`rejection`：`rejectedByText`（带原文，如 `40100101` 拒绝拼图）｜`notStated`（原文没写拒绝） | 拒绝优先于类型覆盖，界面只显示限制，不出规则和模拟；`notStated` **不等于**已证允许；没有行＝资料未接入 |

[samples.mjs](samples.mjs) 的 `validSamples` 含称号 `720`（+5%、`both`）、规则 `782`（`[1, 2]` 二选一）、`40100101`（拒绝）各一行，`validVariants` 补充其他分支，`invalidSamples` 含二选一标在非拼图块系列、加值缺失等错误样本。样本里的文字只是占位串，不是游戏原文。


## 美容美发字段（2026-12-05 增补，兼容追加，J#14）

只给 `beautyStyles` 增加字段，不增删集合、不改既有字段与枚举。按 [数据契约协作](../../docs/data-contract.md) 第 4 条，所以**不升格式版本**，入口仍是 `reading-rules-v1`，身份以内容哈希为准；已按旧形状生成的 `beautyStyles` 分片不再通过校验，须由资料仓库用新契约重导（wiki-data#25）。读法依据：资料仓库 `verified-reading-rules.md` 的 D5～D8；界面规格见 [BEAUTY.md](../../docs/features/H25-fashion/BEAUTY.md)。

| 新字段 | 内容 | 边界 |
|---|---|---|
| `genderLabel` | 码 1、2 取游戏文字（`GLOBAL_STRING[1200000+码]`），文字或 `null` | `gender` 仍是原码。码 0＝不限是用户裁决的界面固定文字，**不进资料**，标签为 `null`；码不在 0/1/2 或标签缺失也是 `null`，不按款式名猜。界面看 `gender` 码决定写「不限」还是「性别未知」 |
| `styleDraw` | 随机到本款：`weightRaw`（本款权重）、`groupWeightSum`（同组权重和）、`groupCount`（同组款数） | 同组＝同部位、同等级、同性别的**全部配置行**，不只公开款式（11.2.1.1 男闪耀发型 404 款合计 2084；月歌 11585 权重 2 → 2/2084≈0.10%）。不跨性别、不跨等级合并 |
| `colorDraw` | 本款各色权重和 `weightSumRaw` | 占比＝`colors[].weightRaw` ÷ 和（月歌橙色 50/122≈41.0%）。和不是 100，不能当百分比 |
| `activationRelations` | `temporary`（暂时激活）、`permanent`（永久激活）各一个 `kind` 和 `conRaw` | `kind`：`none`＝没有激活券；`single`＝只有一张；`unverified`＝有第二张券，**「都要」还是「任选一」未证**。枚举就是已证边界，证明后才能加 `allOf`／`anyOf` 并升级契约。`conRaw` 是原表 `*_RequireItem_Con` 原值（11.2.1.1 全是 1，没有对照行），`null`＝资料没有该列。两张券都仍在 `dItems`／`pItems`，不合并 |

`styleDraw` 与 `colorDraw` 用同一种三态，**未知、缺失、零值分开**：

| `state` | 含义 | 界面 |
|---|---|---|
| `weighted` | 有配置权重，带 `basis: "inferred"` 与权重原值、分母 | 显示占比，必须标「推算、非公告」 |
| `noWeight` | 配置权重为 0（不在随机池里，如非闪耀发型） | 不显示概率；**不是 0%** |
| `unknown` | 权重缺失，或分母读不出 | 不显示概率；与 `noWeight` 不同 |

分母为 0 不输出 `weighted`。`probabilityRaw`、`colors[].weightRaw` 仍是原表原值（0 就是 0）。

### 美容概率口径

与 `consumableBuffSlots.randomDraw` 同类：`basis` 恒为 `inferred`，是**配置权重占比的推算，没有游戏公告核对，不是官方公示或实测概率**，界面统一写「概率＝配置权重 ÷ 同组权重和；没有游戏公告核对」。推算依赖三个都没有游戏侧证据的假设（D5）：A 随机池按角色性别分开；B 池不排除已拥有的款，也不排除 `_EventType=2` 的款；C 随机得到发型时的颜色与染色券染出的颜色共用同一组权重。契约只输出权重原值和分母，占比由界面按整数相除计算；`consumableBuffSlots.randomDraw` 的「保留但不展示」裁决不适用于这里，美容概率会展示。

不公开的颜色道具：`colors[].item` 只输出 `excluded`（`id` 为 `null`），字段里没有道具名，不会出现测试名（如「头发测试」）；`colors[].name` 是款式自己的颜色名，没有时为 `null`，界面写「颜色 N」。

样本：[samples.mjs](samples.mjs) 的 `validVariants` 含月歌 11585（权重 2、分母 2084、款数 404，橙色 50/122）、炯炯有神的眼 31101（前 7 种颜色 `excluded`、`noWeight`、`single`）、皮肤码 0（`unknown`、`none`）；`invalidSamples` 含非 `inferred`、零分母、`noWeight` 带权重、`excluded` 带 ID、`allOf` 等错误。`beautyStyles` 不是详情标签新增集合，所以样本在 `validVariants`，不进 `validSamples`。
