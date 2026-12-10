import test from 'node:test';
import assert from 'node:assert/strict';
import { assertChunk, collections, formatVersion } from '../contracts/reading-rules-v1/validate.mjs';
import { validSamples, validVariants } from '../contracts/reading-rules-v1/samples.mjs';

// J#50：装扮七类字段。验收样例逐值对上 wiki-data#61 的核验结果（11.2.1.1）。
const chunk = (collection, rows) => ({ formatVersion, collection, rows });
const variant = (collection, id) => validVariants.find(v => v.collection === collection && v.row.id === id).row;
const fashionKeys = ['fashionScore', 'renewal', 'listOrder', 'isDefault'];
const sevenKinds = ['beautyStyles', 'decorations', 'nameCardAppearances', 'mountAppearances', 'motionDecorations', 'weaponAppearances'];

test('J#50 装扮六个集合（伤害数字与脚底特效共用 decorations）都有四个公共字段，且缺一不可', () => {
  for (const name of sevenKinds) {
    const keys = Object.keys(collections[name].properties);
    for (const key of fashionKeys) assert(keys.includes(key), `${name}.${key}`);
    const row = validVariants.find(v => v.collection === name).row;
    for (const key of fashionKeys) {
      const { [key]: omitted, ...rest } = row;
      assert.throws(() => assertChunk(name, chunk(name, [rest])), /invalid field/, `${name}.${key}: 省略字段必须拒绝`);
    }
  }
});

test('J#50 美容与名片的焕新值按券计：本行只能是 null；其余四类可为整数或 null', () => {
  for (const name of ['beautyStyles', 'nameCardAppearances']) {
    const row = validVariants.find(v => v.collection === name).row;
    assert.equal(row.renewal, null);
    assert.throws(() => assertChunk(name, chunk(name, [{ ...row, renewal: 0 }])), /invalid field/, name);
  }
  for (const name of ['decorations', 'mountAppearances', 'motionDecorations', 'weaponAppearances']) {
    const row = validVariants.find(v => v.collection === name).row;
    for (const renewal of [null, 0, 100]) assert.doesNotThrow(() => assertChunk(name, chunk(name, [{ ...row, renewal }])), `${name}: ${renewal}`);
    assert.throws(() => assertChunk(name, chunk(name, [{ ...row, renewal: '100' }])), /invalid field/, name);
  }
});

test('J#50 验收样例：薄樱 11504、名片背景 1、黑月公主 100090、蝙蝠 50001、102040', () => {
  const hair = variant('beautyStyles', 11504);
  assert.deepEqual(hair.styleDraw, { state: 'weighted', basis: 'inferred', weightRaw: 1, groupWeightSum: 2084, groupCount: 404 });
  assert.equal(hair.fashionScore, 70);
  const card = variant('nameCardAppearances', 1);
  assert.deepEqual(card.draw, { state: 'weighted', basis: 'inferred', weightRaw: 2, groupWeightSum: 726, groupCount: 92 });
  assert.equal(card.fashionScore, 50);
  const damage = variant('decorations', 100090);
  assert.equal(damage.description, null);
  assert.deepEqual([damage.fashionScore, damage.renewal], [19, 200]);
  const mount = variant('mountAppearances', 50001);
  assert.deepEqual([mount.tab, mount.quality, mount.fashionScore, mount.renewal], [1, 0, 5, 100]);
  const skin = variant('weaponAppearances', 102040);
  assert.deepEqual([skin.fashionScore, skin.renewal, skin.groupId], [51, 500, 102]);
});

test('J#50 名片抽取占比与美容同三态；不在池里写 noWeight，不写 0%', () => {
  const row = variant('nameCardAppearances', 1);
  for (const draw of [{ state: 'noWeight' }, { state: 'unknown' }]) assert.doesNotThrow(() => assertChunk('nameCardAppearances', chunk('nameCardAppearances', [{ ...row, draw }])));
  assert.throws(() => assertChunk('nameCardAppearances', chunk('nameCardAppearances', [{ ...row, draw: { state: 'weighted', basis: 'inferred', weightRaw: 0, groupWeightSum: 726, groupCount: 92 } }])), /invalid field/);
});

test('J#50 新增集合：按券焕新值、武器类型 41 组的下拉顺序、副本翻牌获取', () => {
  assert.deepEqual(Object.keys(collections.fashionRenewalItems.properties), ['id', 'sourceRowId', 'item', 'renewal', 'useWayLabel']);
  assert.deepEqual(Object.keys(collections.weaponSkinGroups.properties), ['id', 'name', 'listOrder']);
  assert.deepEqual(Object.keys(collections.dungeonPassRewards.properties), ['id', 'sources']);
  // 武器皮肤的类型编号指向 weaponSkinGroups：样本的组号一致。
  assert.equal(variant('weaponAppearances', 102040).groupId, 102);
  assert.equal(validSamples.weaponSkinGroups.id, 104);
});

test('J#50 副本获取：翻牌四项同有同无，分不出方式时全是 null；方式枚举只有 flipCard', () => {
  const [flip, , unknownMethod] = validSamples.dungeonPassRewards.sources;
  assert.equal(flip.method, 'flipCard');
  assert.deepEqual([unknownMethod.method, unknownMethod.passRewardId, unknownMethod.cardTypeRaw, unknownMethod.probabilityRaw], [null, null, null, null]);
  const branches = collections.dungeonPassRewards.properties.sources.items.anyOf;
  assert.deepEqual(branches[0].properties.method.enum, ['flipCard']);
  const row = id => ({ ...validSamples.dungeonPassRewards, id, sources: [] });
  assert.doesNotThrow(() => assertChunk('dungeonPassRewards', chunk('dungeonPassRewards', [row(1)])), '没有任何副本来源写空数组');
  const mixed = { slot: 1, dungeonId: 1, method: 'flipCard', passRewardId: null, cardTypeRaw: null, probabilityRaw: null };
  assert.throws(() => assertChunk('dungeonPassRewards', chunk('dungeonPassRewards', [{ ...row(1), sources: [mixed] }])), /invalid field/);
});

test('J#50 NPC 摆放位置：地图名可为 null，没有摆放写空数组', () => {
  const placed = variant('npcs', 1111052);
  assert.equal(placed.locations.length, 2);
  assert(placed.locations.every(l => l.mapName === null));
  assert.deepEqual(variant('npcs', 1111054).locations, []);
  assert.equal(variant('npcs', 1111051).locations[0].location.x, 4500);
});
