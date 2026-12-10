import test from 'node:test';
import assert from 'node:assert/strict';
import { assertChunk, collections, formatVersion } from '../contracts/reading-rules-v1/validate.mjs';
import { validSamples, validVariants } from '../contracts/reading-rules-v1/samples.mjs';

// J#52：使用效果的冷却组与同组成员。样例取自 11.2.1.1：170195401 普通恢复药水，冷却 10 秒，组 10001（共 125 件）。
const chunk = (collection, rows) => ({ formatVersion, collection, rows });
const potion = validVariants.find(v => v.collection === 'itemUseEffects' && v.row.id === 170195401).row;
const noGroup = validVariants.find(v => v.collection === 'itemUseEffects' && v.row.id === 170195410).row;
const lockOnly = validVariants.find(v => v.collection === 'itemUseEffects' && v.row.id === 170195411).row;

test('J#52 itemUseEffects 带冷却组与使用后锁住的组，组编号是正整数或 null', () => {
  const props = collections.itemUseEffects.properties;
  assert.deepEqual(Object.keys(props).slice(0, 4), ['id', 'cooldownTenthsOfSecond', 'cooldownGroupId', 'cooldownApplyGroupId']);
  assert.deepEqual([potion.cooldownTenthsOfSecond, potion.cooldownGroupId, potion.cooldownApplyGroupId], [100, 10001, 10001]);
  assert.equal(potion.cooldownTenthsOfSecond / 10, 10, '原值 ÷10＝秒');
});

test('J#52 没有组写 null：612 件有冷却无组、8 件只锁别的组都合法，0 与字符串被拒绝', () => {
  assert.equal(noGroup.cooldownTenthsOfSecond, 600);
  assert.deepEqual([noGroup.cooldownGroupId, noGroup.cooldownApplyGroupId], [null, null]);
  assert.deepEqual([lockOnly.cooldownGroupId, lockOnly.cooldownApplyGroupId], [null, 13003]);
  const bad = patch => assert.throws(() => assertChunk('itemUseEffects', chunk('itemUseEffects', [{ ...potion, ...patch }])), /invalid field/);
  bad({ cooldownGroupId: 0 }); bad({ cooldownApplyGroupId: 0 }); bad({ cooldownGroupId: '10001' }); bad({ cooldownApplyGroupId: -1 });
  for (const key of ['cooldownGroupId', 'cooldownApplyGroupId']) {
    const { [key]: omitted, ...rest } = potion;
    assert.throws(() => assertChunk('itemUseEffects', chunk('itemUseEffects', [rest])), /invalid field/, `${key} 不能省略`);
  }
});

test('J#52 cooldownGroups：组 → 成员道具引用加成员自己的冷却时间（0.1 秒），没有写 null', () => {
  const group = validSamples.cooldownGroups;
  assert.equal(group.id, potion.cooldownApplyGroupId, '使用后锁住的组＝同组道具所在的组');
  assert.deepEqual(Object.keys(collections.cooldownGroups.properties.members.items.properties), ['item', 'cooldownTenthsOfSecond']);
  assert.ok(group.members.some(m => m.item.id === potion.id && m.cooldownTenthsOfSecond === potion.cooldownTenthsOfSecond), '本件也是组成员');
  assert.ok(group.members.some(m => m.cooldownTenthsOfSecond === null), '成员没有冷却时间写 null，不写 0');
  assert.deepEqual(group.members.map(m => m.item.id), [...group.members.map(m => m.item.id)].sort((a, b) => a - b), '按道具编号升序');
  const bad = members => assert.throws(() => assertChunk('cooldownGroups', chunk('cooldownGroups', [{ id: 10001, members }])), /invalid field/);
  bad([{ item: { id: 1, state: 'resolved' } }]); bad([{ item: 170195401, cooldownTenthsOfSecond: 100 }]);
  bad([{ item: { id: 1, state: 'resolved' }, cooldownTenthsOfSecond: '' }]);
});
