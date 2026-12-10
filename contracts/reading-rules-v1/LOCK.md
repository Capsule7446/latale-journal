# reading-rules-v1 契约锁

供 `latale-wiki-data` 锁版本（wiki-data#42、#43、#46、#50、#51、#57 的统一重导；J#50 起另有 wiki-data#61～#64）。身份算法与文件清单见 [README](README.md)「R3 修订」的「契约身份」：13 个文件，不含 `samples.mjs`，也不含本文件（记录身份本身，含它会自引用）。

- 格式入口：`reading-rules-v1`
- 契约内容身份：`f00244b15f7f8431a36614b409f2d00e2fb29cc37b80da749e71719a6e88486f`
- 契约提交：`5a9754509ec19385349fd2406b06831f4dbf16cb`

## 使用方式

1. 导出清单的 `contractSha256` 填上面的契约内容身份；`versioned-export` 的 `contractCommit` 填上面的契约提交。
2. 生产者从该提交取契约文件（`git show <提交>:contracts/reading-rules-v1/<文件>`），逐个核对字节，不手写 Schema。
3. `scripts/check-reading-contract.mjs`（`npm run ci` 内）核对：身份与当前文件一致、当前文件与该提交里的字节一致。

## 状态

本锁对应 journal#50（J#50 修订，见 README「J#50～J#53 修订」的 J#50 一节：装扮七类字段），在 J#47 锁（提交 `83c2b2a`、身份 `adaff301…`）之上增加必填字段与 3 个集合。提交来自分支 `feature/static-items/j50-rules-contract`；合并用快进，提交号不会变。若合入 `epic/static-items` 时改成 squash 或变基，或契约文件再有任何改动，须重新锁定，并更新 wiki-data#61 的评论。
