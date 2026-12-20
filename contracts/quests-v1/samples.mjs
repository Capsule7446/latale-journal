// 契约自带的结构样本：只供校验器与类型测试，证明描述符能接受合法数据、拒绝典型错误。
// 编号取自资料仓库证据文档里的真实任务，文字一律是“样例·”占位，不含游戏描述；
// 这些不是游戏资料，不得进入可浏览包。可浏览正例须来自资料仓库同版本真实导出。
import { CATEGORY_TABLE } from './model.mjs';
import { questItemFacts } from './validate.mjs';

const text = value => ({ state: 'present', value });
const empty = { state: 'empty', value: null };
const resolved = id => ({ state: 'resolved', id });
const clone = value => structuredClone(value);
const label = value => ({ state: 'text', value, source: 'game-text' });
const unnamed = { state: 'unnamed', value: null };
const group = fields => ({ kind: 'chapter', number: null, label: unnamed, classIds: [], levelBand: null, members: [], unresolvedQuestIds: [], children: [], ...fields });
const leaf = fields => { const { children, ...rest } = group(fields); return rest; };
const member = (questId, extra = {}) => ({ questId, role: 'member', activity: null, ...extra });

const baseConditions = {
  level: { state: 'none' }, rank: { state: 'none' }, transcend1: { state: 'none', value: null }, transcend2: { state: 'none', value: null },
  classes: { state: 'none' }, familyLevel: { state: 'none' }, learnedSkills: [], prerequisites: [], completionLimits: [],
};
const baseQuest = id => ({
  id, name: `样例·任务${id}`, categories: [18], chainId: null, purpose: text('样例·说明'), note: empty,
  conditions: clone(baseConditions), giver: { text: empty, place: empty, candidates: [] },
  goals: { completeness: 'unconfigured', items: [], unparsedSlots: [] }, acquisition: [], consumption: [],
  submission: { text: empty, place: empty, npc: { state: 'unconfigured', id: null, name: null }, remoteFlag: 0 }, cityNameRaw: null,
  rewards: { state: 'unconfigured', tiers: [] }, dungeons: [], successors: [],
});
const event = (slot, eventId) => ({ slot, missionType: 5, kind: 'event', eventSource: 'FLAG_INFO', eventId, text: '样例·事件' });
const tier = (rank, fields = {}) => ({ rank, rewardId: 1000 + rank, state: 'resolved', experience: null, ely: null, probability: null, items: [], ...fields });

