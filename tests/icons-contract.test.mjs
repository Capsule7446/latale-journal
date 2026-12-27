import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import schema from '../contracts/icons-v1/schema.json' with { type: 'json' };
import { FRAME_REASONS, ITEM_REASONS, FRAME_SIZES, BEAUTY_GRID } from '../contracts/icons-v1/model.mjs';
import { assertManifest, assertPointer, assertChunk, assertRow, assertPackage, computeStats, frameKey, imageName, versionInput, collectionNames, formatVersion, pageSize } from '../contracts/icons-v1/validate.mjs';
import { inspectWebp, assertImageFile } from '../contracts/icons-v1/webp.mjs';
import { validPackage, validSamples, invalidSamples, invalidPackages, manifestFor, webpSamples } from '../contracts/icons-v1/samples.mjs';

const hash = v => createHash('sha256').update(v).digest('hex');
const clone = v => structuredClone(v);
const rejects = (run, pattern) => assert.throws(run, pattern ?? /icons-v1/);

// 独立于 validate.mjs 的 JSON Schema 解释器：证明 schema.json 与描述符等价。
function accepts(rule, value) {
  if (rule.$ref) return accepts(schema.$defs[rule.$ref.slice('#/$defs/'.length)], value);
  if (rule.anyOf) return rule.anyOf.some(sub => accepts(sub, value));
  if (rule.enum) return rule.enum.includes(value);
  switch (rule.type) {
    case 'null': return value === null;
    case 'integer': return Number.isSafeInteger(value) && value >= rule.minimum && value <= rule.maximum;
    case 'string': return typeof value === 'string' && (rule.minLength === undefined || [...value].length >= rule.minLength) && (!rule.pattern || new RegExp(rule.pattern, 'u').test(value));
    case 'array': return Array.isArray(value) && value.length >= (rule.minItems ?? 0) && value.length <= (rule.maxItems ?? Infinity) && value.every(v => accepts(rule.items, v));
    case 'object': return value !== null && typeof value === 'object' && !Array.isArray(value)
      && rule.required.every(k => Object.hasOwn(value, k)) && Object.keys(value).every(k => Object.hasOwn(rule.properties, k) && accepts(rule.properties[k], value[k]));
    default: throw new Error(`unsupported schema node ${JSON.stringify(rule)}`);
  }
}
const rowSchema = name => ({ $ref: `#/$defs/${name[0].toUpperCase() + name.slice(1)}Row` });

test('合法样本覆盖 ok 与每一种缺图原因', () => {
  assertPackage(validPackage);
  const frameReasons = new Set(validPackage.frames.filter(r => r.frame.state === 'missing').map(r => r.frame.reason));
  assert.deepEqual([...frameReasons].sort(), [...FRAME_REASONS].sort());
  const itemReasons = new Set(validPackage.itemIcons.filter(r => r.icon.state === 'missing').map(r => r.icon.reason));
  assert.deepEqual([...itemReasons].sort(), [...ITEM_REASONS].sort());
  assert.ok(validPackage.frames.some(r => r.frame.state === 'ok'));
  assert.ok(validPackage.itemIcons.some(r => r.icon.state === 'frame'));
  // 两个帧键共用同一文件（像素去重）。
  const files = validPackage.frames.filter(r => r.frame.state === 'ok').map(r => r.frame.file);
  assert.ok(new Set(files).size < files.length);
  // 32×32 与 54×54（美容图集）两种尺寸都有 ok 帧。
  const sizes = new Set(validPackage.frames.filter(r => r.frame.state === 'ok').map(r => `${r.frame.width}x${r.frame.height}`));
  assert.deepEqual([...sizes].sort(), FRAME_SIZES.map(size => `${size}x${size}`).sort());
});

test('格子规则：美容图集 54×54、每行 9 格、格号 1..81', () => {
  assert.deepEqual(FRAME_SIZES, [32, 54]);
  assert.deepEqual(BEAUTY_GRID, { size: 54, columns: 9, cells: 81 });
  assert.equal(BEAUTY_GRID.columns * BEAUTY_GRID.size, 486); // 512×512 图集只用左上 486×486
  const beauty = validPackage.frames.find(r => r.frame.state === 'ok' && r.frame.width === 54);
  assert.deepEqual([beauty.resourceId, beauty.index, beauty.frame.height], [10002105, 59, 54]);
  // 第 1、81 格是边界，合法（越界、混尺寸见 invalidPackages）。
  for (const index of [1, 81]) {
    const rows = clone(validPackage);
    rows.frames.find(r => r.resourceId === 10002105).index = index;
    rows.frames.sort((a, b) => a.resourceId - b.resourceId || a.index - b.index);
    assertPackage(rows);
  }
});

