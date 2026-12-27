# reading-rules-v1：规则资料静态包

与 `items-v1` 独立的格式。当前是供两仓验证的契约，是否已冻结须看生产者锁中的真实来源提交，不能用工作区内容冒充已发布版本。

- `manifest.json` 描述一个游戏版本（`gameVersion`，取资料输入基线的版本，见文末「J#187 修订」）、契约与生产内容身份、各集合的总数及分页，以及装扮六类的「列出款数」`listedCounts`（J#95）。`dataVersion=SHA256(UTF8(versionInput(manifest)))`。`workspace-candidate` 不允许作为正式发布依据；只有 `versioned-export` 才携带已提交的契约与生产代码身份。应用不自动切换到候选。
- 集合文件为 `集合名/页序号.json`；一页最多 1024 条（除末页外每页满 1024 条；`itemUses`、`petPotentials`、`petFormationLinks`、`beautyStyles` 例外，按字节分页、单页 ≤ 1 MiB，见「R2 修订」「R3 修订」），每个集合按数值业务 `id` 严格递增。分页索引按首末 ID 定位，ID 不要求连续。一次读取固定同一版本。`read.mjs` 的 `openRules(readBytes, dataVersion, contractSha256)` 验清单，`find(集合,id)` 与 `page(集合,页序号)` 校验字节长度、哈希、结构和顺序后返回资料；读取失败不能显示为未配置。
- `publicItems` 是**同一快照**的公开道具身份字典，不是对旧 `items-v1` 补行。受类型约束的道具引用中，`resolved` 只能指向本包字典，非零断链 `missing` 保留 ID，被公开过滤的目标 `excluded` 不暴露 ID，未配置的可空槽为 `null`。其他实体 ID 的命名空间由所在集合与字段决定。没有当前状态、没有玩家价格、没有服务端随机判定。
- A–E 的字段描述符分别在 `economy.mjs`、`enchant.mjs`、`growth.mjs`、`world.mjs`、`systems.mjs`；`build.mjs` 由这些描述符生成 `schema.json` 和 `types.d.ts`，`validate.mjs` 在两边共用。封闭结构不接收未声明字段；精确的大整数用十进制字符串。原始材料数量、品质、失败结果和效果配置不替代玩家资格；显示模型不称为服内实际概率。`consumableBuffSlots.randomDraw` 只在四选一随机效果行出现：`basis` 恒为 `inferred`，按“依次判定、后者覆盖”（第 k 项 = 本项原值/10000 × 之后各项失败概率，整数精确计算，四舍五入两位小数）推算，须标“推算”并同时显示 `configuredRaw`，不是官方公示或实测概率。2026-12-05 裁决：该字段保留在契约中但**不在界面展示**（随机效果只显示 `itemUseEffects`/`growthEffects` 的配置率原值），不做破坏性升级。
- `node contracts/reading-rules-v1/build.mjs --check` 检查生成内容。可浏览正例取自生产者同版本真实输出，不能以手写游戏描述充当可浏览测试包。此契约与纯读取接口不代表手札 UI 已接入或已部署。
- [samples.mjs](samples.mjs) 是契约自带的**结构样本**（每个详情标签新增集合一行合法样本，及典型错误样本），只供校验器和类型测试；数值多为占位，文字一律为 null，不是游戏资料，不进可浏览包。它**不**属于契约内容身份清单（身份清单见「R3 修订」的「契约身份」）。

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

85% 参考值：`reference85.value` 由生产者按“最小＋(最大−最小)×0.85，有小数向上进一位”算出整数；`basis` 区分宝石单词条重洗范围与整件重洗候选范围；觉醒石、奈落词条为 `null`（装备觉醒词条不在此处，见文末「J#146 修订」）。它不是几率。镶嵌适用操作、二选一、适用装备类型和成功率加成来源不在本批，见下节（J#15）；美容券部位／等级／性别归 J#14。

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
| `weighted` | 有配置权重，带 `basis: "inferred"` 与权重原值、分母 | 显示占比；「推算、非公告」只在本文档注明，界面不写（J#50 修订，2026-12-10 裁决） |
| `noWeight` | 配置权重为 0（不在随机池里，如非闪耀发型） | 不显示概率；**不是 0%** |
| `unknown` | 权重缺失，或分母读不出 | 不显示概率；与 `noWeight` 不同 |

分母为 0 不输出 `weighted`。`probabilityRaw`、`colors[].weightRaw` 仍是原表原值（0 就是 0）。

### 美容概率口径

与 `consumableBuffSlots.randomDraw` 同类：`basis` 恒为 `inferred`，是**配置权重占比的推算，没有游戏公告核对，不是官方公示或实测概率**。这条口径**只写在本文档，界面不写说明**（J#50 修订，2026-12-10 裁决：界面是模板，只放标签与数值；概率＝本款权重 ÷ 同池权重和，界面直接显示占比）。推算依赖三个都没有游戏侧证据的假设（D5）：A 随机池按角色性别分开；B 池不排除已拥有的款，也不排除 `_EventType=2` 的款；C 随机得到发型时的颜色与染色券染出的颜色共用同一组权重。契约只输出权重原值和分母，占比由界面按整数相除计算；`consumableBuffSlots.randomDraw` 的「保留但不展示」裁决不适用于这里，美容概率会展示。

不公开的颜色道具：`colors[].item` 只输出 `excluded`（`id` 为 `null`），字段里没有道具名，不会出现测试名（如「头发测试」）；`colors[].name` 是款式自己的颜色名，没有时为 `null`，界面写「颜色 N」。

样本：[samples.mjs](samples.mjs) 的 `validVariants` 含月歌 11585（权重 2、分母 2084、款数 404，橙色 50/122）、炯炯有神的眼 31101（前 7 种颜色 `excluded`、`noWeight`、`single`）、皮肤码 0（`unknown`、`none`）；`invalidSamples` 含非 `inferred`、零分母、`noWeight` 带权重、`excluded` 带 ID、`allOf` 等错误。`beautyStyles` 不是详情标签新增集合，所以样本在 `validVariants`，不进 `validSamples`。

## R2 修订（2026-12-06，journal#30、#31）

wiki-data#5、#6、#7、#10 导出时发现的契约缺口，一次修订。按 [数据契约协作](../../docs/data-contract.md) 第 4 条判断：既有集合的**形状**有变（`growthEffects`、`battlePetProfiles` 增加必填字段，`itemAffixCandidates` 改形，`itemEnchantSettings.enchantableCount` 变可空），按旧形状生成的这几个集合的分片不再通过校验，须由资料仓库重锁契约后重导。本契约尚未部署（见开头），与 J#14 同样**不升格式版本**，入口仍是 `reading-rules-v1`，身份以内容哈希为准。哈希的文件清单不变（不含 `samples.mjs`）。不包含 #29（specialUpgrades）。

| 项 | 改法 | 资料仓库要做的事 |
|---|---|---|
| `itemEnchantSettings.enchantableCount`（#30） | 改为 `null` 或**正整数**；`0`、负数、字符串都拒绝。11.2.1.1 没有已证来源（装备 `_EnchantAllow` 只是 0/1 开关，`_OptionClass` 不是次数），**未证一律写 `null`，绝不写 0**；`baseSealCount` 仍必填（`ITEM_SEAL._SealCount`，按 `_SealedItemID` 关联，840 行）。界面把 `null` 显示为「未知」，不是 0 次、也不是不可镶嵌 | 补导 840 行，`enchantableCount` 全写 `null` |
| `battlePetProfiles` 说明类型（#31） | 新增 `statedGrowthType`（可空整数，`FIGHTPET_UPATTRIBUTE` 行号）、`statedGrowthTypeLabel`（可空文字，说明原文）；`growthType`／`growthTypeLabel` 仍是表值。两组都导出，不互相覆盖、不裁决哪个对（291 只里 144 只不同）。说明没写类型两者都为 `null`；写了但找不到行时只有 `statedGrowthTypeLabel`。同名行在 `FIGHTPET_UPATTRIBUTE` 里按品质区分，所以按（本只品质，说明所写名称）取行 | 从 `FIGHTPET_INFO` 对应道具说明解析类型名，写上述两个字段 |
| `petCollectionBonuses`（#31，新集合） | `COLLECT_PETBOUNS`（宠物乐园收集数量加成，13 行）：`id`＝`_RowId`，`label`＝`_Des`，`collectCount`＝`_Collect_Count` 原值，`attributes`＝槽位类型 1 的属性（`code`＝`_Bouns_ID`、`value`＝`_Bouns_Value` 原值，`unit` 查不到写 `null`）。槽位类型只有 0（空槽）和 1；出现其他类型生产者应报错，不猜读法 | 新增导出 |
| 来源枚举（#31） | `itemSources.how` 增加 `mallHidden`（商城隐藏行，`_CategoryView≠1`，指向新集合 `clientShopHiddenBundles`，形状同 `clientShopBundles`、行互不重叠）、`giftEvent`（`GIFT_INFO` 礼包事件，指向新集合 `giftInfoEvents`：`eventGroup`、`subject`、`description`、`items`（含 `_ItemRare` 品质）、`ely`、`endTimeRaw` 原值）；`source` 命名空间相应增加 `clientShopHiddenBundles`、`giftInfoEvents`。`itemUses.use` 增加 `exchangeGroupConsume`（兑换分组级材料，`NPC_EVENT._RequireItem1/2`，538 个分组），`source` 增加 `npcExchangeGroups`（行 ID＝已有集合 `npcExchangeGroups`）。**读法都未证**：这些条目的 `evidence` 一律写 `unverified`；礼包事件、隐藏行只是配置，不证明玩家能获得 | 新增两个集合与三类条目 |
| `itemUses` 分页（#31） | 按**字节**分页：行从 154 B 到 232 KB，固定 1024 行时 31 页里单页最大 4.9 MB；改为每页取尽可能多的连续行，直到再加一行就超过 1 MiB（1,048,576 字节，按 `JSON.stringify({formatVersion, collection, rows}) + "\n"` 的 UTF-8 长度）或满 1024 行；至少一行（单行超过 1 MiB 独占一页，目前最大一行 232 KB）。这个集合的页**不必满 1024 行**；`validate.mjs` 的 `byteBoundedCollections` 只列 `itemUses`，清单校验改为「单页 ≤ 1 MiB 或只有一行」。用真实输出（31,220 行）核算：35 页，最大一页 1,048,442 字节。其他集合仍是「除末页外满页」，规则不变 | 导出时按此算法分页 |
| 词条候选分片（#31） | `itemAffixCandidates` 旧形状每件内嵌全部候选，30,882 行共约 67 MB（31 页，单页最大 4.0 MB），而载荷只有 **114 种**。改为每件只存 `setId`，载荷移入新集合 `affixCandidateSets`（`lines`、`pools`、`statedMaxLines`，含义不变）。组号：按 `itemAffixCandidates` 的道具 ID 升序，载荷规范 JSON 首次出现的顺序，从 1 起连续编号，同一载荷只一行（可复现）。生产者只给**有 `lines` 或 `pools`** 的组导出，也只给指向这类组的件导出链接行，所以链接行存在即有内容。真实输出核算：链接 31 页共 0.83 MB（单页 ≤ 29 KB），组 1 页 0.38 MB | 重导两个集合 |
| `growthEffects.buffName`、`buffDescription`（#31） | 新增两个可空文字（`EFFECT._Buff_Name`／`_Buff_Description` 原文，空串写 `null`），与效果自己的 `name`／`description` 分开，不互相补 | 补两个字段 |

