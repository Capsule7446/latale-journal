// 契约自带的结构样本：只供校验器与类型测试，证明描述符能接受合法数据、拒绝典型错误。
// 道具编号与资源编号取自资料仓库证据文档里的真实位置，像素哈希与 WebP 字节全是合成占位：
// 不是游戏图标，不得进入可浏览包。可浏览正例须来自 wiki-data#32 用真实客户端资源导出的同版本图标包。
import { createHash } from 'node:crypto';
import { collectionNames, formatVersion } from './model.mjs';
import { keyOf, versionInput } from './validate.mjs';

const sha = text => createHash('sha256').update(text).digest('hex');
const clone = value => structuredClone(value);
const zero = '0'.repeat(64);
// 样本清单的游戏版本：契约只限定四段数字格式，具体值由资料输入基线决定。
const gameVersion = '11.2.2.1';

// ---- 合法整包：每种缺图原因各一例（帧层六种、道具层两种），32×32 与 54×54（美容图集）各有 ok 帧 ------------------
const pixelA = sha('样例·像素A'), pixelB = sha('样例·像素B'), pixelC = sha('样例·像素C（54×54）');
const image = (pixelSha256, bytes) => ({ pixelSha256, bytes, sha256: sha(`样例·文件${pixelSha256}`) });
const ok = (pixelSha256, size = 32) => ({ state: 'ok', file: `${pixelSha256}.webp`, width: size, height: size });
const missing = reason => ({ state: 'missing', reason });
const frame = (resourceId, index, value) => ({ resourceId, index, frame: value });
const byKey = (a, b) => a < b ? -1 : a > b ? 1 : 0;

export const validPackage = {
  images: [image(pixelA, 118), image(pixelB, 142), image(pixelC, 196)].sort((a, b) => byKey(a.pixelSha256, b.pixelSha256)),
  frames: [
    frame(0, 0, missing('notConfigured')),
    frame(0, 1, missing('noResource')),
    frame(10001116, 6, ok(pixelB)),
    frame(10001117, 1, missing('noAtlas')),
    frame(10002105, 59, ok(pixelC, 54)), // 美容图集 54×54、每行 9 格：beautyStyles 11303 的 icon 在第 59 格
    frame(22002102, 15, ok(pixelA)),
    frame(22002102, 16, ok(pixelA)), // 两个帧键解码后像素相同：共用同一个文件
    frame(22002102, 40, missing('badIndex')),
    frame(22002102, 41, missing('blank')),
    frame(22002102, 42, missing('undecodable')),
  ],
  itemIcons: [
    { id: 1986300, icon: missing('noResource') },
    { id: 13000035, icon: { state: 'frame', resourceId: 22002102, index: 15 } },
    { id: 84905009, icon: { state: 'frame', resourceId: 10001116, index: 6 } },
    { id: 130128508, icon: missing('notConfigured') },
    { id: 170199001, icon: { state: 'frame', resourceId: 22002102, index: 41 } }, // 帧存在但缺图：原因在帧上
  ],
};
export const validSamples = Object.fromEntries(collectionNames.map(name => [name, clone(validPackage[name])]));

// 按行集合生成一份结构合法的清单（每集合一片）；dataVersion 由 versionInput 计算。
export function manifestFor(rows, overrides = {}) {
  const collection = name => {
    const list = rows[name];
    return { count: list.length, parts: list.length === 0 ? [] : [{ path: `${name}/0.json`, bytes: 1024, sha256: sha(`样例·分片${name}`), count: list.length, first: keyOf[name](list[0]), last: keyOf[name](list.at(-1)) }] };
  };
  const stats = {
    items: { total: rows.itemIcons.length, frame: 0, noResource: 0, notConfigured: 0 },
    frames: { total: rows.frames.length, ok: 0, missing: { noResource: 0, notConfigured: 0, noAtlas: 0, badIndex: 0, blank: 0, undecodable: 0 } },
    images: { count: rows.images.length, bytes: rows.images.reduce((sum, row) => sum + row.bytes, 0) },
  };
  for (const { icon } of rows.itemIcons) { if (icon.state === 'frame') stats.items.frame++; else stats.items[icon.reason]++; }
  for (const { frame: f } of rows.frames) { if (f.state === 'ok') stats.frames.ok++; else stats.frames.missing[f.reason]++; }
  const manifest = { formatVersion, dataVersion: zero, gameVersion, kind: 'workspace-candidate', scope: 'producer-test-subset',
    databaseSha256: zero, archiveSha256: zero, contractSha256: zero, contractCommit: null, producerSha256: zero, producerCommit: null,
    collections: { frames: collection('frames'), images: collection('images'), itemIcons: collection('itemIcons') }, stats, ...overrides };
  manifest.dataVersion = sha(versionInput(manifest));
  return manifest;
}

