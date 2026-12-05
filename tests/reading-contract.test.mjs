import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { assertManifest, assertChunk, collectionNames, collections, formatVersion, visitItemRefs } from '../contracts/reading-rules-v1/validate.mjs';
import { validSamples, validVariants, invalidSamples } from '../contracts/reading-rules-v1/samples.mjs';
import { openRules, versionInput } from '../contracts/reading-rules-v1/read.mjs';

const hash = v => createHash('sha256').update(v).digest('hex');
const zero='0'.repeat(64);
function emptyManifest() {
  const m={formatVersion,dataVersion:zero,gameVersion:'11.2.1.1',kind:'workspace-candidate',databaseSha256:zero,
    archiveSha256:zero,contractSha256:zero,contractCommit:null,producerSha256:zero,producerCommit:null,
    collections:collectionNames.map(name=>({name,count:0,parts:[]}))};
  m.dataVersion=hash(versionInput(m));return m;
}
test('规则清单不接受缺集合、旧格式或冒充冻结的工作区',()=>{
  const m=emptyManifest();assertManifest(m);
  assert.throws(()=>assertManifest({...m,collections:m.collections.slice(1)}));
  assert.throws(()=>assertManifest({...m,formatVersion:'items-v1'}));
  assert.throws(()=>assertManifest({...m,kind:'versioned-export'}));
});
test('静态读取拒绝版本错配，不对空集合发多余请求',async()=>{
  const m=emptyManifest(),requests=[];
  const get=async p=>{requests.push(p);return new TextEncoder().encode(JSON.stringify(m));};
  await assert.rejects(openRules(get,zero,zero));
  const reader=await openRules(get,m.dataVersion,zero);
  assert.equal(await reader.find('publicItems',1),undefined);
  await assert.rejects(reader.page('publicItems',0));
  assert.deepEqual(requests,['manifest.json','manifest.json']);
});
test('规则页须符合封闭结构，不接受空分片和未声明原表字段',()=>{
  assert.throws(()=>assertChunk('publicItems',{formatVersion,collection:'publicItems',rows:[]}));
  assert.throws(()=>assertChunk('publicItems',{formatVersion,collection:'publicItems',rows:[{id:1,name:'',_row_index:0}]}));
  assert.throws(()=>assertChunk('notACollection',{}));
});
test('分片哈希不符必须报错，不能按无记录处理',async()=>{
  const m=emptyManifest(),c=m.collections.find(x=>x.name==='publicItems');
  c.count=1;c.parts=[{path:'publicItems/0.json',first:1,last:1,count:1,bytes:2,sha256:zero}];m.dataVersion=hash(versionInput(m));
  const get=async p=>new TextEncoder().encode(p==='manifest.json'?JSON.stringify(m):'{}');
  const reader=await openRules(get,m.dataVersion,zero);
  await assert.rejects(reader.find('publicItems',1),/damaged shard/);
});

// —— 道具详情标签补充集合（#18）与模拟字段集合（J#15）——
const simulationCollections = ['enchantOperationSeries', 'enchantSeriesEquipment', 'itemEnchantEligibility', 'successRateBonusSources'];
const detailTabCollections = [...simulationCollections,'abyssWashPools', 'battlePetProfiles', 'breakdownRuleGroups', 'dreamlingFragments', 'equipmentSetMembers',
  'gemItemPositions', 'gemPositionMembers', 'itemAffixCandidates', 'itemDisplayPanels', 'itemEnchantSettings', 'itemExchangeResults',
  'itemGrowthLinks', 'itemQuestLinks', 'itemSources', 'itemUseEffects', 'itemUses', 'openBoxContents', 'petCodexEntries', 'petCodexLinks',
  'petFormationLinks', 'petPotentials', 'puppetFashionPacks', 'seedStages', 'spiritGrowthForms', 'spiritRebirthSources'];
const chunk = (collection, rows) => ({ formatVersion, collection, rows });