// 任务甲：几乎每个分支都用一遍（编号取真实任务 100310 的位置，内容为占位）。
const rich = {
  ...baseQuest(100310),
  conditions: {
    level: { state: 'withheld', reason: 'suspectedDisabledFloor' }, // 原值下限 999：不显示等级行
    rank: { state: 'range', reading: 'ambiguous', min: 51, max: 100 },
    transcend1: { state: 'required', value: 2000 }, transcend2: { state: 'none', value: null },
    classes: { state: 'required', groups: [
      { registry: 'CLASS_REQ', groupId: 1104, groupName: text('样例·职业组'), classIds: [1, 2] },
      { registry: 'CLASS_REQ_CN', groupId: 2037, groupName: empty, classIds: [3] }] },
    familyLevel: { state: 'range', min: 20, max: 30 },
    learnedSkills: [{ slot: 2, skillId: 4300020, skillName: null, level: 30 }],
    prerequisites: [{ slot: 3, questId: 114001385, state: 'missing' }], // 目标任务不存在：保留编号，不链接
    completionLimits: [{ slot: 5, questId: 100310, state: 'resolved', limit: 3, self: true }],
  },
  giver: { text: text('样例·领取文字'), place: text('样例·领取地点'), candidates: [
    { npcId: 103, name: text('样例·NPC').value, positions: [{ mapId: '198-0', mapName: '样例·场景甲', x: 120, y: 480 }, { mapId: '419-0', mapName: '样例·场景乙', x: 2210, y: 365 }] }, // 多处摆放：每处一条，按 MAPEVENT 行序，各带自己的地图
    { npcId: 2041, name: null, positions: [] }, // 有编号、没有摆放：空数组，不是 (0, 0)
    { npcId: 194001050, name: text('样例·NPC乙').value, positions: [{ mapId: '419-0', mapName: null, x: 640, y: 1355 }] }] }, // 一处摆放；地图名查不到为 null（页面写“—”），编号照给
  goals: { completeness: 'partial', unparsedSlots: [3], items: [
    { slot: 1, missionType: 3, kind: 'holdItem', item: resolved(1001), count: 1 },
    { slot: 2, missionType: 1, kind: 'kill', mobId: 810000292, mobName: '样例·怪物', count: 10 }] },
  acquisition: [{ slot: 1, item: resolved(1003), count: 1 }],
  consumption: [{ slot: 1, item: resolved(1001), count: 1, pairedGoalSlot: 1 }, { slot: 2, item: { state: 'unknown', id: null }, count: 1, pairedGoalSlot: null }],
  submission: { text: empty, place: text('样例·提交地点'), npc: { state: 'missing', id: 10020, name: null }, remoteFlag: 1 },
  cityNameRaw: 5,
  rewards: { state: 'configured', tiers: [
    tier(1, { experience: '2563533398.5', ely: 100000, probability: 300000, items: [{ slot: 1, item: resolved(1002), count: 1 }, { slot: 2, item: { state: 'excluded', id: null }, count: 2 }] }),
    { rank: 2, rewardId: 777, state: 'missing' }] },
  dungeons: [{ dungeonId: 5, name: '样例·副本', basis: ['targetMonsterConfigured', 'requiredItemKnownDrop'] }],
};
const chain = (id, extra) => ({ ...baseQuest(id), categories: [4], chainId: 1, goals: { completeness: 'complete', items: [event(1, 65)], unparsedSlots: [] }, ...extra });
const quests = [
  rich,
  chain(128201050, { successors: [{ questId: 128201051, state: 'resolved', sources: ['prerequisite'] }] }),
  chain(128201051, { conditions: { ...clone(baseConditions), level: { state: 'range', min: 200, max: null }, prerequisites: [{ slot: 3, questId: 128201050, state: 'resolved' }] },
    successors: [{ questId: 128201052, state: 'resolved', sources: ['prerequisite', 'explicitNext'] }] }),
  chain(128201052, { conditions: { ...clone(baseConditions), prerequisites: [{ slot: 3, questId: 128201051, state: 'resolved' }] },
    rewards: { state: 'configured', tiers: [tier(1, { ely: 10000000, experience: '20000000' })] } }),
  { ...baseQuest(154001001), categories: [7] },
  { ...baseQuest(241001045), categories: [15], goals: { completeness: 'withheld', items: [], unparsedSlots: [] }, rewards: { state: 'configured', tiers: [tier(1, { ely: 0 })] } },
  { ...baseQuest(901000001), categories: [1], goals: { completeness: 'complete', unparsedSlots: [], items: [{ slot: 1, missionType: 12, kind: 'reachLevel', level: 40 }] } },
  { ...baseQuest(902000001), categories: [2], goals: { completeness: 'complete', unparsedSlots: [], items: [
    { slot: 1, missionType: 23, kind: 'castSkill', skillId: 24720010, skillName: '样例·技能' }, { slot: 2, missionType: 11, kind: 'completeQuest', questId: 901000001, count: 1 }] } },
];

