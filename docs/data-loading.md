# 资料读取：缓存、压缩与校验

2026-12-21 起（epic/code-health 的 data-loading 包）。本文说明四个资料包（道具 items-v1、规则 reading-rules-v1、任务 quests-v1、图标 icons-v1）在浏览器里怎么请求、缓存和校验，以及怎么测量。契约本身见 [数据契约协作](data-contract.md)，总的缓存原则见 [前端开发约定](development.md) 的「数据与缓存规则」。

## 共用读取

四个读取器（`src/load-items.ts`、`src/load-reading-rules.ts`、`src/quests/load-quests.ts`、`src/icons/load-icons.ts`）都经 `src/data/verified-fetch.ts` 请求文件：

1. 资料根地址只认 http/https，不带查询串、片段和凭据。
2. 流式读取并限长：清单登记了字节数的文件按它预先分配缓冲区，超出立刻报 `integrity`；入口 `current.json` 没有登记长度，上限 16 KiB。
3. 读完由各包按清单核对长度和 SHA-256，再严格按 UTF-8 解码 JSON。
4. 错误类、错误码和提示文案归各包，共用模块只经各包传入的 `fail` 抛出，所以界面文字与以前逐字相同。

## 缓存方式

| 文件 | `fetch` 的 `cache` | 说明 |
| --- | --- | --- |
| 各包 `current.json` | `no-cache` | 唯一会变的文件，每次向服务器确认。四个包在断网（请求本身失败）时都退回浏览器缓存里的上一份（`force-cache`），状态行照常；服务器答了错误（HTTP 错误、坏内容）不退回。缓存里也没有时照常报「请求失败」。 |
| `versions/<sha>/` 下的清单、道具资料、分片，`files/` 下的图标 | `force-cache` | 不可变，可直接用浏览器缓存里的副本；长度和 SHA-256 照样逐字节校验。长度、哈希（图标还有 WebP 头）不符时，缓存里可能是一份坏副本，由 `readImmutable` 用 `reload` 绕过缓存重读一次（同时替换缓存里的副本），再不符才报错。 |

内存里还有一层：规则、任务、图标的资料源（`createRulesSource`、`createQuestsSource`、`createIconsSource`）都建在 `src/data/shard-source.ts` 的 `createShardSource` 上，记住已打开的读取器和读过的分片，同一分片同时被要多次也只请求一次；`all(name)` 一次最多并发 6 个分片读整个集合，结果也留在内存，失败就忘掉以便重试；`find(name, key)` 只读清单范围含这个键的分片，键的比较由各包给出（图标包取契约的 `keyOf`、`compareKeys`，多元键也一样）。三个查询 hook（`useRuleQuery`、`useQuestsQuery`、`useIcon`）共用 `src/data/use-data-query.ts` 的状态机。四个包的契约身份都取自前端锁文件（`src/items-contract-lock.ts`、`src/reading-rules-contract-lock.ts`、`src/quests/quests-contract-lock.ts`、`src/icons/icons-contract-lock.ts`），`npm run ci` 核对它们与契约文件一致（规则、任务、图标三包还核对各自的 `LOCK.md`；道具包核对锁定提交里的契约源文件字节）。道具包再检查时，清单（不到 1 KB）照样请求并校验，坏了照常报「更新失败」；入口的资料版本和清单登记（路径、长度、SHA-256）都没变，就原样沿用上一次的 release，不再请求 `items.json`。

## 联网后重试

道具包在 `online` 事件时重读一次入口（`use-items.ts`）。图标格和页脚的图标提示读取失败后各等一次 `online` 事件，到来时重新读取（`use-icons.ts` 的 `useRetryWhenOnline`）；资料源已忘掉失败的读取，所以这次真的会重新请求，再失败就再等下一次联网。

## 部署必须压缩 JSON

正式部署必须对 `application/json` 开启 gzip 或 Brotli（响应带 `Content-Encoding` 和 `Vary: Accept-Encoding`）。不压缩时，约 88.6 MB 的 `items.json` 每次打开都要整包下载，而且进不了浏览器缓存：实测 Chromium 对未压缩的这份文件即使用 `force-cache` 加 `immutable`，连开三次服务器三次都收到请求、每次传 88.6 MB；同一文件 gzip 后约 2.7 MB，第二次起传输为 0、80 ms 左右读完。

