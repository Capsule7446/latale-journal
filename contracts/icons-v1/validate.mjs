// 两侧共用校验：生产者验证导出文件，消费者验证读取结果。结构由 model.mjs 的描述符解释，业务规则写在本文件。
import { collections, collectionNames, Manifest, Pointer, formatVersion, pageSize, FRAME_REASONS, BEAUTY_COLOR_REASONS, BEAUTY_STYLE_REASONS, BEAUTY_GRID } from './model.mjs';

export { formatVersion, pageSize, collections, collectionNames };
const own = (o, k) => Object.hasOwn(o, k);
const fail = message => { throw new Error(`icons-v1: ${message}`); };
const need = (condition, message) => { if (!condition) fail(message); };
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- 描述符解释 -------------------------------------------------------------------------------------------
const compiled = new WeakMap();
function predicate(s) {
  if (compiled.has(s)) return compiled.get(s);
  let test;
  if (s.enum) { const values = new Set(s.enum); test = v => values.has(v); }
  else if (s.anyOf) { const branches = s.anyOf.map(predicate); test = v => branches.some(fn => fn(v)); }
  else if (s.type === 'integer') test = v => Number.isSafeInteger(v) && v >= s.minimum && v <= s.maximum;
  else if (s.type === 'string') {
    const re = s.pattern ? new RegExp(s.pattern, 'u') : null;
    test = v => typeof v === 'string' && (s.minLength === undefined || [...v].length >= s.minLength) && (!re || re.test(v));
  } else if (s.type === 'null') test = v => v === null;
  else if (s.type === 'array') {
    const element = predicate(s.items);
    test = v => Array.isArray(v) && v.length >= (s.minItems ?? 0) && v.length <= (s.maxItems ?? Infinity) && v.every(element);
  } else if (s.type === 'object') {
    const fields = Object.entries(s.properties).map(([k, sub]) => [k, predicate(sub)]);
    test = v => isObject(v) && Object.keys(v).length === fields.length && fields.every(([k, check]) => own(v, k) && check(v[k]));
  } else fail('unsupported schema node');
  compiled.set(s, test);
  return test;
}

// 报告第一个不符合的字段路径；联合类型按 state 标签选分支。
function explain(s, v, at) {
  if (s.anyOf) {
    if (isObject(v)) {
      const objects = s.anyOf.filter(branch => branch.type === 'object');
      const chosen = objects.find(branch => branch.properties.state?.enum?.includes(v.state)) ?? objects[0];
      if (chosen) return explain(chosen, v, at);
    }
    return at;
  }
  if (s.properties && isObject(v)) {
    for (const k of Object.keys(v)) if (!own(s.properties, k)) return `${at}.${k} (undeclared)`;
    for (const [k, sub] of Object.entries(s.properties)) if (!own(v, k) || !predicate(sub)(v[k])) return explain(sub, v[k], `${at}.${k}`);
  }
  if (s.items && Array.isArray(v)) {
    const i = v.findIndex(x => !predicate(s.items)(x));
    if (i >= 0) return explain(s.items, v[i], `${at}[${i}]`);
  }
  return at;
}
const shape = (schema, value, at) => { if (!predicate(schema)(value)) fail(`invalid field: ${explain(schema, value, at)}`); };

// ---- 键与顺序 ----------------------------------------------------------------------------------------------
const num = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// 各集合按业务键严格递增：beautyColorIcons 按 (styleId, slot)，frames 按 (resourceId, index)，images 按像素哈希，itemIcons 按道具编号。
export const keyOf = {
  beautyColorIcons: row => ({ styleId: row.styleId, slot: row.slot }),
  frames: row => ({ resourceId: row.resourceId, index: row.index }),
  images: row => row.pixelSha256,
  itemIcons: row => row.id,
};
export const compareKeys = {
  beautyColorIcons: (a, b) => num(a.styleId, b.styleId) || num(a.slot, b.slot),
  frames: (a, b) => num(a.resourceId, b.resourceId) || num(a.index, b.index),
  images: num,
  itemIcons: num,
};
export const frameKey = (resourceId, index) => `${resourceId}:${index}`;
export const beautyColorKey = (styleId, slot) => `${styleId}:${slot}`;
export const imageName = pixelSha256 => `${pixelSha256}.webp`;
const ascending = (name, rows) => rows.every((row, i) => i === 0 || compareKeys[name](keyOf[name](rows[i - 1]), keyOf[name](row)) < 0);

// ---- 清单与指针 -------------------------------------------------------------------------------------------
// dataVersion＝SHA256(UTF8(versionInput(manifest)))，由生产者计算、消费者复核。
export function versionInput(m) {
  const parts = c => [c.count, c.parts.map(p => [p.path, p.count, JSON.stringify(p.first), JSON.stringify(p.last), p.bytes, p.sha256])];
  return JSON.stringify([formatVersion, m.gameVersion, m.kind, m.scope, m.databaseSha256, m.archiveSha256, m.contractSha256,
    m.contractCommit, m.producerSha256, m.producerCommit, collectionNames.map(name => parts(m.collections[name])), m.stats]);
}

