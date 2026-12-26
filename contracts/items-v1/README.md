# items-v1：真实基础道具静态包

唯一来源为本目录；生产者锁定前端提交和契约文件内容 SHA-256。Schema 是 [schema.json](schema.json)，两侧共用 [validate.mjs](validate.mjs) 的结构与业务校验；生成的类型不另行手改。

## 范围与含义

全部公开道具按数值 ID 升序且唯一，保留同名不同 ID。`name` 取核验产物的 name.value；`description` 取其原说明解码结果与状态，不新增或改写文字。缺说明用 `missing` 和空字符串，不表示游戏没有效果。

`category` 保留已证路径每段 key/label/status 以及整体状态、后继边界。根键为 equipment、consumables、other、quests、pets；前端可映射为固定导航标签。节点身份为整个前缀路径，不能将不同父节点下同一 key 合并。status=success 只证明已有路径；continuation=unresolved 不表示末级已完全识别。任何分类筛选排除整体非 success，道具仍可在未选分类时查到。

首版只接受输入核验已证的 success/missing 状态；整体 success 当且仅当所有路径段成功，否则整体 missing 且后继边界必须 unresolved。其他解析状态的聚合语义尚未核验，不能静默转换成 missing 或写入本格式。

此版本不含属性、图标、Buff、套装与途径；前端保持未接入，不能用名称猜测或写入假默认值。新增能力另走契约验证，不把本版本当成完整 Wiki 或 PWA 契约。

## 格式版本：items-v2

目录名 `contracts/items-v1/` 沿用（脚本与导入路径依赖它），**格式版本号已升为 `items-v2`**。依据 [数据契约协作](../../docs/data-contract.md) 第 4 条：每件道具新增必填字段，而共用校验器对未知字段整体拒绝，旧格式消费者读不了新资料，属于结构变化，须用新格式入口；兼容追加不适用。旧格式的冻结字节保留在提交 `a2164a577833960489e06803aff462e341baa6dd`。`formatVersion` 必须为 `items-v2`；`items-v1` 资料包被拒绝，不做静默兼容。数据根推荐 `/data/items-v2/`。

### 清单新增：与 reading-rules 包比对资料版本

manifest 新增必填 `gameVersion`（取资料输入基线的版本）与 `databaseSha256`，名称与取值规则同 reading-rules-v1 清单，供前端核对 items 包与 rules 包来自同一份输入。`databaseSha256` 必须等于 `producer.inputSha256`（校验器强制）；读取方优先用 `databaseSha256`，旧包没有时才退回 `producer.inputSha256`。`archiveSha256` 不在本格式内。

### 游戏版本不写死（journal#187）

项目只提供单一游戏版本（当前客户端版本），换版本整体迁移（wiki-data#99、wiki-data ADR 0002）。`gameVersion` 不再是固定常量，改为游戏版本号格式：四段十进制数字，每段无前导零（如 `11.2.1.1`、`11.2.2.1`）；空串、三段或五段、带字母、带空格、前导零都拒绝。值由资料仓库取当前输入基线的版本写入，前端照清单显示。

兼容性判断（[数据契约协作](../../docs/data-contract.md) 第 4 条）：只放宽这一个字段的取值，字段名、类型、必填与含义都不变，旧包（`11.2.1.1`）在新校验器下仍然有效，属于兼容修改，格式版本仍为 `items-v2`，数据根不变。契约内容身份随文件字节改变，资料仓库须重新锁定后重导；同源配对（`databaseSha256`／`producer.inputSha256` 与规则包相同、`gameVersion` 与规则包相同）照旧检查。

### 新增字段（每件道具必填）

规格依据：[PANELS 二](../../docs/features/H01-items/PANELS.md)、[H24 筛选条件](../../docs/features/H24-advanced/SPEC.md)、[H01 SPEC](../../docs/features/H01-items/SPEC.md)。旧的 `category` 原样保留，不是新分类树。

| 字段 | 含义 |
| --- | --- |
| `placement` | 背包、道具类型、第二层。`status=success` 当且仅当道具类型已证；`missing` 时全部为 `null`，`second.status=missing`，前端只读基本身份与原说明，不默认分背包 |
| `placement.nativeType` | 游戏 Type/SubType 原值（如 `1/1`、`100/0`），只用于核对。背包由第一位决定：1 装备栏、2 消耗品栏、3 其他栏、4 任务栏、5 与 8 宠物栏、6 房屋装饰栏、100 与 101 消耗品栏；其他值（含梦境 7）整包拒绝 |
| `placement.bag` | `equipment` / `consumables` / `other` / `quests` / `pets` / `housing`，必须与 `nativeType` 一致 |
| `placement.typeKey`、`typeLabel` | 同名合并后的道具类型（2/1 与 2/3 同为「消耗」，4/0、4/2、4/3 同为「活动」，2/0、2/8～2/10 为 Wiki 定名「其他」）。同一背包内键与显示名一一对应，全包校验 |
| `placement.second` | 分类路径第二层，只取游戏的部位或种类字段，拍卖分类不进路径。`success` 带 1 个节点；`none` 游戏对该类型没有第二层；`missing` 未证 |
| `search` | 是否进道具搜索。`scope`＝`included`／`excluded`／`unknown`（类型未证只能是 `unknown`）。`excluded` 必带 `exclusion`：`housing-bag`、`beauty-voucher`（2/3）、`locator-follow-grab`（2/5～2/7）、`seed`（100/0、101/0）四种由类型决定，必须与 `nativeType` 双向一致；`puzzle-substitutable`、`battle-pet`、`battle-pet-related` 取决于逐件证据，由资料仓库判定。不进搜索的道具仍保留详情 |
| `states` | `trade`、`storage`、`auction`，各为 `yes`／`no`／`unknown`。不含破坏。不能交易的道具拍卖必须为 `no` |
| `auctionCategory` | 拍卖分类，道具属性。`auction=yes` 时 `success` 且带两个节点（大类、小类）；`no` 时 `none`；`unknown` 时 `missing`，三者一一对应 |
| `initialForm` | 初始形态标记，只对装备栏有意义。装备栏为 `success`（`value` 布尔）或 `missing`；其他背包为 `not-applicable`；类型未证只能 `missing`。`value` 仅在 `success` 时非 `null` |
| `requirements` | 职业 `classes`、普通等级 `level`、超越Ⅰ `transcend1`、超越Ⅱ `transcend2`，见下 |

