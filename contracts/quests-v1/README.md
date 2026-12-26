# quests-v1：游戏任务静态包

状态：**草案，工作区内容，尚未冻结**。唯一来源为本目录；资料仓库 `latale-wiki-data` 在合入后锁定来源提交与下方“契约内容身份”再导出。没有真实来源提交时，工作区哈希只能用于联调，不能用于发布或切换当前版本。产品规格见 [任务规格](../../.scratch/quests/spec.md)，共用流程见 [数据契约协作](../../docs/data-contract.md)。

## 原则

1. **只收已证字段。** 依据是资料仓库 R1～R6 核验（大类成员、领取条件、完成目标、奖励、领取／提交方、相关副本）与用户 2026-12-05 的裁决。证不出的读法不进契约，也不用名称、相邻编号、`_Quest_Kind` 补成员。
2. **未知、缺失、零值分开。** 见下“状态词”。没有可靠资料的分区在包里是空集合或 `none`／`unconfigured`，页面整块隐藏，不显示“-”或“无限制”。
3. **原文不改写。** 任务名、说明、地点文字、NPC 名原样保存；Wiki 定名只出现在大类标签与活跃种类标签，并带 `wiki-named` 来源。
4. **任务与点数任务身份分开。** 觉醒1／觉醒2／超能点数是 `pointMissions`（AWAKEN_MISSION、ULTRA_MISSION 行），不是 QUEST，不与同名普通任务合并。
5. **不暴露原表结构。** 字段按页面含义命名；少数原值（`isUlvRaw`〔尺度另由 `scale` 给出〕、`activityValueRaw`、`randomWeightRaw`、`remoteFlag`、`cityNameRaw`、`probability`）标明“原值”，单位或语义未证，不换算。

## 文件与地址

数据根推荐 `/data/quests-v1/`。`current.json` 是 `Pointer`，指向 `versions/<dataVersion>/manifest.json`；版本目录不可变，只读路径固定：

| 路径（相对版本目录） | 内容 |
| --- | --- |
| `manifest.json` | `Manifest`：格式、游戏版本 `gameVersion`（取资料输入基线的版本，见「兼容与版本」）、`kind`、`scope`、输入／契约／生产代码身份、各集合分片登记 |
| `<集合名>/<序号>.json` | `{formatVersion, collection, rows}`，每片 1～256 行，按 `id` 严格递增；清单登记路径、字节数、SHA-256、行数、首末 `id` |

- `dataVersion = SHA256(UTF8(versionInput(manifest)))`（`validate.mjs` 导出 `versionInput`）。`kind=workspace-candidate` 不得当正式依据；`versioned-export` 必须带 `contractCommit` 与 `producerCommit`。
- `scope=full-public` 为完整包；`producer-test-subset` 是测试子集，页面必须标明范围，不能冒充全量。子集仍须引用闭合（见“一致性”）。
- 读取失败、哈希不符、结构不符都不能显示成“没有任务”。

## 集合一览

| 集合 | `id` | 一行是 | 读法 |
| --- | --- | --- | --- |
| `categories` | 1～18 的表序 | 一个大类 | 固定 18 行；顶部切换按表序，道具跳转打开表序最前的大类 |
| `catalogs` | 大类序号 | 目录型大类的分组树 | 只有目录型大类（含一转／二转的链序）且有成员或断引用时才有行；浏览与「上一项／下一项」按此顺序 |
| `chains` | 1..n，按组内最小任务编号排序 | 一个任务链（连通组，≥2 个任务） | 「查看任务链（N 项）」；边先→后，可分叉合流，无环 |
| `quests` | QUEST `_RowId` | 任务详情 | 一页顺序分区的全部数据 |
| `questIndex` | 同 `quests` | 列表／搜索行 | 与详情同口径的名称、大类、链、原目的、奖励道具编号 |
| `items` | 道具 ID | 本包引用到的公开道具名 | 道具引用只存编号，名称在此（同一快照字典） |
| `itemLinks` | 道具 ID | 该道具关联的任务 | 道具详情「关联任务」标签读它（见“任务与道具”） |
| `pointMissions` | 生产者序号（只作分页键） | 一条点数任务 | 共 141 行（觉醒1 30、觉醒2 7、超能点数 104），前端整集读取 |
| `activeChests` | 序号 | 一个活跃宝箱等级段 | 每段固定 50／100／150／200 四档 |

