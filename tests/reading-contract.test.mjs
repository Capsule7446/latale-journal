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
    listedCounts:{damage:0,footEffect:0,card:0,mount:0,motion:0,weaponSkin:0},
    collections:collectionNames.map(name=>({name,count:0,parts:[]}))};
  m.dataVersion=hash(versionInput(m));return m;
}
test('规则清单不接受缺集合、旧格式或冒充冻结的工作区',()=>{
  const m=emptyManifest();assertManifest(m);
  assert.throws(()=>assertManifest({...m,collections:m.collections.slice(1)}));
  assert.throws(()=>assertManifest({...m,formatVersion:'items-v1'}));
  assert.throws(()=>assertManifest({...m,kind:'versioned-export'}));
});
test('规则清单的游戏版本只限四段数字格式，不写死具体值（journal#187）',async()=>{
  const withVersion=gameVersion=>{const m={...emptyManifest(),gameVersion};m.dataVersion=hash(versionInput(m));return m;};
  const opened=[];
  for(const gameVersion of ['11.2.1.1','11.2.2.1']){
    const m=withVersion(gameVersion);assertManifest(m);
    const reader=await openRules(async()=>new TextEncoder().encode(JSON.stringify(m)),m.dataVersion,zero);
    assert.equal(reader.manifest.gameVersion,gameVersion);opened.push(m.dataVersion);
  }
  assert.notEqual(opened[0],opened[1]);
  for(const gameVersion of ['','11.2.2','11.2.2.1.1','11.2.2.a','v11.2.2.1','11.2.2.1 ','011.2.2.1',null,11221])
    assert.throws(()=>assertManifest(withVersion(gameVersion)),/invalid manifest fields/,JSON.stringify(gameVersion));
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
  'petFormationLinks', 'petPotentials', 'puppetFashionPacks', 'seedStages', 'spiritGrowthForms', 'spiritRebirthSources',
  // R2（journal#30、#31）
  'affixCandidateSets', 'clientShopHiddenBundles', 'giftInfoEvents', 'petCollectionBonuses',
  // J#40（wiki-data#43、#46、#50）：面板颜色与成功率显示模型是全局单行（id 恒为 1）。
  'panelColors', 'enchantRateModel', 'enhanceCrystals', 'itemShieldFlags',
  // J#50（装扮七类）：按券焕新值、武器类型、副本翻牌获取。
  'fashionRenewalItems', 'weaponSkinGroups', 'dungeonPassRewards',
  // J#52：冷却组成员。
  'cooldownGroups',
  // J#53：展示面板固定字串（全局一份）。
  'panelStrings'];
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
  // R3：特效升级每条有材料和结果两个道具引用，样本 3 条共 6 个。
  assert.equal(itemEntries.length, 6);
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
    'materials', 'ely', 'probabilityRange', 'failureCode', 'failureText', 'resultOptionId', 'resultState', 'probability', 'durabilityCost']);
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