test('每个集合的合法行都通过校验器与 schema.json', () => {
  for (const name of collectionNames) {
    for (const row of validSamples[name]) {
      assertRow(name, row);
      assert.ok(accepts(rowSchema(name), row), `${name} schema`);
    }
  }
});

test('错误样本被校验器拒绝，且 schema.json 的结论一致', () => {
  for (const { collection, why, row } of invalidSamples) {
    rejects(() => assertRow(collection, row), undefined);
    assert.ok(!accepts(rowSchema(collection), row), `schema 应拒绝：${why}`);
  }
});

test('整包错误被 assertPackage 拒绝', () => {
  for (const { why, mutate, error } of invalidPackages) {
    const rows = clone(validPackage);
    mutate(rows);
    assert.throws(() => assertPackage(rows), /icons-v1/, why);
    if (error) assert.throws(() => assertPackage(rows), error, why);
  }
});

test('清单：合法、dataVersion 与分母复算', () => {
  const manifest = manifestFor(validPackage);
  assertManifest(manifest);
  assertPackage(validPackage, manifest);
  assert.ok(accepts({ $ref: '#/$defs/Manifest' }, manifest));
  assert.equal(manifest.dataVersion, hash(versionInput(manifest)));
  assert.deepEqual(manifest.stats, computeStats(validPackage));
  assert.equal(manifest.stats.frames.ok + Object.values(manifest.stats.frames.missing).reduce((a, b) => a + b, 0), manifest.stats.frames.total);
  assert.equal(manifest.stats.items.frame + manifest.stats.items.noResource + manifest.stats.items.notConfigured, manifest.stats.items.total);
  // 改任何一处都改变 dataVersion。
  const other = manifestFor(validPackage, { databaseSha256: hash('x') });
  assert.notEqual(other.dataVersion, manifest.dataVersion);
});

test('清单：游戏版本只限四段数字格式，不写死具体值（journal#187）', () => {
  const versions = ['11.2.1.1', '11.2.2.1'].map(gameVersion => {
    const m = manifestFor(validPackage, { gameVersion });
    assertManifest(m);
    assertPackage(validPackage, m);
    assert.ok(accepts({ $ref: '#/$defs/Manifest' }, m), gameVersion);
    return m.dataVersion;
  });
  assert.notEqual(versions[0], versions[1]);
  for (const gameVersion of ['', '11.2.2', '11.2.2.1.1', '11.2.2.a', 'v11.2.2.1', '11.2.2.1 ', '011.2.2.1', null, 11221]) {
    const m = manifestFor(validPackage, { gameVersion });
    rejects(() => assertManifest(m));
    assert.ok(!accepts({ $ref: '#/$defs/Manifest' }, m), JSON.stringify(gameVersion));
  }
});

test('清单：结构与分母篡改被拒绝', () => {
  const manifest = manifestFor(validPackage);
  const tamper = (why, mutate, extra) => {
    const m = clone(manifest);
    mutate(m);
    assert.throws(() => (extra ? assertPackage(validPackage, m) : assertManifest(m)), /icons-v1/, why);
  };
  tamper('格式', m => { m.formatVersion = 'icons-v2'; });
  for (const gameVersion of ['', '11.2.2', '11.2.2.1.1', '11.2.2.a', 'v11.2.2.1', '11.2.2.1 ', '011.2.2.1', 11221])
    tamper(`游戏版本 ${JSON.stringify(gameVersion)}`, m => { m.gameVersion = gameVersion; });
  tamper('versioned-export 缺提交', m => { m.kind = 'versioned-export'; });
  tamper('分片路径', m => { m.collections.frames.parts[0].path = 'frames/1.json'; });
  tamper('总数与分片不符', m => { m.collections.frames.count += 1; });
  tamper('首键在末键之后', m => { m.collections.frames.parts[0].first = { resourceId: 99999999, index: 0 }; });
  tamper('分母相加不符', m => { m.stats.frames.ok += 1; });
  tamper('分母与集合计数不符', m => { m.stats.items.total += 1; m.stats.items.frame += 1; });
  tamper('未知字段', m => { m.extra = 1; });
  tamper('分母与行不符', m => { m.stats.frames.missing.blank -= 1; m.stats.frames.missing.badIndex += 1; }, true);
  tamper('图片总字节不符', m => { m.stats.images.bytes += 1; }, true);
  const noDelta = clone(manifest);
  noDelta.stats.images.count = 0;
  rejects(() => assertManifest(noDelta));
});