// ---- 单行错误样本：每条只破坏一处 ------------------------------------------------------------------------------
const frameRow = validPackage.frames[2];
const itemRow = validPackage.itemIcons[1];
const withFrame = patch => ({ ...clone(frameRow), frame: { ...clone(frameRow.frame), ...patch } });
const withIcon = icon => ({ ...clone(itemRow), icon });
export const invalidSamples = [
  { collection: 'frames', why: '帧只有 32×32 与 54×54（宽）', row: withFrame({ width: 64, height: 64 }) },
  { collection: 'frames', why: '帧只有 32×32 与 54×54（高）', row: withFrame({ height: 16 }) },
  { collection: 'frames', why: '帧是正方形：54×32 拒绝', row: withFrame({ width: 54 }) },
  { collection: 'frames', why: '帧是正方形：32×54 拒绝', row: withFrame({ height: 54 }) },
  { collection: 'frames', why: '文件名必须是 64 位小写十六进制 + .webp', row: withFrame({ file: `${pixelB.toUpperCase()}.webp` }) },
  { collection: 'frames', why: '只收 WebP：.png 扩展名拒绝', row: withFrame({ file: `${pixelB}.png` }) },
  { collection: 'frames', why: '文件名不得带目录', row: withFrame({ file: `files/${pixelB}.webp` }) },
  { collection: 'frames', why: 'ok 帧不带缺图原因', row: withFrame({ reason: 'blank' }) },
  { collection: 'frames', why: 'missing 帧不带文件', row: { ...clone(frameRow), frame: { state: 'missing', reason: 'blank', file: `${pixelB}.webp` } } },
  { collection: 'frames', why: '缺图原因是固定词表，不接受自造原因', row: { ...clone(frameRow), frame: missing('notFound') } },
  { collection: 'frames', why: '缺图必须写原因，不能只写 missing', row: { ...clone(frameRow), frame: { state: 'missing' } } },
  { collection: 'frames', why: '格号是整数，不接受字符串', row: { ...clone(frameRow), index: '6' } },
  { collection: 'frames', why: '不收未证字段（如图集名）', row: { ...clone(frameRow), atlas: '样例' } },
  { collection: 'images', why: '像素哈希必须是 64 位小写十六进制', row: { ...image(pixelA, 118), pixelSha256: pixelA.slice(1) } },
  { collection: 'images', why: '文件字节数必须为正', row: image(pixelA, 0) },
  { collection: 'images', why: '文件哈希必须是 64 位小写十六进制', row: { ...image(pixelA, 118), sha256: 'XYZ' } },
  { collection: 'itemIcons', why: '道具编号从 1 起', row: { ...clone(itemRow), id: 0 } },
  { collection: 'itemIcons', why: '道具编号不超过 4294967295', row: { ...clone(itemRow), id: 4294967296 } },
  { collection: 'itemIcons', why: '道具层缺图不带帧键', row: withIcon({ state: 'missing', reason: 'noResource', resourceId: 1, index: 1 }) },
  { collection: 'itemIcons', why: '道具层缺图只有 noResource／notConfigured，帧层原因不可用', row: withIcon(missing('blank')) },
  { collection: 'itemIcons', why: 'frame 引用必须有资源编号和格号', row: withIcon({ state: 'frame', resourceId: 22002102 }) },
  { collection: 'itemIcons', why: '引用必须带 state 标签', row: withIcon({ resourceId: 22002102, index: 15 }) },
  { collection: 'itemIcons', why: '不收按名称猜的图标字段', row: { ...clone(itemRow), iconName: '样例' } },
];

