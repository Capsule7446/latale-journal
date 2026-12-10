# reading-rules-v1 契约锁

供 `latale-wiki-data` 锁版本（wiki-data#42、#43、#46、#50、#51、#57 的统一重导；J#50 起另有 wiki-data#61～#65）。身份算法与文件清单见 [README](README.md)「R3 修订」的「契约身份」：13 个文件，不含 `samples.mjs`，也不含本文件（记录身份本身，含它会自引用）。

- 格式入口：`reading-rules-v1`
- 契约内容身份：`8c898be90ac4e95291c159146aa1dff3b4f967f49e9bc1cf3de97f09a39cd827`
- 契约提交：`212767b611befde44db3281b7797ea14bdd46d90`

## 使用方式

1. 导出清单的 `contractSha256` 填上面的契约内容身份；`versioned-export` 的 `contractCommit` 填上面的契约提交。
2. 生产者从该提交取契约文件（`git show <提交>:contracts/reading-rules-v1/<文件>`），逐个核对字节，不手写 Schema。
3. `scripts/check-reading-contract.mjs`（`npm run ci` 内）核对：身份与当前文件一致、当前文件与该提交里的字节一致。

## 状态

本锁对应 journal#87（README 计数与样本说明修正：冷却组无组计数 612、第二冷却槽 `_CoolTimeApplyID2` 的 1 件非零、180190104 样本的 1／365 要求行、要求槽 `_Value2` 空串按 0 读），在 J#72 锁（提交 `b38a1be`、身份 `3f4914a7…ed2`）之上**只改说明文字与描述符注释，schema 与类型不变**，内容身份因此变化。提交来自分支 `feature/static-items/j87-contract-notes`；合并用快进，提交号不会变。若合入 `epic/static-items` 时改成 squash 或变基，或契约文件再有任何改动，须重新锁定。wiki-data 的重锁另派。