export function assertManifest(m) {
  shape(Manifest, m, '$manifest');
  if (m.kind === 'versioned-export') need(m.contractCommit && m.producerCommit, 'unfrozen versioned export');
  for (const name of collectionNames) {
    const { count, parts } = m.collections[name];
    let total = 0;
    parts.forEach((p, j) => {
      need(p.path === `${name}/${j}.json`, `invalid shard path: ${name}/${j}`);
      need(compareKeys[name](p.first, p.last) <= 0, `shard ${name}/${j}: first after last`);
      need(j === 0 || compareKeys[name](parts[j - 1].last, p.first) < 0, `shard ${name}/${j}: overlaps the previous shard`);
      need(p.count <= pageSize && (j === parts.length - 1 || p.count === pageSize), `invalid shard size: ${name}/${j}`);
      total += p.count;
    });
    need(total === count, `coverage differs: ${name}`);
  }
  const { stats, collections: c } = m;
  need(stats.items.total === c.itemIcons.count && stats.frames.total === c.frames.count && stats.images.count === c.images.count
    && stats.beautyColors.total === c.beautyColorIcons.count, 'stats differ from collection counts');
  need(stats.items.frame + stats.items.noResource + stats.items.notConfigured === stats.items.total, 'item stats do not add up');
  need(stats.frames.ok + FRAME_REASONS.reduce((sum, reason) => sum + stats.frames.missing[reason], 0) === stats.frames.total, 'frame stats do not add up');
  need(stats.beautyColors.ok + BEAUTY_COLOR_REASONS.reduce((sum, reason) => sum + stats.beautyColors.missing[reason], 0) === stats.beautyColors.total, 'beauty color stats do not add up');
  // 图片由 ok 帧与 ok 美容颜色共用（同一份 files/、按像素去重）。
  const okImages = stats.frames.ok + stats.beautyColors.ok;
  need(stats.images.count <= okImages && (okImages === 0) === (stats.images.count === 0), 'image count inconsistent with ok frames and beauty colors');
  return m;
}

export function assertPointer(p) {
  shape(Pointer, p, '$pointer');
  need(p.manifest.path === `versions/${p.dataVersion}/manifest.json`, 'manifest path/version mismatch');
  return p;
}

// ---- 行与分片 -----------------------------------------------------------------------------------------------
export function assertRow(name, row) {
  need(own(collections, name), `unknown collection: ${name}`);
  shape(collections[name], row, `$${name}`);
  return row;
}

export function assertChunk(name, doc, descriptor) {
  need(own(collections, name), `unknown collection: ${name}`);
  need(isObject(doc) && doc.formatVersion === formatVersion && doc.collection === name && Array.isArray(doc.rows)
    && Object.keys(doc).length === 3 && doc.rows.length >= 1 && doc.rows.length <= pageSize, `invalid shard envelope: ${name}`);
  doc.rows.forEach(row => assertRow(name, row));
  need(ascending(name, doc.rows), `${name}: rows must be strictly ascending by key`);
  if (descriptor) {
    need(doc.rows.length === descriptor.count, `${name}: row count differs from manifest`);
    need(same(keyOf[name](doc.rows[0]), descriptor.first) && same(keyOf[name](doc.rows.at(-1)), descriptor.last), `${name}: first/last key differs from manifest`);
  }
  return doc;
}

// 分母由行复算：清单 stats 必须与它逐项一致。
export function computeStats(rows) {
  const missing = Object.fromEntries(FRAME_REASONS.map(reason => [reason, 0]));
  let ok = 0;
  for (const { frame } of rows.frames) { if (frame.state === 'ok') ok++; else missing[frame.reason]++; }
  const items = { total: rows.itemIcons.length, frame: 0, noResource: 0, notConfigured: 0 };
  for (const { icon } of rows.itemIcons) { if (icon.state === 'frame') items.frame++; else items[icon.reason]++; }
  const beautyColors = { total: rows.beautyColorIcons.length, ok: 0, missing: Object.fromEntries(BEAUTY_COLOR_REASONS.map(reason => [reason, 0])) };
  for (const { frame } of rows.beautyColorIcons) { if (frame.state === 'ok') beautyColors.ok++; else beautyColors.missing[frame.reason]++; }
  return { items, frames: { total: rows.frames.length, ok, missing }, images: { count: rows.images.length, bytes: rows.images.reduce((sum, image) => sum + image.bytes, 0) }, beautyColors };
}

