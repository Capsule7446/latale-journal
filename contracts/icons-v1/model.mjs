import { I, pos, nonneg, between, NonEmpty, Hash, Commit, enm, opt, list, obj, tag, union, define } from './shape.mjs';

export const formatVersion = 'icons-v1';
export const gameVersion = '11.2.1.1';
export const pageSize = 2048;
// 帧尺寸（正方形边长，像素）是图集的属性，不随引用方变：美容图集按 54×54 切，道具等其他图集按 32×32 切。
// 同一图集（resourceId）的 ok 帧只有一种尺寸，同一图片也只有一种尺寸（assertPackage 核对）。
export const FRAME_SIZES = [32, 54];
// 美容图集的格子：512×512 图的左上 486×486，54×54、每行 9 格、格号 1..81（右边与下边各空 26px）。
export const BEAUTY_GRID = { size: 54, columns: 9, cells: 81 };
export const maxItemId = 4294967295;
// 图片字节放在数据根的 files/<像素哈希>.webp（内容寻址、跨版本共用）；各集合分片放在版本目录的 <集合名>/<序号>.json。
export const imageDirectory = 'files';

// 缺图原因（固定枚举；各原因的判定依据由 wiki-data#31 报告定稿，契约只固定词表）。
// 帧层六种都可能出现；道具层只有 noResource／notConfigured（没有资源编号，组不出帧键）。
export const FRAME_REASONS = ['noResource', 'notConfigured', 'noAtlas', 'badIndex', 'blank', 'undecodable'];
export const ITEM_REASONS = ['noResource', 'notConfigured'];
// 美容每色头像（beautyColorIcons）的缺图原因：生产者按外观编号从角色素材合成头像时可能失败的每一步（wiki-data#92）。
// 一行一个原因：按词表顺序取第一个不满足的步骤。判定细节与自对照分数只进 wiki-data 报告。
// 款式级原因（BEAUTY_STYLE_REASONS）一出现就覆盖该款每种颜色、原因相同；selfCheckFailed 也按款式判定：该款没有 ok 颜色
// （个别颜色可以先因颜色级原因缺图）。其余按颜色判定。
export const BEAUTY_STYLE_REASONS = ['unsupportedPart', 'noStyleIcon', 'unknownBatch', 'noBase'];
export const BEAUTY_COLOR_REASONS = [...BEAUTY_STYLE_REASONS,
  'noAppearance', 'noEntry', 'ambiguousEntry', 'frameCountMismatch', 'noTexture', 'selfCheckFailed'];

// 帧键 = resourceId:index，与 reading-rules-v1 的 icon { resourceId, index } 同形同义（index 不做范围假设，非法格号由 badIndex 记录）。
export const FrameKey = define('FrameKey', obj({ resourceId: I, index: I }));
// 美容颜色键 = (styleId, slot)：reading-rules-v1 beautyStyles 的 id 与 colors[].slot。不用 appearance 作键：
// 同一外观的出图取决于款式的批次（取景）与底座，不同款式同一外观可以出不同的图。
export const BeautyColorKey = define('BeautyColorKey', obj({ styleId: pos, slot: pos }));
export const ImageFile = { type: 'string', pattern: '^[a-f0-9]{64}\.webp$' };

// 帧：ok 带无损 WebP 文件名（文件名＝解码后 RGBA 像素 SHA-256 + .webp）与真实宽高（32×32 或 54×54，宽高相同）；
// missing 带原因，不补造、不借图。
export const Frame = define('Frame', union(
  ...FRAME_SIZES.map(size => tag('ok', { file: ImageFile, width: enm(size), height: enm(size) })),
  tag('missing', { reason: enm(...FRAME_REASONS) }),
));
// 美容每色头像：与 Frame 同形，只有 54×54（与美容帧同尺寸、同取景）；missing 带原因，不补图、不借别色。
export const BeautyColorFrame = define('BeautyColorFrame', union(
  tag('ok', { file: ImageFile, width: enm(BEAUTY_GRID.size), height: enm(BEAUTY_GRID.size) }),
  tag('missing', { reason: enm(...BEAUTY_COLOR_REASONS) }),
));
// 道具的图标引用：frame 指向 frames 中的帧键；missing 表示该道具行没有可组成帧键的引用。
export const ItemIcon = define('ItemIcon', union(
  tag('frame', { resourceId: I, index: I }),
  tag('missing', { reason: enm(...ITEM_REASONS) }),
));

export const collections = {
  beautyColorIcons: obj({ styleId: pos, slot: pos, frame: BeautyColorFrame }),
  frames: obj({ resourceId: I, index: I, frame: Frame }),
  images: obj({ pixelSha256: Hash, bytes: pos, sha256: Hash }), // bytes／sha256 是 WebP 文件字节的长度与哈希；文件名用像素哈希
  itemIcons: obj({ id: between(1, maxItemId), icon: ItemIcon }),
};
export const collectionNames = Object.keys(collections).sort();

// ---- 清单与指针 ----------------------------------------------------------------------------------------------
const part = key => obj({ path: NonEmpty, bytes: pos, sha256: Hash, count: pos, first: key, last: key });
const coll = key => obj({ count: nonneg, parts: list(part(key)) });
const counts = obj(Object.fromEntries(FRAME_REASONS.map(reason => [reason, nonneg])));
const colorCounts = obj(Object.fromEntries(BEAUTY_COLOR_REASONS.map(reason => [reason, nonneg])));
// 分母：可由集合行完整复算（assertPackage 核对）；报告里的成功数与各原因计数以此为准。
export const Stats = define('Stats', obj({
  items: obj({ total: nonneg, frame: nonneg, noResource: nonneg, notConfigured: nonneg }),
  frames: obj({ total: nonneg, ok: nonneg, missing: counts }),
  images: obj({ count: nonneg, bytes: nonneg }),
  beautyColors: obj({ total: nonneg, ok: nonneg, missing: colorCounts }),
}));
export const Manifest = define('Manifest', obj({
  formatVersion: enm(formatVersion), dataVersion: Hash, gameVersion: enm(gameVersion),
  kind: enm('workspace-candidate', 'versioned-export'),
  scope: enm('full-public', 'producer-test-subset'),
  databaseSha256: Hash, archiveSha256: Hash, contractSha256: Hash, contractCommit: opt(Commit), producerSha256: Hash, producerCommit: opt(Commit),
  collections: obj({ beautyColorIcons: coll(BeautyColorKey), frames: coll(FrameKey), images: coll(Hash), itemIcons: coll(between(1, maxItemId)) }),
  stats: Stats,
}));
export const Pointer = define('Pointer', obj({ formatVersion: enm(formatVersion), dataVersion: Hash, manifest: obj({ path: NonEmpty, bytes: pos, sha256: Hash }) }));