// —— R2（journal#30、#31）——
import { pageByteLimit, byteBoundedCollections, pageSize } from '../contracts/reading-rules-v1/validate.mjs';
const part = (name, j, over) => ({ path: `${name}/${j}.json`, first: j * 10 + 1, last: j * 10 + 10, count: 10, bytes: 1000, sha256: zero, ...over });
function manifestWith(name, parts) {
  const m = emptyManifest(), c = m.collections.find(x => x.name === name);
  c.parts = parts; c.count = parts.reduce((sum, p) => sum + p.count, 0);
  return m;
}
test('R2 可镶嵌次数：未证写 null，不能写 0；基础封印次数仍必填', () => {
  const ok = row => assert.doesNotThrow(() => assertChunk('itemEnchantSettings', chunk('itemEnchantSettings', [row])));
  const bad = row => assert.throws(() => assertChunk('itemEnchantSettings', chunk('itemEnchantSettings', [row])), /invalid field/);
  ok({ id: 1, enchantableCount: null, baseSealCount: 2 });
  ok({ id: 1, enchantableCount: 3, baseSealCount: 2 });
  bad({ id: 1, enchantableCount: 0, baseSealCount: 2 });
  bad({ id: 1, enchantableCount: -1, baseSealCount: 2 });
  bad({ id: 1, enchantableCount: null, baseSealCount: null });
  bad({ id: 1, baseSealCount: 2 });
  assert.equal(validSamples.itemEnchantSettings.enchantableCount, null);
});
test('R2 战宠成长类型：表值与说明值各自导出，说明值可空', () => {
  assert.deepEqual(Object.keys(collections.battlePetProfiles.properties),
    ['id', 'quality', 'levelCap', 'statedLevelCap', 'growthType', 'growthTypeLabel', 'statedGrowthType', 'statedGrowthTypeLabel']);
  const { id, ...rest } = validSamples.battlePetProfiles;
  assert.notEqual(rest.growthType, rest.statedGrowthType);
  assert.equal(validVariants.filter(v => v.collection === 'battlePetProfiles').length, 2);
});
test('R2 宠物乐园收集加成、Buff 名称说明、礼包事件、商城隐藏行都是封闭集合', () => {
  assert.deepEqual(Object.keys(collections.petCollectionBonuses.properties), ['id', 'label', 'collectCount', 'attributes']);
  assert.deepEqual(Object.keys(collections.growthEffects.properties).slice(0, 5), ['id', 'name', 'description', 'buffName', 'buffDescription']);
  const refs = [];
  visitItemRefs('giftInfoEvents', validSamples.giftInfoEvents, ref => refs.push(ref));
  assert.deepEqual(refs, [{ id: 1224102, state: 'resolved' }, { id: null, state: 'excluded' }]);
  refs.length = 0;
  visitItemRefs('clientShopHiddenBundles', validSamples.clientShopHiddenBundles, ref => refs.push(ref));
  assert.deepEqual(refs, [{ id: 1224102, state: 'resolved' }]);
});
test('R2 来源与用途枚举：新增隐藏商城、礼包事件、兑换分组材料，旧值不变', () => {
  const entry = collections.itemSources.properties.entries.items.properties;
  assert.deepEqual(entry.how.enum.slice(0, 12), ['strengthen', 'advance', 'abyssRefining', 'crafting', 'openBox', 'questReward', 'npcShop',
    'mallShop', 'eventExchange', 'magicBeautyShop', 'breakdown', 'beautyShop']);
  assert.deepEqual(entry.how.enum.slice(12), ['mallHidden', 'giftEvent']);
  assert.deepEqual(entry.source.enum.slice(-2), ['clientShopHiddenBundles', 'giftInfoEvents']);
  const use = collections.itemUses.properties.entries.items.properties;
  assert.equal(use.use.enum.at(-1), 'exchangeGroupConsume');
  assert.equal(use.source.enum.at(-1), 'npcExchangeGroups');
  // 未证的读法必须能标 unverified：证据枚举没有变。
  assert.deepEqual(entry.evidence.enum, ['verified', 'unverified']);
});
test('R2 词条候选按组分片：每件只存组号，载荷在 affixCandidateSets', () => {
  assert.deepEqual(Object.keys(collections.itemAffixCandidates.properties), ['id', 'setId']);
  assert.deepEqual(Object.keys(collections.affixCandidateSets.properties), ['id', 'lines', 'pools', 'statedMaxLines']);
  assert.equal(validSamples.itemAffixCandidates.setId, validSamples.affixCandidateSets.id);
});
test('J#128 候选词条逐档三值：tiers 必填，每档四字段齐全，缺值写 null，口径是封闭枚举', () => {
  const line = validSamples.affixCandidateSets.lines[1];
  assert.deepEqual(Object.keys(collections.affixCandidateSets.properties.lines.items.properties).slice(-2), ['reference85', 'tiers']);
  assert.deepEqual(line.tiers.map(tier => Object.keys(tier)), line.tiers.map(() => ['optionId', 'reference85', 'listSharePercent', 'spawnPercent']));
  const rows = lines => [{ ...validSamples.affixCandidateSets, lines }];
  const chunk = lines => ({ formatVersion, collection: 'affixCandidateSets', rows: rows(lines) });
  assertChunk('affixCandidateSets', chunk([line]));
  // 数字相互一致：占比 36.9% ÷ 12 个列表 ≈ 3.075。
  assert.ok(Math.abs(line.tiers[0].spawnPercent.value - line.tiers[0].listSharePercent / 12) < 0.001);
  const withTier = tier => chunk([{ ...line, tiers: [tier] }]);
  assert.throws(() => assertChunk('affixCandidateSets', withTier({ optionId: 2, reference85: 3, listSharePercent: 36.9 })), /spawnPercent/);
  assert.throws(() => assertChunk('affixCandidateSets', withTier({ optionId: 2, reference85: 2.5, listSharePercent: null, spawnPercent: null })));
  assert.throws(() => assertChunk('affixCandidateSets', withTier({ optionId: 2, reference85: 3, listSharePercent: 36.9, spawnPercent: { value: 3, basis: 'weighted' } })));
  assert.throws(() => assertChunk('affixCandidateSets', chunk([{ ...line, tiers: undefined }])));
});
test('R2／R3 按字节分页的集合：页不必满，但单页不超过 1 MiB；其余集合仍须除末页外满页', () => {
  // R3：petPotentials（约 10 MB）、petFormationLinks（1.4 MB）、beautyStyles（1.05 MB）加入；其余集合不动。
  assert.deepEqual([...byteBoundedCollections], ['itemUses', 'petPotentials', 'petFormationLinks', 'beautyStyles']);
  assert.equal(pageByteLimit, 1048576);
  for (const name of byteBoundedCollections) {
    // 不满页但在限内：通过
    assert.doesNotThrow(() => assertManifest(manifestWith(name, [part(name, 0, { count: 3, bytes: pageByteLimit }), part(name, 1, { count: 5 })])), name);
    // 多行页超过 1 MiB：拒绝
    assert.throws(() => assertManifest(manifestWith(name, [part(name, 0, { count: 3, bytes: pageByteLimit + 1 })])), new RegExp(`invalid shard index: ${name}/0`), name);
    // 单行本身超过 1 MiB：独占一页，允许
    assert.doesNotThrow(() => assertManifest(manifestWith(name, [part(name, 0, { count: 1, first: 5, last: 5, bytes: pageByteLimit + 1 })])), name);
    // 行数上限不变
    assert.throws(() => assertManifest(manifestWith(name, [part(name, 0, { count: pageSize + 1, last: 2000 })])), name);
  }
  // 其他集合：非末页必须满 1024 行，字节不设上限（旧规则不变）
  assert.throws(() => assertManifest(manifestWith('itemSources', [part('itemSources', 0, { count: 3 }), part('itemSources', 1, { count: 5 })])), /invalid shard index: itemSources\/0/);
  assert.doesNotThrow(() => assertManifest(manifestWith('itemSources', [part('itemSources', 0, { count: pageSize, last: 1024, bytes: pageByteLimit * 4 }), part('itemSources', 1, { first: 2000, last: 2009 })])));
});

