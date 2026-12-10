import test from 'node:test';
import assert from 'node:assert/strict';
import { assertChunk, collections, formatVersion } from '../contracts/reading-rules-v1/validate.mjs';
import { validVariants } from '../contracts/reading-rules-v1/samples.mjs';

// J#51：羁绊支援效果与 999999 组。样例取自 11.2.1.1（wiki-data#62 核验前，kind 与参数单位的证据都是 unverified）。
const chunk = (collection, rows) => ({ formatVersion, collection, rows });
const variant = (collection, id) => validVariants.find(v => v.collection === collection && v.row.id === id).row;
const effectKeys = ['slot', 'effectId', 'kind', 'name', 'parameterRaw', 'durationTenthsOfSecond', 'evidence'];

test('J#51 支援效果：每条带槽、效果 ID、kind、名称、参数原值、持续（0.1 秒）、证据', () => {
  assert.deepEqual(Object.keys(collections.diplomacyRewards.properties.effects.items.properties), effectKeys);
  assert.deepEqual(collections.diplomacyRewards.properties.effects.items.properties.kind.enum, ['buff', 'rewardHint']);
});

test('J#51 玛丽 500205 → 20200450：增益，参数原值 5 不换算，持续 36000＝60 分钟', () => {
  const mary = variant('diplomacyRewards', 500205);
  assert.deepEqual(mary.groups, [{ slot: 1, groupId: 999999 }]);
  const [effect] = mary.effects;
  assert.deepEqual([effect.effectId, effect.kind, effect.parameterRaw, effect.durationTenthsOfSecond], [20200450, 'buff', 5, 36000]);
  assert.equal(effect.evidence, 'unverified', '单位核验前不能写 verified');
  assert.equal(effect.durationTenthsOfSecond / 600, 60, '0.1 秒 → 分钟');
});

test('J#51 拉达特 600205：两组奖励加提示效果 20201415（不是增益）', () => {
  const row = variant('diplomacyRewards', 600205);
  assert.equal(row.groups.length, 2);
  assert.deepEqual(row.effects.map(e => [e.effectId, e.kind]), [[20201415, 'rewardHint']]);
});

test('J#51 缺 kind、kind 自造、参数写成百分比、多余的百分比字段、缺证据都被拒绝', () => {
  const base = variant('diplomacyRewards', 500205), [effect] = base.effects;
  const bad = e => assert.throws(() => assertChunk('diplomacyRewards', chunk('diplomacyRewards', [{ ...base, effects: [e] }])), /invalid field/);
  const { kind, ...noKind } = effect, { evidence, ...noEvidence } = effect;
  bad(noKind); bad({ ...effect, kind: 'hint' }); bad({ ...effect, parameterRaw: '5%' }); bad({ ...effect, parameterRaw: 5.5 });
  bad({ ...effect, parameterPercent: 5 }); bad(noEvidence); bad({ ...effect, evidence: 'ok' });
  const { effects, ...noEffects } = base;
  assert.throws(() => assertChunk('diplomacyRewards', chunk('diplomacyRewards', [noEffects])), /invalid field/);
  assert.doesNotThrow(() => assertChunk('diplomacyRewards', chunk('diplomacyRewards', [{ ...base, effects: [] }])), '没有效果写空数组');
});

test('J#51 组 999999：meaning 只有三种；noItem 与 unknown 不带道具行，不暴露原表占位行', () => {
  assert.deepEqual(collections.diplomacyRewardGroups.properties.meaning.enum, ['items', 'noItem', 'unknown']);
  const none = variant('diplomacyRewardGroups', 999999);
  assert.equal(none.meaning, 'noItem');
  for (const row of [none, variant('diplomacyRewardGroups', 999998)]) {
    assert.deepEqual([row.entries, row.itemShares, row.totalWeight], [[], [], 0], `${row.meaning}: 不得出现 20200401 × 1 100%`);
  }
  assert.equal(variant('diplomacyRewardGroups', 600201).meaning, 'items');
  const { meaning, ...rest } = none;
  assert.throws(() => assertChunk('diplomacyRewardGroups', chunk('diplomacyRewardGroups', [rest])), /invalid field/);
});
