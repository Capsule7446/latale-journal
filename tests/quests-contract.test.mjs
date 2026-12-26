import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import schema from '../contracts/quests-v1/schema.json' with { type: 'json' };
import { CATEGORY_TABLE, CATALOG_LAYOUT } from '../contracts/quests-v1/model.mjs';
import { assertManifest, assertPointer, assertChunk, assertRow, assertPackage, questItemFacts, versionInput, collectionNames, formatVersion, pageSize } from '../contracts/quests-v1/validate.mjs';
import { validPackage, validSamples, validVariants, invalidSamples, invalidPackages } from '../contracts/quests-v1/samples.mjs';

const hash = v => createHash('sha256').update(v).digest('hex');
const zero = '0'.repeat(64);
const clone = v => structuredClone(v);
const quest = id => validPackage.quests.find(q => q.id === id);

// 独立于 validate.mjs 的 JSON Schema 解释器：证明 schema.json 与描述符等价，外部校验器读到的是同一契约。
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

function manifest(overrides = {}) {
  const m = { formatVersion, dataVersion: zero, gameVersion: '11.2.1.1', kind: 'workspace-candidate', scope: 'producer-test-subset',
    databaseSha256: zero, archiveSha256: zero, contractSha256: zero, contractCommit: null, producerSha256: zero, producerCommit: null,
    collections: collectionNames.map(name => ({ name, count: 0, parts: [] })), ...overrides };
  m.dataVersion = hash(versionInput(m));
  return m;
}

test('18 个大类按固定表出现，Wiki 定名与游戏原文来源分开', () => {
  assert.equal(CATEGORY_TABLE.length, 18);
  assert.deepEqual(CATEGORY_TABLE.map(r => r[2]), ['主线', '支线', '一转', '二转', '觉醒', '召唤兽激活', '传奇1', '传奇2', '圣石', '觉醒1', '觉醒2', '超能', '超能点数', '每日', '活跃', '野外', '教程', '普通']);
  const gameText = CATEGORY_TABLE.filter(r => r[3] !== null).map(r => [r[2], r[3]]);
  assert.deepEqual(gameText, [['主线', 2300101], ['支线', 2300105], ['每日', 2300104]]);
  assert.deepEqual(CATEGORY_TABLE.filter(r => r[4] === 'pointMission').map(r => r[2]), ['觉醒1', '觉醒2', '超能点数']);
  assert(Object.keys(CATALOG_LAYOUT).every(id => ['catalog', 'chainOrder'].includes(CATEGORY_TABLE[id - 1][5])));
  assert.deepEqual(validPackage.categories.map(c => c.label), CATEGORY_TABLE.map(r => r[2]));
});

test('合法整包通过逐行与整包一致性校验', () => {
  assertPackage(validPackage);
  for (const [name, row] of Object.entries(validSamples)) assertRow(name, row);
  for (const { collection, row, why } of validVariants) assert.doesNotThrow(() => assertRow(collection, row), why);
});

test('schema.json 与描述符等价：合法样本被接受，错误样本被拒绝', () => {
  for (const [name, rows] of Object.entries(validPackage)) for (const row of rows) assert(accepts(rowSchema(name), row), `${name}/${row.id}`);
  for (const { collection, row, why } of validVariants) assert(accepts(rowSchema(collection), row), why);
  // 结构错误（校验器报 invalid field）schema 必须同样拒绝；只有业务规则（排序、联动）才允许 schema 放过。
  let structural = 0, semantic = 0;
  for (const { collection, row, why } of invalidSamples) {
    let message = '';
    try { assertRow(collection, row); } catch (error) { message = error.message; }
    assert(message, why);
    const byShape = message.startsWith('quests-v1: invalid field');
    assert.equal(accepts(rowSchema(collection), row), !byShape, why);
    if (byShape) structural++; else semantic++;
  }
  assert(structural >= 15 && semantic >= 15, `structural ${structural}, semantic ${semantic}`);
  assert.equal(schema.oneOf.length, collectionNames.length + 2);
});

test('每个典型错误样本都被拒绝（每条只破坏一处，基线合法）', () => {
  assert(invalidSamples.length >= 40);
  for (const { collection, row, why } of invalidSamples) assert.throws(() => assertRow(collection, row), /quests-v1/, why);
});

test('整包错误被拒绝：索引、计数、目录、引用闭合、任务链、道具字典与关系', () => {
  for (const { why, mutate } of invalidPackages) {
    const rows = clone(validPackage);
    mutate(rows);
    assert.throws(() => assertPackage(rows), /quests-v1/, why);
  }
});

