import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { assertManifest, collectionNames, formatVersion, manifestShape } from '../contracts/reading-rules-v1/validate.mjs';
import { versionInput } from '../contracts/reading-rules-v1/read.mjs';

// J#95：资料包清单的装扮六类「列出款数」。口径见 README 的 J#95 一节。
const zero = '0'.repeat(64);
const kinds = ['damage', 'footEffect', 'card', 'mount', 'motion', 'weaponSkin'];
const manifest = (listedCounts, counts = {}) => {
  const m = { formatVersion, dataVersion: zero, gameVersion: '11.2.1.1', kind: 'workspace-candidate', databaseSha256: zero,
    archiveSha256: zero, contractSha256: zero, contractCommit: null, producerSha256: zero, producerCommit: null, listedCounts,
    collections: collectionNames.map(name => ({ name, count: counts[name] ?? 0, parts: [] })) };
  return m;
};
// 带分片的清单：集合 count 必须与分片覆盖一致，除末页外每页满 1024 行。
const withRows = (listedCounts, rows) => {
  const m = manifest(listedCounts);
  for (const c of m.collections) if (rows[c.name]) {
    c.count = rows[c.name];
    for (let first = 0, j = 0; first < c.count; first += 1024, j++) {
      const count = Math.min(1024, c.count - first);
      c.parts.push({ path: `${c.name}/${j}.json`, bytes: 1, sha256: zero, count, first, last: first + count - 1 });
    }
  }
  return m;
};
const none = { damage: 0, footEffect: 0, card: 0, mount: 0, motion: 0, weaponSkin: 0 };

test('J#95 清单必须带装扮六类列出款数，且只有这六项', () => {
  assert.deepEqual(Object.keys(manifestShape.properties.listedCounts.properties), kinds);
  assert.doesNotThrow(() => assertManifest(manifest(none)));
  const { listedCounts, ...without } = manifest(none);
  assert.throws(() => assertManifest(without), /invalid manifest fields/, '缺 listedCounts 被拒绝');
  const { weaponSkin, ...five } = none;
  assert.throws(() => assertManifest(manifest(five)), /invalid manifest fields/, '缺一类被拒绝');
  assert.throws(() => assertManifest(manifest({ ...none, extra: 1 })), /invalid manifest fields/, '多余字段被拒绝');
});

test('J#95 列出款数是非负整数：不接受 null、负数、小数、字符串', () => {
  for (const bad of [null, -1, 1.5, '127', undefined]) assert.throws(() => assertManifest(manifest({ ...none, damage: bad })), /invalid manifest fields/, String(bad));
});

test('J#95 伤害数字与脚底特效分开计数，合计不超过 decorations 的行数', () => {
  const rows = { decorations: 150, nameCardAppearances: 1200, mountAppearances: 140, motionDecorations: 270, weaponAppearances: 1700 };
  const real = { damage: 127, footEffect: 20, card: 1089, mount: 137, motion: 263, weaponSkin: 1655 };
  assert.doesNotThrow(() => assertManifest(withRows(real, rows)), '11.2.1.1 的现数');
  assert.doesNotThrow(() => assertManifest(withRows({ ...real, damage: 130 }, rows)), '合计恰好等于行数');
  assert.throws(() => assertManifest(withRows({ ...real, damage: 131 }, rows)), /listed count exceeds rows: decorations/);
  assert.throws(() => assertManifest(withRows({ ...real, card: 1201 }, rows)), /listed count exceeds rows: nameCardAppearances/);
  assert.throws(() => assertManifest(withRows({ ...real, weaponSkin: 1701 }, rows)), /listed count exceeds rows: weaponAppearances/);
});

test('J#95 列出款数计入 dataVersion：改任何一项，版本都变', () => {
  const base = versionInput(manifest(none));
  const h = m => createHash('sha256').update(versionInput(m)).digest('hex');
  const seen = new Set([h(manifest(none))]);
  for (const k of kinds) seen.add(h(manifest({ ...none, [k]: 1 })));
  assert.equal(seen.size, kinds.length + 1, '六项各自参与版本');
  assert.ok(base.endsWith(',[0,0,0,0,0,0]]'), '固定顺序追加在末尾');
  assert.equal(JSON.parse(versionInput(manifest({ damage: 1, footEffect: 2, card: 3, mount: 4, motion: 5, weaponSkin: 6 }))).at(-1).join(), '1,2,3,4,5,6');
});
