# quests-v1 契约锁

供 `latale-wiki-data`（wiki-data#60 任务包导出 NPC 坐标）锁版本。身份算法与文件清单见 [README](README.md)「生成与契约内容身份」：九个文件，不含本文件（记录身份本身，含它会自引用）。

- 格式入口：`quests-v1`
- 契约内容身份：`ef467af3c3955e4c098e3c1bd7769b9558e5e11232f45fd8d0a3cd87dbb20e3b`
- 契约提交：`fd88f4c7c33239bdb20f6f8e473f81ec0747751a`

## 使用方式

1. 导出清单的 `contractSha256` 填上面的契约内容身份；`versioned-export` 的 `contractCommit` 填上面的契约提交。
2. 生产者从该提交取契约文件（`git show <提交>:contracts/quests-v1/<文件>`），逐个核对字节，不手写 Schema。
3. `scripts/check-quests-contract.mjs`（`npm run ci` 内）核对：身份与当前文件一致、当前文件与该提交里的字节一致、`src/quests/quests-contract-lock.ts` 与本文件一致。

## 状态

本锁对应 journal#73（`levelBand.scale`，区分角色等级段与超越等级段），在 J#49 锁（提交 `af17074`、身份 `7094e143…`）之上给 `levelBand` 增加必填字段 `scale`，`isUlvRaw` 保留。提交来自分支 `feature/static-items/j73-levelband-scale`；合并用快进，提交号不会变。若合入 `epic/static-items` 时改成 squash 或变基，或契约文件再有任何改动，须重新锁定，并通知 wiki-data（wiki-data#66 的导出）。
