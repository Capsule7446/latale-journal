# reading-rules-v1：规则资料静态包

与 `items-v1` 独立的格式。当前是供两仓验证的契约，是否已冻结须看生产者锁中的真实来源提交，不能用工作区内容冒充已发布版本。

- `manifest.json` 描述一个游戏版本、契约与生产内容身份、各集合的总数及分页。`dataVersion=SHA256(UTF8(versionInput(manifest)))`。`workspace-candidate` 不允许作为正式发布依据；只有 `versioned-export` 才携带已提交的契约与生产代码身份。应用不自动切换到候选。
- 集合文件为 `集合名/页序号.json`；一页最多 1024 条，每个集合按数值业务 `id` 严格递增。分页索引按首末 ID 定位，ID 不要求连续。一次读取固定同一版本。`read.mjs` 的 `openRules(readBytes, dataVersion, contractSha256)` 验清单，`find(集合,id)` 与 `page(集合,页序号)` 校验字节长度、哈希、结构和顺序后返回资料；读取失败不能显示为未配置。
- `publicItems` 是**同一快照**的公开道具身份字典，不是对旧 `items-v1` 补行。受类型约束的道具引用中，`resolved` 只能指向本包字典，非零断链 `missing` 保留 ID，被公开过滤的目标 `excluded` 不暴露 ID，未配置的可空槽为 `null`。其他实体 ID 的命名空间由所在集合与字段决定。没有当前状态、没有玩家价格、没有服务端随机判定。
- A–E 的字段描述符分别在 `economy.mjs`、`enchant.mjs`、`growth.mjs`、`world.mjs`、`systems.mjs`；`build.mjs` 由这些描述符生成 `schema.json` 和 `types.d.ts`，`validate.mjs` 在两边共用。封闭结构不接收未声明字段；精确的大整数用十进制字符串。原始材料数量、品质、失败结果和效果配置不替代玩家资格；显示模型不称为服内实际概率。`consumableBuffSlots.randomDraw` 只在四选一随机效果行出现：`basis` 恒为 `inferred`，按“依次判定、后者覆盖”（第 k 项 = 本项原值/10000 × 之后各项失败概率，整数精确计算，四舍五入两位小数）推算，须标“推算”并同时显示 `configuredRaw`，不是官方公示或实测概率。
- `node contracts/reading-rules-v1/build.mjs --check` 检查生成内容。正例取自生产者同版本真实输出，不能以手写游戏描述充当可浏览测试包。此契约与纯读取接口不代表手札 UI 已接入或已部署。
