import { I, nonneg, pos, between, S, NonEmpty, MapId, Null, Decimal, Dec2, Hash, Commit, enm, opt, union, list, obj, tag, define } from './shape.mjs';

export const formatVersion = 'quests-v1';
export const gameVersion = '11.2.1.1';
export const pageSize = 256;

// ---- 固定事实表（校验器按它核对，不是可配置项）----------------------------------------------------------
// [序号, 键, 标签, 游戏原文字符串编号(没有则为 null：Wiki 定名), 成员身份, 浏览方式]
export const CATEGORY_TABLE = [
  [1, 'main', '主线', 2300101, 'quest', 'catalog'],
  [2, 'side', '支线', 2300105, 'quest', 'catalog'],
  [3, 'class1', '一转', null, 'quest', 'chainOrder'],
  [4, 'class2', '二转', null, 'quest', 'chainOrder'],
  [5, 'awaken', '觉醒', null, 'quest', 'catalog'],
  [6, 'partner', '召唤兽激活', null, 'quest', 'catalog'],
  [7, 'legend1', '传奇1', null, 'quest', 'catalog'],
  [8, 'legend2', '传奇2', null, 'quest', 'catalog'],
  [9, 'relic', '圣石', null, 'quest', 'catalog'],
  [10, 'awakenPoint1', '觉醒1', null, 'pointMission', 'pointList'],
  [11, 'awakenPoint2', '觉醒2', null, 'pointMission', 'pointList'],
  [12, 'ultra', '超能', null, 'quest', 'catalog'],
  [13, 'ultraPoint', '超能点数', null, 'pointMission', 'pointList'],
  [14, 'everyday', '每日', 2300104, 'quest', 'pagedList'],
  [15, 'activity', '活跃', null, 'quest', 'catalog'],
  [16, 'field', '野外', null, 'quest', 'pagedList'],
  [17, 'tutorial', '教程', null, 'quest', 'pagedList'],
  [18, 'normal', '普通', null, 'quest', 'pagedList'],
];
export const ACTIVITY_CATEGORY = 15;
// 目录行（catalogs 集合）的分组层级：[顶层 kind, 下一层 kind | null]。没有列出的大类没有目录行。
export const CATALOG_LAYOUT = {
  1: ['chapter', 'section'], 2: ['chapter', 'section'], 3: ['chain', null], 4: ['chain', null], 5: ['route', null],
  6: ['partner', null], 7: ['class', 'legendChapter'], 8: ['class', 'legendChapter'], 9: ['relic', null],
  12: ['seal', null], 15: ['activityKind', 'levelBand'],
};
export const ROLE_ORDER = ['acquireOnAccept', 'goal', 'consume', 'reward'];
export const BOXES = [50, 100, 150, 200];

// ---- 共用类型 ---------------------------------------------------------------------------------------------
// 原文：present 带文字；empty 表示原文为空（不是“没有这回事”，也不补写）。
export const Text = define('Text', union(tag('present', { value: NonEmpty }), tag('empty', { value: Null })));
// 道具引用：resolved 命中本快照公开道具（名称看 items 集合）；missing 非零编号在道具表里不存在；
// excluded 被公开过滤、不暴露编号；unknown 槽里编号为 0 却有数量，来源不明。
export const ItemRef = define('ItemRef', union(tag('resolved', { id: pos }), tag('missing', { id: pos }), tag('excluded', { id: Null }), tag('unknown', { id: Null })));
export const ResolvedItem = define('ResolvedItem', tag('resolved', { id: pos }));
export const QuestRefState = enm('resolved', 'missing');
// 活跃等级段的尺度（wiki-data#66，`_IsULV`，169 行 0 反例，证据 inferred）：0＝角色等级段（60～300），
// 1＝超越等级段（0～10000，10000 表示不封顶）。原值之外的取值读不出，写 unknown／null；校验器核对与 isUlvRaw 一致。
export const ULV_SCALE = { 0: 'level', 1: 'transcend' };
export const LevelScale = define('LevelScale', union(
  obj({ status: enm('inferred'), value: enm('level', 'transcend') }),
  obj({ status: enm('unknown'), value: Null }),
));
// 同一任务可在两个尺度各有一行（如 24710123，共 22 个任务）：(minLv, maxLv) 在任务内不唯一，须连同 scale 一起看。
export const LevelBand = define('LevelBand', obj({ minLv: nonneg, maxLv: nonneg, isUlvRaw: nonneg, scale: LevelScale }));

