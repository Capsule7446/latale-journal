# icons-v1 契约锁

供 `latale-wiki-data`（wiki-data#32；J#173 起另有 wiki-data#89，美容每色头像起另有 wiki-data#92）锁版本。身份算法与文件清单见 [README](README.md)「生成与契约内容身份」。

- 格式入口：`icons-v1`
- 契约内容身份：`9756395cd910b8d8c86ef352abc4feaa9ff3c353a917af1520cf2c02f1cceaaa`
- 契约提交：`e45e7428e30af52062c396fd56fe2db0550a2a2b`

## 使用方式

1. 导出清单的 `contractSha256` 填上面的契约内容身份；`versioned-export` 的 `contractCommit` 填上面的契约提交。
2. 生产者从该提交取契约文件（`git show <提交>:contracts/icons-v1/<文件>`），逐个核对字节，不手写 Schema。
3. `scripts/check-icons-contract.mjs`（`npm run ci` 内）核对：身份与当前文件一致、当前文件与该提交里的字节一致。

## 状态

草案，工作区内容；本提交来自分支 `feature/static-items/j35-icons`（journal#35），合入 `epic/static-items` 后若提交号变化（squash、变基），须重新锁定并通知 wiki-data#32。契约文件再有改动同样须重新锁定。

## J#173 更新（2026-12-21）

本锁在上一把（契约提交 `1e0a069`、身份 `ae9fa470…6144`）之上，只放开美容帧尺寸：`frames` 的 `ok` 分支增加 `width＝height＝54`；`assertImageFile` 接受 54×54，可传帧行尺寸核对；`assertPackage` 增加「同一图集一种尺寸、同一图片一种尺寸、54×54 帧格号 1..81」三条（见 README「格子规则」与「J#173 修订」）。哈希的文件清单不变。只有 32×32 帧的旧包行仍能通过新校验器（2026-12-20 正式包 25,814 帧已核），但清单的契约身份变了，wiki-data 须重锁并重导图标包（wiki-data#89），`dataVersion` 随之变化。契约提交 `0e798d9` 在分支 `feature/design-polish/beauty-icons`，合入 `epic/design-polish` 用保留祖先的合并，提交号不会变；若 squash 或变基，须重新锁定。

## wiki-data#92 更新（2026-12-22，美容每色头像）

本锁在 J#173 那把（契约提交 `0e798d9`、身份 `b0b8dde6…81e2c`）之上（同日先锁过一次 `c26bf07`／`abd5cd73…a5b2`，复审后补了款式级一致性，以本锁为准），新增集合 `beautyColorIcons`（键 `(styleId, slot)`，`frame` 为 54×54 的 `ok` 或带十种原因之一的 `missing`）、`manifest.collections.beautyColorIcons`、`manifest.stats.beautyColors` 与 `assertBeautyColorRefs`，`assertPackage` 核对款式级原因（`BEAUTY_STYLE_REASONS`）覆盖整款且原因相同、`selfCheckFailed` 的款没有 `ok` 色（见 README「美容每色头像」与「wiki-data#92 修订」）。哈希的文件清单不变。清单必填新集合与新分母，旧包不再通过新校验器：wiki-data 须按此提交与身份重锁 icons-v1 后重导图标包（wiki-data#92），没有颜色头像时也要写空集合（`count: 0`、`parts: []`）与全零 `beautyColors`；`dataVersion` 随之变化。契约提交在分支 `feature/beauty-color-icons`，合入用保留祖先的合并，提交号不会变；若 squash 或变基，须重新锁定。
