# icons-v1：静态图标包

状态：**草案，尚未冻结**。唯一来源为本目录；资料仓库 `latale-wiki-data` 在合入后按 [LOCK.md](LOCK.md) 锁定的契约内容身份与契约提交导出（wiki-data#32）。没有真实来源提交时，工作区哈希只能用于联调，不能用于发布或切换当前版本。epic：journal#37；界面接入见 journal#36。共用流程见 [数据契约协作](../../docs/data-contract.md)。

## 原则

1. **只收可追溯字段。** 帧键沿用 `reading-rules-v1` 已有的 `icon { resourceId, index }`；道具的图标引用由本契约补齐（`items-v2` 没有图标字段，不改）。读法与缺图原因依据 wiki-data#31 核验，契约只固定词表与结构，不预设判定细节。
2. **缺图不补造。** 没有图就是没有：不按名称猜图、不借相邻编号或其他道具的图、不画默认图。缺图项保留原因，界面显示占位与原因（journal#36）。
3. **只发无损 WebP。** 图标是像素图（道具等图集 32×32，美容图集 54×54，见「格子规则」），有损压缩会破坏边缘与透明度；公开图片一律 WebP（用户要求，降低体积），且必须是无损（`VP8L`）。校验器拒绝有损、动画与 32×32、54×54 以外的尺寸。
4. **按像素内容寻址。** 文件名 = 解码后 RGBA 像素（行优先，宽×高×4 字节）的 SHA-256 + `.webp`，所以去重不依赖编码字节，同像素只存一份、可长期缓存。
5. **未知、缺失、零值分开。** 没有帧行 ≠ 没有图；`blank`（图格是透明空白）≠ `noAtlas`（缺图集）≠ `badIndex`（格号非法）。

## 文件与地址

数据根推荐 `/data/icons-v1/`。`current.json` 是 `Pointer`，指向 `versions/<dataVersion>/manifest.json`；版本目录不可变。图片字节放在数据根 `files/`，内容寻址、跨版本共用、可设 `immutable` 长缓存。

| 路径 | 内容 |
| --- | --- |
| `current.json` | `Pointer`：格式、`dataVersion`、清单路径／字节数／SHA-256 |
| `versions/<dataVersion>/manifest.json` | `Manifest`：格式、游戏版本 `11.2.1.1`、`kind`、`scope`、输入／契约／生产代码身份、各集合分片登记、`stats` 分母 |
| `versions/<dataVersion>/<集合名>/<序号>.json` | `{formatVersion, collection, rows}`，每片 1～2048 行，按业务键严格递增；清单登记路径、字节数、SHA-256、行数、首末键 |
| `files/<像素哈希>.webp` | 无损 WebP，32×32 或 54×54（同引用它的帧行或美容颜色行）；字节数与文件哈希登记在 `images` 行 |

- `dataVersion = SHA256(UTF8(versionInput(manifest)))`（`validate.mjs` 导出 `versionInput`）。`kind=workspace-candidate` 不得当正式依据；`versioned-export` 必须带 `contractCommit` 与 `producerCommit`。
- `scope=full-public` 为完整包；`producer-test-subset` 是测试子集，页面必须标明范围，不能冒充全量。子集仍须闭合（见「一致性」）。
- `databaseSha256` 与 `items-v2`、`reading-rules-v1` 清单的同名字段配对：三个包来自同一份输入才可一起使用。`archiveSha256` 是读取的客户端资源集合身份，由 wiki-data#32 定义并在报告中说明。
- 读取失败、哈希不符、结构不符都不能显示成“没有图标”。

## 集合

| 集合 | 业务键 | 一行是 | 读法 |
| --- | --- | --- | --- |
| `beautyColorIcons` | `(styleId, slot)` 升序 | 一款美容的一种颜色的头像 | `frame.state=ok` 带 `file` 与 `width＝height＝54`；`missing` 带 `reason`（见「美容每色头像」） |
| `frames` | `(resourceId, index)` 升序 | 一个帧键的结果 | `frame.state=ok` 带 `file` 与真实尺寸 `width`、`height`（32×32 或 54×54，见「格子规则」）；`missing` 带 `reason` |
| `images` | `pixelSha256` 升序 | 一个图片文件 | `bytes`、`sha256` 是 WebP 文件字节的长度与哈希（文件名用像素哈希，不是这个哈希） |
| `itemIcons` | 道具编号（1～4294967295）升序 | 一个公开道具的图标引用 | `icon.state=frame` 带 `resourceId`、`index`（指向 `frames`）；`missing` 带 `reason`（只有 `noResource`、`notConfigured`） |

