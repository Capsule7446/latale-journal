import test from 'node:test';
import assert from 'node:assert/strict';
import { assertChunk, collections, formatVersion } from '../contracts/reading-rules-v1/validate.mjs';
import { validVariants } from '../contracts/reading-rules-v1/samples.mjs';

// J#72：强化配方条件读法（wiki-data#65，inferred）。样例取自 11.2.1.1：配方 27671（84905009）、30027（51000644）。
const chunk = rows => ({ formatVersion, collection: 'forgeRecipes', rows });
const recipe = id => validVariants.find(v => v.collection === 'forgeRecipes' && v.row.id === id).row;
const bad = (row, why) => assert.throws(() => assertChunk('forgeRecipes', chunk([row])), /invalid field/, why);
const withTranscend = (id, transcend) => ({ ...recipe(id), requirements: { ...recipe(id).requirements, transcend } });

test('J#72 requirements 在 conditions 之后，conditions 原值保留', () => {
  const keys = Object.keys(collections.forgeRecipes.properties);
  assert.ok(keys.indexOf('requirements') > keys.indexOf('conditions'));
  assert.deepEqual(Object.keys(collections.forgeRecipes.properties.requirements.properties), ['characterLevel', 'transcend']);
  assert.equal(recipe(27671).conditions.length, 2);
});

test('J#72 配方 27671（84905009）：角色等级 300，超越Ⅱ "0.01"（尾零照写，是文本）', () => {
  const { characterLevel, transcend } = recipe(27671).requirements;
  assert.deepEqual(characterLevel, { status: 'inferred', value: 300 });
  assert.deepEqual(transcend, { status: 'inferred', stage: 'II', value: '0.01' });
  assert.doesNotThrow(() => assertChunk('forgeRecipes', chunk([withTranscend(27671, { status: 'inferred', stage: 'II', value: '12.50' })])), '尾零保留');
});

test('J#72 配方 30027（51000644）：角色等级 295，超越 none（不是 0）', () => {
  const { characterLevel, transcend } = recipe(30027).requirements;
  assert.deepEqual([characterLevel.value, transcend], [295, { status: 'none', stage: null, value: null }]);
});

test('J#72 歧义写 unknown：Value1＝0 的角色等级不写 0；超越Ⅰ是整数文本', () => {
  const row = recipe(30028);
  assert.deepEqual(row.requirements.characterLevel, { status: 'unknown', value: null });
  assert.deepEqual(row.requirements.transcend, { status: 'inferred', stage: 'I', value: '125' });
  assert.deepEqual(recipe(30029).requirements.transcend, { status: 'unknown', stage: null, value: null });
});

test('J#72 非法写法被拒绝：缺 requirements、角色等级 0、ok、none 带值、缺阶段、数字值、超越Ⅰ小数、unknown 带阶段', () => {
  const base = recipe(27671), level = characterLevel => ({ ...base, requirements: { ...base.requirements, characterLevel } });
  const { requirements, ...none } = base;
  bad(none, '缺 requirements');
  bad(level({ status: 'inferred', value: 0 }), '0 级');
  bad(level({ status: 'ok', value: 300 }), '读法只有 inferred');
  bad(level({ status: 'none', value: 300 }), 'none 带值');
  bad(withTranscend(27671, { status: 'inferred', stage: null, value: '0.01' }), '缺阶段');
  bad(withTranscend(27671, { status: 'inferred', stage: 'II', value: 0.01 }), '数字值');
  bad(withTranscend(27671, { status: 'inferred', stage: 'I', value: '12.5' }), '超越Ⅰ小数');
  bad(withTranscend(27671, { status: 'unknown', stage: 'II', value: '0' }), 'unknown 带阶段');
});