test('R2 裁决：999 下限不显示、V2>1 只给前置、1/365 叫级别且 ambiguous、其余组合不收', () => {
  const q = quest(100310).conditions;
  assert.deepEqual(q.level, { state: 'withheld', reason: 'suspectedDisabledFloor' });
  assert.equal(q.rank.reading, 'ambiguous');
  assert.deepEqual(Object.keys(q.prerequisites[0]).sort(), ['questId', 'slot', 'state']);
  assert.deepEqual(Object.keys(q).sort(), ['classes', 'completionLimits', 'familyLevel', 'learnedSkills', 'level', 'prerequisites', 'rank', 'transcend1', 'transcend2']);
  const row = clone(quest(100310));
  row.conditions.level = { state: 'range', min: 301, max: null };
  assert.throws(() => assertRow('quests', row), /conditions\.level/);
  row.conditions.level = { state: 'range', min: 300, max: null };
  assert.doesNotThrow(() => assertRow('quests', row));
});

test('R1 裁决：天衍来客缺章行写 chapter_row_missing，不编章名；二转后续单列', () => {
  const side = validPackage.catalogs.find(c => c.id === 2).groups[0];
  assert.deepEqual(side.label, { state: 'chapter_row_missing', value: null });
  assert.equal(side.number, 3);
  const class2 = validPackage.catalogs.find(c => c.id === 4).groups[0];
  assert.deepEqual(class2.members.map(m => m.role), ['member', 'member', 'followUp']);
});

test('R1 裁决：活跃任务不解析目标，礼盒内经验点、ELY、家族点数是奖励内容', () => {
  assert.equal(quest(241001045).goals.completeness, 'withheld');
  const box = validPackage.activeChests[0].boxes.find(b => b.threshold === 150);
  assert.deepEqual([box.experience, box.ely, box.familyPoints], ['13500000', 375000, 20000]);
  assert.deepEqual(Object.keys(box).sort(), ['ely', 'experience', 'familyPoints', 'items', 'threshold']);
  const member = validPackage.catalogs.find(c => c.id === 15).groups[0].children[0].members[0];
  assert.deepEqual(member.activity, { title: '样例·短标题', activityValueRaw: 200, randomWeightRaw: 20 });
});

test('R3 裁决：部分目标写 partial 与未解析槽，候选／未知类型不进目标', () => {
  const goals = quest(100310).goals;
  assert.equal(goals.completeness, 'partial');
  assert.deepEqual(goals.unparsedSlots, [3]);
  assert.deepEqual([...new Set(goals.items.map(g => g.kind))].sort(), ['holdItem', 'kill']);
  const kinds = new Set(['kill', 'holdItem', 'useItem', 'event', 'completeQuest', 'reachLevel', 'castSkill']);
  assert(new Set(validPackage.quests.flatMap(q => q.goals.items.map(g => g.kind))).isSubsetOf(kinds));
  // 5 种候选类型（2/7/19/20/25）与 7 种未知类型没有对应的目标种类。
  const goalKinds = schema.$defs.Goal.anyOf.map(branch => branch.properties.kind.enum[0]);
  assert.deepEqual(goalKinds.sort(), [...kinds].sort());
  const missionTypes = schema.$defs.Goal.anyOf.flatMap(branch => branch.properties.missionType.enum).sort((a, b) => a - b);
  assert.deepEqual(missionTypes, [1, 3, 5, 8, 11, 12, 13, 15, 16, 23]);
  assert.equal(quest(902000001).goals.items[0].kind, 'castSkill');
});

test('R4 裁决：概率原值非零才有，0 与字符串被拒；缺失奖励行不造内容', () => {
  const [first, second] = quest(100310).rewards.tiers;
  assert.equal(first.probability, 300000);
  assert.deepEqual(second, { rank: 2, rewardId: 777, state: 'missing' });
  assert.equal(quest(128201052).rewards.tiers[0].probability, null);
  for (const probability of [0, '30%', -1]) {
    const row = clone(quest(100310));
    row.rewards.tiers[0].probability = probability;
    assert.throws(() => assertRow('quests', row), /probability/);
  }
});

test('R4：未配置奖励档与「没有奖励」分开，经验空值与 0 分开', () => {
  assert.equal(quest(154001001).rewards.state, 'unconfigured');
  const zeroExp = validVariants.find(v => v.why.startsWith('经验为 0'));
  assert.equal(zeroExp.row.rewards.tiers[0].experience, '0');
  assert.equal(quest(100310).rewards.tiers[0].experience, '2563533398.5');
  assert.equal(quest(128201051).rewards.tiers[0]?.experience ?? null, null);
});