### 加载方式（给前端）

| 集合 | 读法 |
|---|---|
| `itemUses`、`itemSources` | `find(集合, 道具 ID)` 照旧：按清单里各页的 `first`／`last` 二分定位，只下载一页（`itemUses` ≤ 1 MiB）。不要把 `itemUses` 全部页并行下载；页序号与行数无关，按清单取，不假定每页 1024 行 |
| 词条候选 | 两步：`find('itemAffixCandidates', 道具 ID)` 得 `setId`（页 ≤ 29 KB），再 `find('affixCandidateSets', setId)`（整集合 1 页约 0.38 MB，同一会话内所有道具共用，缓存一次即可）。链接行存在而组缺失是资料包不完整，界面须报错（读取失败），不能当作「没有候选词条」；没有链接行时标签照旧隐藏（无记录） |
| 宠物乐园加成、礼包事件、商城隐藏行 | 按 `id` 点查，按 1024 行分页（`giftInfoEvents` 原表 25,863 行，其余很小） |

[samples.mjs](samples.mjs) 增加 R2 的合法样本（`enchantableCount: null`、新来源与用途条目、新集合各一行）、变体（正整数次数、说明类型缺失两种、Buff 文本有无）和错误样本（次数 0、说明类型缺失、自造 `how`／`use`、自造命名空间等）。

## R3 修订（2026-12-06，journal#29、#32）

wiki-data#4（specialUpgrades）与 wiki-data#9（任务栏）发现的剩余缺口，一次修订。既有集合的**形状**有变（`itemGrowthLinks.specialUpgrades` 每条增加三个必填字段，`itemQuestLinks.links` 增加必填 `rank`，`openBoxContents` 增加 `boxCount` 与 `results[].group`，`itemExchangeResults.count` 改为可空），按旧形状生成的这几个集合的分片不再通过校验，须由资料仓库重锁契约后重导。本契约尚未部署（见开头），与 R2 同样**不升格式版本**，入口仍是 `reading-rules-v1`，身份以内容哈希为准。

### 契约身份（哈希的文件清单）

`contractSha256 = SHA256(各文件行 "<文件原始字节 SHA256>  <文件名>
" 按文件名 ASCII 排序后拼接)`，文件固定 13 个：`README.md`、`build.mjs`、`economy.mjs`、`enchant.mjs`、`growth.mjs`、`read.d.mts`、`read.mjs`、`schema.json`、`shape.mjs`、`systems.mjs`、`types.d.ts`、`validate.mjs`、`world.mjs`。**不含 `samples.mjs`**：它只是结构样本，应用运行时（vite 构建、浏览器读取）与测试夹具都按这 13 个文件算身份，`scripts/verify-reading-version.mjs` 此前多算了 `samples.mjs`，R3 已改正并由 `tests/reading-contract.test.mjs` 守住三处清单一致。生产者的清单若含 `samples.mjs`，算出的哈希与应用不同，清单校验会拒绝资料包。

### #29 特效升级 `itemGrowthLinks.specialUpgrades`

| 项 | 核验结论（SQLite 11.2.1.1，只读） |
|---|---|
| 5 张表 | `UPGRADE`、`ITEM_UPGRADE2`、`EFFCETITEMUPGRADE`、`EFFECTITEMUPGRADE`、`EFFECTTITEMUPGRAD`；列完全相同。`EFFECTITEMUPGRADE` 1305 行，其余四张各 500 行（其中 116 行全 0、`_ID=0` 是占位，真实行 384）；除占位外键（`_ID`，`_MaterialID`）唯一 |
| 版本列 | 各表 `_game_version` 全是 11.2.1.1，没有按版本选表的依据 |
| 引用关系 | `source_tables` 里五张表各是独立的 LDT 文件，没有表间引用或「使用哪张」的字段；不做游戏客户端逆向 |
| 表间差异 | `UPGRADE` 与 `ITEM_UPGRADE2` 逐行相同；`EFFCETITEMUPGRADE` 与 `EFFECTTITEMUPGRAD` 文件字节完全相同（同一 sha256）；它们与 `UPGRADE` 只差 `_ThirdChance`（49 行）和少数 `_First/_SecondChance`（8 行）。`EFFECTITEMUPGRADE` 比 `UPGRADE` 多 921 个键，`_ThirdChance` 以 10 为主（另有 60、100） |
| 结论 | **没有选表依据**：「11.2.1.1 实际使用哪张表」未证。不挑最大值、不相加、不合并相同的表 |

| 字段 | 内容 |
|---|---|
| `material` | `_MaterialID` 的道具引用（经本包公开道具字典，`resolved`／`missing`／`excluded`）。命名用 `material` 而不是 `materialId`：它是受类型约束的道具引用，被公开过滤的材料不暴露 ID |
| `sourceTable` | 上述五张表之一；每张表的行各自成条，同一（成品，材料）可有最多五条，`probabilityRaw` 各是自己表的 `_ThirdChance` 原值 |
| `applicableTable` | 恒为 `unknown`。枚举就是已证边界，证明后才能加表名并升级契约 |
| `result`、`probabilityRaw` | 不变：`_ThirdProperID` 与 `_ThirdChance` 原值（0 就是 0，不是「没有这条」，也不是不可能） |

前端显示：按来源表分成多张小表，每张标「来源表 X（适用表未证）」，概率只给配置原值。`_First/_Second/_Fourth*` 列不属于特效升级的读法，不导出。

### #32 第三轮缺口

| 项 | 裁决 | 契约改动 | 资料仓库要做的事 |
|---|---|---|---|
| 持有要求 | `holdRequirement` 角色**早已在枚举里**（与 `consume` 分开，不并入四组），本轮不新增角色。quests-v1 把 Type 3「所需道具」（`holdItem`）归 `goal`，与其 `consume` 配对表示「持有并交付」；reading-rules 的 `goal` 与它一致，Type 3 继续归 `goal`。`holdRequirement` 只给读法已证的持有要求（R2 对条件 2/1 的语义目前未证，故 11.2.1.1 可以没有行）。quests-v1 不改 | 无（样本补一条带数量的 `holdRequirement`） | 保持现状；条件 2/1 读法证明后再导 |
| 兑换数量 | `ITEM_INTERCHANGE` 只有（`_Item_ExchangeID`，`_Item_TargetID`）两列、99 行，**没有数量来源**，占位 1 作废 | `itemExchangeResults.count` 改为 `null` 或正整数；`0`、省略都拒绝。11.2.1.1 全部写 `null`＝未证 | 99 行 `count` 全写 `null`；前端显示「数量未证」，不写 × 1 |
| 开包同行成组 | `GAMBLE_REWARD` 一行最多五件加 `_Ely`；同行是一组 | `results[].group`：正整数，编号规则见下文「R3 补充说明」第 3 条；同行多件与行内 Ely 同组。组与组之间是全得还是抽一**未证**（机率全表为 0） | 同行多件各占一项但同组号；去重只能在整组相同（各件与 Ely 都相同）时进行，不能再按单件去重 |
| 箱子自身消耗数量 | 来源存在：`GAMBLE` 消耗槽里与行 ID 相同的那个槽的 `_Consumption_ITEMCount`（可在 1-1 或 1-2 槽） | `openBoxContents.boxCount`：正整数或 `null`（没有 `GAMBLE` 行，或有 `GAMBLE` 行但消耗槽里没有箱子自身时也为 `null`，见「R3 补充说明」第 2 条）。`keys` 仍只收钥匙，不含箱子自己 | 导出 `boxCount` |
| 奖励档次序 | `QUEST._Rank{n}_ID1` 的 n 即档次序 | `itemQuestLinks.links[].rank`：1～3 或 `null`；只有 `reward` 带，其余角色 `null`。与 quests-v1 `itemLinks` 的 `rank` 同义；`rewardTierId` 仍是 `questRewardTiers` 行号 | R4 `itemEdges` 已有 `rank`，直接写入 |
| 大集合字节分页 | 与 `itemUses` 相同算法：每页取尽可能多的连续行直到再加一行就超过 1 MiB 或满 1024 行；至少一行 | `validate.mjs` 的 `byteBoundedCollections` 增加 `petPotentials`、`petFormationLinks`、`beautyStyles`；清单校验对它们改为「单页 ≤ 1 MiB 或只有一行」，页不必满 1024 行 | 三个集合导出时按字节分页 |
| 契约身份清单 | 见上节：13 个文件，不含 `samples.mjs` | `scripts/verify-reading-version.mjs` 改正 | 生产者清单若含 `samples.mjs`，要去掉 |