const pointMissions = [
  { id: 1, category: 10, source: 'AWAKEN_MISSION', rowId: 1, page: 1, name: '样例·觉醒1', description: empty, goals: [{ slot: 1, kind: 'holdItem', item: resolved(1001), count: 1 }], rewardPoints: 1 },
  { id: 2, category: 11, source: 'AWAKEN_MISSION', rowId: 2, page: 2, name: '样例·觉醒2', description: text('样例·说明'), goals: [{ slot: 1, kind: 'kill', mobId: 810000292, mobName: '样例·怪物', count: 1 }], rewardPoints: 1 },
  { id: 3, category: 13, source: 'ULTRA_MISSION', rowId: 100001, page: null, name: '样例·超能点数', description: empty, goals: [{ slot: 1, kind: 'kill', mobId: 810000292, mobName: '样例·怪物', count: 1 }], rewardPoints: 400 },
];
const catalogs = [
  { id: 1, groups: [group({ kind: 'chapter', number: 1, label: label('样例·章'), children: [leaf({ kind: 'section', number: 1, label: label('样例·节'), members: [member(901000001)] })] })] },
  { id: 2, groups: [group({ kind: 'chapter', number: 3, label: { state: 'chapter_row_missing', value: null }, children: [leaf({ kind: 'section', number: 58, label: label('样例·节'), members: [member(902000001)] })] })] },
  { id: 4, groups: [group({ kind: 'chain', members: [member(128201050), member(128201051), member(128201052, { role: 'followUp' })] })] },
  { id: 7, groups: [group({ kind: 'class', classIds: [82], children: [leaf({ kind: 'legendChapter', number: 1, label: label('样例·章节'), members: [member(154001001)], unresolvedQuestIds: [154001035] })] })] },
  { id: 15, groups: [group({ kind: 'activityKind', number: 16, label: { state: 'text', value: '样例·活跃种类', source: 'wiki-named' }, children: [
    leaf({ kind: 'levelBand', levelBand: { minLv: 60, maxLv: 100, isUlvRaw: 0, scale: { status: 'inferred', value: 'level' } }, members: [member(241001045, { activity: { title: '样例·短标题', activityValueRaw: 200, randomWeightRaw: 20 } })] })] })] },
];
const chains = [{ id: 1, nodes: [128201050, 128201051, 128201052], edges: [
  { from: 128201050, to: 128201051, sources: ['prerequisite'] }, { from: 128201051, to: 128201052, sources: ['prerequisite', 'explicitNext'] }] }];
const items = [{ id: 1001, name: '样例·道具甲' }, { id: 1002, name: '样例·道具乙' }, { id: 1003, name: '样例·道具丙' }];
const activeChests = [{ id: 1, levelBand: { minLv: 60, maxLv: 100, isUlvRaw: 0, scale: { status: 'inferred', value: 'level' } }, boxes: [50, 100, 150, 200].map(threshold => ({
  threshold, items: threshold === 150 ? [{ slot: 1, item: resolved(1002), count: 1 }, { slot: 2, item: resolved(1003), count: 5 }] : [],
  experience: threshold === 150 ? '13500000' : null, ely: threshold === 150 ? 375000 : null, familyPoints: threshold === 150 ? 20000 : null })) }];

// 派生集合：索引、道具关系、大类计数都由样本推出，保证整包一致。
const questIndex = quests.map(q => ({ id: q.id, name: q.name, categories: q.categories, chainId: q.chainId, purpose: q.purpose,
  rewardItemIds: [...new Set(q.rewards.tiers.flatMap(t => t.state === 'resolved' ? t.items.filter(e => e.item.state === 'resolved').map(e => e.item.id) : []))].sort((a, b) => a - b) }));
const itemLinks = [];
for (const f of quests.flatMap(questItemFacts).sort((a, b) => a.itemId - b.itemId || a.questId - b.questId || ['acquireOnAccept', 'goal', 'consume', 'reward'].indexOf(a.role) - ['acquireOnAccept', 'goal', 'consume', 'reward'].indexOf(b.role) || (a.rank ?? 0) - (b.rank ?? 0) || a.slot - b.slot)) {
  const link = { questId: f.questId, role: f.role, slot: f.slot, count: f.count, rank: f.rank };
  if (itemLinks.at(-1)?.id === f.itemId) itemLinks.at(-1).links.push(link); else itemLinks.push({ id: f.itemId, links: [link] });
}
const unresolvedOf = id => catalogs.find(c => c.id === id)?.groups.flatMap(g => [g, ...g.children]).reduce((n, g) => n + g.unresolvedQuestIds.length, 0) ?? 0;
const categories = CATEGORY_TABLE.map(([id, key, name, stringId, memberKind, browse]) => ({
  id, key, label: name, labelSource: stringId === null ? { state: 'wiki-named' } : { state: 'game-text', stringId }, memberKind, browse,
  memberCount: memberKind === 'quest' ? quests.filter(q => q.categories.includes(id)).length : pointMissions.filter(p => p.category === id).length,
  unresolvedReferenceCount: unresolvedOf(id),
}));

