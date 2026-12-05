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

85% 参考值：`reference85.value` 由生产者按“最小＋(最大−最小)×0.85，有小数向上进一位”算出整数；`basis` 区分宝石单词条重洗范围与整件重洗候选范围；觉醒石、觉醒词条、奈落词条为 `null`。它不是几率。镶嵌适用操作、二选一、适用装备类型和成功率加成来源不在本批，归 J#15；美容券部位／等级／性别归 J#14。