### R3 补充说明（journal#33，wiki-data#28 重导后补写；不改任何字段或枚举）

| # | 项 | 规则 | 原因 |
|---|---|---|---|
| 1 | 无成品的特效升级行 | `specialUpgrades` **不导出** `_ThirdProperID=0` 的行（11.2.1.1 共 444 行，`_ThirdChance`、`_ThirdNum` 也全为 0）；`result` 保持不可空，不放宽为 `null` | 这些行没有成品，不构成「（成品，材料）」关系，也没有概率或数量可展示；导出会逼 `result` 可空，让每个读取方都要处理「没有成品」。不导出的行不等于「游戏里没有」，前端不得据此显示「无特效升级」之类的结论，只显示导出的条目 |
| 2 | `boxCount` 为 `null` | 两种情况都写 `null`＝未知：没有 `GAMBLE` 行；**有 `GAMBLE` 行，但消耗槽里没有箱子自身**（11.2.1.1 仅箱子 `302597386`，消耗槽只有两个钥匙类道具）。不写 0 或 1 | 数量来源只有消耗槽里与行 ID 相同的槽，找不到来源就是未知。前端显示「数量未证」，不写 × 1 |
| 3 | `results[].group` 编号 | 只给**有结果**的 `GAMBLE_REWARD` 行编号：同一箱子的行按 `_RowId` 升序，从 1 起连续，不留空缺（不保留源行序号）。同行多件与行内 Ely 同组。没有任何结果的行不占号；整组重复被丢弃的行也不占号（后出现的整组不列）。去重只在整组逐项相同（各件的道具原 ID 与数量按槽序，加上 Ely）时进行，**件序不同视为不同组**，单件相同而整组不同的各自保留 | 组号只表达「同行成组」，不承载源行位置；连续编号让读取方不必处理空缺。组与组之间是全得还是抽一仍未证 |

校验器（`world.mjs`）只要求 `group` 为正整数、`boxCount` 为正整数或 `null`；连续、升序与去重属于资料仓库的生产规则，契约不新增校验，也未改 schema。

[samples.mjs](samples.mjs) 增加 R3 的合法样本（三张表各一条特效升级、`rank`、`group`、`boxCount`、`count: null`）、变体（只有一张表有的条目、四种角色的 `rank` 为 `null`、`boxCount: null`）和错误样本（表名自造、`applicableTable` 挑表、缺材料、`rank` 越界或缺失、缺组号、`boxCount` 为 0、兑换数量为 0 或缺失）。

## J#40 修订（2026-12-08，journal#40）

wiki-data#42、#43、#46、#50、#51 五张单要的字段，一次修订、一次锁定、wiki-data 一次重导。读法依据：资料仓库 `verified-reading-rules.md` 的 J、K、L 节与 #50、#51 正文。页面（`src/`）本修订不改；界面是模板，只放标签和数值，证据等级与「未证」写在这里，不进界面。

### 兼容性判断

**不升格式版本，入口仍是 `reading-rules-v1`，身份以内容哈希为准**（与 J#14、R2、R3 同一做法）。按 [数据契约协作](../../docs/data-contract.md) 第 4 条逐项核对：

| 项 | 结论 |
|---|---|
| 新增集合 | 4 个：`panelColors`、`enchantRateModel`、`enhanceCrystals`、`itemShieldFlags`。清单必须列全部集合，所以 R3 形状的清单与分片读不进新契约，反之亦然 |
| 既有集合形状 | 5 个集合增加必填字段（`itemDisplayPanels`、`enchantOperations`、`forgeRecipes`、`growthEffects`、`successRateBonusSources`），封闭结构不接收未声明字段，**严格说不是「兼容追加」**：旧消费者读不了新包，旧分片也过不了新校验 |
| 为什么仍不升版本 | 没有旧版发布物需要继续读：应用 `applicationReady: false`，没有部署（Cloudflare 尚未建立，见本仓 README 与 wiki-data `docs/release.md`），不存在装着旧契约的 PWA；资料侧的 R3 包只在本机，随本次重锁整体重导。升版本的前提是「先让支持新格式的前端上线、旧 PWA 保留旧入口」，这里没有可保留的旧入口，升版本只会多一套无人使用的并行格式 |
| 前提被推翻时 | 若有 R3 形状的包已经对用户发布，本修订必须改为 `reading-rules-v2`，不能按本节落地 |
| 校验器 | 只给描述符工具增加 `graded`、`rgb`、`textSegments`、`bonusGroup` 四个构件（`shape.mjs`），`validate.mjs` 不变 |

### 通用约定：`status`

新字段里「带证据等级的值」统一为 `{ status, value }`（`shape.mjs` 的 `graded`）：

| `status` | 含义 | `value` |
|---|---|---|
| `ok` | 已证 | 必带值 |
| `inferred` | 推定：常量或读法已读到，但行归属、条件或列对应靠结构推断。**不得冒充 `ok`** | 必带值 |
| 各字段自列的缺席状态（`notDrawn`、`noRecord`、`noRange`、`noText`、`none`） | 游戏不画这一行、没有配置行、记录没有范围、名称表缺文字、明确没有；**不是 0** | `null` |
| `unknown` | 未证或读不出：**不写 0、不写默认值** | `null` |

仍处于「只可能是推定」的字段（耐久生成范围、耐久消耗、晶石等级上限）枚举里没有 `ok`：证明后才能加（升级契约），与 `enchantOperationSeries.series` 同一做法。

### #42 展示面板缺的行（`itemDisplayPanels`）

| 字段路径 | 内容 | 边界 |
|---|---|---|
| `requirements.rows[]` | 游戏**按槽序**绘制的全部要求行：`slot`、`type`、`code`、`label`。数组顺序即槽序；含契约四项之外的类型，同类重复照实保留 | `label.status`：`ok`（名称表有原文，`value` 为文字）｜`noText`（名称表缺，面板会画但表里没文字）｜`notDrawn`（该类型面板不绘制）｜`unknown`。四项（`classes`／`level`／`transcendI`／`transcendII`）仍保留 |
| `requirements.transcendII` | 不改形状，`Dec2` 本就允许尾零 | **导出必须原样写 `LIMIT_EXP2` 原文，不去尾零**（`"12.50"` 不得写成 `"12.5"`；当前导出公开 343／1,148 件与游戏文本不同） |
| `maxEnchantLevel` | 属性强化最高等级（`_OptionClass`） | `ok`＝正整数；`notDrawn`＝原值 0，游戏不画这行，**不是 0 级**；`unknown` |
| `sealBaseCount` | 可封印的基础次数（`ITEM_SEAL._SealCount`） | `ok`＝正整数；`noRecord`＝没有 `ITEM_SEAL` 行，**不是 0 次**；`unknown`。游戏显示「基础 − 已用」，已用次数是实例值，不导出。与 `itemEnchantSettings.baseSealCount` 同一来源，两处都有值时必须相等 |
| `awakeningConfig` | `configured`（有 `ITEM_AWAKEN*` 配置行）｜`none`（没有配置行）｜`unknown` | **静态资料不能给「已觉醒」**（实例标志），字段名故意叫 `awakeningConfig` |
| `durability.row` | 面板是否画「强化耐久度」行：`drawn`（装备 `_OptionType≠0`）｜`notDrawn`｜`unknown` | 已证 |
| `durability.range` | 道具记录的耐久**生成范围**（`_ItemPointMin`／`_ItemPointMax`）：`{ min, max }` | 列对应是推定，所以只有 `inferred`；`noRange`＝记录没有范围；`min` 等于 `max` 为定值；`min` 大于 `max`（`160290301`）写 `unknown`，不修正。**不是实例当前值**（84905009 范围 200～250，游戏显示的 222 是实例值，不导出）；范围与 `row` 互不蕴含 |
| `descriptionSegments` | 原说明里颜色标记解析后的文字段，见 #43 | 说明没有任何颜色标记（11.2.1.1 全部如此）写 `null` |

### #43 面板颜色（`panelColors`，新集合，全局一份，`id` 恒为 1）

颜色常量取自客户端提示框绘制代码（静态反编译，未运行、未注入），不取截图像素。每个颜色项是 `{ status, value, source }`：`value` 为 `{ red, green, blue }`（0～255 整数）；`source` 是出处类别，`clientToolTipConstant`（提示框构造函数里的 float32 槽）｜`clientQualitySwitch`（品质 switch）｜`clientGlobalConstant`（`.data` 全局 float4）；`unknown` 时 `value` 为 `null`、`source` 为 `notFound`，**不填默认色**。