// 整包合法样本：assertPackage 必须通过。键为集合名。
export const validPackage = { activeChests, catalogs, categories, chains, itemLinks, items, pointMissions, questIndex, quests };
// 每个集合一行代表样本（assertRow）。
export const validSamples = Object.fromEntries(Object.entries(validPackage).map(([name, rows]) => [name, rows[0]]));

const withQuest = (change, base = rich) => { const q = clone(base); change(q); return q; };
// 补充合法变体：各种“没有／未知／未配置”的表达。
export const validVariants = [
  { collection: 'quests', why: '无任何限制、无奖励配置：全部为 none／unconfigured／空数组，页面整块隐藏', row: baseQuest(1) },
  { collection: 'quests', why: '等级只有下限（V2 为 0 或空＝无上限）', row: withQuest(q => { q.conditions.level = { state: 'range', min: 60, max: null }; }) },
  { collection: 'quests', why: '1/365 级别无上限也保持 ambiguous', row: withQuest(q => { q.conditions.rank = { state: 'range', reading: 'ambiguous', min: 999, max: null }; }) },
  { collection: 'quests', why: '超越Ⅱ带两位小数', row: withQuest(q => { q.conditions.transcend2 = { state: 'required', value: '12.5' }; }) },
  { collection: 'quests', why: '经验为 0 与经验为空分开', row: withQuest(q => { q.rewards.tiers[0].experience = '0'; q.rewards.tiers[0].ely = 0; }) },
  { collection: 'quests', why: '道具槽未知（编号 0 却有数量）', row: withQuest(q => { q.acquisition = [{ slot: 1, item: { state: 'unknown', id: null }, count: 1 }]; }) },
  { collection: 'quests', why: '概率原值缺省为 null（0 不展示）', row: withQuest(q => { q.rewards.tiers[0].probability = null; }) },
  { collection: 'catalogs', why: '同一任务在两个尺度各有一行：(minLv, maxLv) 相同、scale 不同的等级段并存，成员不假定等级范围唯一', row: { ...clone(catalogs.find(c => c.id === 15)), groups: [group({ kind: 'activityKind', number: 16, label: { state: 'text', value: '样例·活跃种类', source: 'wiki-named' }, children: [
    leaf({ kind: 'levelBand', levelBand: { minLv: 60, maxLv: 100, isUlvRaw: 0, scale: { status: 'inferred', value: 'level' } }, members: [member(241001045, { activity: { title: '样例·短标题', activityValueRaw: 200, randomWeightRaw: 20 } })] }),
    leaf({ kind: 'levelBand', levelBand: { minLv: 60, maxLv: 100, isUlvRaw: 1, scale: { status: 'inferred', value: 'transcend' } }, members: [member(241001045, { activity: { title: '样例·短标题', activityValueRaw: 200, randomWeightRaw: 20 } })] })] })] } },
  { collection: 'catalogs', why: '超越等级段不封顶：maxLv 10000（原值）', row: { ...clone(catalogs.find(c => c.id === 15)), groups: [group({ kind: 'activityKind', number: 16, label: { state: 'text', value: '样例·活跃种类', source: 'wiki-named' }, children: [
    leaf({ kind: 'levelBand', levelBand: { minLv: 0, maxLv: 10000, isUlvRaw: 1, scale: { status: 'inferred', value: 'transcend' } }, members: [member(241001045, { activity: { title: '样例·短标题', activityValueRaw: 200, randomWeightRaw: 20 } })] })] })] } },
  { collection: 'catalogs', why: 'isUlvRaw 读不出（0／1 之外）：scale 为 unknown／null，不猜', row: { ...clone(catalogs.find(c => c.id === 15)), groups: [group({ kind: 'activityKind', number: 16, label: { state: 'text', value: '样例·活跃种类', source: 'wiki-named' }, children: [
    leaf({ kind: 'levelBand', levelBand: { minLv: 60, maxLv: 100, isUlvRaw: 2, scale: { status: 'unknown', value: null } }, members: [member(241001045, { activity: { title: '样例·短标题', activityValueRaw: 200, randomWeightRaw: 20 } })] })] })] } },
  { collection: 'activeChests', why: '超越等级段的宝箱：scale 为 transcend', row: { ...clone(activeChests[0]), id: 2, levelBand: { minLv: 0, maxLv: 10000, isUlvRaw: 1, scale: { status: 'inferred', value: 'transcend' } } } },
  { collection: 'quests', why: '提交 NPC 已解析、一处摆放', row: withQuest(q => { q.submission.npc = { state: 'resolved', id: 194001050, name: '样例·NPC乙', positions: [{ mapId: '419-0', mapName: '样例·场景乙', x: 640, y: 1355 }] }; }) },
  { collection: 'quests', why: '提交 NPC 已解析、没有摆放：空数组（页面写“—”）', row: withQuest(q => { q.submission.npc = { state: 'resolved', id: 24710002, name: null, positions: [] }; }) },
  { collection: 'quests', why: '提交 NPC 已解析、多处摆放', row: withQuest(q => { q.submission.npc = { state: 'resolved', id: 103, name: '样例·NPC', positions: [{ mapId: '198-0', mapName: '样例·场景甲', x: 120, y: 480 }, { mapId: '198-0', mapName: '样例·场景甲', x: 2210, y: 365 }] }; }) },
];

