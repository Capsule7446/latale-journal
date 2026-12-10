# reading-rules-v1 契约锁

供 `latale-wiki-data` 锁版本（wiki-data#42、#43、#46、#50、#51、#57 的统一重导；J#50 起另有 wiki-data#61～#65）。身份算法与文件清单见 [README](README.md)「R3 修订」的「契约身份」：13 个文件，不含 `samples.mjs`，也不含本文件（记录身份本身，含它会自引用）。

- 格式入口：`reading-rules-v1`
- 契约内容身份：`3f4914a7a88264a99268e7cbb7a7cd12e72e8314c73490ebc6ff586113653ed2`
- 契约提交：`b38a1bec39aa0aae58bb5a91adc27b2199862d0b`

## 使用方式

1. 导出清单的 `contractSha256` 填上面的契约内容身份；`versioned-export` 的 `contractCommit` 填上面的契约提交。
2. 生产者从该提交取契约文件（`git show <提交>:contracts/reading-rules-v1/<文件>`），逐个核对字节，不手写 Schema。
3. `scripts/check-reading-contract.mjs`（`npm run ci` 内）核对：身份与当前文件一致、当前文件与该提交里的字节一致。

## 状态

本锁对应 journal#72（J#72 修订，见 README「J#50～J#53 修订」的 J#72 一节：强化配方条件，角色等级与超越等级），在 J#53 锁（提交 `780701b`、身份 `a04ee71a…ea6`）之上给 `forgeRecipes` 增加必填 `requirements`；同一提交还更正了 README「J#51」一节的计数（同时引用 999999 与别的组的是 6 行、共 67 行）。提交来自分支 `feature/static-items/j72-rules-contract`；合并用快进，提交号不会变。若合入 `epic/static-items` 时改成 squash 或变基，或契约文件再有任何改动，须重新锁定，并更新 wiki-data#65 的评论。
