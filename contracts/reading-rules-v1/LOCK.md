# reading-rules-v1 契约锁

供 `latale-wiki-data` 锁版本（wiki-data#42、#43、#46、#50、#51、#57 的统一重导；J#50 起另有 wiki-data#61～#65，J#95 起另有清单计数导出）。身份算法与文件清单见 [README](README.md)「R3 修订」的「契约身份」：13 个文件，不含 `samples.mjs`，也不含本文件（记录身份本身，含它会自引用）。

- 格式入口：`reading-rules-v1`
- 契约内容身份：`0efbe0b3def86167042bb4fc5867e09c61b2935fcde4bab6a8e639b3059a993b`
- 契约提交：`a3918c6d46994838871203dddfd7510d7cdbeed2`

## 使用方式

1. 导出清单的 `contractSha256` 填上面的契约内容身份；`versioned-export` 的 `contractCommit` 填上面的契约提交。
2. 生产者从该提交取契约文件（`git show <提交>:contracts/reading-rules-v1/<文件>`），逐个核对字节，不手写 Schema。
3. `scripts/check-reading-contract.mjs`（`npm run ci` 内）核对：身份与当前文件一致、当前文件与该提交里的字节一致。

## 状态

本锁对应 journal#95（资料包清单新增装扮六类「列出款数」`listedCounts`，口径见 README「J#95 修订」），在 J#87 锁（提交 `212767b`、身份 `8c898be9…827`）之上**改了清单结构与 `versionInput`**：旧清单缺该字段过不了校验，`dataVersion` 计算也变，wiki-data 须重锁后重导（与 wiki-data#78 合并为一次）。提交来自分支 `feature/static-items/j95-manifest-counts-contract`；合并用快进，提交号不会变。若合入 `epic/static-items` 时改成 squash 或变基，或契约文件再有任何改动，须重新锁定。若 J#97（`panelStrings` 三个标签）先合入，本分支须先合并最新 epic、解决 README／LOCK 冲突并重新锁定。
