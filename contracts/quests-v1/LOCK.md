# quests-v1 契约锁

供 `latale-wiki-data`（wiki-data#60 任务包导出 NPC 坐标）锁版本。身份算法与文件清单见 [README](README.md)「生成与契约内容身份」：九个文件，不含本文件（记录身份本身，含它会自引用）。

- 格式入口：`quests-v1`
- 契约内容身份：`7094e14391d85f3ee5a5b0e8ea25f7260b7157406d0ef58fd4b4facd5f7d1429`
- 契约提交：`af17074f53fa1def873dde7a7cfb671831253717`

## 使用方式

1. 导出清单的 `contractSha256` 填上面的契约内容身份；`versioned-export` 的 `contractCommit` 填上面的契约提交。
2. 生产者从该提交取契约文件（`git show <提交>:contracts/quests-v1/<文件>`），逐个核对字节，不手写 Schema。
3. `scripts/check-quests-contract.mjs`（`npm run ci` 内）核对：身份与当前文件一致、当前文件与该提交里的字节一致、`src/quests/quests-contract-lock.ts` 与本文件一致。

## 状态

本锁对应 journal#49（领取候选与提交 NPC 补坐标：`positions`），在此前 `src/quests/quests-contract-lock.ts` 记录的身份 `d775a59c…`（提交 `2d5fb6c`）之上只增加必填字段。提交来自分支 `feature/static-items/j49-quest-coords`；合并用快进，提交号不会变。若合入 `epic/static-items` 时改成 squash 或变基，或契约文件再有任何改动，须重新锁定，并通知 wiki-data#60。