| 字段路径 | 内容 | 预期状态（wiki-data K 节） |
|---|---|---|
| `panel.background`、`panel.border` | 面板底色、描边 | `unknown`（皮肤是 PNG，不取像素冒充） |
| `nameDefault` | 无 `_NameColor` 时名称色：`{ status: 'inferred', follows: 'quality' }`（跟随 `quality[]` 的品质档色；品质 0、1、8 以上为黑）｜`{ status: 'unknown', follows: null }` | `inferred`。`_NameColor` 为 1 时取 `itemDisplayPanels.nameColor`（已有，`null` 即 `_NameColor≠1`） |
| `quality[]` | 品质 1～5 各一条：`{ quality, color }` | `ok`：普通 0,0,0；优秀 44,143,53；精良 26,155,209；史诗 222,146,27；传说 255,0,0。客户端另有 6、7 档，11.2.1.1 数据没有，不导出 |
| `kind` | 「类型 - 种类」行 | `ok` 0,0,0 |
| `requirement.met`／`unmet` | 要求达成／未达成 | `ok` 180,43,69／255,0,0 |
| `state.allowed`／`forbidden` | 四状态的允许／禁止 | `ok` 255,130,130／184,184,184 |
| `rows.durability`、`enhanceMax`、`sealCount` | 强化耐久度、属性强化最高等级、可封印次数 | `ok` 0,0,0 |
| `rows.awakened` | 已觉醒行 | `ok` 180,30,0 |
| `rows.awakenedEntries`、`attributes`、`equipmentEffects` | 觉醒词条、属性、装备特效 | `inferred`（常量已证，行归属靠结构推断） |
| `rows.randomOption.normal`／`special` | 随机词条（`special` 的业务含义未证，备查） | `inferred` 40,62,135／154,66,176 |
| `rows.description` | 原说明 | `unknown`（提示框函数里没有绘制调用） |
| `set.name` | 套装名：`{ status: 'ok', follows: 'itemNameColor' }`（随道具名称色，不是常量） | `ok` |
| `set.header`、`tierActive`、`tierInactive`、`effectActive`、`effectInactive` | 套装面板标题与各档选中／未选中色；激活条件只读到形式 | `header` 为 `ok` 154,65,176；其余 `inferred` |

字体与字号不是颜色，且未证，**不进契约**（wiki-data K 节 `font`）。封印剩余时间等只在个体实例上出现的颜色不收。

**文字颜色段**：`textSegments`（`shape.mjs`）＝`[{ text, bold, color }]`，`color` 是 `{ status, value }`：`ok`＝`[C][r,g,b]` 写法；`inferred`＝`<#&#ARGB…#/#>` 写法（通道顺序推定）；`none`＝该段没有颜色标记（`value` 为 `null`）。用在三处：`itemDisplayPanels.descriptionSegments`（原说明）、`growthEffects.descriptionSegments`、`growthEffects.buffDescriptionSegments`（特效说明）。文字没有任何标记写 `null`，全文仍取普通文字字段；11.2.1.1 里道具说明与 `EFFECT` 文字命中 0 行，所以现在全部是 `null`，不会丢颜色。

### #46 镶嵌成功率语义

| 字段路径 | 内容 | 边界 |
|---|---|---|
| `enchantOperations[].probability` | `{ basis, modifierRaw, shape }`。`basis`＝`clientDisplayFormula`（`probabilityRange` 的 `min`／`max` 与 `modifierRaw` 按客户端显示公式读）｜`unverified`；`modifierRaw`＝`_Probability_Modifier` 原值（可为负）；`shape`＝`fixed`（`min` 等于 `max`）｜`durabilityBand`（`min` 小于 `max`） | `probabilityRange` 保留，名称仍是「配置区间」，**不是随机区间，也不是「只用 max」**。`min` 大于 `max` 是非法行，生产者阻断，不写 `invalid`。区间行需要个体输入「当前强化耐久度」，界面不做下限／中点／上限三选一，也不默认 95 |
| `enchantOperations[].durabilityCost` | 每次操作消耗的强化耐久度（`_Consumption_OP_Min`／`Max` 原值）：`{ min, max }`（用户在 #46 补充的建议） | 读法是推定：只有 `inferred`／`unknown`。降级行为负且 `min` 大于 `max`（−1、−5），不排序、不取绝对值。失败时是否同样扣、耐久到 0 以后怎样未证 |
| `enchantRateModel` | 全局一份，`id` 恒为 1：`model`＝`client-display-v1`、`status`＝`ok`（已证的是客户端界面显示公式）、**`server`＝`unproven`（必带出）**、`durabilityInput`（`source`＝`itemInstance`、`panelLabelStringId`＝`1030001`、`staticRangeStatus`）、`stages`（阶段枚举 `clampWithBonusInside`→`addBonusAfter`→`addStones`→`cap`，不放表达式字符串）、`cap`＝100、`bonusRouting`＝`unproven` | 公式：`raw ＝ 耐久度 − modifier ＋ b`；`base ＝ raw 小于 min 取 min，否则 min(raw, max ＋ b)`；`shown ＝ min(100, base ＋ 另一路加成 ＋ 晶石加成)`。服务端掷骰是否等于显示值**未证**，界面须标「按客户端界面显示公式推算」。称号／药水／外交支持各走 `b`（0x29 号）还是另一路（0xf 号）**未证**，不得把 `successRateBonusSources` 映射到某一路 |

### #50 强化晶石与屏蔽标志

| 字段路径 | 内容 | 边界 |
|---|---|---|
| `enhanceCrystals`（新集合，`id`＝晶石道具 ID） | `UPGRADE_JEW`：`sortRaw`（`_Upgrade_sort` 原值）、`sort`（1 `enchant`｜2 `forge`｜3 `refine`｜4 `spiritTransfer`，其他含 0 写 `unverified`）、`enchantBonusRaw`（`_Upgrade_proba1`）、`forgeBonusRaw`（`_Upgrade_proba2`）、`levelLimit`（`_Level_SET`） | 加成是原值（0 就是 0）；单位为百分点是旁证。`levelLimit` 的读法「主件角色等级要求不超过它」是推定，只有 `inferred`／`unknown` |
| `itemShieldFlags`（新集合，`id`＝主件道具 ID） | `DANGER_UP`：`flagRaw`（`_DangerFlag` 原值）、`blocks.enchantStones`（位 1）、`blocks.enchantSharedBonus`（位 2）、`blocks.forgeStones`（位 4）、`blocks.forgeSharedBonus`（位 8）。每个 `blocks.*` 是 `{ status, value }`，`value` 为布尔：`true`＝该位置位（屏蔽） | 各位语义的证据等级由生产者按核验结果写 `ok`／`inferred`（L 节记录位 1、2 的含义当时未证）；读不出写 `unknown`，不写 `false`。出现 1／2／4／8 以外的位，生产者报错，不猜读法 |
| `enchantRateModel.crystals` | `maxPerWindow`（每次最多几颗）、`stacking`（`additive`）、`consumedOnSuccess`（成功是否消耗晶石）、`shieldAbsence`（`noShield`：不在 `itemShieldFlags` 里的道具视为无屏蔽，`DANGER_UP` 是完整配置表；不是 0，也不是未接入） | 都是 `{ status, value }`；成功是否消耗晶石是推定，标 `inferred`，读不出 `unknown`，不写成已证 |
| `forgeRecipes[].failure.losses` | 失败损失位 `hintCode` 按位拆成 `mainItem`（位 1 原件）、`materials`（位 2 材料）、`crystals`（位 4 晶石），各是 `{ status, value }`，`value` 为布尔 | `hintCode` 原值仍保留；位语义证据等级同上，读不出 `unknown`，不写 `false`。`enchantOperations.failureCode` 的位语义本修订不拆（L 节只记录其含原件破坏位，未证全部位） |

### #51 加成互斥组

| 字段路径 | 内容 | 边界 |
|---|---|---|
| `successRateBonusSources[].exclusiveGroup` | 同组最多生效一个，界面据此防呆。`{ status, value }`，`value` 为组：`title`（称号单选）｜`enchantElixir`（镶嵌神药组：高级神药、镶嵌神药）｜`enchantTonic`（镶嵌妙药组：高级妙药、镶嵌妙药） | `ok`＝原文或规则已证（两个药水组，原文「无法与镶嵌神药／妙药一起使用」）；`inferred`＝按游戏规则推定、待原文或实测（称号单选）；`none`＝明确没有互斥；`unknown`＝未证，**不等于 `none`，也不等于可叠加**。状态类型 369 的同类增益是否叠加未证，不设组 |
| `enchantRateModel.bonusGroups.stackablePairs[]` | `{ a, b, status }`：有原文或实测依据、可叠加的两组（神药组与妙药组，原文「可以和现有的拼图镶嵌妙药增益重复使用」，`ok`） | **没有列出的两组之间不代表可叠加，也不代表互斥** |
| `successRateBonusSources[].source.mergedEffectId`（`kind` 为 `item`） | 该药水授予的同一增益的效果 ID（`itemUseEffects` 的 13005701／02／04／05），或 `null` | 药水与它的效果是同一个增益，导出只留道具一行，不再另列 `kind` 为 `effect` 的来源；13005706 没有道具来源，仍以 `effect` 单列 |
| `successRateBonusSources[].appliesToEvidence` | `verified`｜`unverified` | `unverified`＝只证了 `appliesTo` 所写的一侧：称号原文只写「镶嵌成功率」的 7 个（横行霸岛、俱乐部会长、点石成金、幸运之术×2、俱乐部助理、俱乐部会员）`appliesTo` 为 `enchant`，是否也作用于锻造**未证**，界面不得当锻造生效 |

### 给 wiki-data 的导出清单

1. 清单增加 4 个集合；5 个集合补必填字段；`validate.mjs` 的分页规则不变（4 个新集合都很小，按 1024 行分页即可）。
2. 每个值写已核验的状态：K 节的 31 项预期状态见上表；#50 各位与 #51 称号单选的状态以各自单的核验结果为准，没有证据的写 `unknown`。
3. 用候选导出验证；正式包由 #46 之后合并的一张单统一重导，包身份必须包含 #42 的新增行。
4. `samples.mjs` 的 `validSamples`、`validVariants` 给出每个新字段的合法形状，`invalidSamples` 是必须被拒绝的写法；夹具（`tests/fixtures/reading-rules-v1/`）里的新字段是占位：未读出一律 `unknown`、文字段为 `null`、`requirements.rows` 为空，待重导后用 slice 脚本整体替换。