test('R5 裁决：地点只放原文字，领取候选 NPC 带 npcId 与 name，名称不同两边都留', () => {
  const q = quest(100310);
  assert.deepEqual(q.giver.candidates.map(c => c.npcId), [103, 2041, 194001050]);
  assert.deepEqual(Object.keys(q.giver).sort(), ['candidates', 'place', 'text']);
  assert.deepEqual(Object.keys(q.submission).sort(), ['npc', 'place', 'remoteFlag', 'text']);
  assert.equal(q.submission.npc.state, 'missing');
  assert.equal(q.submission.npc.id, 10020);
  assert.equal(q.cityNameRaw, 5);
});

test('J#49／J#159：NPC 摆放——一处、多处、没有摆放（空数组，不写 0），每处带地图编号与地图名；未解析的提交 NPC 不带 positions', () => {
  const [multi, none, one] = quest(100310).giver.candidates;
  assert.deepEqual(multi.positions, [{ mapId: '198-0', mapName: '样例·场景甲', x: 120, y: 480 }, { mapId: '419-0', mapName: '样例·场景乙', x: 2210, y: 365 }]);
  assert.deepEqual(none.positions, []);
  assert.deepEqual(one.positions, [{ mapId: '419-0', mapName: null, x: 640, y: 1355 }]); // 地图名查不到：null，编号照给
  for (const at of [...multi.positions, ...one.positions]) assert.deepEqual(Object.keys(at).sort(), ['mapId', 'mapName', 'x', 'y']);
  for (const c of quest(100310).giver.candidates) assert.deepEqual(Object.keys(c).sort(), ['name', 'npcId', 'positions']);
  const submitted = (npc) => ({ ...clone(validPackage.quests[0]), submission: { ...quest(100310).submission, npc } });
  assert.doesNotThrow(() => assertRow('quests', submitted({ state: 'resolved', id: 24710002, name: null, positions: [] })));
  assert.throws(() => assertRow('quests', submitted({ state: 'resolved', id: 24710002, name: null })), /quests-v1/);
  assert.throws(() => assertRow('quests', submitted({ state: 'missing', id: 10020, name: null, positions: [] })), /quests-v1/);
  assert.throws(() => assertRow('quests', submitted({ state: 'resolved', id: 24710002, name: null, positions: [{ mapId: '1-0', mapName: null, x: 0, y: 0, stageId: 1 }] })), /quests-v1/);
  assert.throws(() => assertRow('quests', submitted({ state: 'resolved', id: 24710002, name: null, positions: [{ x: 0, y: 0 }] })), /quests-v1/); // 旧包（只有 x／y）被拒收
  for (const mapId of ['198-00', '198', '-1-0', '198-', 'a-0', ' 198-0']) assert.throws(() => assertRow('quests', submitted({ state: 'resolved', id: 24710002, name: null, positions: [{ mapId, mapName: null, x: 0, y: 0 }] })), /quests-v1/, mapId);
  for (const mapId of ['0-0', '88-10', '198-0']) assert.doesNotThrow(() => assertRow('quests', submitted({ state: 'resolved', id: 24710002, name: null, positions: [{ mapId, mapName: null, x: 0, y: 0 }] })), mapId);
});

test('R6：相关副本只记配置依据，没有关系的任务是空数组而不是“无关”', () => {
  assert.deepEqual(quest(100310).dungeons[0].basis, ['targetMonsterConfigured', 'requiredItemKnownDrop']);
  assert.deepEqual(quest(128201050).dungeons, []);
});

test('任务↔道具：任务侧事实与道具侧 itemLinks 逐条一致，供「关联任务」共用', () => {
  const facts = validPackage.quests.flatMap(questItemFacts).filter(f => f.itemId === 1001).sort((a, b) => ['acquireOnAccept', 'goal', 'consume', 'reward'].indexOf(a.role) - ['acquireOnAccept', 'goal', 'consume', 'reward'].indexOf(b.role));
  assert.deepEqual(facts.map(f => [f.role, f.slot, f.count]), [['goal', 1, 1], ['consume', 1, 1]]);
  const link1001 = validPackage.itemLinks.find(l => l.id === 1001);
  assert.deepEqual(link1001.links.map(l => [l.questId, l.role, l.slot, l.count, l.rank]), [[100310, 'goal', 1, 1, null], [100310, 'consume', 1, 1, null]]);
  const link1002 = validPackage.itemLinks.find(l => l.id === 1002);
  assert.deepEqual(link1002.links.map(l => [l.role, l.rank]), [['reward', 1]]);
  assert.equal(validPackage.itemLinks.find(l => l.id === 1003).links[0].role, 'acquireOnAccept');
  // 被公开过滤的道具不暴露编号，也没有关系行。
  assert(validPackage.itemLinks.every(l => l.id !== null));
  assert.deepEqual(validPackage.questIndex.find(i => i.id === 100310).rewardItemIds, [1002]);
});

