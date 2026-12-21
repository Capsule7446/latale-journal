# Agent instructions

使用简体中文，结论先行，输出简洁。修改前读取对应文件；不得回滚其他协作者的修改。

1. 规划或修改前端、PWA、数据加载及应用发布前，阅读 `docs/development.md`；创建分支、合并或发布版本前阅读 `docs/branching.md`。主分支为 `master`，使用规定的 feature/epic/hotfix/release 分支；当前不能声称应用已实现。
2. 定义字段、索引或版本兼容前，阅读 `docs/data-contract.md` 和 `contracts/README.md`。本仓库是 JSON 契约的唯一维护来源。
3. 创建或更新任务前，阅读 `docs/agents/issue-tracker.md`。本仓库自行保存规格，不以父工作区的任务目录作为持续依赖。
4. 讨论领域或架构前，阅读本仓库 `GLOSSARY.md` 及相关 `docs/adr/`；迁移旧设计、代码或资料前阅读 `docs/migration.md`。
5. 开发、预览与正式页面的游戏资料均只消费 `latale-wiki-data` 固定产物；修改展示内容、样例或缺失回退前，阅读 `docs/development.md` 的“展示资料来源”。新增功能须在查询 API 不可达时验收；解析规则归资料仓库。
6. 实现或修改界面前，用 pencil MCP 打开 `docs/design/journal-design-desktop.pen` 与 `docs/design/journal-design-mobile.pen`，读取对应节点的尺寸、字号、行距、间距、颜色和文字，按节点数值实现；评审记录、任务正文和导出图只作补充。读不到节点（pen.dev 未打开或 pencil 未连接）时停止并报告。PR 正文列出对照过的节点 ID。