## 大类（`categories`，固定表）

| 序 | 键 | 标签 | 名称来源 | 成员身份 | 浏览 |
| ---: | --- | --- | --- | --- | --- |
| 1 | `main` | 主线 | 游戏原文 2300101 | QUEST | `catalog`：章→节→任务 |
| 2 | `side` | 支线 | 游戏原文 2300105 | QUEST | `catalog`：章→节→任务 |
| 3 | `class1` | 一转 | Wiki 定名 | QUEST | `chainOrder` |
| 4 | `class2` | 二转 | Wiki 定名 | QUEST | `chainOrder`，直接后续标 `followUp` |
| 5 | `awaken` | 觉醒 | Wiki 定名 | QUEST | `catalog`：开启路线，带适用职业编号 |
| 6 | `partner` | 召唤兽激活 | Wiki 定名 | QUEST | `catalog`：按召唤兽 |
| 7 | `legend1` | 传奇1 | Wiki 定名 | QUEST | `catalog`：职业→章节 |
| 8 | `legend2` | 传奇2 | Wiki 定名 | QUEST | `catalog`：职业→章节 |
| 9 | `relic` | 圣石 | Wiki 定名 | QUEST | `catalog`：按圣物 |
| 10 | `awakenPoint1` | 觉醒1 | Wiki 定名 | 点数任务 | `pointList` |
| 11 | `awakenPoint2` | 觉醒2 | Wiki 定名 | 点数任务 | `pointList` |
| 12 | `ultra` | 超能 | Wiki 定名 | QUEST | `catalog`：按印章 |
| 13 | `ultraPoint` | 超能点数 | Wiki 定名 | 点数任务 | `pointList` |
| 14 | `everyday` | 每日 | 游戏原文 2300104 | QUEST | `pagedList` |
| 15 | `activity` | 活跃 | Wiki 定名 | QUEST | `catalog`：种类→等级段 |
| 16 | `field` | 野外 | Wiki 定名 | QUEST | `pagedList` |
| 17 | `tutorial` | 教程 | Wiki 定名 | QUEST | `pagedList` |
| 18 | `normal` | 普通 | Wiki 定名 | QUEST | `pagedList` |

- `labelSource`：`game-text`（带 `stringId`）或 `wiki-named`。校验器按上表固定核对，不能改写标签或来源。Wiki 定名只用于标签，不改写任务详情里的游戏原文。
- `memberCount`：包内该大类成员数（二转含直接后续，页面可按旧裁决只数 `member`）。`unresolvedReferenceCount`：目录指向却不在 QUEST 里的编号（传奇 7+7、每日 46），不是成员，也不是“已删除”；目录型大类的数等于目录里各组 `unresolvedQuestIds` 之和，每日等分页大类只给计数。
- 一个任务可属于多个大类：`quests.categories` 升序列出，详情顶部全列，从道具跳入时取第一个。当前证据下 QUEST 类之间交集为 0，但契约不依赖这一点。
- 搜索只在当前大类内进行；没有跨大类搜索。

## `catalogs`：目录分组

`groups` 是一到两层分组：`kind` 层级由大类固定（`1,2` chapter→section；`3,4` chain；`5` route；`6` partner；`7,8` class→legendChapter；`9` relic；`12` seal；`15` activityKind→levelBand），校验器核对。分组有子分组时不直接挂成员。