### 契约身份与提交

内容身份算法与文件清单同「R3 修订」（13 个文件，不含 `samples.mjs`）。本修订的内容哈希与契约提交号记录在同目录的 `LOCK.md`（它在锁定提交之后才出现，所以这里不写成链接）：它不入身份清单（记录身份本身，含它会自引用），由 `scripts/check-reading-contract.mjs`（`npm run ci` 内）复算核对。契约文件再有改动，必须重新锁定并更新五张 wiki-data 单的评论。

## J#47 修订（2026-12-08，journal#47，wiki-data#57）：外交羁绊与时尚收集的成功率加成

只给 `successRateBonusSources` 增加枚举值，不增删集合和字段，不升格式版本；理由同 J#40 修订（没有旧版发布物，无已部署的 PWA）。已按旧枚举生成的包仍通过校验，只是缺这些行；新行用新契约重导（wiki-data#57）。页面只补两个标签（`SettingsPanel.tsx` 的 `SCENE_TAG`、`KIND_LABEL`，类型要求穷尽）；`listBonuses` 只收 `evidence` 为 `verified` 且适用于当前场景的来源，所以新增的 `unverified`／`unknown` 行在页面上**不出现**，界面行为不变。

| 字段 | 新增取值 | 含义与边界 |
|---|---|---|
| `source.kind` | `fashionStage` | `sourceId`＝`FASHION_STATE_REWARD` 行 ID（11.2.1.1 为 7、13，状态类型 369、值 1）。`diplomacySupport` 早已在枚举里，`sourceId`＝`DIPLOMACY_SUP` ID（巴尔特 100201～100205、玛丽 500201～500205） |
| `appliesTo` | `unknown` | 来源没有任何适用范围原文（时尚收集阶段）。**不是 `both`，也不是某一侧**；界面不得把它算进强化或镶嵌。此时 `appliesToEvidence` 恒为 `unverified`（契约不在结构上绑定，由生产者保证） |
| `exclusiveGroup.value` | `diplomacyBalt`、`diplomacyMary` | 外交羁绊的一组档位：Lv.1～5 共用同一 `_BuffID`、只差 `_BuffLv`，同时只生效一档。巴尔特（锻造）与玛丽（镶嵌）各一组，不设笼统的 `diplomacy`。组归属只是**结构推定**（共用 Buff），导出写 `inferred`，不写 `ok` |

不变的约定：`addedPercent` 仍必须大于 0；数值读不出的来源仍不出行，不写 0。外交加成的百分点单位在客户端只有旁证（同族 1536、369 的模板为「%+d％」，1532 没有模板），所以这些行 `evidence` 写 `unverified`；`statedText` 在原文没写数字时为 `null`。时尚阶段的同类增益是否叠加未证，`exclusiveGroup` 写 `unknown`（不设组）。不同组之间是否可叠加仍只看 `enchantRateModel.bonusGroups.stackablePairs`，外交组没有列出，不代表可叠加，也不代表互斥。

[samples.mjs](samples.mjs) 增加外交一档与时尚一档的合法变体，以及 `fashion`（不是 `fashionStage`）、`appliesTo: null`、笼统 `diplomacy` 组的错误样本。契约内容身份与提交见 `LOCK.md`，本修订须重新锁定。

## J#50～J#53 修订（2026-12-10，epic journal#68）：装扮、羁绊支援效果、使用效果冷却组、展示面板

按手札改版定稿（评审记录第十七、十九、二十一、二十六～二十八节）补四批字段，各占一个 PR、一次锁定，wiki-data#61～#64 依次导出。**不升格式版本，入口仍是 `reading-rules-v1`，身份以内容哈希为准**，理由同 J#40：应用 `applicationReady: false`、没有部署，不存在装着旧契约的 PWA；既有集合增加必填字段，旧分片过不了新校验，须由资料仓库重锁契约后重导。页面（`src/`）不改；界面是模板，只放标签与数值，证据等级、「推算」「未证」只写在本文档，不进界面。

### J#50 装扮七类（journal#50，wiki-data#61）

七个装扮类别与集合的对应：

| 类别 | 集合 | 来源表 |
|---|---|---|
| 美容 | `beautyStyles` | `BEAUTY_SHOP` |
| 伤害数字、脚底特效 | `decorations`（`type` 区分，`_Type=2` 的归属客户端没核过，不在契约里命名） | `DECORATE` |
| 个人名片 | `nameCardAppearances` | `NAME_BACKGROUND` |
| 坐骑 | `mountAppearances` | `VEHICLE` |
| 动作美化 | `motionDecorations` | `DECORATE_MOTION` |
| 武器皮肤 | `weaponAppearances` | `WEAPON_SKIN` |

**公共字段**（六个集合都有，全部必填，缺值写 `null`／`false`，**未知不写 0**）：

| 字段 | 取值 | 缺值与边界 |
|---|---|---|
| `fashionScore` | 非负整数：时尚值＝`FASHION_BASIC_SCORE` 1 型行的 `_levelscore` 加本款 `_Quality`（`_level` 对应：美容 `_CategoryDetail`、伤害数字与脚底特效 `_SubType`、名片 `_Random_type`、坐骑 `_Vehicle_Tab`、动作美化 `_SubType`、武器皮肤 `_CategoryDetail`） | 查不到基础分写 `null`。算例：发型 11733 40＋30＝70；名片背景 1 号 40＋10＝50；武器皮肤 102040 1＋50＝51；坐骑 50001 5＋0＝5。`beautyStyles.shiningHairDisplayScore`（J#14）保留，闪耀发型上两者相等 |
| `renewal` | 非负整数：焕新值＝`FASHION_BASIC_SCORE` 2 型行。伤害数字 200；坐骑 100／300／3000；动作美化（坐垫）100／300／1000；武器皮肤 10／15／500／500；脚底特效按表写 500（黑月站显示 200，以表为准） | **美容与名片恒为 `null`**：它们按券计，数值在新集合 `fashionRenewalItems`（结构上只接受 `null`，写 0 或数值都拒绝）。其余四类查不到也写 `null`；`null` 的两种含义由类别区分，界面都写「—」 |
| `listOrder` | 正整数或 `null`：游戏列表里的顺序（评审记录第二十七节第 21 条：不放排序控件，按游戏列表顺序） | `null`＝生产者还没读出，界面退回按 `id`；不能是 0 |
| `isDefault` | 布尔：该行是每组一行的基础款／基本款，装扮页不列（动作美化 `DECORATE_MOTION` 100000、武器皮肤 `_CategoryDetail=9`、伤害数字与脚底特效的基础行） | 名片的「基本」是 `randomType` 1（真实款式），**不是** `isDefault`；只标已核验的默认款，没核验的写 `false`，核验结果写进 wiki-data#61 的报告 |

**各类专属字段**：

| 集合 | 新字段 | 内容 |
|---|---|---|
| `decorations`、`weaponAppearances` | `description` | `_Description` 原文，空串写 `null`（11.2.1.1 里黑月公主 100090 为空） |
| `mountAppearances` | `tab`、`quality` | `_Vehicle_Tab`（1／2／3，游戏页签文字用术语表的普通／稀有／闪耀，品质名是游戏原文，不取黑月站叫法）；`_Quality`（时尚值加成） |
| `motionDecorations` | `subtype`、`motionTab` | `_SubType`（1／2／3 即普通／稀有／闪耀）；`_Motion_Tab`（11.2.1.1 全是 1＝坐下） |
| `nameCardAppearances` | `draw` | 抽取到本款的占比，与 `beautyStyles.styleDraw` 同三态（`weighted`／`noWeight`／`unknown`）、同口径：池＝**同子类（`category`）、闪耀（`randomType` 2）、`view`＝1**，`weightRaw`＝本款 `_probility`，`groupWeightSum`＝池权重和，`groupCount`＝池款数。名片背景 1 号 2/726（池 92 款）；四个子类的权重和 726／4100／1354／452。基本款或不在池里写 `noWeight`（**不是 0%**）。`probabilityRaw` 原值保留 |
| `weaponSkinGroups`（新集合） | `name`、`listOrder` | 武器类型 41 组：`id`＝`WEAPON_SKIN_GROUP_ICON._WeaponSkinGroupID`（`weaponAppearances.groupId` 指向它），`name`＝`_WeaponSkinGroup_String`，`listOrder`＝该表 `_RowId`（下拉顺序）。`WEAPON_SKIN_GROUP(_CN)` 的数字列是职业可用标记，不是类型名，不导出 |
| `fashionRenewalItems`（新集合） | `sourceRowId`、`item`、`renewal`、`useWayLabel` | 按券的焕新值（`FASHION_CHANGE_SCORE`，45 行）：`id`＝券道具 ID（经公开道具字典，非公开券不出行），`renewal`＝`_ItemScore`（创意美发券 10、闪耀发型永久激活券 100……），`useWayLabel`＝`_UseWay` 原文。**没有行＝查不到这张券的焕新值**（美容用到的 72 种券里 35 种不在表里），界面写「—」，不是 0 |

美容的抽取占比继续用 `styleDraw`／`colorDraw`，**不重复加字段**。重复保存的时尚值（字串 14700184）资料里没有对应字段，**不导出**，界面写「—」。

**获取方式**（评审记录第二十七节第 16 条：兑换写 NPC 名＋地图＋坐标＋道具和数量；副本写副本＋方式＋概率）：