// ---- 整包错误：对合法样本做一处破坏，assertPackage 必须拒绝（error 为报错须含的字样）-------------------------------
const at = (rows, resourceId, index) => rows.frames.findIndex(row => row.resourceId === resourceId && row.index === index);
export const invalidPackages = [
  { why: 'ok 帧指向的图片不在 images', mutate: rows => { rows.images = rows.images.filter(row => row.pixelSha256 !== pixelB); } },
  { why: '孤儿图片：没有任何 ok 帧使用', mutate: rows => { rows.images.push(image('f'.repeat(64), 100)); } },
  { why: '道具引用的帧键在 frames 中不存在', mutate: rows => { rows.itemIcons[1].icon.index = 99; } },
  { why: '帧未按键升序', mutate: rows => { rows.frames.reverse(); } },
  { why: '帧键重复', mutate: rows => { rows.frames[1] = clone(rows.frames[0]); } },
  { why: '道具未按编号升序', mutate: rows => { rows.itemIcons.reverse(); } },
  { why: '图片未按像素哈希升序', mutate: rows => { rows.images.reverse(); } },
  { why: '缺少集合', mutate: rows => { delete rows.images; } },
  { why: '同一图集的帧有两种尺寸（54×54 图集里混进 32×32 帧）', error: /two sizes/,
    mutate: rows => { rows.frames.splice(at(rows, 10002105, 59) + 1, 0, frame(10002105, 60, ok(pixelB))); } },
  { why: '54×54 帧格号超出 1..81', error: /outside 1[.][.]81/, mutate: rows => { rows.frames[at(rows, 10002105, 59)].index = 82; } },
  { why: '54×54 帧格号不能是 0', error: /outside 1[.][.]81/, mutate: rows => { rows.frames[at(rows, 10002105, 59)].index = 0; rows.frames.sort((a, b) => a.resourceId - b.resourceId || a.index - b.index); } },
  { why: '同一图片被两种尺寸的帧使用', error: /used at two sizes/, mutate: rows => {
    rows.frames[at(rows, 10002105, 59)].frame = ok(pixelB, 54);
    rows.images = rows.images.filter(row => row.pixelSha256 !== pixelC);
  } },
];

// ---- WebP 头部样本：只有 RIFF／VP8L 头与占位负载，不是可解码图像，只证明头部检查 -------------------------------
function chunk(name, payload) {
  const out = new Uint8Array(8 + payload.length + (payload.length & 1));
  new TextEncoder().encodeInto(name, out);
  new DataView(out.buffer).setUint32(4, payload.length, true);
  out.set(payload, 8);
  return out;
}
function riff(...chunks) {
  const body = 4 + chunks.reduce((sum, c) => sum + c.length, 0); // "WEBP" 加各块
  const out = new Uint8Array(8 + body);
  new TextEncoder().encodeInto('RIFF', out);
  new DataView(out.buffer).setUint32(4, body, true);
  new TextEncoder().encodeInto('WEBP', out.subarray(8));
  let at = 12;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
const vp8l = (width, height) => {
  const bits = (width - 1) | ((height - 1) << 14) | (1 << 28); // 带 alpha 位，版本 0
  return chunk('VP8L', Uint8Array.of(0x2f, bits & 255, (bits >>> 8) & 255, (bits >>> 16) & 255, (bits >>> 24) & 255, 1, 2, 3));
};
const vp8x = (width, height, flags = 0x10) => chunk('VP8X', Uint8Array.of(flags, 0, 0, 0, (width - 1) & 255, ((width - 1) >> 8) & 255, 0, (height - 1) & 255, ((height - 1) >> 8) & 255, 0));
export const webpSamples = {
  valid: [
    { why: '简单无损 32×32（仅 VP8L）', size: 32, bytes: riff(vp8l(32, 32)) },
    { why: '扩展格式 VP8X + VP8L，画布与图像一致', size: 32, bytes: riff(vp8x(32, 32), vp8l(32, 32)) },
    { why: '美容图集 54×54 无损（仅 VP8L）', size: 54, bytes: riff(vp8l(54, 54)) },
    { why: '美容图集 54×54，VP8X + VP8L', size: 54, bytes: riff(vp8x(54, 54), vp8l(54, 54)) },
  ],
  invalid: [
    { why: '有损 VP8 拒绝', bytes: riff(chunk('VP8 ', Uint8Array.of(1, 2, 3, 4, 5, 6))) },
    { why: 'VP8X + ALPH + VP8（有损带透明）拒绝', bytes: riff(vp8x(32, 32), chunk('ALPH', Uint8Array.of(0, 1)), chunk('VP8 ', Uint8Array.of(1, 2, 3, 4))) },
    { why: '动画标志拒绝', bytes: riff(vp8x(32, 32, 0x12), vp8l(32, 32)) },
    { why: '画布与图像尺寸不一致', bytes: riff(vp8x(64, 64), vp8l(32, 32)) },
    { why: '不是 RIFF/WEBP', bytes: Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0) },
    { why: 'RIFF 长度与文件长度不符', bytes: (() => { const b = riff(vp8l(32, 32)); b[4] += 2; return b; })() },
    { why: '没有 VP8L 图像块', bytes: riff(chunk('EXIF', Uint8Array.of(1, 2))) },
    { why: 'VP8L 签名错误', bytes: (() => { const b = riff(vp8l(32, 32)); b[20] = 0; return b; })() },
  ],
  wrongSize: { why: '无损但是 16×16', bytes: riff(vp8l(16, 16)) },
  nonSquare: { why: '无损但宽高不同（54×32）', bytes: riff(vp8l(54, 32)) },
};