// 整包一致性：生产者出口与测试对完整行集合调用；子集包同样须闭合。
export function assertPackage(rows, manifest) {
  for (const name of collectionNames) {
    need(Array.isArray(rows[name]), `missing collection: ${name}`);
    rows[name].forEach(row => assertRow(name, row));
    need(ascending(name, rows[name]), `${name}: rows must be strictly ascending by key`);
  }
  // 帧 → 图片：ok 帧必须指向包内图片；每张图片至少被一个 ok 帧使用（不留孤儿文件）。
  // 尺寸是图集的属性：同一图集的 ok 帧、同一图片都只有一种尺寸；54×54（美容图集）的格号在 1..81。
  const images = new Set(rows.images.map(image => image.pixelSha256));
  const used = new Map(), atlasSize = new Map();
  for (const { resourceId, index, frame } of rows.frames) {
    if (frame.state !== 'ok') continue;
    const key = frameKey(resourceId, index), pixelSha256 = frame.file.slice(0, 64);
    need(images.has(pixelSha256), `frames/${key}: image ${frame.file} absent from images`);
    need((used.get(pixelSha256) ?? frame.width) === frame.width, `frames/${key}: image ${frame.file} used at two sizes`);
    need((atlasSize.get(resourceId) ?? frame.width) === frame.width, `frames/${key}: atlas ${resourceId} has frames of two sizes`);
    if (frame.width === BEAUTY_GRID.size) need(index >= 1 && index <= BEAUTY_GRID.cells, `frames/${key}: ${BEAUTY_GRID.size}x${BEAUTY_GRID.size} cell outside 1..${BEAUTY_GRID.cells}`);
    used.set(pixelSha256, frame.width);
    atlasSize.set(resourceId, frame.width);
  }
  // 美容颜色 → 图片：与帧共用 images（同一像素只存一份）；只有 54×54，与美容帧同尺寸，所以与 32×32 帧共用图片时同样报两种尺寸。
  for (const { styleId, slot, frame } of rows.beautyColorIcons) {
    if (frame.state !== 'ok') continue;
    const key = beautyColorKey(styleId, slot), pixelSha256 = frame.file.slice(0, 64);
    need(images.has(pixelSha256), `beautyColorIcons/${key}: image ${frame.file} absent from images`);
    need((used.get(pixelSha256) ?? frame.width) === frame.width, `beautyColorIcons/${key}: image ${frame.file} used at two sizes`);
    used.set(pixelSha256, frame.width);
  }
  // 美容颜色的款式级判定：前四个原因一出现就覆盖该款每种颜色（原因相同）；selfCheckFailed 整款不出图（该款没有 ok 行）。
  // 行已按 (styleId, slot) 升序，同款相邻。
  for (let i = 0; i < rows.beautyColorIcons.length;) {
    const styleId = rows.beautyColorIcons[i].styleId;
    let j = i;
    while (j < rows.beautyColorIcons.length && rows.beautyColorIcons[j].styleId === styleId) j++;
    const style = rows.beautyColorIcons.slice(i, j).map(row => row.frame);
    const styleReason = style.find(f => f.state === 'missing' && BEAUTY_STYLE_REASONS.includes(f.reason))?.reason;
    if (styleReason) need(style.every(f => f.state === 'missing' && f.reason === styleReason), `beautyColorIcons/${styleId}: style-level reason ${styleReason} must cover every color`);
    if (style.some(f => f.state === 'missing' && f.reason === 'selfCheckFailed')) need(!style.some(f => f.state === 'ok'), `beautyColorIcons/${styleId}: selfCheckFailed style has an ok color`);
    i = j;
  }
  for (const pixelSha256 of images) need(used.has(pixelSha256), `images/${pixelSha256}: not used by any ok frame or beauty color`);
  // 道具 → 帧：frame 引用必须有帧行（缺的帧不能靠“没有行”表达）。
  const frames = new Set(rows.frames.map(row => frameKey(row.resourceId, row.index)));
  for (const { id, icon } of rows.itemIcons) {
    if (icon.state === 'frame') need(frames.has(frameKey(icon.resourceId, icon.index)), `itemIcons/${id}: frame ${frameKey(icon.resourceId, icon.index)} absent from frames`);
  }
  if (manifest) {
    need(same(manifest.stats, computeStats(rows)), 'manifest stats differ from rows');
    for (const name of collectionNames) need(manifest.collections[name].count === rows[name].length, `manifest count differs: ${name}`);
  }
  return rows;
}

// 美容颜色 → reading-rules-v1：键必须是同一输入（清单 databaseSha256 相同）的 beautyStyles 里存在的 (id, colors[].slot)。
// 图标包不含款式，所以这条在 assertPackage 之外，由生产者出口与测试传入 beautyStyles 行调用（读取方无需全量款式）。
// complete（scope=full-public 时为 true）：每款每种颜色恰好一行，没有颜色的款不出行；测试子集只要求不出现不存在的键。
export function assertBeautyColorRefs(rows, beautyStyles, { complete = false } = {}) {
  const expected = new Set();
  for (const style of beautyStyles) for (const { slot } of style.colors) expected.add(beautyColorKey(style.id, slot));
  const seen = new Set();
  for (const { styleId, slot } of rows) {
    const key = beautyColorKey(styleId, slot);
    need(!seen.has(key), `beautyColorIcons/${key}: duplicate key`);
    need(expected.has(key), `beautyColorIcons/${key}: no such beauty style color in reading-rules-v1`);
    seen.add(key);
  }
  if (complete) for (const key of expected) need(seen.has(key), `beautyColorIcons/${key}: beauty style color has no row`);
  return rows;
}