### 帧键与引用

- 帧键 = `resourceId:index`（`frameKey(resourceId, index)`），`index` 不做范围假设，非法格号由 `badIndex` 记录。
- **道具**：读 `itemIcons`（`find` 按清单首末键二分定位，只下载一片）→ `frame` 引用再读 `frames` → `ok` 的 `file` 即 `files/<file>`。
- **reading-rules-v1 里已有 `icon {resourceId, index}` 的集合**（`beautyStyles`、`decorations`、`motionDecorations`、`mountAppearances`、`nameCardAppearances`、`weaponAppearances`）直接用帧键查 `frames`，本包不重复存这些引用。`resourceId` 为 `null`（没有资源编号）时组不出帧键，读取方按 `noResource` 显示，不查表。
- 非空帧键在 `frames` 里没有行：`scope=full-public` 是资料包不完整，读取方须报错（读取失败），不能当“没有图标”；`producer-test-subset` 表示测试范围未覆盖，按“图标资料未接入”显示。
- 道具层与帧层的缺图原因分开：道具行本身没有可组成帧键的引用才记 `itemIcons` 的 `missing`；带资源编号的引用一律走帧键，原因记在 `frames`。

### 格子规则（按图集）

帧的尺寸是图集的属性，不随引用方变：同一个帧键只有一行、一种尺寸，`beautyStyles` 与 `itemIcons` 引用同一帧键时拿到的是同一帧。

| 图集 | 格子 | 每行 | 格号 | 说明 |
| --- | --- | --- | --- | --- |
| 美容图集 | 54×54 | 9 格 | 1..81 | 512×512 的图，只用左上 486×486（9×54），右边和下边各空 26px |
| 其他图集（道具等） | 32×32 | 16 格 | 从 1 起 | 本契约不另设上限，越界由 `badIndex` 记录 |

- **美容图集**是 `reading-rules-v1` 的 `beautyStyles[].icon.resourceId` 引用的图集（2026-12-07 快照为 37 个）；哪些图集按 54 格切由生产者判定并在报告列出（wiki-data#89），契约只固定两种格子与下面的一致性。
- 格号从 1 起，第 `n` 格左上角为 `((n−1) mod 列数 × 边长, ⌊(n−1) ÷ 列数⌋ × 边长)`。例：「印度安GG」（`beautyStyles` 11303）是 `10002105` 第 59 格，54×54。
- 同一图集（`resourceId`）的 `ok` 帧只有一种尺寸；54×54 的 `ok` 帧格号必须在 1..81；同一图片只被一种尺寸的帧使用。三条由 `assertPackage` 核对。
- 两种尺寸的像素字节长度不同（4096／11664 字节），尺寸已含在像素哈希的输入里，文件名不另混入尺寸。

### 美容每色头像（`beautyColorIcons`，wiki-data#92）