- **兑换**：沿用 `itemSources`（`how: eventExchange`，`source: npcExchangeGoods`）→ 兑换行 → `npcExchangeGroups`／`npcExchangeLists` → `npcs.menus`（`kind: exchange`）。新增 **`npcs.locations`**：该 NPC 的摆放位置，来自 `MAPEVENT._EventType=1`（1,246 个 NPC、1,322 处），每条 `{ slot, eventId, location, mapName }`，`location` 沿用 `mapEvents.location` 的坐标；**`mapName` 对不上地图名表时为 `null`**（11.2.1.1 里 1,322 处只对上 812 处，例：汉克尔 stage 868 (3408, 575) 没有地图名），不写空串、不按相邻图补。同一 NPC 可有多处；没有摆放写**空数组**，不等于游戏里没有这个 NPC。
- **副本**：新集合 **`dungeonPassRewards`**，`id`＝道具 ID，`sources[]` 每条是一个能获得它的副本。两种形状：
  - `method: "flipCard"`：翻牌表 `INDUN_PASSREWARD` 对得上，带 `passRewardId`（`_RowId`）、`cardTypeRaw`（`_RewardN_CardType` 原值，含义未证）、`probabilityRaw`（`_RewardN_Probability` 原值，单位未证，不换算）。
  - `method`、`passRewardId`、`cardTypeRaw`、`probabilityRaw` **四项都是 `null`**：只有 `INDUN_ITEM` 的道具与副本关系，分不出翻牌还是 Boss 掉落，也没有概率。结构上不允许只填一部分，也不允许写 0。
  - `method` 枚举只有 `flipCard`：Boss 掉落在客户端资料里没有表，证明后才能加（升级契约）。11.2.1.1 的翻牌表 269 行里只有 15 行对得上副本，其余不导出。

**界面对应**：缺值一律写「—」（epic 裁决 2）；装扮副本的方式、概率在翻牌表导出前写「—」（裁决 6）。

### 给 wiki-data#61 的导出清单

1. 清单增加 3 个集合（`fashionRenewalItems`、`weaponSkinGroups`、`dungeonPassRewards`）；6 个装扮集合各补公共字段；`npcs` 补 `locations`；按字节分页的集合清单不变（新集合都很小）。
2. 验收样例逐值对上 `samples.mjs`：薄樱 11504（`styleDraw` 1／2084，款数 404，时尚值 70）、名片背景 1 号（`draw` 2／726，池 92 款，时尚值 50）、黑月公主 100090（时尚值 19、焕新值 200）、蝙蝠 50001（页签 1、品质 0、时尚值 5、焕新值 100）、武器皮肤 102040（时尚值 51、焕新值 500）。样本里的 `listOrder`、图标、副本与 NPC 编号是占位。
3. 夹具 `tests/fixtures/reading-rules-v1/beauty-rows.json` 已按 2026-12-07 的真实导出重切（journal#96，`slice-beauty.mjs`），`fashionScore` 等新字段是真实值，不再是占位。
4. 前端 `BeautyPage` 里现有的「推算、非公告」说明文字由装扮页前端单去掉，本契约单不改页面。

### J#51 羁绊支援效果与 999999 组（journal#51，wiki-data#62）

只改 `diplomacyRewards`、`diplomacyRewardGroups`（既有集合增加必填字段，旧分片过不了新校验，须重导），不升格式版本，理由见上。来源：`DIPLOMACY_REWARD._Reward_EffectID1～4` → `EFFECT`；评审记录第十七节。

**`diplomacyRewards.effects[]`**（必填，没有效果写 `[]`；`slot` 为 1～4，空槽不出）：

| 字段 | 取值 | 边界 |
|---|---|---|
| `effectId` | `EFFECT._RowId` | 玛丽 500205 → 20200450；巴尔特 100201～05 → 20200416～20；拉达特 600205 → 20201415 |
| `kind` | `buff`（增益，如「羁绊·玛丽Lv.N」）｜`rewardHint`（奖励提示，如「奖励提示：拉达特」，**不是增益**） | 必带，缺失拒绝。11.2.1.1 里怎样区分未证（`_ApplyTime` 36000 对 1、名称前缀都只是旁证），由生产者按核验结果写，界面不猜 |
| `name` | `EFFECT._Name` 原文或 `null` | 空串写 `null` |
| `parameterRaw` | 整数：`_EffectParameter1` **原值** | **不换算成百分比**（也不接受 `"5%"`、小数、`parameterPercent` 之类字段）。提示效果的原值是 0，照写；旁证是「8周年活动-强化成功率增加(5%)」的参数也是 5，1536 类型模板写「镶嵌&强化」，单位仍未证 |
| `durationTenthsOfSecond` | 整数或 `null`：`_ApplyTime`，单位 0.1 秒（36000＝60 分钟） | 不换算；读不出写 `null`，不写 0。提示效果原值是 1，照写 |
| `evidence` | `verified`｜`unverified` | kind 与参数单位的证据。`unverified` 时界面参数写「—」（epic 裁决 7）；全部核验后才写 `verified` |

**组 999999 的表示法**：`diplomacyRewardGroups` 增加必填 `meaning`：

| `meaning` | 含义 | 内容 |
|---|---|---|
| `items` | 有道具奖励 | `entries`、`itemShares`、`totalWeight` 照旧 |
| `noItem` | **没有道具奖励**（组 999999 的约定：评审记录第十七节「物品组 999999 表示没有道具」） | `entries`、`itemShares` 为空数组，`totalWeight` 写 0；**不导出原表占位行**（20200401 × 1、权重 100，不然巴尔特、玛丽等 61 行会显示「羁绊之石 × 1　100%」） |
| `unknown` | 含义未核验 | 同样不带道具行，界面写「—」 |

11.2.1.1 里 `DIPLOMACY_REWARD` 共 252 行，209 行带效果，61 行只引用 999999（另有 6 行同时引用 999999 与别的组（爱因斯特 800201～800205 与莉萝·艾 600501），共 67 行用到它；原写 5／66 漏了 600501，已按 wiki-data#62 的 PR #72 更正；没有任何引用 999999 的行没有效果）。**以 wiki-data#62 的核验结果为准**：核验为「没有道具」写 `noItem`，没核验写 `unknown`，不写成 `items`。`diplomacyRewards.groups` 照旧保留 `groupId: 999999`，由界面按 `meaning` 决定画不画。`noItem`／`unknown` 的「为空、为 0」结构上不拦（顶层不能放 `anyOf`），由生产者保证，样本与 `tests/diplomacy-contract.test.mjs` 守住。

外交档位行（`successRateBonusSources` 的 `diplomacySupport`）的 `evidence` 仍是 `unverified`，是否改为 `verified` 由 wiki-data#62 核验决定，不在本契约单内。

样本：`samples.mjs` 的 `validVariants` 有玛丽 500205（1 组 999999 加 1 个增益）、拉达特 600205（2 组加 1 个提示）、无效果行、`noItem`／`unknown`／`items` 三种组；`invalidSamples` 有缺 `kind`、`kind` 自造、参数写成百分比、多余百分比字段、缺 `evidence`／`effects`／`meaning`。页面不改（支援效果屏由羁绊前端单实现）。

### J#52 使用效果冷却组与同组成员（journal#52，wiki-data#63）

只改 `itemUseEffects` 并新增 `cooldownGroups`，不升格式版本，理由见上。`itemUseEffects` 增加必填字段，旧分片过不了新校验，须重导。来源：`ITEM._ItemCoolTimeID`、`_CoolTimeApplyID1`、`_CoolTime1`；评审记录第十九节。

**`itemUseEffects`** 新增（紧跟 `cooldownTenthsOfSecond`）：

| 字段 | 取值 | 缺值表示 |
|---|---|---|
| `cooldownGroupId` | `_ItemCoolTimeID`：本件所在的冷却组，正整数 | 原表 0＝没有组，写 `null` |
| `cooldownApplyGroupId` | `_CoolTimeApplyID1`：使用本件后锁住的组，正整数 | 原表 0＝没有，写 `null` |

- 这里的 `null` 是「读到了没有组」，不是未读出：`itemUseEffects` 行只在读到道具行时才出。所以不会把「没读到」写成 0，也不会把 0 当组编号（校验拒绝 0）。
- 同组＝一件的 `cooldownApplyGroupId` 等于另一件的 `cooldownGroupId`。用了本件，`cooldownGroups[cooldownApplyGroupId].members` 里的道具都进入冷却。**界面取的是本件的 `cooldownApplyGroupId`**，不是 `cooldownGroupId`。
- 两种情况界面按「没有同组道具」处理（评审记录第十九节，评审时再定）：`itemUseEffects` 行里有冷却时间但两个组都是 `null` 的共 612 件（消耗品栏 457＋装备栏 1／3 155；wiki-data#63 实测）；8 件只有 `cooldownApplyGroupId`、自己不在任何组（例：原味棒棒糖使用后锁 13003；13003 仍照常有 `cooldownGroups` 行，成员由 `cooldownGroupId`＝13003 的道具组成）。
- 第二冷却槽在 11.2.1.1 道具表里：`_CoolTime2` 全空；`_CoolTimeApplyID2` 有 1 件非零（170196724，值 5），不导出。冷却单位 0.1 秒，不换算。

**`cooldownGroups`**（新集合，`id`＝冷却组编号）：

| 字段 | 取值 | 缺值表示 |
|---|---|---|
| `members[].item` | 道具引用（本包公开道具字典） | — |
| `members[].cooldownTenthsOfSecond` | 成员自己的 `_CoolTime1`，0.1 秒 | 没有或为 0 写 `null`，界面写「—」，不写 0 |