本地开发与预览的静态资料服务（`vite.config.ts` 的 `staticData`）按请求的 `Accept-Encoding` 输出 gzip，压缩结果按文件路径、大小和修改时间缓存在内存里；`.webp` 不再压缩；`Cache-Control` 不变（`current.json` 为 `no-cache`，其余为一年 `immutable`）。

## 契约校验放进 Worker

`items.json` 的整份契约校验（`assertDocument("items", …)`）由 `src/items-check.worker.ts` 在后台做：

1. 请求、长度和 SHA-256 校验在主线程（浏览器验收用的 `page.route` 拦得到这些请求）。
2. Worker 校验约 1.6 秒，是冷启动的关键路径，所以字节长度一相符就把一份副本转移给 Worker，与主线程的哈希、解码、解析同时进行；校验结果只在哈希相符后采用，哈希不符或读取被取消就停掉 Worker。
3. 主线程分段解码（每段 8 MB）、分段解析（`items` 数组按道具切成约 2M 字符一段，各自 `JSON.parse`），段与段之间以后台优先级让出主线程，不形成几百毫秒的长任务，也不挡住任务、羁绊等页面自己的读取。页面在后台标签时不让出（后台计时器被限到约每秒一次，没人看得到卡顿）；没有 `scheduler.postTask` 的浏览器用 `MessageChannel` 让出。结果与整份 `JSON.parse` 相同；文件不是生产端的紧凑写法，或切到了嵌套对象中间（那一段括号必然不配对），就整份 `JSON.parse`。
4. Worker 引入应用自带的同一份 `contracts/items-v1/validate.mjs` 解析并校验，只回报通过或失败，不回传对象；回报后主线程 `terminate()` 它。
5. 两边都完成才交出 release；失败报原来的「资料不符合 items-v1 格式，未展示该资料包。」。Worker 建不起来、脚本加载失败、30 秒内没有回报（`WORKER_CHECK_TIMEOUT_MS`；桌面实测 1.7～3.5 秒，按手机慢约 6 倍留出余量），或交给 Worker 的副本分配不出来时，退回主线程校验。读取取消时，解码、解析的下一段开始前就停。

`loadItemsRelease` 的 `checkItems` 参数就是这一步；不传（Node 单测）时在本线程校验，与以前相同。

## 已校验标记

Worker 或本线程校验通过后，在本机存储记一条 `journal-items-verified-v1`，值由应用的道具契约身份（`ITEMS_CONTRACT.sha256`）和清单登记的 `items.json` SHA-256 组成。契约身份由 `scripts/check-items-contract.mjs` 按 `schema.json`、`validate.mjs` 等契约文件算出，所以同一标记意味着同一份校验程序校验过同一份字节。下次两者都一致就跳过契约校验，只做长度、哈希、解析和覆盖数检查；字节一变哈希就不符，照旧报 `integrity`。本机存储不可用当作没有标记。这一条不属于本机配置，不进配置导出、导入和清空。

## 清单先行

道具清单通过契约身份和版本身份校验后、请求 `items.json` 之前，`loadItemsRelease` 回调 `onManifest`。`useItems` 多返回一个 `manifest`：

- 第一次读取、清单已验证时提前给出；就绪时等于 `release.manifest`。
- 已有 release 时一直是 release 的清单（新版本整体切换，再检查中、失败都继续用已验证的旧版）。
- 第一次读取就失败时没有，所以 `items.json` 坏了，首页仍是「资料加载失败 重试」，羁绊仍是原来的失败块。

只需要清单的界面先用它：外壳的版本号和功能计数、首页状态行、羁绊。道具图鉴、美容、装扮和设置仍等 release。拿到清单就预开配对的规则包（`preopenRules`，失败不出声，页面自己的查询照常报错和重试）。

## 测量方法

在资料仓库发版用的正式四包上，先 `vite build` 再 `vite preview`（不把 `.env.local` 复制进仓库），用 Playwright 的 Chromium、桌面 1440×900、本机不限速，对首页、图鉴第 1 页、搜索「雨伞」、道具详情、任务列表、任务链、美容、坐骑、羁绊、设置·资料版本十个页面各测冷启动（全新用户目录）与热启动（同一用户目录先完整打开一次、关掉浏览器再开），每项 3 次取中位数。记录：

- 请求数、传输字节（编码后）、解码字节、命中缓存的请求数、同一网址重复请求数；
- 从导航开始到页面内容出现的时间；
- 长任务（≥ 50 ms）总时长与最长一段。

筛选成本在 Node 里用同一份 `items.json` 直接调用 `src/catalog.ts` 测。
