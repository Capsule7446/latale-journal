# icons-v1 契约锁

供 `latale-wiki-data`（wiki-data#32）锁版本。身份算法与文件清单见 [README](README.md)「生成与契约内容身份」。

- 格式入口：`icons-v1`
- 契约内容身份：`ae9fa4706382ace85a8ff322d138fdab43746689aa51445d5e5d933d37cc6144`
- 契约提交：`1e0a06948756b040334f89564ffb33fc1e23d504`

## 使用方式

1. 导出清单的 `contractSha256` 填上面的契约内容身份；`versioned-export` 的 `contractCommit` 填上面的契约提交。
2. 生产者从该提交取契约文件（`git show <提交>:contracts/icons-v1/<文件>`），逐个核对字节，不手写 Schema。
3. `scripts/check-icons-contract.mjs`（`npm run ci` 内）核对：身份与当前文件一致、当前文件与该提交里的字节一致。

## 状态

草案，工作区内容；本提交来自分支 `feature/static-items/j35-icons`（journal#35），合入 `epic/static-items` 后若提交号变化（squash、变基），须重新锁定并通知 wiki-data#32。契约文件再有改动同样须重新锁定。
