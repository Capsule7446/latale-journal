# icons-v1 契约锁

供 `latale-wiki-data`（wiki-data#32；J#173 起另有 wiki-data#89）锁版本。身份算法与文件清单见 [README](README.md)「生成与契约内容身份」。

- 格式入口：`icons-v1`
- 契约内容身份：`782b18109909d15b727df7ec0e8bc0f14a3a85a2472f5aa10b092a0b2d624147`
- 契约提交：`bdbfb79b70bc7956ff4fe03372aa844ec7f29d06`

## 使用方式

1. 导出清单的 `contractSha256` 填上面的契约内容身份；`versioned-export` 的 `contractCommit` 填上面的契约提交。
2. 生产者从该提交取契约文件（`git show <提交>:contracts/icons-v1/<文件>`），逐个核对字节，不手写 Schema。
3. `scripts/check-icons-contract.mjs`（`npm run ci` 内）核对：身份与当前文件一致、当前文件与该提交里的字节一致。

## 状态

草案，工作区内容；本提交来自分支 `feature/static-items/j35-icons`（journal#35），合入 `epic/static-items` 后若提交号变化（squash、变基），须重新锁定并通知 wiki-data#32。契约文件再有改动同样须重新锁定。

## J#173 更新（2026-12-21）

本锁在上一把（契约提交 `1e0a069`、身份 `ae9fa470…6144`）之上，只放开美容帧尺寸：`frames` 的 `ok` 分支增加 `width＝height＝54`；`assertImageFile` 接受 54×54，可传帧行尺寸核对；`assertPackage` 增加「同一图集一种尺寸、同一图片一种尺寸、54×54 帧格号 1..81」三条（见 README「格子规则」与「J#173 修订」）。哈希的文件清单不变。只有 32×32 帧的旧包行仍能通过新校验器（2026-12-20 正式包 25,814 帧已核），但清单的契约身份变了，wiki-data 须重锁并重导图标包（wiki-data#89），`dataVersion` 随之变化。契约提交 `0e798d9` 在分支 `feature/design-polish/beauty-icons`，合入 `epic/design-polish` 用保留祖先的合并，提交号不会变；若 squash 或变基，须重新锁定。

## J#187 更新（2026-12-27）

本锁在上一把（契约提交 `0e798d9`、身份 `b0b8dde6…81e2c`）之上，只放宽清单 `gameVersion`：从固定 `11.2.1.1` 改为游戏版本号格式（`shape.mjs` 的 `GameVersion`，四段十进制数字、每段无前导零，见 README「兼容与版本」的 J#187 修订）；`model.mjs` 不再导出 `gameVersion` 常量，wiki-data 的图标导出须改取自己的输入基线版本。兼容修改，旧清单仍能通过新校验器；但清单的契约身份变了，wiki-data 须重锁并重导（wiki-data#99 正式导出 11.2.2.1）。哈希的文件清单不变。契约提交 `bdbfb79` 在分支 `feature/contract-game-version`；合入时用保留祖先的合并，提交号不会变；若 squash 或变基，须重新锁定。
