# quests-v1 契约锁

供 `latale-wiki-data`（wiki-data 任务包导出 NPC 摆放与地图名）锁版本。身份算法与文件清单见 [README](README.md)「生成与契约内容身份」：九个文件，不含本文件（记录身份本身，含它会自引用）。

- 格式入口：`quests-v1`
- 契约内容身份：`d787a5c0083f7b170e7e50bee4387db7566853ac9d92de001e6c59344c16456a`
- 契约提交：`bdbfb79b70bc7956ff4fe03372aa844ec7f29d06`

## 使用方式

1. 导出清单的 `contractSha256` 填上面的契约内容身份；`versioned-export` 的 `contractCommit` 填上面的契约提交。
2. 生产者从该提交取契约文件（`git show <提交>:contracts/quests-v1/<文件>`），逐个核对字节，不手写 Schema。
3. `scripts/check-quests-contract.mjs`（`npm run ci` 内）核对：身份与当前文件一致、当前文件与该提交里的字节一致、`src/quests/quests-contract-lock.ts` 与本文件一致。

## 状态

本锁对应 journal#159（C19）：在 J#73 锁（提交 `fd88f4c7`、身份 `ef467af3…0e3b`）之上，给 `positions` 的每处摆放增加必填字段 `mapId`（`"<Stage>-<Group>"`）与 `mapName`（场景名 WORLD_MAP_STAGE，查不到为 null）。提交来自分支 `feature/design-fixes/df159-npc-map`；合并用快进或普通 merge（不 squash、不变基），提交号不会变。契约文件再有任何改动，须重新锁定，并通知 wiki-data。

## J#187 更新（2026-12-27）

本锁在上一把（契约提交 `ad6c3b1`、身份 `35af6b20…aa81`）之上，只放宽清单 `gameVersion`：从固定 `11.2.1.1` 改为游戏版本号格式（`shape.mjs` 的 `GameVersion`，四段十进制数字、每段无前导零，见 README「兼容与版本」的 J#187 修订）；`model.mjs` 不再导出 `gameVersion` 常量。兼容修改，旧清单仍能通过新校验器；但清单的契约身份变了，wiki-data 须重锁并重导（wiki-data#99 正式导出 11.2.2.1）。契约提交 `bdbfb79` 在分支 `feature/contract-game-version`；合入时用保留祖先的合并，提交号不会变；若 squash 或变基，须重新锁定。