- **一行一款一色。** `styleId`、`slot` 是 `reading-rules-v1` `beautyStyles` 的 `id` 与 `colors[].slot`；该集合里有颜色的款式，每种颜色恰好一行，没有颜色的款式不出行。键里不用 `appearance`：头像按款式自己的头像取景（批次）并画在底座上，同一外观在不同款式下可以出不同的图。
- **形状沿用 `frames`。** `frame` 是 `ok`（`file`＝`<像素哈希>.webp`，`width＝height＝54`）或 `missing`（`reason`）；与款式头像（美容帧）同尺寸、同取景。图片与 `frames` 共用 `files/` 与 `images`：同像素只存一份，美容颜色头像与美容帧像素相同时引用同一文件；只能与 54×54 的帧共用，不会与 32×32 共用。
- **缺图不补造。** 出不了图就写 `missing` 与原因：不借同款别色、不借款式头像、不用颜色道具的通用图、不画默认图。
- **分片。** 每片 1～2048 行，按 `(styleId, slot)` 数值升序（先款式、再颜色序号），清单登记首末键，读取方按首末键二分定位，只下载一片。依据：界面按款式查颜色，一款的颜色在键序上相邻，几乎总落在同一片；与 `frames` 的二元键同一做法。2026-12 快照 166 款 1217 色，只有一片。
- **核对。** `assertPackage` 核对键序、`ok` 指向的图片在 `images`、每张图片至少被一个 `ok` 帧或 `ok` 美容颜色使用、同一图片只有一种尺寸；款式级原因（`BEAUTY_STYLE_REASONS`，即前四个）出现在某款任一行时，该款每行都是 `missing` 且原因相同；某款任一行是 `selfCheckFailed` 时，该款没有 `ok` 行。图标包不含款式，所以「键必须是 `beautyStyles` 里存在的款式和颜色、不重复、全量时每款每色一行」由 `assertBeautyColorRefs(rows, beautyStyles, { complete })` 核对：生产者出口对同一输入（清单 `databaseSha256` 相同）的 `beautyStyles` 调用，`scope=full-public` 时 `complete: true`；读取方不需要全量款式。
- **读取。** 全量包里查不到某款某色是资料包不完整（读取失败），不能当没有头像；测试子集按「图标资料未接入」显示。
- **不进包。** 自对照分数、批次、底座来源、素材条目名都是生产过程的证据，只进 wiki-data 的报告；行里只有键和结果。

缺图原因（固定词表）。一行只写一个原因：按下表顺序取第一个不满足的步骤。前四个（`BEAUTY_STYLE_REASONS`）按款式判定：一出现就覆盖该款每种颜色，原因相同。第十个也按款式判定：整款不出图，该款没有 `ok` 行（个别颜色可以先因颜色级原因缺图）。其余按颜色判定。

| `reason` | 含义（判定细节由 wiki-data#92 报告定稿） |
| --- | --- |
| `unsupportedPart` | 该部位还没有已证的出图方法（目前已证发型、脸型） |
| `noStyleIcon` | 款式没有可用的头像帧，无从取景 |
| `unknownBatch` | 款式头像所在图集与格号不在已证的取景批次里 |
| `noBase` | 没有该款可用的底座（发型按性别、脸型按图集） |
| `noAppearance` | 这一色没有外观编号 |
| `noEntry` | 角色素材里找不到这一色外观对应的条目 |
| `ambiguousEntry` | 对应条目不唯一，且内容不同 |
| `frameCountMismatch` | 条目的帧数与登记不符，或缺少出图要用的帧 |
| `noTexture` | 条目引用的贴图缺失 |
| `selfCheckFailed` | 这款按同一方法重画款式头像对不上（低于生产者公布的门槛），整款不出图 |

界面文字不在契约内，由 journal#185 按此词表写固定文案。

### 缺图原因（固定词表）

| `reason` | 出现位置 | 含义（判定依据由 wiki-data#31 报告定稿） |
| --- | --- | --- |
| `noResource` | 道具层、帧层 | 没有资源编号 |
| `notConfigured` | 道具层、帧层 | 来源行未配置图标 |
| `noAtlas` | 帧层 | 有资源编号，但找不到对应图集 |
| `badIndex` | 帧层 | 格号不在图集范围内（含 0、负数、越界） |
| `blank` | 帧层 | 图格存在但整格透明（空白格） |
| `undecodable` | 帧层 | 图集或图格无法解码 |

界面文字不在契约内，由 journal#36 按此词表写固定文案；新增原因要先在 wiki-data#31 证明，再按「兼容与版本」升级。

## 图片