// ---- 目标（R3：只放已证的 8 类；其余槽记入 unparsedSlots）--------------------------------------------------
const slot4 = between(1, 4);
export const Goal = define('Goal', union(
  obj({ slot: slot4, missionType: enm(1, 15), kind: enm('kill'), mobId: pos, mobName: NonEmpty, count: pos }),
  obj({ slot: slot4, missionType: enm(3), kind: enm('holdItem'), item: ResolvedItem, count: pos }),
  obj({ slot: slot4, missionType: enm(8, 13), kind: enm('useItem'), item: ResolvedItem, count: pos }),
  obj({ slot: slot4, missionType: enm(5, 16), kind: enm('event'), eventSource: enm('FLAG_INFO', 'FLAG_ACCOUNT'), eventId: pos, text: NonEmpty }),
  obj({ slot: slot4, missionType: enm(11), kind: enm('completeQuest'), questId: pos, count: pos }),
  obj({ slot: slot4, missionType: enm(12), kind: enm('reachLevel'), level: pos }),
  obj({ slot: slot4, missionType: enm(23), kind: enm('castSkill'), skillId: pos, skillName: NonEmpty }),
));
export const Goals = define('Goals', obj({
  // complete 每个配置槽都已解析；partial 有槽不能完整解析（页面写“部分目标暂无法完整解析”）；
  // unconfigured 没有任何配置槽；withheld 按用户裁决不解析（活跃任务）。
  completeness: enm('complete', 'partial', 'unconfigured', 'withheld'),
  items: list(Goal, { max: 4 }),
  unparsedSlots: list(slot4, { max: 4 }),
}));

// ---- 领取条件（R2）-----------------------------------------------------------------------------------------
const requirement = value => union(tag('required', { value }), tag('none', { value: Null }), tag('unknown', { value: Null }));
export const Conditions = define('Conditions', obj({
  // 1/3 等级：range 的 min≤300；原值下限 999（6,423 个任务，含倒序 96 槽）按裁决 withheld：不显示等级行，也不写“已停用”。
  level: union(tag('none'), tag('range', { min: between(0, 300), max: opt(nonneg) }), tag('withheld', { reason: enm('suspectedDisabledFloor') })),
  // 1/365：页面标签「级别」，与 level「等级」分开；读法状态恒为 ambiguous。
  rank: union(tag('none'), tag('range', { reading: enm('ambiguous'), min: nonneg, max: opt(nonneg) })),
  transcend1: requirement(pos),
  transcend2: requirement(Dec2),
  // 1/1：两组职业表按 OR；成员是职业编号，名称由其他资料包解析。
  classes: union(tag('none'), tag('required', { groups: list(obj({ registry: enm('CLASS_REQ', 'CLASS_REQ_CN'), groupId: pos, groupName: Text, classIds: list(pos) }), { min: 1, max: 2 }) })),
  // 8/1 家族等级范围；3/2 已学技能达到等级。
  familyLevel: union(tag('none'), tag('range', { min: nonneg, max: opt(nonneg) })),
  learnedSkills: list(obj({ slot: between(1, 5), skillId: pos, skillName: opt(NonEmpty), level: pos })),
  // 4/1 前置（V2>0、非自引用）。V2>1 的次数不进契约，只给前置。
  prerequisites: list(obj({ slot: between(1, 5), questId: pos, state: QuestRefState })),
  // 4/2：已完成次数 < limit（多为自身上限）。读法部分成立（客户端逻辑未核），页面是否展示未裁决。
  completionLimits: list(obj({ slot: between(1, 5), questId: pos, state: QuestRefState, limit: nonneg, self: enm(true, false) })),
}));