// 典型错误：每条都必须被 assertRow 拒绝。
export const invalidSamples = [
  { collection: 'quests', why: '等级下限 999 必须是 withheld，不能写成 range', row: withQuest(q => { q.conditions.level = { state: 'range', min: 999, max: 0 }; }) },
  { collection: 'quests', why: 'withheld 不带原值', row: withQuest(q => { q.conditions.level = { state: 'withheld', reason: 'suspectedDisabledFloor', min: 999 }; }) },
  { collection: 'quests', why: '前置只给任务，不给次数', row: withQuest(q => { q.conditions.prerequisites = [{ slot: 3, questId: 5, state: 'resolved', count: 3 }]; }) },
  { collection: 'quests', why: '1/365 的读法状态只能是 ambiguous', row: withQuest(q => { q.conditions.rank = { state: 'range', reading: 'success', min: 1, max: 2 }; }) },
  { collection: 'quests', why: '等级范围倒序', row: withQuest(q => { q.conditions.level = { state: 'range', min: 80, max: 60 }; }) },
  { collection: 'quests', why: '候选类型（如 Type2 地图事件）不是目标种类', row: withQuest(q => { q.goals.items.push({ slot: 4, missionType: 2, kind: 'mapEvent', eventId: 6000429 }); }) },
  { collection: 'quests', why: '活跃任务目标必须 withheld', row: withQuest(q => { q.categories = [15]; }) },
  { collection: 'quests', why: '非活跃任务不能 withheld', row: withQuest(q => { q.goals = { completeness: 'withheld', items: [], unparsedSlots: [] }; }) },
  { collection: 'quests', why: 'partial 必须说明未解析的槽', row: withQuest(q => { q.goals.unparsedSlots = []; }) },
  { collection: 'quests', why: 'complete 不能留未解析槽', row: withQuest(q => { q.goals.completeness = 'complete'; }) },
  { collection: 'quests', why: '提交消耗只能与同道具同数量的所需道具目标配对', row: withQuest(q => { q.consumption[0].count = 2; }) },
  { collection: 'quests', why: '概率 0 不展示：必须是 null', row: withQuest(q => { q.rewards.tiers[0].probability = 0; }) },
  { collection: 'quests', why: '概率是原值整数，不是百分比字符串', row: withQuest(q => { q.rewards.tiers[0].probability = '30%'; }) },
  { collection: 'quests', why: '缺失的奖励档不带内容', row: withQuest(q => { q.rewards.tiers[1].items = []; }) },
  { collection: 'quests', why: '经验是十进制字符串，不是浮点数', row: withQuest(q => { q.rewards.tiers[0].experience = 2563533398.5; }) },
  { collection: 'quests', why: '档位必须从 1 连续', row: withQuest(q => { q.rewards.tiers[1].rank = 3; }) },
  { collection: 'quests', why: '地点只放原文字，不含地图名', row: withQuest(q => { q.giver.place = { state: 'present', value: '样例', mapName: '样例·场景' }; }) },
  { collection: 'quests', why: '领取候选 NPC 按编号升序、不合并', row: withQuest(q => { q.giver.candidates.reverse(); }) },
  { collection: 'quests', why: '候选 NPC 字段是 npcId／name，不是原表列', row: withQuest(q => { q.giver.candidates[0] = { npc_id: 103, name: 'x' }; }) },
  { collection: 'activeChests', why: '等级段必须带 scale', row: (() => { const r = clone(activeChests[0]); delete r.levelBand.scale; return r; })() },
  { collection: 'activeChests', why: 'scale 的 inferred 必须有取值，不能是 null', row: (() => { const r = clone(activeChests[0]); r.levelBand.scale = { status: 'inferred', value: null }; return r; })() },
  { collection: 'activeChests', why: 'scale 的 unknown 不带取值', row: (() => { const r = clone(activeChests[0]); r.levelBand.scale = { status: 'unknown', value: 'level' }; return r; })() },
  { collection: 'activeChests', why: 'scale 取值只有 level／transcend，不写“普通”', row: (() => { const r = clone(activeChests[0]); r.levelBand.scale = { status: 'inferred', value: 'normal' }; return r; })() },
  { collection: 'activeChests', why: 'scale 必须与 isUlvRaw 一致：0 是 level，不能标 transcend', row: (() => { const r = clone(activeChests[0]); r.levelBand.scale = { status: 'inferred', value: 'transcend' }; return r; })() },
  { collection: 'activeChests', why: 'isUlvRaw 为 1 却标 unknown：已能读出就不写未知', row: (() => { const r = clone(activeChests[0]); r.levelBand.isUlvRaw = 1; r.levelBand.scale = { status: 'unknown', value: null }; return r; })() },
  { collection: 'activeChests', why: 'isUlvRaw 为 2 读不出，不能猜成 level', row: (() => { const r = clone(activeChests[0]); r.levelBand.isUlvRaw = 2; return r; })() },
  { collection: 'activeChests', why: '等级段下限不超过上限', row: (() => { const r = clone(activeChests[0]); r.levelBand.minLv = 101; return r; })() },
  { collection: 'catalogs', why: '目录等级段同样必须与 isUlvRaw 一致', row: { ...clone(catalogs.find(c => c.id === 15)), groups: [group({ kind: 'activityKind', number: 16, label: { state: 'text', value: '样例·活跃种类', source: 'wiki-named' }, children: [leaf({ kind: 'levelBand', levelBand: { minLv: 60, maxLv: 100, isUlvRaw: 1, scale: { status: 'inferred', value: 'level' } }, members: [member(241001045, { activity: { title: 'x', activityValueRaw: 1, randomWeightRaw: 1 } })] })] })] } },
  { collection: 'quests', why: '领取候选必须带 positions（没有摆放写空数组，不省略）', row: withQuest(q => { delete q.giver.candidates[0].positions; }) },
  { collection: 'quests', why: '摆放必须带 mapId（地图名查不到可为 null，编号不能省）', row: withQuest(q => { delete q.giver.candidates[0].positions[0].mapId; }) },
  { collection: 'quests', why: '摆放必须带 mapName（查不到写 null，不省略）', row: withQuest(q => { delete q.giver.candidates[0].positions[0].mapName; }) },
  { collection: 'quests', why: 'mapId 是“<Stage>-<Group>”规范数字串，不接受前导零或原键写法', row: withQuest(q => { q.giver.candidates[0].positions[0].mapId = '198-00'; }) },
  { collection: 'quests', why: 'mapId 是字符串，不是数字', row: withQuest(q => { q.giver.candidates[0].positions[0].mapId = 198; }) },
  { collection: 'quests', why: 'mapName 不写空串（查不到用 null）', row: withQuest(q => { q.giver.candidates[0].positions[0].mapName = ''; }) },
  { collection: 'quests', why: '摆放不带 _MapID（组内碎片号）', row: withQuest(q => { q.giver.candidates[0].positions[0].mapPiece = 0; }) },
  { collection: 'quests', why: '坐标未知不写 null：没有摆放用空数组', row: withQuest(q => { q.giver.candidates[0].positions = [{ mapId: '198-0', mapName: null, x: null, y: null }]; }) },
  { collection: 'quests', why: '坐标是整数，不是字符串', row: withQuest(q => { q.giver.candidates[0].positions[0].x = '640'; }) },
  { collection: 'quests', why: '摆放缺 y', row: withQuest(q => { q.giver.candidates[0].positions = [{ mapId: '419-0', mapName: null, x: 640 }]; }) },
  { collection: 'quests', why: '已解析的提交 NPC 必须带 positions', row: withQuest(q => { q.submission.npc = { state: 'resolved', id: 194001050, name: null }; }) },
  { collection: 'quests', why: '定义缺失的提交 NPC 没有可查摆放，不带 positions', row: withQuest(q => { q.submission.npc.positions = []; }) },
  { collection: 'quests', why: '未配置的提交 NPC 不带 positions', row: withQuest(q => { q.submission.npc = { state: 'unconfigured', id: null, name: null, positions: [] }; }) },
  { collection: 'quests', why: '未配置的提交 NPC 不带编号', row: withQuest(q => { q.submission.npc = { state: 'unconfigured', id: 5, name: null }; }) },
  { collection: 'quests', why: '原文 present 不能是空串（空原文用 empty）', row: withQuest(q => { q.purpose = { state: 'present', value: '' }; }) },
  { collection: 'quests', why: '不收未证的原表字段（如 _Quest_Kind）', row: withQuest(q => { q.questKind = 3; }) },
  { collection: 'quests', why: '任务必须至少属于一个大类', row: withQuest(q => { q.categories = []; }) },
  { collection: 'quests', why: '点数任务大类不能挂在 QUEST 身份上', row: withQuest(q => { q.categories = [10]; }) },
  { collection: 'quests', why: '有链边的任务必须有 chainId', row: withQuest(q => { q.successors = [{ questId: 6, state: 'resolved', sources: ['explicitNext'] }]; }) },
  { collection: 'quests', why: '完成次数限制的 self 标记必须与编号一致', row: withQuest(q => { q.conditions.completionLimits[0].self = false; }) },
  { collection: 'categories', why: '大类表固定：标签不得改写', row: { ...categories[0], label: '主线任务' } },
  { collection: 'categories', why: '主线的名称来源是游戏原文 2300101，不是 Wiki 定名', row: { ...categories[0], labelSource: { state: 'wiki-named' } } },
  { collection: 'catalogs', why: 'chapter_row_missing 只用于章', row: { ...clone(catalogs[0]), groups: [group({ kind: 'chapter', number: 1, label: label('样例'), children: [leaf({ kind: 'section', label: { state: 'chapter_row_missing', value: null } })] })] } },
  { collection: 'catalogs', why: '活跃任务的活跃值只能挂在活跃目录上', row: { ...clone(catalogs[0]), groups: [group({ kind: 'chapter', children: [leaf({ kind: 'section', members: [member(1, { activity: { title: 'x', activityValueRaw: 1, randomWeightRaw: 1 } })] })] })] } },
  { collection: 'catalogs', why: '有子分组的分组不直接挂成员', row: { ...clone(catalogs[0]), groups: [group({ kind: 'chapter', members: [member(1)], children: [leaf({ kind: 'section' })] })] } },
  { collection: 'catalogs', why: '没有目录的大类不能有目录行', row: { ...clone(catalogs[0]), id: 14 } },
  { collection: 'chains', why: '任务链至少两个节点', row: { id: 1, nodes: [5], edges: [{ from: 5, to: 5, sources: ['prerequisite'] }] } },
  { collection: 'chains', why: '任务链必须无环', row: { id: 1, nodes: [5, 6], edges: [{ from: 5, to: 6, sources: ['prerequisite'] }, { from: 6, to: 5, sources: ['explicitNext'] }] } },
  { collection: 'itemLinks', why: '只有奖励关系带档位', row: { id: 1001, links: [{ questId: 1, role: 'goal', slot: 1, count: 1, rank: 1 }] } },
  { collection: 'itemLinks', why: '角色只有四种，持有要求等未证角色不收', row: { id: 1001, links: [{ questId: 1, role: 'holdRequirement', slot: 1, count: 1, rank: null }] } },
  { collection: 'pointMissions', why: '觉醒1 必须是 Page1', row: { ...pointMissions[0], page: 2 } },
  { collection: 'pointMissions', why: '点数任务与 QUEST 身份分开：不得带 questId', row: { ...pointMissions[2], questId: 100001 } },
  { collection: 'activeChests', why: '宝箱固定 50/100/150/200 四档', row: { ...clone(activeChests[0]), boxes: clone(activeChests[0].boxes).reverse() } },
  { collection: 'activeChests', why: '礼盒奖励的经验、ELY、家族点数不能缺字段', row: (() => { const row = clone(activeChests[0]); delete row.boxes[0].familyPoints; return row; })() },
  { collection: 'questIndex', why: '奖励道具编号升序去重', row: { ...clone(questIndex[0]), rewardItemIds: [1002, 1001] } },
];

