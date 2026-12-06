# reading-rules-v1：规则资料静态包

与 `items-v1` 独立的格式。当前是供两仓验证的契约，是否已冻结须看生产者锁中的真实来源提交，不能用工作区内容冒充已发布版本。

- `manifest.json` 描述一个游戏版本、契约与生产内容身份、各集合的总数及分页。`dataVersion=SHA256(UTF8(versionInput(manifest)))`。`workspace-candidate` 不允许作为正式发布依据；只有 `versioned-export` 才携带已提交的契约与生产代码身份。应用不自动切换到候选。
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