// ---- 领取方与提交方（R5：原地点文字；NPC 摆放带地图编号与地图名，不含链接）-----------------------------------------------------
// NPC 摆放坐标：MAPEVENT 中 _EventType=1 且 _EventTypeID 为该 NPC 编号的行，每处摆放一条，按 MAPEVENT._RowId 升序。
// 空数组＝NPC 有编号但没有摆放（页面写“—”），不是 (0, 0)。
// J#159（C19）：每处摆放带 mapId（"<Stage>-<Group>"，MAPEVENT._StageID／_MapGroupID，只作身份）与 mapName（场景名 WORLD_MAP_STAGE._Name，
// 与装扮页同一来源；没有场景行或名字不可见为 null，页面写“—”）。不带 _MapID（组内碎片号）；细分地图名不用、不回填。
// 不用 QUEST_PS._QuestNpc_X/Y（wiki-data#17：与 NPC 实际摆放冲突）。
export const NpcPosition = define('NpcPosition', obj({ mapId: MapId, mapName: opt(NonEmpty), x: I, y: I }));
export const Giver = define('Giver', obj({
  text: Text, // _NPC_Info1 原文字
  place: Text, // _Place_Info1 原地点文字
  // 经 NPC 任务菜单列表得到的候选；按 NPC 编号逐个列，不合并同名；没有候选只显示原文字，不推断领取方。
  candidates: list(obj({ npcId: pos, name: opt(NonEmpty), positions: list(NpcPosition) })),
}));
export const Submission = define('Submission', obj({
  text: Text, // _NPC_Info2 原文字
  place: Text, // _Place_Info2 原地点文字
  // unconfigured／missing 没有可查的 NPC，不带 positions；resolved 带 positions（可为空数组）。
  npc: union(tag('unconfigured', { id: Null, name: Null }), tag('resolved', { id: pos, name: opt(NonEmpty), positions: list(NpcPosition) }), tag('missing', { id: pos, name: Null })),
  remoteFlag: enm(0, 1), // _Complete_Remote 原值；游戏端执行语义未证
}));

// ---- 奖励（R4：只放已证的经验、Ely、道具与可选概率原值）-----------------------------------------------------
export const RewardItem = define('RewardItem', obj({ slot: between(1, 6), item: ItemRef, count: pos }));
export const Tier = define('Tier', union(
  obj({
    rank: between(1, 3), rewardId: pos, state: enm('resolved'),
    experience: opt(Decimal), // null＝配置为空，不是 0
    ely: opt(nonneg),
    probability: opt(pos), // _probability 非零才有；原值，单位未证，不换算
    items: list(RewardItem, { max: 6 }),
  }),
  obj({ rank: between(1, 3), rewardId: pos, state: enm('missing') }), // 奖励行不存在（26 档）：保留编号，不造内容
));
export const Rewards = define('Rewards', union(tag('unconfigured', { tiers: list(Tier, { max: 0 }) }), tag('configured', { tiers: list(Tier, { min: 1, max: 3 }) })));

// ---- 相关副本（R6）与后续 -----------------------------------------------------------------------------------
export const Dungeon = define('Dungeon', obj({ dungeonId: pos, name: NonEmpty, basis: list(enm('targetMonsterConfigured', 'requiredItemKnownDrop'), { min: 1, max: 2 }) }));
export const EdgeSource = enm('prerequisite', 'explicitNext');
export const Successor = define('Successor', obj({ questId: pos, state: QuestRefState, sources: list(EdgeSource, { min: 1, max: 2 }) }));

// ---- 集合 -------------------------------------------------------------------------------------------------
const row = fields => obj({ id: pos, ...fields });
const questIds = list(between(1, 18), { min: 1 });
const label = union(
  tag('text', { value: NonEmpty, source: enm('game-text', 'wiki-named') }),
  tag('chapter_row_missing', { value: Null }), // 天衍来客：节存在、章行缺失；不挂相邻章、不编章名
  tag('unnamed', { value: Null }),
);
export const Member = define('Member', obj({
  questId: pos,
  role: enm('member', 'followUp'), // followUp 只用于二转的直接后续（128201052）
  activity: opt(obj({ title: NonEmpty, activityValueRaw: nonneg, randomWeightRaw: nonneg })), // 只有活跃任务有
}));
export const Leaf = define('Leaf', obj({
  kind: enm('chapter', 'section', 'chain', 'route', 'partner', 'class', 'legendChapter', 'relic', 'seal', 'activityKind', 'levelBand'),
  number: opt(nonneg), // 章号／节号／活跃 _Quest_Type 等原值
  label,
  classIds: list(pos), // 适用职业编号（觉醒路线、传奇职业）；名称由其他资料包解析
  levelBand: opt(LevelBand),
  members: list(Member),
  unresolvedQuestIds: list(pos), // 目录指向但 QUEST 里没有的编号（传奇 7+7）；不是成员
}));
export const Group = define('Group', obj({
  kind: Leaf.properties.kind, number: Leaf.properties.number, label, classIds: Leaf.properties.classIds, levelBand: Leaf.properties.levelBand,
  members: Leaf.properties.members, unresolvedQuestIds: Leaf.properties.unresolvedQuestIds,
  children: list(Leaf),
}));