// —— R3（journal#29、#32）——
test('R3 特效升级：按来源表分别保留，每条带材料，适用表恒为 unknown', () => {
  const entry = collections.itemGrowthLinks.properties.specialUpgrades.items.properties;
  assert.deepEqual(Object.keys(entry), ['slot', 'material', 'sourceTable', 'applicableTable', 'result', 'probabilityRaw']);
  assert.deepEqual(entry.sourceTable.enum, ['UPGRADE', 'ITEM_UPGRADE2', 'EFFCETITEMUPGRADE', 'EFFECTITEMUPGRADE', 'EFFECTTITEMUPGRAD']);
  assert.deepEqual(entry.applicableTable.enum, ['unknown']);
  // 样本里同一（成品，材料）在三张表里概率不同，各占一条，没有被合并或相加。
  const rows = validSamples.itemGrowthLinks.specialUpgrades;
  assert.deepEqual(rows.map(r => [r.sourceTable, r.probabilityRaw]), [['UPGRADE', 5], ['EFFECTITEMUPGRADE', 10], ['EFFECTTITEMUPGRAD', 0]]);
  const refs = [];
  visitItemRefs('itemGrowthLinks', validSamples.itemGrowthLinks, ref => refs.push(ref.id));
  assert.equal(refs.filter(id => id === 1224103).length, 3, '材料经公开道具字典引用');
});
test('R3 任务栏三项：奖励档次序、开包分组与箱子数量、兑换数量可空', () => {
  assert.deepEqual(Object.keys(collections.itemQuestLinks.properties.links.items.properties), ['slot', 'questId', 'role', 'count', 'rewardTierId', 'rank']);
  assert.ok(collections.itemQuestLinks.properties.links.items.properties.role.enum.includes('holdRequirement'));
  assert.deepEqual(Object.keys(collections.openBoxContents.properties), ['id', 'keys', 'boxCount', 'results']);
  assert.deepEqual(Object.keys(collections.openBoxContents.properties.results.items.properties), ['slot', 'group', 'item', 'count', 'ely']);
  assert.equal(validSamples.itemExchangeResults.count, null, '兑换数量没有来源，样本不写占位 1');
  const groups = validSamples.openBoxContents.results.map(r => r.group);
  assert.deepEqual(groups, [1, 1, 2], '同一来源行的多件同组，Ely 另一行');
});
test('R3 契约身份清单：verify 脚本、CI 锁核对、测试夹具各处一致且都不含 samples.mjs', async () => {
  const { readFileSync } = await import('node:fs');
  const list = text => [...text.match(/\[[^\]]*"README\.md"[^\]]*\]|\[[^\]]*'README\.md'[^\]]*\]/s)[0].matchAll(/["']([\w.]+)["']/g)].map(m => m[1]).sort();
  const sources = ['scripts/verify-reading-version.mjs', 'tests/fixtures/reading-rules-v1/package.ts', 'tests/fixtures/reading-rules-v1/slice.mjs',
    'scripts/check-reading-contract.mjs'];
  const lists = sources.map(p => list(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')));
  for (const [i, l] of lists.entries()) assert.deepEqual(l, lists[0], `${sources[i]} 的清单与 ${sources[0]} 不同`);
  assert.ok(!lists[0].includes('samples.mjs'));
  assert.equal(lists[0].length, 13);
});