- `members`＝`_ItemCoolTimeID`＝本组编号的全部道具，按道具编号升序。搜索（道具名称）、分页（每页 10 条）和「冷却时间小于本件」筛选都在前端对 `members` 做，不扫全表；「共 N 件」＝`members.length`。
- 组可能很大（组 10012 有 630 件）；单行过大时按本包的分片规则拆分，不在契约里限制成员数。
- 只给被某个道具作为 `cooldownGroupId` 引用的组出行；只被 `cooldownApplyGroupId` 引用、没有成员的组不出行，界面见查不到行按「没有同组道具」处理。

样例（评审记录第十九节）：170195401 普通恢复药水，`cooldownTenthsOfSecond` 100（10 秒）、组 10001、锁组 10001，同组 125 件，其中冷却时间小于本件的 33 件。`samples.mjs` 的 `validSamples.cooldownGroups` 只放 3 件示意；`validVariants` 有普通药水、有冷却无组、只锁别的组三种 `itemUseEffects`；`invalidSamples` 覆盖组编号 0、字符串、省略字段，成员缺冷却时间或写成裸数字。页面不改。

### J#53 「展示」面板全部品质与要求取值（journal#53，wiki-data#64）

改 `itemDisplayPanels`（`requirements.rows[]` 增加必填 `value`，`quality` 语义变宽）并新增全局集合 `panelStrings`，不升格式版本，理由见上。`rows[].value` 是既有集合新增必填字段，旧分片过不了新校验，须重导。来源：`ITEM._RequireN_Type／_ID／_Value1／_Value2`、`_RareLimit`、`GLOBAL_STRING`；评审记录第二十、二十一节。

**`requirements.rows[].value`**（必填；任何类型都有，含契约四项没覆盖的类型）：

| 字段 | 取值 | 边界 |
|---|---|---|
| `value1`、`value2` | `_RequireN_Value1`、`_Value2` **原值**，整数 | 照实保留，含 0；不解释。库里 47 个要求槽的 `_Value2` 是空串，导出按 0 读（推定，与 `Value2`＝0 的「无上限」同读）。其他类型（职业、道具、技能……）两个值的含义因类型而异，界面只按 `label` 原文显示 |
| `range` | 区间类：`{ min, max }`；其他类型 `null` | 只给「值是等级区间」的行：`1／3` 与 `1／365`（限制级别）、`1／578`（所需超越等级），客户端对这几类按下限▲、上限▼拼写（评审记录第二十一节，已证）。`min`＝`value1`；`max`＝`value2`，**`value2` 为 0＝没有上限，写 `null`**，不是上限 0（校验拒绝 `max: 0`） |

- 「限制级别」有上限的道具共 142 件（`1／365` 且 `value2`＞0）。`requirements.level` 形状不改，仍只有下限；上限只在 `rows[].value.range`。界面拼等级要求行以 `rows` 为准。
- 超越等级 `1／578` 的值≥10000 时是超越2（`所需超越2等级：SLv.%s`），值按超越2 等级表（`SPParagonLevelManager`，第「值−1」条）取名称，这张表**不在本契约**；界面取不到名称时写「—」。`range` 照常给 `{ min: value1, max: null }`（此时 `min` 是超越2 等级表的键，不是等级数，界面不得把它当等级拼「N ▲」）。
- 11.2.1.1 里 `1／1`（类型）、`3／3`、`8／1` 等的取值不是区间：`range` 一律 `null`，`value1`／`value2` 原值保留，不得为凑区间而写成 min／max。

**`quality`**（既有字段，语义变宽）：**每件道具**都导出（`ITEM._RareLimit` 原值，11.2.1.1 只有 1～5），不再只限装备栏；游戏对 [其它] 道具也写「品质：普通」，非装备类是推定。`null`＝`_RareLimit` 读不出，界面写「—」，不是不显示，更不是 0。`qualityLabel` 是品质名；完整行文字取 `panelStrings.quality`。

**`panelStrings`**（新全局集合，`id` 恒为 1）：展示面板的固定客户端字串，取自 `GLOBAL_STRING`，**导出而不写死在前端**（字串随客户端版本变；措辞以数据为准）。读不到的串写 `null`，界面写「—」，不自拟。

| 字段 | `GLOBAL_STRING` | 11.2.1.1 原文 |
|---|---|---|
| `limits.lower`／`upper`／`between` | 1200010／1200011／1200012 | `%I64d ▲`／`%I64d ▼`／` ~ `（含前后空格，原样保留） |
| `limits.paragonLower`／`paragonUpper` | 28000013／28000014 | `%s ▲`／`%s ▼`（超越2 按名称拼） |
| `quality[]`（`quality` 1～5） | 20206420～24 | `品质：普通`、优秀、精良、史诗、传说 |
| `statuses.trade／breakdown／storage` 的 `allowed`／`forbidden` | 15500031～36 | `可以交易／不能交易`、`可以破坏／不能破坏`、`可以存仓／不能存仓` |
| `auction.forbidden`／`categoryTemplate` | 1000119／1000120 | `不能拍卖`／`拍卖分类：%s` |

- 拼法：只有下限＝`lower`；上下限＝`lower`＋`between`＋`upper`；只有上限＝`upper`。`%I64d`、`%s` 是占位符，由界面代入。例：22224061 限制级别 40～60 → 「40 ▲ ~ 60 ▼」。
- **「不能」还是「不可」**：数据里是「不能」（15500031～36、1000119），评审记录和原型里混用的「不可」不是客户端字串；界面以 `panelStrings` 为准。这是已定的口径，不再逐处追查。
- 要求行的标签（`限制级别：%s`、`所需超越等级: Lv.%s`、`所需超越2等级：SLv.%s`）仍由 `rows[].label` 与既有要求原文给出，不进 `panelStrings`。

样例（评审记录第二十一节）：`22224061` 拉尔希的每日修行计划（限制级别 40～60，品质 1）；`180190104` 金（其它 3/0，品质 1；有一行 1／365 限制级别 1、`value2` 0，`max` 为 `null`）；只有下限（`value2` 0、`max` 为 `null`）、非区间类型 `1／1`、品质读不出写 `null` 各一行。`84905009`（品质 5、三条要求、耐久范围 200～250）展示字段齐。`invalidSamples` 覆盖缺 `value`、拼好的字符串、`max: 0`、缺 `range`、品质写成名称、`panelStrings` 品质 0／缺 `auction`／`id` 非 1。测试：`tests/panel-requirements-contract.test.mjs`。页面不改（界面要显示「—」与新拼法，由展示面板的前端单实现）。

### J#72 强化配方条件：角色等级、超越等级（journal#72，wiki-data#65）

`forgeRecipes[]` 新增必填 `requirements`，不升格式版本，理由见上；既有集合新增必填字段，旧分片过不了新校验，须重导。读法与证据见 wiki-data `docs/forge-condition-evidence.md`（N 节），来源 `ITEM_UPGRADE._RequireN_*`。`conditions` 原值照留，`requirements` 是从它读出的结果。

| 字段 | 取值 | 缺值表示 |
|---|---|---|
| `requirements.characterLevel` | `{ status, value }`：`inferred`＝读出，`value` 为正整数｜`none`＝配方没有该条件槽｜`unknown`＝歧义或读不出 | `none`／`unknown` 时 `value` 为 `null`；**不写 0**。没有 `ok`：客户端没有读条件列的代码，读法只能是推定 |
| `requirements.transcend` | `{ status, stage, value }`：`inferred` 且 `stage`＝`I`（超越Ⅰ，`value` 为整数文本）｜`inferred` 且 `stage`＝`II`（超越Ⅱ，`value` 为 `LIMIT_EXP2._SLv_String` 原文）｜`none`｜`unknown` | `none`／`unknown` 时 `stage`、`value` 都是 `null`；超越Ⅱ的 `value` **原样写、不去尾零**（`"0.01"`、`"12.50"`），与 `itemDisplayPanels.requirements.transcendII` 同口径 |

读法（wiki-data#65，`inferred`）：条件 1／365＝角色等级，要求 `Value1`＞0 且 `Value2`＝0；`Value1`＝0 是歧义（11.2.1.1 共 202 条），写 `unknown`。条件 1／578＝超越等级：`Value1`＜10000 为超越Ⅰ（整数），≥10000 为超越Ⅱ，取 `LIMIT_EXP2[Value1]._SLv_String` 原文。没有该轴的槽写 `none`。其他条件槽（如 4／1）不读，只在 `conditions` 保留。

样例：配方 27671（主件 84905009）→ 角色等级 300、超越Ⅱ `"0.01"`；配方 30027（主件 51000644）→ 角色等级 295、超越 `none`。`samples.mjs` 另有超越Ⅰ（`"125"`）加角色等级 `unknown`、超越 `unknown` 两行；`invalidSamples` 覆盖缺 `requirements`、角色等级 0、`ok` 状态、`none` 带值、超越缺阶段、值写成数字、超越Ⅰ带小数、`unknown` 带阶段。测试：`tests/forge-requirements-contract.test.mjs`。页面不改（强化试算和配方块由前端 #58 实现）。

### J#97 `panelStrings` 补信息行三个标签（journal#97 第 1 步，wiki-data 导出为第 2 步）

`panelStrings` 增加必填 `info`，不升格式版本（reading-rules-v1 未发布，理由见上）。`panelStrings` 是既有集合，旧分片过不了新校验，须重导。只改契约；界面里写死的 `INFO_LABELS` 不在本步改，等资料仓库导出后另做。

| 字段 | `GLOBAL_STRING` | 11.2.1.1 原文 | 读不到 |
|---|---|---|---|
| `info.durability` | 1030001 | `强化耐久度：%d` | `null`，界面写「—」 |
| `info.enhanceMax` | 1030002 | `属性强化最高等级：%d` | 同上 |
| `info.sealCount` | 13004005 | `可封印次数: %d次` | 同上 |