- 只有 32×32 与 54×54 两种，宽高相同；`frames` 的 `ok` 分支是 `width＝height＝32` 或 `width＝height＝54`，其他尺寸（含 54×32 这类宽高不同）整包拒绝。
- `webp.mjs` 的 `inspectWebp(bytes)` 只读 RIFF 容器与 `VP8L` 头：拒绝有损（`VP8 `、`ALPH`）、动画（`ANIM`／`ANMF`、VP8X 动画位）、画布与图像尺寸不一致、RIFF 长度不符。`assertImageFile(bytes, imagesRow, frame?)` 在此基础上核对字节数、正方形且边长是 32 或 54；给出帧行的 `{ width, height }` 时，图片尺寸还须与它相同。读取方按帧取图时应传入该帧，免得 54×54 的帧拿到 32×32 的图。
- 读取方须另行核对 `images` 行的 `sha256`（文件字节，可用 SubtleCrypto）。**像素哈希需要解码器，契约不要求读取方复核；由生产者计算，同输入重跑须得到相同哈希集合。**
- 同一像素的多个帧键共用同一个文件（`frames` 多行指向同一 `file`）；每个 `images` 行至少被一个 `ok` 帧使用，不留孤儿文件。

## 清单与分母

`manifest.stats` 给出报告所需分母，且必须能由集合行完整复算（`computeStats(rows)`，`assertPackage(rows, manifest)` 核对）：

| 字段 | 含义 |
| --- | --- |
| `items.total`、`frame`、`noResource`、`notConfigured` | 道具引用总数，及各状态数（三者之和等于总数） |
| `frames.total`、`ok`、`missing.<六种原因>` | 帧键总数、成功数、各缺图原因数（成功＋各原因＝总数） |
| `images.count`、`bytes` | 图片文件数与总字节数 |
| `beautyColors.total`、`ok`、`missing.<十种原因>` | 美容颜色行数、出图数、各缺图原因数（成功＋各原因＝总数） |

清单校验另外要求：分片路径为 `<集合名>/<序号>.json`、首末键升序且片间不重叠、除末片外每片满 2048 行、计数与 `stats` 一致。

## 一致性（`assertPackage`）

生产者出口与测试对完整行集合调用：各集合按键严格递增；`ok` 帧与 `ok` 美容颜色指向的图片必须在 `images`；每张图片至少被一个 `ok` 帧或 `ok` 美容颜色使用；同一图集的 `ok` 帧、同一图片都只有一种尺寸，54×54 帧格号在 1..81（见「格子规则」）；美容颜色的款式级原因覆盖该款每行且原因相同，`selfCheckFailed` 的款没有 `ok` 行（见「美容每色头像」）；`itemIcons` 的 `frame` 引用必须有对应帧行；给出清单时 `stats` 与各集合计数同行集合一致。测试子集同样须闭合。美容颜色键与 `beautyStyles` 的对应另由 `assertBeautyColorRefs` 核对（见「美容每色头像」）。

## 与 journal#35 建议形状的差异

| 项 | 建议 | 实现 | 原因 |
| --- | --- | --- | --- |
| 帧键 | 字符串 `resourceId:index` | 行内拆为 `resourceId`＋`index`，`frameKey()` 派生字符串 | 与 `reading-rules-v1` 的 `icon` 同形，查表不必拆串；排序与分片定位用数值比较 |
| 缺图原因 | 全部在帧上 | `noResource`、`notConfigured` 在帧层与道具层都允许，道具行没有帧键时只能写在道具层 | `ITEM_1..5` 没有资源编号时无键可挂 |
| 图片登记 | 版本清单列出全部文件 | 单独 `images` 集合分片，清单只登记分片与 `stats` | 图片约两万个，不放进单个清单 |
| 分母 | 未提 | `manifest.stats` 可复算 | wiki-data#31 要求报告分母可复现 |

## 兼容与版本

格式入口 `icons-v1`。兼容追加（新集合、新缺图原因、新状态值不改旧含义）须验证旧读取方仍可用；改字段含义、删字段、改必填结构要新格式入口，先准备支持它的前端再切换资料（见 [数据契约协作](../../docs/data-contract.md) 第 4 条）。共用校验器遇到未知字段整体拒绝，因此**任何字段或原因增补都会让旧读取方拒绝新包**，视为结构变化，按新格式入口处理。