// 整包错误：对合法样本做一处破坏，assertPackage 必须拒绝。
export const invalidPackages = [
  { why: '索引与详情不一致', mutate: rows => { rows.questIndex[0].name = '样例·改名'; } },
  { why: '大类计数不符', mutate: rows => { rows.categories[17].memberCount += 1; } },
  { why: '目录成员与大类归属不符', mutate: rows => { rows.catalogs[0].groups[0].children[0].members = []; } },
  { why: '前置 resolved 但目标不在包内', mutate: rows => { rows.quests[0].conditions.prerequisites[0].state = 'resolved'; rows.quests[0].chainId = 1; rows.questIndex[0].chainId = 1; } },
  { why: '前置 missing 但目标其实存在', mutate: rows => { rows.quests[0].conditions.prerequisites[0].questId = 128201050; } },
  { why: '任务链边与后续不一致', mutate: rows => { rows.chains[0].edges[0].sources = ['explicitNext']; } },
  { why: 'chainId 与任务链不一致', mutate: rows => { rows.quests[1].chainId = 2; rows.questIndex[1].chainId = 2; } },
  { why: '道具字典缺条目', mutate: rows => { rows.items = rows.items.filter(i => i.id !== 1002); } },
  { why: '道具关系与任务详情不一致', mutate: rows => { rows.itemLinks[0].links[0].count += 1; } },
  { why: '未解析目录编号其实存在', mutate: rows => { rows.catalogs[3].groups[0].children[0].unresolvedQuestIds = [100310]; rows.categories[6].unresolvedReferenceCount = 1; } },
  { why: '缺少集合', mutate: rows => { delete rows.chains; } },
];