### 要求的三种状态

四项各为 `required`（有要求）｜`none`（没有要求，全部职业可用或没有该项等级要求）｜`unknown`（未知）。未知不写成 `none`，也不写成 0。

- `classes`：`required` 时 `members` 至少一个职业成员，按 `key` 升序且唯一；其他状态 `members` 为空。原值 0 的职业要求由资料仓库归为 `none`。
- `level`、`transcend1`：`required` 时 `value` 为正整数；`transcend2`：正数且最多两位小数。其他状态 `value` 为 `null`。原值 0 归为 `none`；资料仓库如发现某项存在「真实要求 0」，须回到本仓库讨论，不得写成 `required` 且值为 0。
- 未定：职业组成员覆盖全部职业时算不算「全部职业可用」。在裁决前资料仓库如实写 `required` 并列出全部成员，不自行改成 `none`。

### 筛选读法（前端）

| 条件 | 默认 | 勾「精准匹配」 |
| --- | --- | --- |
| 职业、普通等级、超越Ⅰ／Ⅱ | `required` 且命中，加上 `none` | 只留 `required` 且命中 |
| 筛选项取「不限」 | 全部道具，含 `unknown` | 同左 |
| 筛选项有值 | `unknown` 不出现 | `unknown` 不出现 |

交易、存仓、拍卖按 `states` 筛选，`unknown` 仅在「不限」时出现。「只查初始形态」只看 `initialForm`，`not-applicable` 的非装备栏道具不受影响。分类树用 `search.scope=included` 的道具按 背包 > `typeKey` > `second` 建立；`excluded` 与 `unknown` 不进树。

## 静态地址与版本

相对配置的数据根（推荐 `/data/items-v2/`）读取 `current.json`。pointer 指向 `versions/<dataVersion>/manifest.json`，manifest 指向同目录 `items.json`。路径仅允许 Schema 中的固定形式，不接受任意 URL、父目录或跨域引用。

1. items 文件为 `{formatVersion,items}`，UTF-8 JSON；完整公开包的 coverage.kind=full-public。测试包由同一生产入口确定性选取真实编号，kind=producer-test-subset，selection 保存全部升序编号，fullPublicCount 保存全量分母。页面须明示测试范围。
2. manifest 记录契约身份、生产程序 Git 提交、输入 SHA-256 与历史 SQLite 后半段范围。公开产物不含私有数据库路径、表/行证据或日志。
3. dataVersion 为 `SHA256(UTF8(releaseIdentity(manifest)))`，releaseIdentity 排除 dataVersion 本身，按键排序；manifest 的 items SHA-256 是实际文件字节哈希。pointer 同样记录 manifest 字节哈希及大小。
4. 生产者完整验证候选版本后写入不可变目录；同路径不同内容拒绝覆盖，最后原子切换 current。消费者逐层验证格式、受信契约身份、路径、字节长度、哈希、dataVersion 与覆盖计数后才整体展示；失败不得渲染部分新包或虚构回退。

## 契约内容身份

运行 `node contracts/items-v1/build.mjs` 生成类型并执行结构自检；运行 `node contracts/items-v1/build.mjs --check` 检查生成文件未漂移。契约固定文件清单为 schema.json、validate.mjs、validate.d.mts、types.d.ts、README.md、build.mjs。

对上述文件名按 ASCII 排序，分别计算原始字节 SHA-256，形成每行 `<文件SHA256>  <文件名>\n`，再对整个 UTF-8 文本计算 SHA-256，得到契约内容身份。来源提交另外锁定，不写入本目录以免自引用。发布/消费工具必须核验该清单及提交中的字节；不可只信任版本名称。

真实合法样本由资料仓库出口生成后加入前端测试夹具；非法用例从真实包修改结构、身份或文件字节验证拒绝。Schema 可用标准 JSON Schema 2020-12 验证器加载 `$defs`；共用校验器只解释本 Schema 实际使用的关键词，遇到未知关键词拒绝。