test('点数任务与 QUEST 身份分开，且不进 quests', () => {
  assert.deepEqual(validPackage.pointMissions.map(p => [p.category, p.source, p.page]), [[10, 'AWAKEN_MISSION', 1], [11, 'AWAKEN_MISSION', 2], [13, 'ULTRA_MISSION', null]]);
  assert(validPackage.quests.every(q => q.categories.every(c => CATEGORY_TABLE[c - 1][4] === 'quest')));
});

test('清单：缺集合、旧格式、冒充冻结的工作区、分片登记错误都被拒绝', () => {
  const m = manifest();
  assertManifest(m);
  assert.throws(() => assertManifest({ ...m, collections: m.collections.slice(1) }), /quests-v1/);
  assert.throws(() => assertManifest({ ...m, formatVersion: 'items-v2' }), /quests-v1/);
  assert.throws(() => assertManifest({ ...m, kind: 'versioned-export' }), /unfrozen/);
  assert.doesNotThrow(() => assertManifest(manifest({ kind: 'versioned-export', contractCommit: 'a'.repeat(40), producerCommit: 'b'.repeat(40) })));
  const bad = clone(m);
  bad.collections.find(c => c.name === 'quests').count = 1;
  assert.throws(() => assertManifest(bad), /coverage/);
  const partial = clone(m), c = partial.collections.find(x => x.name === 'items');
  c.count = pageSize + 1;
  c.parts = [{ path: 'items/0.json', bytes: 2, sha256: zero, count: 1, first: 1, last: 1 }, { path: 'items/1.json', bytes: 2, sha256: zero, count: pageSize, first: 2, last: 300 }];
  assert.throws(() => assertManifest(partial), /shard index/);
  assert.notEqual(m.dataVersion, manifest({ scope: 'full-public' }).dataVersion);
});

test('清单：游戏版本只限四段数字格式，不写死具体值（journal#187）', () => {
  const manifestRule = { $ref: '#/$defs/Manifest' };
  const versions = ['11.2.1.1', '11.2.2.1'].map(gameVersion => {
    const m = manifest({ gameVersion });
    assert.doesNotThrow(() => assertManifest(m), gameVersion);
    assert.ok(accepts(manifestRule, m), gameVersion);
    return m.dataVersion;
  });
  assert.notEqual(versions[0], versions[1]);
  for (const gameVersion of ['', '11.2.2', '11.2.2.1.1', '11.2.2.a', 'v11.2.2.1', '11.2.2.1 ', '011.2.2.1', null, 11221]) {
    const m = manifest({ gameVersion });
    assert.throws(() => assertManifest(m), /quests-v1/, JSON.stringify(gameVersion));
    assert.ok(!accepts(manifestRule, m), JSON.stringify(gameVersion));
  }
});

test('指针：清单路径必须与 dataVersion 对应', () => {
  const p = { formatVersion, dataVersion: zero, manifest: { path: `versions/${zero}/manifest.json`, bytes: 10, sha256: zero } };
  assertPointer(p);
  assert.throws(() => assertPointer({ ...p, manifest: { ...p.manifest, path: '../manifest.json' } }), /mismatch/);
  assert.throws(() => assertPointer({ ...p, extra: 1 }), /quests-v1/);
});

test('分片：空分片、重复编号、范围登记不符、未声明字段都被拒绝', () => {
  const row = validPackage.items[0];
  const doc = rows => ({ formatVersion, collection: 'items', rows });
  assertChunk('items', doc([row]), { count: 1, first: row.id, last: row.id });
  assert.throws(() => assertChunk('items', doc([])), /length/);
  assert.throws(() => assertChunk('items', doc([row, row])), /row order/);
  assert.throws(() => assertChunk('items', doc([row]), { count: 1, first: 1, last: 1 }), /range/);
  assert.throws(() => assertChunk('items', doc([{ ...row, _row_index: 0 }])), /undeclared/);
  assert.throws(() => assertChunk('items', { ...doc([row]), collection: 'quests' }), /invalid shard/);
  assert.throws(() => assertChunk('items', doc(Array.from({ length: pageSize + 1 }, (_, i) => ({ id: i + 1, name: 'x' })))), /length/);
});

test('生成文件未漂移，契约内容身份可复算', () => {
  execFileSync(process.execPath, ['contracts/quests-v1/build.mjs', '--check'], { stdio: 'pipe' });
  const out = JSON.parse(execFileSync(process.execPath, ['contracts/quests-v1/build.mjs', '--check'], { encoding: 'utf8' }));
  const inventory = out.files.map(name => `${hash(readFileSync(`contracts/quests-v1/${name}`))}  ${name}\n`).join('');
  assert.equal(out.sha256, hash(inventory));
  assert.deepEqual(out.files, [...out.files].sort());
  assert.equal(out.formatVersion, 'quests-v1');
});