**J#173 修订（2026-12-21，美容帧 54×54）。** `frames` 的 `ok` 分支增加 `width＝height＝54`，`assertImageFile` 接受 54×54 并可按帧核对尺寸，`assertPackage` 增加「格子规则」三条。**兼容性判断**：按上段属于结构变化，旧读取方会拒绝含 54×54 帧的新包；新校验器仍接受只有 32×32 帧的旧形状行。应用尚未部署（0.2.x 只发源码），icons-v1 仍是草案，与 quests-v1 的 J#159、reading-rules-v1 的 J#146 同样处理：沿用 `icons-v1`，不升格式版本，靠契约内容身份区分；旧身份的包会在读清单时因 `contractSha256` 不符被拒，不会被误读。哈希的文件清单不变（10 个文件，不含 `samples.mjs`、`LOCK.md`）。wiki-data 须按 [LOCK.md](LOCK.md) 重锁后重导图标包（wiki-data#89）。

**wiki-data#92 修订（2026-12-22，美容每色头像；界面接入为 journal#185）。** 新增集合 `beautyColorIcons`、缺图词表 `BEAUTY_COLOR_REASONS`、`stats.beautyColors`、清单 `collections.beautyColorIcons` 与 `assertBeautyColorRefs`，`assertPackage` 核对款式级原因与 `selfCheckFailed` 覆盖整款；其余集合与字段不变。**兼容性判断**：按上段属于结构变化（清单必填新集合与新分母），旧读取方会拒绝新包，旧包也不再通过新校验器；同 J#173 处理：应用未部署、icons-v1 仍是草案，沿用 `icons-v1`，靠契约内容身份区分。哈希的文件清单不变。wiki-data 须按 [LOCK.md](LOCK.md) 重锁后重导图标包（wiki-data#92）。

## 生成与契约内容身份

- `node contracts/icons-v1/build.mjs` 由 [model.mjs](model.mjs) 生成 [schema.json](schema.json)、[types.d.ts](types.d.ts)、[validate.d.mts](validate.d.mts)、[webp.d.mts](webp.d.mts) 并打印身份；`--check` 检查生成文件未漂移、目录文件与清单一致。生成文件不手改，已进 `npm run ci`。
- 固定文件清单（10 个）：`README.md`、`build.mjs`、`model.mjs`、`schema.json`、`shape.mjs`、`types.d.ts`、`validate.d.mts`、`validate.mjs`、`webp.d.mts`、`webp.mjs`。按文件名 ASCII 排序，逐个计算原始字节 SHA-256，形成每行 `<文件SHA256>  <文件名>\n`，对整段 UTF-8 文本再算 SHA-256，即契约内容身份（`build.mjs` 末行输出）。**不含 `samples.mjs`**（只是结构样本，运行时不用）**与 `LOCK.md`**（记录身份本身，含它会自引用）。
- 身份与契约提交记录在 [LOCK.md](LOCK.md)，供 wiki-data#32 锁版本；`scripts/check-icons-contract.mjs` 在 CI 中复算身份，并逐文件核对该提交里的字节与当前文件一致。契约文件之后若有改动，必须重新写 `LOCK.md`。该提交须保留在 epic／master 历史中（合并用保留祖先的方式，不 squash），否则核对会失败。
- [samples.mjs](samples.mjs) 是契约自带的**结构样本**：一个整包合法样本（覆盖 32×32、54×54 两种 `ok`、每种缺图原因与每种美容颜色缺图原因）、逐条单点破坏的错误样本、整包错误样本、美容颜色键与款式对应的错误样本（附最小 `beautyStyles` 形状）与 WebP 头部样本。道具与资源编号取自资料证据中的真实位置，像素哈希与 WebP 字节是合成占位，不是游戏图标，不进可浏览包；可浏览正例须来自 wiki-data#32 同版本真实导出。
- Schema 是标准 JSON Schema 2020-12，只使用 `$ref`、`enum`、`type`、`pattern`、`minLength`、`minimum`、`maximum`、`minItems`、`maxItems`、`items`、`required`、`properties`、`additionalProperties`、`anyOf`。排序、联动、引用闭合等业务规则只在 [validate.mjs](validate.mjs) 中，外部校验器无法替代。

## 不覆盖

技能、成就、Buff、怪物、NPC 等其他图标与插画；美容颜色以外的角色外观合成图（如整身预览）；32×32、54×54 以外尺寸的图；动画；游戏原始图集与 SPF 档案（不进公开包）；云端发布。契约存在不表示图标包导出或界面接入完成。