export const collections = {
  categories: obj({
    id: between(1, 18), key: enm(...CATEGORY_TABLE.map(r => r[1])), label: NonEmpty,
    labelSource: union(tag('game-text', { stringId: pos }), tag('wiki-named')),
    memberKind: enm('quest', 'pointMission'), browse: enm('catalog', 'chainOrder', 'pagedList', 'pointList'),
    memberCount: nonneg, unresolvedReferenceCount: nonneg,
  }),
  catalogs: row({ groups: list(Group, { min: 1 }) }),
  chains: row({
    nodes: list(pos, { min: 2, max: 256 }),
    edges: list(obj({ from: pos, to: pos, sources: list(EdgeSource, { min: 1, max: 2 }) }), { min: 1 }),
  }),
  items: row({ name: NonEmpty }),
  itemLinks: row({
    links: list(obj({ questId: pos, role: enm(...ROLE_ORDER), slot: between(1, 6), count: pos, rank: opt(between(1, 3)) }), { min: 1 }),
  }),
  pointMissions: row({
    category: enm(10, 11, 13), source: enm('AWAKEN_MISSION', 'ULTRA_MISSION'), rowId: nonneg, page: opt(enm(1, 2)),
    name: NonEmpty, description: Text,
    goals: list(union(
      obj({ slot: slot4, kind: enm('kill'), mobId: pos, mobName: NonEmpty, count: pos }),
      obj({ slot: slot4, kind: enm('holdItem'), item: ResolvedItem, count: pos }),
    ), { min: 1, max: 4 }),
    rewardPoints: pos,
  }),
  questIndex: row({
    name: NonEmpty, categories: questIds, chainId: opt(pos), purpose: Text,
    rewardItemIds: list(pos), // 本任务各档实际奖励里命中公开道具的编号，升序去重（奖励名搜索）
  }),
  quests: row({
    name: NonEmpty, categories: questIds, chainId: opt(pos),
    purpose: Text, note: Text, // note：QUEST_PS 的任务级补充说明；字面“0”视为未配置，记 empty
    conditions: Conditions, giver: Giver, goals: Goals,
    acquisition: list(obj({ slot: between(1, 2), item: ItemRef, count: pos }), { max: 2 }), // 领取所得
    consumption: list(obj({ slot: between(1, 5), item: ItemRef, count: pos, pairedGoalSlot: opt(slot4) }), { max: 5 }), // 提交消耗
    submission: Submission, cityNameRaw: opt(nonneg), // _City_Name 原值：名称证不出，不展示
    rewards: Rewards, dungeons: list(Dungeon), successors: list(Successor),
  }),
  activeChests: row({
    levelBand: LevelBand,
    boxes: list(obj({
      threshold: enm(...BOXES), // 活跃度档位
      items: list(obj({ slot: pos, item: ItemRef, count: pos })),
      experience: opt(Decimal), ely: opt(nonneg), familyPoints: opt(nonneg), // 礼盒里的经验点、ELY、家族点数也是奖励内容
    }), { min: 4, max: 4 }),
  }),
};
export const collectionNames = Object.keys(collections).sort();

// ---- 清单与指针 ----------------------------------------------------------------------------------------------
const part = obj({ path: NonEmpty, bytes: pos, sha256: Hash, count: pos, first: pos, last: pos });
export const Manifest = define('Manifest', obj({
  formatVersion: enm(formatVersion), dataVersion: Hash, gameVersion: enm(gameVersion),
  kind: enm('workspace-candidate', 'versioned-export'),
  scope: enm('full-public', 'producer-test-subset'),
  databaseSha256: Hash, archiveSha256: Hash, contractSha256: Hash, contractCommit: opt(Commit), producerSha256: Hash, producerCommit: opt(Commit),
  collections: list(obj({ name: enm(...collectionNames), count: nonneg, parts: list(part) })),
}));
export const Pointer = define('Pointer', obj({ formatVersion: enm(formatVersion), dataVersion: Hash, manifest: obj({ path: NonEmpty, bytes: pos, sha256: Hash }) }));