- 三条都是**模板**，含 `%d`，由界面代入数值（强化耐久度、属性强化最高等级、可封印次数）；占位符原样保留，不在导出时代入。
- **标点照原文，不统一**：`sealCount` 的冒号是半角冒号加空格（`可封印次数: %d次`），另两条是全角冒号。工单里写的「可封印次数：N次」是转述，不是原文。
- **没有导出的相近串**：`16020001`「强化耐久度: %d ~ %d」是耐久范围写法，而范围本身只有推定（`durability.range`），不导出；`13004002`「可封印次数：」只是前缀；`13004006`「剩余封印次数（适用于%d次~%d次区间）」是另一处界面。
- 面板**实际使用**哪一条客户端没有代码证据，这是候选对应；以 wiki-data 的核验为准（核验不了就写 `null`，不猜）。计数（成功、缺失、歧义、未知）由 wiki-data 写。

样本：`validSamples.panelStrings` 的 `info`（`sealCount` 示意读不到写 `null`）；`invalidSamples` 覆盖缺 `info`、缺一项、写成数字。测试：`tests/panel-requirements-contract.test.mjs`。真实夹具 `display-rows.json` 的 `panelStrings` 行补了三项 `null` 占位，重导后由 slice 脚本整体替换。页面不改。

## J#95 修订（2026-12-11，journal#95）：清单的装扮「列出款数」

资料包清单 `manifest.json` 新增必填顶层字段 `listedCounts`，给首页显示装扮各功能的条数，**不用为数条数而加载约 2 MB 的装扮资料行**。不升格式版本，理由同 J#40：应用 `applicationReady: false`、没有部署，不存在装着旧契约的 PWA；清单是封闭结构，旧清单缺该字段过不了 `assertManifest`，须由资料仓库重锁契约后重导（与其余待导出的契约变更合并为一次重锁）。页面（`src/`）不改，首页读清单计数另开步骤。

| 字段 | 取值 | 对应集合 |
|---|---|---|
| `listedCounts.damage` | 非负整数：伤害数字 | `decorations`，`type` 为 1 |
| `listedCounts.footEffect` | 非负整数：脚底特效 | `decorations`，`type` 为 2 |
| `listedCounts.card` | 非负整数：个人名片 | `nameCardAppearances` |
| `listedCounts.mount` | 非负整数：坐骑 | `mountAppearances` |
| `listedCounts.motion` | 非负整数：动作美化 | `motionDecorations` |
| `listedCounts.weaponSkin` | 非负整数：武器皮肤 | `weaponAppearances` |

美容（`beautyStyles`）不在此列：首页的美容条数沿用集合总数。

**口径**（与前端现行算法 `src/fashion/categories.ts` 的 `toEntries` 一致，装扮页列出什么、首页就数什么）：

1. 一律排除 `isDefault` 为 `true` 的基础款／基本款。
2. 个人名片另排除 `view` 不是 1 的行（游戏里不显示）。名片的「基本」是 `randomType` 1 的真实款式，不是 `isDefault`，照常计入。
3. 伤害数字与脚底特效同属 `decorations`，按 `type` **分开计数**，两项各自独立；二者不能合并成集合行数，也不能用 `decorations` 的 `count` 代替。
4. 其余三类（坐骑、动作美化、武器皮肤）只排除基础款。

**读不出写什么**：六项都是必填非负整数，**没有 `null`**，也不写 0 冒充未知：清单要求全部集合齐全，列出款数总能由对应集合算出。生产者算不出时不应导出清单。读取端遇到旧清单（缺字段）是校验失败，由前端按「—」处理，不当成 0。

**校验**（`assertManifest`）：每项不超过其集合的总行数，伤害数字＋脚底特效合计不超过 `decorations` 的行数；这只是防呆，**不证明数字正确**。数字的正确性由 wiki-data 独立核对与前端算法一致（11.2.1.1 现数：伤害数字 127、脚底特效 20、名片 1089、坐骑 137、动作 263、武器皮肤 1655，**以 wiki-data 实测为准**，本节数字只作参照）。

**dataVersion**：`versionInput` 在原有内容后追加 `[damage, footEffect, card, mount, motion, weaponSkin]` 六个整数（固定顺序），列出款数因此参与 `dataVersion`，改任何一项版本都变。

测试：`tests/listed-counts-contract.test.mjs`（缺字段／缺一项／多余字段被拒、非整数与负数被拒、合计超行数被拒、六项各自参与版本）；`tests/reading-contract.test.mjs` 的空清单带六项 0。

## J#128 修订（2026-12-11，journal#128，epic journal#107）：候选词条逐档的「85% 参考」「档内占比」「刷出」

道具详情「普通候选词条」表的后三列。**兼容性判断**：`affixCandidateSets.lines[]` 增加必填字段 `tiers`，既有集合的**形状**有变，按旧形状生成的 `affixCandidateSets` 分片不再通过校验，须由资料仓库重锁契约后重导（只有这一个集合变）。reading-rules-v1 尚未发布，不升格式版本，入口仍是 `reading-rules-v1`，身份以内容哈希为准；哈希的文件清单不变（不含 `samples.mjs`）。

`lines[].tiers`：数组，每个 `optionIds` 里的等级一项（`optionId` 指向 `enchantOptions`，档位与初始范围仍从那里读）。没有逐档数值的行（宝石锤子／重洗行、指定词条行、没有等级的行）为空表 `[]`，不是 `null`。每项四个字段都必填：

| 字段 | 含义 | 为 `null` 时 |
|---|---|---|
| `optionId` | 该档词条 ID | 不可空 |
| `reference85` | 该档初始范围 最小＋(最大−最小)×0.85，有小数向上进一位，整数；生产者算好写入，前端不再算。不是几率 | 范围倒置或未知 |
| `listSharePercent` | 档内占比：该档权重 ÷ **同一候选列表内**全部档权重之和 × 100，不取整（界面按两位小数显示）。只是配置权重的占比，权重是否等于服务端抽中几率未证 | 列表断链、权重为负或总和为 0 |
| `spawnPercent` | 刷出：`{ value, basis }`，value＝`listSharePercent` ÷ 该词条组的候选列表数，不取整。`basis` 现只有 `equalChoiceAmongLists`：先在组内各列表间等概率选一个再按档权重选档，**这一前提是推定、未证**，客户端不读词条组表，抽取在服务端 | 档内占比为 `null`，或词条组有断链／空池，或没有候选列表 |

界面只放数值：`listSharePercent` 显示成「36.90%」，`spawnPercent.value` 显示成「≈3.08%」；`null` 写「—」。证据等级（推定、未证）不进界面，写在本节和 wiki-data 文档里。

校验（`validate.mjs` 的结构校验）只检查形状；`reference85` 为整数，`basis` 为已定枚举，其余数字不做范围校验（数值正确性由 wiki-data 独立核对）。样本见 `samples.mjs` 的 `affixCandidateSets`（第 2 行带三个值，第 3 档为 `null`），错误样本见同文件。

给 wiki-data 的导出清单：重锁契约后，`affixCandidateSets` 每行 `lines[].tiers` 按上表导出，其余集合不变。

## J#146 修订（2026-12-11，journal#146，epic journal#107）：觉醒候选词条的「85% 参考」

觉醒词条候选表（原型 znKjI）的「85% 参考」列。**兼容性判断**：`equipmentAwakeningPools.candidates[]` 增加必填字段 `reference85`（整数或 `null`），既有集合的形状有变，按旧形状生成的 `equipmentAwakeningPools` 分片不再通过校验，须由资料仓库重锁契约后重导（只有这一个集合变）。reading-rules-v1 尚未发布，不升格式版本，入口仍是 `reading-rules-v1`，身份以内容哈希为准；哈希的文件清单不变（不含 `samples.mjs`）。

| 字段 | 含义 | 为 `null` 时 |
|---|---|---|
| `reference85` | 该候选 `range` 的 最小＋(最大−最小)×0.85，有小数向上进一位，整数；生产者算好写入，前端不再算。只是对已证范围做算术，不依赖抽取规则（条数组合、取值分布均未证），**不是几率** | 范围倒置或超出安全整数 |

界面只放数值：千分位整数，带词条模板的单位；`null` 写「—」。

给 wiki-data 的导出清单：重锁契约后，`equipmentAwakeningPools` 每个候选按上表导出，其余集合不变。

## J#187 修订（2026-12-27，journal#187）：清单 `gameVersion` 不写死

项目只提供单一游戏版本（当前客户端版本），换版本整体迁移（wiki-data#99、wiki-data ADR 0002）。清单的 `gameVersion` 不再是固定常量 `11.2.1.1`，改为游戏版本号格式：四段十进制数字，每段无前导零（如 `11.2.1.1`、`11.2.2.1`）；空串、三段或五段、带字母、带空格、前导零都拒绝。值由资料仓库取当前输入基线的版本写入，前端照清单显示。

**兼容性判断**：只放宽这一个字段的取值，字段名、类型、必填与含义都不变，旧清单（`11.2.1.1`）在新校验器下仍然有效，属于兼容修改，格式入口仍是 `reading-rules-v1`，`versionInput` 不变（`gameVersion` 本来就参与 `dataVersion`）。契约内容身份随文件字节改变，wiki-data 须按 [LOCK.md](LOCK.md) 重锁后重导。规则包与道具包的同源配对照旧：`databaseSha256` 与道具包相同、`gameVersion` 与道具包相同，否则前端拒绝混合资料。

上文各节出现的 `11.2.1.1` 及其条数是当时那份输入的核验记录，不是契约限定的版本。
