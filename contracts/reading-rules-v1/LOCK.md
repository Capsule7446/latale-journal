# reading-rules-v1 契约锁

供 `latale-wiki-data` 锁版本（wiki-data#42、#43、#46、#50、#51、#57 的统一重导；J#50 起另有 wiki-data#61～#64）。身份算法与文件清单见 [README](README.md)「R3 修订」的「契约身份」：13 个文件，不含 `samples.mjs`，也不含本文件（记录身份本身，含它会自引用）。

- 格式入口：`reading-rules-v1`
- 契约内容身份：`a045e71116d60660b522c8d95243fdd234012dd6409da2bfd7b4ead4af7fb347`
- 契约提交：`f98d916d51c56bdf42f0745df81ad2d8973c2f29`

## 使用方式

1. 导出清单的 `contractSha256` 填上面的契约内容身份；`versioned-export` 的 `contractCommit` 填上面的契约提交。
2. 生产者从该提交取契约文件（`git show <提交>:contracts/reading-rules-v1/<文件>`），逐个核对字节，不手写 Schema。
3. `scripts/check-reading-contract.mjs`（`npm run ci` 内）核对：身份与当前文件一致、当前文件与该提交里的字节一致。

## 状态

本锁对应 journal#52（J#52 修订，见 README「J#50～J#53 修订」的 J#52 一节：使用效果冷却组与同组成员），在 J#51 锁（提交 `7dee02a`、身份 `d185d434…a98`）之上给 `itemUseEffects` 增加必填 `cooldownGroupId`、`cooldownApplyGroupId`，并新增集合 `cooldownGroups`。提交来自分支 `feature/static-items/j52-rules-contract`；合并用快进，提交号不会变。若合入 `epic/static-items` 时改成 squash 或变基，或契约文件再有任何改动，须重新锁定，并更新 wiki-data#63 的评论。
