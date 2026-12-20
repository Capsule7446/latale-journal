# icons-v1 契约锁

供 `latale-wiki-data`（wiki-data#32；J#173 起另有 wiki-data#89）锁版本。身份算法与文件清单见 [README](README.md)「生成与契约内容身份」。

- 格式入口：`icons-v1`
- 契约内容身份：`b0b8dde6a4b07e68730548e40c0fd6306df14003cb951c38edb073bf63881e2c`
- 契约提交：`0e798d9aceddcd85ca3869bb31576531e66055fe`

## 使用方式

1. 导出清单的 `contractSha256` 填上面的契约内容身份；`versioned-export` 的 `contractCommit` 填上面的契约提交。
2. 生产者从该提交取契约文件（`git show <提交>:contracts/icons-v1/<文件>`），逐个核对字节，不手写 Schema。
3. `scripts/check-icons-contract.mjs`（`npm run ci` 内）核对：身份与当前文件一致、当前文件与该提交里的字节一致。

## 状态

草案，工作区内容；本提交来自分支 `feature/static-items/j35-icons`（journal#35），合入 `epic/static-items` 后若提交号变化（squash、变基），须重新锁定并通知 wiki-data#32。契约文件再有改动同样须重新锁定。

## J#173 更新（2026-12-21）

本锁在上一把（契约提交 `1e0a069`、身份 `ae9fa470…6144`）之上，只放开美容帧尺寸：`frames` 的 `ok` 分支增加 `width＝height＝54`；`assertImageFile` 接受 54×54，可传帧行尺寸核对；`assertPackage` 增加「同一图集一种尺寸、同一图片一种尺寸、54×54 帧格号 1..81」三条（见 README「格子规则」与「J#173 修订」）。哈希的文件清单不变。只有 32×32 帧的旧包行仍能通过新校验器（2026-12-20 正式包 25,814 帧已核），但清单的契约身份变了，wiki-data 须重锁并重导图标包（wiki-data#89），`dataVersion` 随之变化。契约提交 `0e798d9` 在分支 `feature/design-polish/beauty-icons`，合入 `epic/design-polish` 用保留祖先的合并，提交号不会变；若 squash 或变基，须重新锁定。
