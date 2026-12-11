# reading-rules-v1 契约锁

供 `latale-wiki-data` 锁版本（wiki-data#42、#43、#46、#50、#51、#57 的统一重导；J#50 起另有 wiki-data#61～#65，J#97 另有第 2 步导出，J#95 起另有清单计数导出）。身份算法与文件清单见 [README](README.md)「R3 修订」的「契约身份」：13 个文件，不含 `samples.mjs`，也不含本文件（记录身份本身，含它会自引用）。

- 格式入口：`reading-rules-v1`
- 契约内容身份：`9af790a71321935a3773e74a6f91621b7cfa51738c16e7a9d5075f09e73e40b3`
- 契约提交：`1d5714272a862e5bfe8242294d35120504b29c72`

## 使用方式

1. 导出清单的 `contractSha256` 填上面的契约内容身份；`versioned-export` 的 `contractCommit` 填上面的契约提交。
2. 生产者从该提交取契约文件（`git show <提交>:contracts/reading-rules-v1/<文件>`），逐个核对字节，不手写 Schema。
3. `scripts/check-reading-contract.mjs`（`npm run ci` 内）核对：身份与当前文件一致、当前文件与该提交里的字节一致。

## 状态

本锁同时对应 journal#97 第 1 步与 journal#95 第 1 步，是两者合并后的锁：在 J#97 锁（提交 `457db4a`、身份 `08997154…6c4`）之上，加上 journal#95 的清单顶层必填字段 `listedCounts`（装扮六类列出款数，口径见 README「J#95 修订」）与 `versionInput` 追加六个整数。清单结构与 `dataVersion` 计算都变，旧清单过不了校验，wiki-data 须重锁后重导，**一次即可**（含 J#97 的 `panelStrings.info` 与 wiki-data#78）。契约提交 `3ce683b` 是 J#95 分支上合并 J#97 之后的最后一次契约提交（契约文件字节以它为准；其间 `ae0b5fe` 为合并提交，`3ce683b` 只订正 README 里美容夹具已重切的说明）；分支 `feature/static-items/j95-manifest-counts-contract`，合并用快进，提交号不会变。若合入 `epic/static-items` 时改成 squash 或变基，或契约文件再有任何改动，须重新锁定。

## J#128 更新（2026-12-11）

本锁在上一把（契约提交 `3ce683b`、身份 `37090b82…91adb`）之上，只改 `affixCandidateSets.lines[]`：新增必填 `tiers`（逐档 `reference85`、`listSharePercent`、`spawnPercent`，见 README「J#128 修订」）。按旧形状生成的 `affixCandidateSets` 分片不再通过校验，wiki-data 须重锁并重导该集合（其余集合内容不变，但清单的契约身份与 `dataVersion` 随之变化）。契约提交 `2d0f556` 在分支 `feature/design-fixes/df128-affix-stats`，合入 `epic/design-fixes` 用保留祖先的合并，提交号不会变；若 squash 或变基，须重新锁定。

## J#146 更新（2026-12-11）

本锁在上一把（契约提交 `2d0f556`、身份 `b9e88958…8875`）之上，只改 `equipmentAwakeningPools.candidates[]`：新增必填 `reference85`（觉醒候选的 85% 参考，整数或 null，见 README「J#146 修订」）。按旧形状生成的 `equipmentAwakeningPools` 分片不再通过校验，wiki-data 须重锁并重导该集合（其余集合内容不变，但清单的契约身份与 `dataVersion` 随之变化）。契约提交 `1d57142` 在分支 `feature/design-fixes/df146-awaken`，合入 `epic/design-fixes` 用保留祖先的合并，提交号不会变；若 squash 或变基，须重新锁定。