test('每个详情标签新增集合都有契约样本，样本集合名都在清单内', () => {
  assert.deepEqual(Object.keys(validSamples).sort(), [...detailTabCollections].sort());
  for (const name of detailTabCollections) assert(collectionNames.includes(name), name);
});
test('合法样本通过校验，并与分片范围一致', () => {
  for (const [name, row] of Object.entries(validSamples)) {
    assertChunk(name, chunk(name, [row]), { count: 1, first: row.id, last: row.id });
    assert.throws(() => assertChunk(name, chunk(name, [row, row])), /row order/, `${name}: 重复 ID 必须拒绝`);
  }
});
test('封闭结构：任何新增集合都拒绝未声明字段和缺字段', () => {
  for (const [name, row] of Object.entries(validSamples)) {
    assert.throws(() => assertChunk(name, chunk(name, [{ ...row, _row_index: 0 }])), /undeclared/, `${name}: 未声明字段`);
    const { id, ...fields } = row;
    for (const key of Object.keys(fields)) {
      const { [key]: omitted, ...rest } = row;
      assert.throws(() => assertChunk(name, chunk(name, [rest])), /invalid field/, `${name}.${key}: 缺字段`);
    }
  }
});
test('典型错误样本被拒绝（三态要求、85% 口径、来源命名空间、待证标记等）', () => {
  assert(invalidSamples.length >= 10);
  for (const { collection, row, why } of invalidSamples) {
    assert.throws(() => assertChunk(collection, chunk(collection, [row])), /invalid field|row order/, `${collection}: ${why}`);
  }
});
test('新增集合里的道具引用都能被引用检查遍历，被过滤目标不暴露 ID', () => {
  const seen = [];
  visitItemRefs('equipmentSetMembers', validSamples.equipmentSetMembers, ref => seen.push(ref));
  assert.deepEqual(seen, [{ id: 51000644, state: 'resolved' }, { id: null, state: 'excluded' }]);
  const parts = [];
  visitItemRefs('puppetFashionPacks', validSamples.puppetFashionPacks, ref => parts.push(ref));
  assert.deepEqual(parts, [{ id: 5002, state: 'resolved' }]);
  const itemEntries = [];
  visitItemRefs('itemGrowthLinks', validSamples.itemGrowthLinks, ref => itemEntries.push(ref));
  assert.equal(itemEntries.length, 1);
});
test('模拟字段：称号 720 +5% 适用锻造和镶嵌、规则 782 二选一、40100101 拒绝标记', () => {
  const bonus = validSamples.successRateBonusSources;
  assert.deepEqual(bonus.source, { kind: 'title', sourceId: 720 });
  assert.equal(bonus.appliesTo, 'both');
  assert.equal(bonus.addedPercent, '5');
  const choice = validSamples.enchantOperationSeries;
  assert.equal(choice.id, 782);
  assert.deepEqual(choice.materialChoice, { state: 'eitherOfSlots', slots: [1, 2] });
  const reject = validSamples.itemEnchantEligibility;
  assert.equal(reject.id, 40100101);
  assert.equal(reject.rejection.state, 'rejectedByText');
  for (const name of simulationCollections) assertChunk(name, chunk(name, [validSamples[name]]));
});
test('模拟字段：补充合法变体通过校验', () => {
  assert(validVariants.length >= 4);
  for (const { collection, row, why } of validVariants) assert.doesNotThrow(() => assertChunk(collection, chunk(collection, [row])), `${collection}: ${why}`);
});
test('模拟字段：二选一只能标在已证的拼图块系列，其枚举是唯一边界', () => {
  const series = collections.enchantOperationSeries.properties.series.enum;
  assert.deepEqual(series, ['puzzleBlockLv1To10']);
  assert.deepEqual(collections.enchantSeriesEquipment.properties.series.enum, series);
  const row = { ...validSamples.enchantOperationSeries, series: 'proofBook' };
  assert.throws(() => assertChunk('enchantOperationSeries', chunk('enchantOperationSeries', [row])), /invalid field/);
});
test('模拟字段：加值缺失、为 0、为 null、为数字都被拒绝，且不改旧集合', () => {
  const row = validSamples.successRateBonusSources;
  const bad = v => assert.throws(() => assertChunk('successRateBonusSources', chunk('successRateBonusSources', [v])), /invalid field/);
  const { addedPercent, ...missing } = row;
  bad(missing); bad({ ...row, addedPercent: null }); bad({ ...row, addedPercent: '0' }); bad({ ...row, addedPercent: 5 }); bad({ ...row, addedPercent: '-1' });
  assert.deepEqual(Object.keys(collections.enchantOperations.properties), ['id', 'label', 'type', 'action', 'prerequisite', 'changeGroupCode',
    'materials', 'ely', 'probabilityRange', 'failureCode', 'failureText', 'resultOptionId', 'resultState']);
  assert.deepEqual(Object.keys(collections.itemEnchantSettings.properties), ['id', 'enchantableCount', 'baseSealCount']);
});
test('模拟字段：道具来源经引用检查遍历，称号来源没有道具引用', () => {
  const refs = [];
  visitItemRefs('successRateBonusSources', validVariants.find(v => v.row.id === 2).row, ref => refs.push(ref));
  assert.deepEqual(refs, [{ id: 170171328, state: 'resolved' }]);
  visitItemRefs('successRateBonusSources', validSamples.successRateBonusSources, ref => refs.push(ref));
  assert.equal(refs.length, 1);
});
test('consumableBuffSlots.randomDraw 保留在契约里，只能标推算', () => {
  const draw = collections.consumableBuffSlots.properties.randomDraw.anyOf.find(x => x.type === 'object');
  assert.deepEqual(draw.properties.basis.enum, ['inferred']);
  assert.deepEqual(draw.properties.model.enum, ['sequentialOverride']);
});
test('样本包经 openRules 按编号读回，与契约同口径', async () => {
  const files = new Map(), m = emptyManifest();
  for (const [name, row] of Object.entries(validSamples)) {
    const bytes = new TextEncoder().encode(JSON.stringify(chunk(name, [row])));
    files.set(`${name}/0.json`, bytes);
    const c = m.collections.find(x => x.name === name);
    c.count = 1; c.parts = [{ path: `${name}/0.json`, first: row.id, last: row.id, count: 1, bytes: bytes.byteLength, sha256: hash(bytes) }];
  }
  m.dataVersion = hash(versionInput(m));
  files.set('manifest.json', new TextEncoder().encode(JSON.stringify(m)));
  const reader = await openRules(async p => files.get(p), m.dataVersion, zero);
  for (const [name, row] of Object.entries(validSamples)) assert.deepEqual(await reader.find(name, row.id), row, name);
  assert.equal(await reader.find('itemSources', 1), undefined);
});
