# reading-rules-v1 契约锁

供 `latale-wiki-data` 锁版本（wiki-data#42、#43、#46、#50、#51、#57 的统一重导；J#50 起另有 wiki-data#61～#65，J#97 另有第 2 步导出）。身份算法与文件清单见 [README](README.md)「R3 修订」的「契约身份」：13 个文件，不含 `samples.mjs`，也不含本文件（记录身份本身，含它会自引用）。

- 格式入口：`reading-rules-v1`
- 契约内容身份：`089971547ce9d0b90bb7dd1c410e7a1c6ba628f584fcfe4c35d7a412eb45c6c4`
- 契约提交：`457db4ad5e125da7dba786279835f4219aa06083`

## 使用方式

1. 导出清单的 `contractSha256` 填上面的契约内容身份；`versioned-export` 的 `contractCommit` 填上面的契约提交。
2. 生产者从该提交取契约文件（`git show <提交>:contracts/reading-rules-v1/<文件>`），逐个核对字节，不手写 Schema。
3. `scripts/check-reading-contract.mjs`（`npm run ci` 内）核对：身份与当前文件一致、当前文件与该提交里的字节一致。

## 状态

本锁对应 journal#97 第 1 步（README「J#97」一节：`panelStrings` 补信息行三个标签 `info.durability`／`enhanceMax`／`sealCount`），在 J#87 锁（提交 `212767b`、身份 `8c898be9…827`）之上给 `panelStrings` 增加必填 `info`。提交来自分支 `feature/static-items/j97-panel-strings-contract`；合并用快进，提交号不会变。若合入 `epic/static-items` 时改成 squash 或变基，或契约文件再有任何改动，须重新锁定。wiki-data 的导出与重锁另派。
