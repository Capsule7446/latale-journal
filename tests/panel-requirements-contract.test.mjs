import test from 'node:test';
import assert from 'node:assert/strict';
import { assertChunk, collections, formatVersion } from '../contracts/reading-rules-v1/validate.mjs';
import { validSamples, validVariants } from '../contracts/reading-rules-v1/samples.mjs';

// J#53：展示面板的品质（每件道具）、要求行取值（上下限）、固定字串。样例取自 11.2.1.1。
const chunk = (collection, rows) => ({ formatVersion, collection, rows });
const panel = id => validVariants.find(v => v.collection === 'itemDisplayPanels' && v.row.id === id).row;
const strings = validSamples.panelStrings;
const reject = (row, why) => assert.throws(() => assertChunk('itemDisplayPanels', chunk('itemDisplayPanels', [row])), /invalid field/, why);

// 与界面拼法同一规则（评审记录第二十一节）：只有下限＝lower；上下限＝lower＋between＋upper；只有上限＝upper。
const compose = ({ min, max }) => {
  const fill = (template, value) => template.replace('%I64d', String(value));
  const lower = min > 0 ? fill(strings.limits.lower, min) : null, upper = max === null ? null : fill(strings.limits.upper, max);
  return [lower, upper].filter(Boolean).join(lower && upper ? strings.limits.between : '');
};

test('J#53 22224061：限制级别 40～60 拼出「40 ▲ ~ 60 ▼」', () => {
  const [row] = panel(22224061).requirements.rows;
  assert.deepEqual([row.type, row.code, row.value.value1, row.value.value2], [1, 365, 40, 60]);
  assert.equal(compose(row.value.range), '40 ▲ ~ 60 ▼');
});

test('J#53 只有下限：Value2＝0 是没有上限，max 写 null；不能写成 0', () => {
  const rows = panel(51000647).requirements.rows;
  assert.equal(compose(rows[0].value.range), '30 ▲');
  assert.equal(rows[0].value.range.max, null);
  assert.equal(rows[0].value.value2, 0, '原值照留');
  const base = validSamples.itemDisplayPanels, bad = value => reject({ ...base, requirements: { ...base.requirements, rows: [{ ...base.requirements.rows[0], value }] } });
  bad({ value1: 30, value2: 0, range: { min: 30, max: 0 } });
  bad({ value1: '40 ▲', value2: 60, range: null });
  bad({ value1: 30, value2: 0 });
});

test('J#53 非区间类型（职业 1／1）、契约四项之外的类型也带原值，range 为 null', () => {
  const rows = panel(51000647).requirements.rows;
  assert.deepEqual(rows[2].value, { value1: 10056, value2: 2054, range: null });
  for (const r of validSamples.itemDisplayPanels.requirements.rows) assert.ok(r.value, `${r.type}/${r.code} 必须有 value`);
  const { value, ...noValue } = validSamples.itemDisplayPanels.requirements.rows[0];
  reject({ ...validSamples.itemDisplayPanels, requirements: { ...validSamples.itemDisplayPanels.requirements, rows: [noValue] } }, '缺 value 被拒绝');
});

test('J#53 每件道具都有品质：180190104（其它 3/0）品质 1＝普通；读不出写 null，不是 0', () => {
  assert.equal(panel(180190104).quality, 1);
  assert.equal(panel(180190104).typeCode, 3, '非装备类');
  assert.equal(panel(51000648).quality, null);
  reject({ ...validSamples.itemDisplayPanels, quality: '普通' });
  assert.deepEqual(strings.quality.map(q => q.quality), [1, 2, 3, 4, 5], '品质串 1～5 各一条');
});

test('J#53 固定字串全局一份：id 恒为 1；读不到写 null；品质只有 1～5', () => {
  assert.deepEqual(collections.panelStrings.properties.id.enum, [1]);
  assert.deepEqual(Object.keys(collections.panelStrings.properties.limits.properties), ['lower', 'upper', 'between', 'paragonLower', 'paragonUpper']);
  assert.deepEqual(Object.keys(collections.panelStrings.properties.statuses.properties), ['trade', 'breakdown', 'storage']);
  // J#97：信息行三个标签模板（强化耐久度、属性强化最高等级、可封印次数），读不到写 null。
  assert.deepEqual(Object.keys(collections.panelStrings.properties.info.properties), ['durability', 'enhanceMax', 'sealCount']);
  assert.equal(strings.info.sealCount, null, '读不到写 null');
  assert.ok(strings.info.durability.includes('%d') && strings.info.enhanceMax.includes('%d'), '模板带占位符，由界面代入');
  const bad = row => assert.throws(() => assertChunk('panelStrings', chunk('panelStrings', [row])), /invalid field/);
  bad({ ...strings, id: 2 }); bad({ ...strings, quality: [{ quality: 0, text: null }] });
  const { auction, ...noAuction } = strings; bad(noAuction);
  const { info, ...noInfo } = strings; bad(noInfo); bad({ ...strings, info: { durability: null, enhanceMax: null } }); bad({ ...strings, info: { ...strings.info, sealCount: 0 } });
  assert.doesNotThrow(() => assertChunk('panelStrings', chunk('panelStrings', [strings])));
});