test('清单：分片必须满页且不重叠', () => {
  const manifest = manifestFor(validPackage);
  const first = manifest.collections.itemIcons.parts[0];
  const split = clone(manifest);
  split.collections.itemIcons.parts = [{ ...first, count: 2, last: 13000035 }, { ...first, path: 'itemIcons/1.json', count: 3, first: 13000035 }];
  rejects(() => assertManifest(split), /invalid shard size/); // 非末片未满 pageSize
  const overlap = clone(manifest);
  overlap.collections.itemIcons.parts = [{ ...first, count: pageSize, last: 13000035 }, { ...first, path: 'itemIcons/1.json', count: 1, first: 13000035, last: 13000035 }];
  overlap.collections.itemIcons.count = pageSize + 1;
  overlap.stats.items.total = pageSize + 1;
  rejects(() => assertManifest(overlap), /overlaps/); // 片间重叠
});

test('指针与分片', () => {
  const manifest = manifestFor(validPackage);
  const pointer = { formatVersion, dataVersion: manifest.dataVersion, manifest: { path: `versions/${manifest.dataVersion}/manifest.json`, bytes: 100, sha256: hash('m') } };
  assertPointer(pointer);
  rejects(() => assertPointer({ ...pointer, manifest: { ...pointer.manifest, path: 'versions/x/manifest.json' } }));
  const part = manifest.collections.frames.parts[0];
  const doc = { formatVersion, collection: 'frames', rows: validPackage.frames };
  assertChunk('frames', doc, part);
  rejects(() => assertChunk('frames', { ...doc, rows: [...doc.rows].reverse() }));
  rejects(() => assertChunk('frames', { ...doc, rows: [] }));
  rejects(() => assertChunk('frames', { ...doc, collection: 'images' }));
  rejects(() => assertChunk('frames', { ...doc, extra: 1 }));
  rejects(() => assertChunk('frames', { ...doc, rows: doc.rows.slice(1) }, part)); // 行数与清单不符
  rejects(() => assertChunk('frames', doc, { ...part, last: { resourceId: 1, index: 1 } }));
  assertChunk('itemIcons', { formatVersion, collection: 'itemIcons', rows: validPackage.itemIcons }, manifest.collections.itemIcons.parts[0]);
  assertChunk('images', { formatVersion, collection: 'images', rows: validPackage.images }, manifest.collections.images.parts[0]);
});

test('帧键与文件名派生', () => {
  assert.equal(frameKey(22002102, 15), '22002102:15');
  assert.equal(imageName('a'.repeat(64)), `${'a'.repeat(64)}.webp`);
  // 与 reading-rules-v1 的 icon 引用同形：{resourceId, index}
  const ref = validPackage.itemIcons[1].icon;
  assert.deepEqual(Object.keys(ref).sort(), ['index', 'resourceId', 'state']);
});

test('WebP 头部：无损 32×32、54×54 通过，有损、动画、错尺寸被拒绝', () => {
  for (const { why, size, bytes } of webpSamples.valid) {
    assert.deepEqual(inspectWebp(bytes), { format: 'lossless', width: size, height: size }, why);
    assertImageFile(bytes, { bytes: bytes.length });
    assertImageFile(bytes, { bytes: bytes.length }, { width: size, height: size });
    // 帧行写的尺寸与图片不同：拒绝（54×54 的帧不能拿到 32×32 的图，反之亦然）。
    const other = size === 32 ? 54 : 32;
    rejects(() => assertImageFile(bytes, { bytes: bytes.length }, { width: other, height: other }), /frame row says/);
  }
  const square = webpSamples.nonSquare.bytes;
  assert.deepEqual(inspectWebp(square), { format: 'lossless', width: 54, height: 32 });
  rejects(() => assertImageFile(square, { bytes: square.length }), /32x32 or 54x54/);
  for (const { why, bytes } of webpSamples.invalid) assert.throws(() => inspectWebp(bytes), /icons-v1 webp/, why);
  const { bytes } = webpSamples.wrongSize;
  assert.deepEqual(inspectWebp(bytes), { format: 'lossless', width: 16, height: 16 });
  rejects(() => assertImageFile(bytes, { bytes: bytes.length }), /32x32/);
  rejects(() => assertImageFile(webpSamples.valid[0].bytes, { bytes: 1 }), /byte length/);
  rejects(() => inspectWebp('RIFF'), /icons-v1 webp/);
});

test('样本不含名称文字：图标包只有编号、哈希与状态', () => {
  assert.ok(Object.keys(validPackage).every(name => collectionNames.includes(name)));
  assert.ok(!/[一-鿿]/.test(JSON.stringify(validPackage)), '合法样本不应含中文文字字段');
});