| 字段 | 含义 |
| --- | --- |
| `number` | 章号／节号／活跃 `_Quest_Type`（16、17、18）等原值，没有则 `null` |
| `label` | `text`（`source` 为 `game-text` 或 `wiki-named`）；`chapter_row_missing`；`unnamed`。职业等无名称的分组用 `classIds`，名称由其他资料包解析 |
| `levelBand` | 活跃等级段：`minLv`、`maxLv`、`isUlvRaw`（`_IsULV` 原值，保留）、`scale`（尺度，见下“等级段尺度”） |
| `members` | 阅读／链序的有序成员；同一分组内任务唯一，跨分组（如各职业共用的传奇任务）可重复 |
| `members[].role` | `member`；二转直接后续 `followUp` |
| `members[].activity` | 仅活跃：`title` 短标题（与任务名不同，两者都保留）、`activityValueRaw`、`randomWeightRaw`（权重只显示原值，不换算概率） |
| `unresolvedQuestIds` | 目录断引用编号，升序 |

**等级段尺度 `levelBand.scale`（J#73）**：`{ status, value }`，出现在目录的 `levelBand` 分组和 `activeChests` 的等级段，读法来自 wiki-data#66（`_IsULV`，169 行 0 反例，证据 `inferred`）。

| `isUlvRaw` | `scale` | 含义 |
| --- | --- | --- |
| 0 | `{ "status": "inferred", "value": "level" }` | 角色等级段（60～300） |
| 1 | `{ "status": "inferred", "value": "transcend" }` | 超越等级段（0～10000，10000 表示不封顶，原值） |
| 其他 | `{ "status": "unknown", "value": null }` | 读不出，不猜 |

- 校验器核对 `scale` 与 `isUlvRaw` 一致，不能自相矛盾；`minLv` 不超过 `maxLv`。
- 协调裁决（2026-12-10）：`inferred` 且全量无反例，视同「证实」，页面可以写「超越」。`status` 只用来区分读出与读不出，页面不展示证据等级。
- **同一任务可在两个尺度各有一行**（如 24710123，共 22 个任务）：`(minLv, maxLv)` 在任务内不唯一，成员与分组须连同 `scale` 一起区分，读取方不得以 `(minLv, maxLv)` 作键。

支线「天衍来客」：节存在、章行缺失，分组 `kind=chapter`、`number=3`、`label.state=chapter_row_missing`，节挂在其下；不挂相邻章，不编章名。

## `quests`：任务详情

分区顺序对应页面：基础说明 → 领取条件与地点 → 完成目标 → 提交消耗 → 相关副本 → 提交方式 → 分档奖励 → 直接后续 → 任务链。

| 字段 | 含义与状态 |
| --- | --- |
| `name` | 任务名原文 |
| `categories` | 所属大类序号，升序，至少一个，只能是 QUEST 类 |
| `chainId` | 所属任务链 `chains.id`；没有链边为 `null`。有已解析的前置或后续就必须有 |
| `purpose`、`note` | 原目的、任务级补充说明（`_Mission_Note1`，不绑定目标槽；字面“0”视为未配置）。`Text`：`present` 带原文；`empty` 原文为空，不补写，页面隐藏 |
| `conditions` | 领取条件，见下表 |
| `giver` | `text` 原领取文字；`place` 原领取地点文字；`candidates` 领取候选 NPC（`npcId`、`name`、`positions`）。按 NPC 编号逐个列出，不合并同名；名称与原文字不同时两边都显示；没有候选的只显示原文字，不推断领取方。`positions` 见下“NPC 摆放” |
| `goals` | 完成目标，见下表 |
| `acquisition` | 领取所得：`slot`、`item`、`count` |
| `consumption` | 提交消耗。`pairedGoalSlot` 仅在同任务、同道具、同数量的「所需道具」目标上标对应；数量不同的分开显示；所需道具目标不自动推出扣除 |
| `submission` | `text` 原提交文字；`place` 原提交地点文字；`npc`：`unconfigured`／`resolved`（`id`、`name`、`positions`）／`missing`（定义缺失，保留 `id`）；`remoteFlag` 为 `_Complete_Remote` 原值，只证明配置标记，不证明游戏端执行方式 |
| `cityNameRaw` | `_City_Name` 原值；名称证不出，**页面不展示** |
| `rewards` | 分档奖励，见下表 |
| `dungeons` | 相关副本：`dungeonId`、`name`、`basis`（`targetMonsterConfigured` 目标怪物在副本刷怪里；`requiredItemKnownDrop` 所需道具是该副本怪物的任务掉落）。空数组只表示没有证据路径，**不是**与副本无关，也不是“不可重复” |
| `successors` | 直接后续（出边并集：他人前置的反向边＋`explicitNext`），`state=missing` 的目标保留编号不链接 |

