# 前端数据契约

这里是两仓库共用 JSON 契约的维护入口，流程见 [数据契约协作](../docs/data-contract.md)。首份基础道具契约为 [items-v1](items-v1/README.md)，覆盖已核验的公开编号、名称、原说明及分类状态。

[reading-rules-v1](reading-rules-v1/README.md) 单独描述同版规则资料的清单、分片、字段及读取接口，不向 `items-v1` 追加字段；草案候选不能替代带来源提交的冻结交付。契约内容身份与提交记录在 [LOCK.md](reading-rules-v1/LOCK.md)，供 wiki-data 锁版本。

[quests-v1](quests-v1/README.md) 描述游戏任务静态包：18 个大类目录、任务详情、点数任务、活跃宝箱、任务↔道具关系与大类内搜索索引；字段只含 wiki-data R1～R6 已证部分，未证部分按用户裁决表达。

[icons-v1](icons-v1/README.md) 描述静态图标包：帧（帧键 `resourceId:index`，与 `reading-rules-v1` 的 `icon` 同形；道具等图集 32×32，美容图集 54×54、每行 9 格、格号 1..81）、道具编号→帧键、美容每色头像（键 `(styleId, slot)`，54×54，与美容帧共用图片存储）、图片文件清单与分母。图片一律无损 WebP，按像素哈希命名；缺图保留固定原因，不补造、不按名称猜图。契约内容身份与提交记录在 [LOCK.md](icons-v1/LOCK.md)，供 wiki-data 锁版本；不改 `items-v1`、`reading-rules-v1`。

每份契约必须通过资料仓库真实导出结果验收。契约依赖以来源提交与内容哈希冻结；生成的类型与发布包不另行手工修改。契约存在不表示原始客户端资源导入、完整资料流水线或云端发布完成。