**NPC 摆放 `positions`（J#49 坐标；J#159 地图编号与地图名）**

出现在 `giver.candidates[]` 与 `submission.npc`（仅 `state=resolved`），类型 `Array<{ mapId, mapName, x, y }>`：`x`、`y` 为整数（`MAPEVENT._PosX`、`_PosY` 原值，单位不换算）；`mapId` 是摆放所在地图（场景＋地图分组）的编号字符串，只作身份，界面不显示，`mapName` 是该摆放所在场景的名字。

| 情况 | 表达 |
| --- | --- |
| 一处摆放 | 一个元素，如 194001050 → `[{ "mapId": "419-0", "mapName": "卡利", "x": 640, "y": 1355 }]` |
| 多处摆放 | 每处摆放一个元素，按 `MAPEVENT._RowId` 升序；不去重、不合并相同坐标 |
| NPC 有编号、没有摆放 | 空数组 `[]`（如 24710002）；页面写「—」。**未知不写 0**，也不写 `null`、`{x:0,y:0}` |
| `submission.npc` 为 `unconfigured`／`missing` | 没有可查的 NPC，**不带** `positions` 字段（带上即拒绝） |

- 来源：`MAPEVENT` 中 `_EventType=1` 的行，`_EventTypeID` 是 NPC 编号。不用 `QUEST_PS._QuestNpc_X/Y{1,2}`：wiki-data#17 证明它与 NPC 实际摆放冲突，覆盖的任务也少。
- **地图编号 `mapId`（J#159，用户裁决 C19）**：`"<_StageID>-<_MapGroupID>"`，两段都按十进制数字规范化、无前导零（`"198-0"`、`"88-10"`），正则 `^(0|[1-9][0-9]*)-(0|[1-9][0-9]*)$`。每处摆放必带。`MAPEVENT._MapID` 是地图组内的碎片号（1,338 行里 1,306 行为 0），不是另一张地图，不进契约。
- **地图名 `mapName`**：**场景名**，取 `WORLD_MAP_STAGE[_StageID]._Name`（去首尾空白，名称可见性与装扮页相同）。它是整个场景的名字（如「艾丽娅斯城市」），不是细分地图名；与 wiki-data 装扮 NPC 摆放（`reading-export/world.mjs` 的 `readStageNames`，journal#117 D26 裁决）共用同一来源和同一函数，同一个 NPC 在装扮页与任务页同名。没有场景行、名字为空或名字损坏／占位为 `null`（不写空串、不推断、不拿相邻场景补），页面写「—(x,y)」。`MAP_INFO` 与 `WORLD_MAP_GROUP` 的细分名都不用、不回填。
- 来源证据（S-20261207 库，11.2.1.1；证据写文档，不进界面）：NPC 摆放 1,338 行里场景行存在 826 行，其中名字可见 809 行（`mapName` 有值），名字为空 7 行、损坏 10 行（写 `null`）；512 行（139 个场景号，如 504、704、863～868）没有场景行，写 `null`。**未选细分名的原因**：`MAP_INFO`（键写法不统一，数字解析后命中 1,220 行）与 `WORLD_MAP_GROUP`（(Stage,Group) 不唯一，命中 586 行）同时有名的 554 行里有 129 行不一致（如 (4,1) 普鲁顿神殿1层／4层、(3,3) 山林地带里面／出口、(37,3) 传送门／贝斯港口），库内没有证据说明游戏显示哪个；这些细分名**未经游戏实测**，留待核对后再裁决。
- 页面写法（用户裁决 C19）：「NPC名(#编号) 地图名(x,y)」，NPC 名与编号只写一次，多处摆放逐处列出、用「、」分隔（「NPC名(#编号) 地图甲(x,y)、地图乙(x,y)」，不合并同名同图的摆放）；没有摆放只写「NPC名(#编号)」；地图名为 `null` 写「—(x,y)」。
- 排序依赖 `_RowId`，包里不保存它，校验器只能核对结构；顺序由生产者保证，由 wiki-data 的导出测试核对。
- `positions` 必填；摆放元素新增 `mapId`、`mapName`（J#159），按下文“兼容与版本”属于结构变化，旧读取方会拒绝新包，新读取方也拒绝没有这两个字段的旧包；应用尚未部署，沿用 `quests-v1`，不升格式版本，靠契约内容身份区分。

**领取条件 `conditions`**

| 字段 | 读法 | 未证与裁决 |
| --- | --- | --- |
| `level` | 1/3 等级，`range{min,max}`，`max=null` 表示 V2 为 0 或空（无上限）；无此项为 `none` | 原值下限 999（6,423 个任务，含倒序 96 槽）：`withheld`，不显示等级行，也不写“已停用”；`range.min` 不得超过 300，范围不得倒序 |
| `rank` | 1/365，页面标签「级别」，与「等级」分开 | 读法状态恒为 `ambiguous`，只能显示范围，不得写成等级 |
| `transcend1`、`transcend2` | 1/578：超越Ⅰ等级（整数）、超越2 SLv（至多两位小数的字符串）；`required`／`none`／`unknown` | `unknown` 不写成 `none` 或 0 |
| `classes` | 1/1：两组职业表（`CLASS_REQ`、`CLASS_REQ_CN`）按 **OR**；`classIds` 升序 | 名称由其他资料包按职业编号解析；组名是原文 `Text` |
| `familyLevel`、`learnedSkills` | 8/1 家族等级范围；3/2 已学技能达到等级 | — |
| `prerequisites` | 4/1 前置（V2>0、非自引用）；`missing` 保留编号不链接 | **V2>1 只给前置，不给次数**；V2 为 0 的不是前置 |
| `completionLimits` | 4/2：已完成次数 < `limit`（多为自身上限，`self` 标出） | 读法部分成立（客户端逻辑本机不可核）；页面是否展示未裁决，**不得据此写“可重复／每日／终身”** |

其余 56 种 Type/ID 组合（含 `2/1`、`7/1`、`7/2`、`4/7`、档位条件）不显示，也不进契约；`_Rank{k}_Require*` 档条件语义未证，同样不收。

**完成目标 `goals`**

- `completeness`：`complete` 每个配置槽都已解析；`partial` 有槽无法完整解析（`unparsedSlots` 列出槽号，页面写「部分目标暂无法完整解析」，已解析的槽照常显示）；`unconfigured` 没有任何配置槽；`withheld` 活跃任务按裁决不解析目标，只给说明和奖励。校验器要求活跃大类的任务恰为 `withheld`。
- `items[].kind` 只有已证 7 种：`kill`（Type1/15，`mobId`、`mobName`、`count`）、`holdItem`（Type3）、`useItem`（Type8/13）、`event`（Type5/16，事件原文；Flag 值不当数量）、`completeQuest`（Type11）、`reachLevel`（Type12）、`castSkill`（Type23，页面写「施放技能」）。每项带 `slot`（1～4）与 `missionType` 原值。
- 候选类型 2/7/19/20/25（1,204 槽）、未知类型 0/4/9/10/14/18/22（457 槽）、Type17 教学道具（动作未证）、名称占位或数量非正的槽，一律不进 `items`，计入 `unparsedSlots`。

**分档奖励 `rewards`**

- `unconfigured`：任务没有配置奖励档（454 个），**不是**“没有奖励”。`configured` 有 1～3 档，档位从 1 连续，各档独立保存，不相加。
- 档 `state=resolved`：`experience`（十进制字符串，保留小数如 `2563533398.5`；`null` 为配置空值，不是 0）、`ely`、`items`（`slot` 1～6、`item`、`count`）、`probability`。`probability` 是 `_probability` 原值：**非零才有**，否则 `null`；展示原值，不换算百分比（单位未证），公告编号不收。
- 档 `state=missing`：奖励行不存在（26 档），只保留 `rewardId`，不造内容。
- 不写“全部必得／任选／随机”（`_RewardType` 证不出）；`_Reward_Rare`、`_Reward_Lv`、点数、声望、效果等单位或含义未证，不收。

## 活跃宝箱 `activeChests`

按配置 RG_DAILY_REWARD 导出，不用 UI_TOOLTIP 822173946 的说明文字（游戏里没有这段提示，已与游戏内截图核对）。每个等级段固定 4 档：`threshold` 50／100／150／200；`items`（道具与数量）；**`experience`（经验点）、`ely`、`familyPoints`（家族点数）也是奖励内容**，缺字段不接受，空值写 `null`（不写 0）。活跃任务本身按目录里的等级段列出固定任务池，权重和活跃值只给原值。

## 点数任务 `pointMissions`

觉醒1（Page1）、觉醒2（Page2）、超能点数：`category` 10／11／13，`source` 与 `page` 联动，`rowId` 为来源表行号（与 QUEST 编号是不同命名空间）。字段：名称、说明（`Text`）、目标（`kill` 击败／`holdItem` 所需道具，Kind 其余值未证）、`rewardPoints`。

## 状态词

| 词 | 出现位置 | 含义 |
| --- | --- | --- |
| `present`／`empty` | `Text` | 有原文／原文为空；不补写，不当“没有这回事” |
| `resolved`／`missing` | 引用 | 命中／目标不存在（保留编号，不造关系，不链接）；校验器要求与包内实际一致 |
| `excluded` | 道具引用 | 被公开过滤，不暴露编号 |
| `unknown` | 道具引用 | 槽里编号为 0 却有数量，来源不明 |
| `none`／`unknown` | `transcend*` | 没有该要求／未读出，二者与 0 都不同 |
| `unconfigured` | 奖励、提交 NPC、目标 | 配置里没有，不是“无” |
| `withheld` | `level`、`goals` | 有原值或原资料，但按裁决不展示或不解析 |
| `null` | 可空字段 | 缺失／空值；不写 0、空串或“无限制” |

## 任务与道具

`itemLinks`（道具 → 任务）与 `quests`（任务 → 道具）来自同一份事实：校验器用 `questItemFacts(quest)` 从任务详情派生关系，并要求 `itemLinks` 与之逐条相同，数量、档位一致。`role`：`acquireOnAccept` 领取所得、`goal` 目标道具（`holdItem`、`useItem`）、`consume` 提交消耗、`reward` 奖励（带 `rank` 档位，只有奖励带）。只有 `resolved` 道具有关系行；持有要求等未证角色不收。点数任务不进 `itemLinks`。道具详情页读 `itemLinks`，点任务名进入任务详情（打开表序最前的大类）。reading-rules-v1 的 `itemQuestLinks` 由资料仓库从同一次读取投影：四个角色同名同义，本包的 `rank`（1～3）对应其奖励档，`holdRequirement` 不在本包；两包以 `databaseSha256` 配对。

## 搜索索引

`questIndex` 一行一任务：`name`、`categories`、`chainId`、`purpose`、`rewardItemIds`。大类内搜索由读取方实现：任务名包含、纯数字精确编号、任务链成员名（命中任一同链任务名，仍须满足所选大类）、实际奖励道具名（`rewardItemIds` 经 `items` 取名）。归一（NFKC、去首尾空白、英文大小写）由读取方做，显示仍用原文；同名不同编号分别保留。提交材料、目标、NPC 名不参与搜索。`questIndex` 与 `quests` 同口径，校验器逐行核对。

## 一致性（`assertPackage`）

生产者出口与测试对完整行集合调用：18 个大类固定；`questIndex` 与 `quests` 一一对应且同口径；`memberCount` 与实际成员一致；目录成员等于该大类的任务；引用闭合（`resolved` 在包内、`missing` 不在包内）；任务链边与前置／后续逐条对应、`chainId` 与链一致；道具字典覆盖全部 `resolved` 引用；`itemLinks` 等于派生关系。测试子集同样须闭合。

## 兼容与版本

格式入口 `quests-v1`。兼容追加（新集合、新状态值不改旧含义）须验证旧读取方仍可用；改字段含义、删字段、改必填结构要新格式入口，先准备支持它的前端再切换资料（见 [数据契约协作](../../docs/data-contract.md) 第 4 条）。共用校验器遇到未知字段整体拒绝，因此**任何字段增补都会让旧读取方拒绝新包**，视为结构变化，按新格式入口处理。

**J#187 修订（2026-12-27，`gameVersion` 不写死）。** 项目只提供单一游戏版本（当前客户端版本），换版本整体迁移（wiki-data#99、wiki-data ADR 0002）。清单的 `gameVersion` 不再是固定常量 `11.2.1.1`，改为游戏版本号格式（`shape.mjs` 的 `GameVersion`）：四段十进制数字，每段无前导零（如 `11.2.1.1`、`11.2.2.1`）；空串、三段或五段、带字母、带空格、前导零都拒绝。值由资料仓库取当前输入基线的版本写入，前端照清单显示；`model.mjs` 不再导出 `gameVersion` 常量。**兼容性判断**：只放宽这一个字段的取值，字段名、类型、必填与含义都不变，旧清单（`11.2.1.1`）在新校验器下仍然有效，属于兼容修改，格式入口仍是 `quests-v1`，`versionInput` 不变。契约内容身份随文件字节改变，wiki-data 须按 [LOCK.md](LOCK.md) 重锁后重导。本文其余位置出现的 `11.2.1.1` 是当时那份输入的核验记录，不是契约限定的版本。

## 生成与契约内容身份

- `node contracts/quests-v1/build.mjs` 由 [model.mjs](model.mjs) 生成 [schema.json](schema.json)、[types.d.ts](types.d.ts)、[validate.d.mts](validate.d.mts) 并打印身份；`--check` 检查生成文件未漂移。生成文件不手改。
- 固定文件清单：`README.md`、`build.mjs`、`model.mjs`、`samples.mjs`、`schema.json`、`shape.mjs`、`types.d.ts`、`validate.d.mts`、`validate.mjs`。按文件名 ASCII 排序，逐个计算原始字节 SHA-256，形成每行 `<文件SHA256>  <文件名>\n`，对整段 UTF-8 文本再算 SHA-256，即契约内容身份（`build.mjs` 末行输出，`npm run check:quests-contract` 复算）。来源提交另行锁定，不写入这九个文件以免自引用：契约内容身份与契约提交记录在 [LOCK.md](LOCK.md)（不在清单内，同 icons-v1），供 wiki-data 锁版本；`npm run check:quests-contract` 核对身份可复算、锁定提交里的文件字节与当前一致，且 `src/quests/quests-contract-lock.ts` 与 LOCK.md 相同。契约文件再有改动须重新锁定；合并只能快进，squash 或变基会使提交号失效。
- [samples.mjs](samples.mjs) 是契约自带的**结构样本**：一个整包合法样本、补充变体、逐条单点破坏的错误样本和整包错误样本。编号取自真实任务，文字一律是“样例·”占位，不是游戏资料，不进可浏览包；可浏览正例须来自资料仓库同版本真实导出。
- Schema 是标准 JSON Schema 2020-12，只使用 `$ref`、`enum`、`type`、`pattern`、`minLength`、`minimum`、`maximum`、`minItems`、`maxItems`、`items`、`required`、`properties`、`additionalProperties`、`anyOf`。排序、联动、引用闭合等业务规则只在 [validate.mjs](validate.mjs) 中，外部校验器无法替代。

## 不覆盖

玩家任务进度、可领取判断、自动接交；独立 NPC 页、互动地图（地图链接不进契约；摆放的场景名只作文字，见“NPC 摆放”）；当前服开放状态（快照里有配置不等于现在开放）；野外、教程只含限定规则成员，不声称完整集合。契约存在不表示导出包、任务页或部署完成。
