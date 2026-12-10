// 两侧共用校验：生产者验证导出文件，消费者验证读取结果。结构由 model.mjs 的描述符解释，业务规则写在本文件。
import { collections, collectionNames, Manifest, Pointer, formatVersion, pageSize, CATEGORY_TABLE, CATALOG_LAYOUT, ACTIVITY_CATEGORY, ROLE_ORDER, BOXES, ULV_SCALE } from './model.mjs';

export { formatVersion, pageSize, collections, collectionNames };
const own = (o, k) => Object.hasOwn(o, k);
const fail = message => { throw new Error(`quests-v1: ${message}`); };
const need = (condition, message) => { if (!condition) fail(message); };
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const ascending = values => values.every((v, i) => i === 0 || values[i - 1] < v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 等级段：下限不超过上限；scale 由 isUlvRaw 决定（0→level，1→transcend，其余读不出→unknown／null），不能自相矛盾。
function checkBand(band, at) {
  need(band.minLv <= band.maxLv, `${at}: levelBand minLv must not exceed maxLv`);
  const value = own(ULV_SCALE, band.isUlvRaw) ? ULV_SCALE[band.isUlvRaw] : null;
  need(same(band.scale, value === null ? { status: 'unknown', value: null } : { status: 'inferred', value }), `${at}: levelBand.scale must follow isUlvRaw (0 level, 1 transcend, else unknown)`);
}

// ---- 描述符解释 -------------------------------------------------------------------------------------------
const compiled = new WeakMap();
function predicate(s) {
  if (compiled.has(s)) return compiled.get(s);
  let test;
  if (s.enum) { const values = new Set(s.enum); test = v => values.has(v); }
  else if (s.anyOf) { const branches = s.anyOf.map(predicate); test = v => branches.some(fn => fn(v)); }
  else if (s.type === 'integer') test = v => Number.isSafeInteger(v) && v >= s.minimum && v <= s.maximum;
  else if (s.type === 'string') {
    const re = s.pattern ? new RegExp(s.pattern, 'u') : null;
    test = v => typeof v === 'string' && (s.minLength === undefined || [...v].length >= s.minLength) && (!re || re.test(v));
  } else if (s.type === 'null') test = v => v === null;
  else if (s.type === 'array') {
    const element = predicate(s.items);
    test = v => Array.isArray(v) && v.length >= (s.minItems ?? 0) && v.length <= (s.maxItems ?? Infinity) && v.every(element);
  } else if (s.type === 'object') {
    const fields = Object.entries(s.properties).map(([k, sub]) => [k, predicate(sub)]);
    test = v => isObject(v) && Object.keys(v).length === fields.length && fields.every(([k, check]) => own(v, k) && check(v[k]));
  } else fail('unsupported schema node');
  compiled.set(s, test);
  return test;
}

// 报告第一个不符合的字段路径；联合类型按 state／kind 标签选分支。
function explain(s, v, at) {
  if (s.anyOf) {
    if (isObject(v)) {
      const objects = s.anyOf.filter(branch => branch.type === 'object');
      const chosen = ['state', 'kind'].reduce((found, key) => found ?? objects.find(branch => branch.properties[key]?.enum?.includes(v[key])), undefined) ?? objects[0];
      if (chosen) return explain(chosen, v, at);
    }
    return at;
  }
  if (s.properties && isObject(v)) {
    for (const k of Object.keys(v)) if (!own(s.properties, k)) return `${at}.${k} (undeclared)`;
    for (const [k, sub] of Object.entries(s.properties)) if (!own(v, k) || !predicate(sub)(v[k])) return explain(sub, v[k], `${at}.${k}`);
  }
  if (s.items && Array.isArray(v)) {
    const i = v.findIndex(x => !predicate(s.items)(x));
    if (i >= 0) return explain(s.items, v[i], `${at}[${i}]`);
  }
  return at;
}
const shape = (schema, value, at) => { if (!predicate(schema)(value)) fail(`invalid field: ${explain(schema, value, at)}`); };

// ---- 清单与指针 -------------------------------------------------------------------------------------------
// dataVersion＝SHA256(UTF8(versionInput(manifest)))，由生产者计算、消费者复核。
export function versionInput(m) {
  return JSON.stringify([formatVersion, m.gameVersion, m.kind, m.scope, m.databaseSha256, m.archiveSha256, m.contractSha256,
    m.contractCommit, m.producerSha256, m.producerCommit, m.collections.map(c => [c.name, c.count,
      c.parts.map(p => [p.path, p.count, p.first, p.last, p.bytes, p.sha256])])]);
}

export function assertManifest(m) {
  shape(Manifest, m, '$manifest');
  if (m.kind === 'versioned-export') need(m.contractCommit && m.producerCommit, 'unfrozen versioned export');
  need(same(m.collections.map(c => c.name), collectionNames), 'collection inventory must list every collection once, sorted');
  for (const { name, count, parts } of m.collections) {
    let last = 0, total = 0;
    parts.forEach((p, j) => {
      need(p.path === `${name}/${j}.json` && p.first > last && p.last >= p.first && p.count <= pageSize && (j === parts.length - 1 || p.count === pageSize), `invalid shard index: ${name}/${j}`);
      last = p.last; total += p.count;
    });
    need(total === count, `coverage differs: ${name}`);
  }
  return m;
}

export function assertPointer(p) {
  shape(Pointer, p, '$pointer');
  need(p.manifest.path === `versions/${p.dataVersion}/manifest.json`, 'manifest path/version mismatch');
  return p;
}

// ---- 逐行业务规则 -----------------------------------------------------------------------------------------
const questCategories = new Set(CATEGORY_TABLE.filter(r => r[4] === 'quest').map(r => r[0]));
const categoryRule = (categories, at) => {
  need(ascending(categories), `${at}: categories must be ascending and unique`);
  need(categories.every(c => questCategories.has(c)), `${at}: point-mission categories cannot hold QUEST identities`);
};
const slotsAscending = (list, at) => need(ascending(list.map(x => x.slot)), `${at}: slots must be ascending and unique`);
const itemOf = ref => ref.state === 'resolved' ? ref.id : null;

function checkQuest(q) {
  const at = `quests/${q.id}`;
  categoryRule(q.categories, at);
  const { goals, conditions: c, rewards } = q;
  need((goals.completeness === 'withheld') === q.categories.includes(ACTIVITY_CATEGORY), `${at}: goals are withheld exactly for activity quests`);
  slotsAscending(goals.items, `${at}.goals`);
  need(ascending(goals.unparsedSlots) && goals.unparsedSlots.every(s => !goals.items.some(g => g.slot === s)), `${at}: unparsedSlots must be ascending and disjoint from parsed goals`);
  if (goals.completeness === 'complete') need(goals.items.length > 0 && goals.unparsedSlots.length === 0, `${at}: complete goals need parsed items and no unparsed slots`);
  if (goals.completeness === 'partial') need(goals.unparsedSlots.length > 0, `${at}: partial goals must name the unparsed slots`);
  if (goals.completeness === 'unconfigured' || goals.completeness === 'withheld') need(goals.items.length === 0 && goals.unparsedSlots.length === 0, `${at}: ${goals.completeness} goals carry nothing`);

  slotsAscending(q.acquisition, `${at}.acquisition`);
  slotsAscending(q.consumption, `${at}.consumption`);
  const paired = new Set();
  for (const e of q.consumption) {
    if (e.pairedGoalSlot === null) continue;
    const goal = goals.items.find(g => g.slot === e.pairedGoalSlot);
    need(goal?.kind === 'holdItem' && e.item.state === 'resolved' && goal.item.id === e.item.id && goal.count === e.count && !paired.has(goal.slot), `${at}: consumption pairs only with the same item and count of a hold goal`);
    paired.add(goal.slot);
  }

  if (c.level.state === 'range') need(c.level.max === null || c.level.max >= c.level.min, `${at}: level range is reversed`);
  if (c.transcend2.state === 'required') need(c.transcend2.value !== '0', `${at}: transcend2 0 means none`);
  if (c.classes.state === 'required') {
    need(c.classes.groups.every(g => g.classIds.length > 0 && ascending(g.classIds)) && ascending(c.classes.groups.map(g => g.registry === 'CLASS_REQ' ? 0 : 1)), `${at}: class groups`);
  }
  slotsAscending(c.learnedSkills, `${at}.learnedSkills`);
  slotsAscending(c.prerequisites, `${at}.prerequisites`);
  slotsAscending(c.completionLimits, `${at}.completionLimits`);
  need(new Set(c.prerequisites.map(p => p.questId)).size === c.prerequisites.length && c.prerequisites.every(p => p.questId !== q.id), `${at}: prerequisites are unique and never self`);
  need(c.completionLimits.every(l => l.self === (l.questId === q.id)), `${at}: completionLimits.self must match questId`);
  need(c.completionLimits.every(l => l.state === 'resolved' || l.self === false), `${at}: a quest cannot be missing itself`);

  need(ascending(q.giver.candidates.map(x => x.npcId)), `${at}: giver candidates must be ascending by NPC id, not merged`);
  need(ascending(q.dungeons.map(d => d.dungeonId)) && q.dungeons.every(d => ascending(d.basis.map(b => b === 'targetMonsterConfigured' ? 0 : 1))), `${at}: dungeons ascending and unique, basis unique`);
  need(ascending(q.successors.map(s => s.questId)) && q.successors.every(s => s.questId !== q.id && ascending(s.sources.map(x => x === 'prerequisite' ? 0 : 1))), `${at}: successors ascending, unique, never self`);
  need(!(q.chainId === null && (c.prerequisites.some(p => p.state === 'resolved') || q.successors.some(s => s.state === 'resolved'))), `${at}: a quest with chain edges needs chainId`);

  need(rewards.tiers.every((t, i) => t.rank === i + 1), `${at}: reward ranks are consecutive from 1`);
  for (const t of rewards.tiers) if (t.state === 'resolved') slotsAscending(t.items, `${at}.rewards.${t.rank}`);
}

function checkCatalog(row) {
  const layout = CATALOG_LAYOUT[row.id];
  need(layout, `catalogs/${row.id}: category has no catalog`);
  const [top, next] = layout;
  const leafRules = (g, kind, at, hasChildren) => {
    need(g.kind === kind, `${at}: expected kind ${kind}`);
    need(g.label.state !== 'chapter_row_missing' || kind === 'chapter', `${at}: chapter_row_missing only on chapters`);
    need((g.levelBand !== null) === (kind === 'levelBand'), `${at}: levelBand only on levelBand groups`);
    if (g.levelBand !== null) checkBand(g.levelBand, at);
    need(!(kind === 'activityKind') || g.label.state === 'text' && g.label.source === 'wiki-named', `${at}: activity kinds are Wiki-named`);
    need(ascending(g.classIds), `${at}: classIds ascending`);
    need(ascending(g.unresolvedQuestIds), `${at}: unresolvedQuestIds ascending`);
    if (hasChildren) need(g.members.length === 0, `${at}: a group with children holds no members`);
    need(new Set(g.members.map(m => m.questId)).size === g.members.length, `${at}: a quest appears once per group`);
    for (const m of g.members) {
      need((m.activity !== null) === (row.id === ACTIVITY_CATEGORY), `${at}: activity values only on activity members`);
      need(m.role === 'member' || (row.id === 4 && m.role === 'followUp'), `${at}: followUp only in class2`);
    }
  };
  row.groups.forEach((g, i) => {
    const at = `catalogs/${row.id}[${i}]`;
    leafRules(g, top, at, Boolean(next));
    if (next) g.children.forEach((child, j) => leafRules(child, next, `${at}.children[${j}]`, false));
    else need(g.children.length === 0, `${at}: no second level in this catalog`);
  });
}

function checkChain(row) {
  const at = `chains/${row.id}`;
  need(ascending(row.nodes), `${at}: nodes ascending`);
  const nodes = new Set(row.nodes), keys = new Set(), touched = new Set(), out = new Map(row.nodes.map(n => [n, []])), indegree = new Map(row.nodes.map(n => [n, 0]));
  let prev = null;
  for (const e of row.edges) {
    need(nodes.has(e.from) && nodes.has(e.to) && e.from !== e.to, `${at}: edge ends must be distinct nodes of the chain`);
    const key = `${e.from}>${e.to}`;
    need(!keys.has(key) && (prev === null || prev[0] < e.from || (prev[0] === e.from && prev[1] < e.to)), `${at}: edges ascending and unique`);
    need(ascending(e.sources.map(x => x === 'prerequisite' ? 0 : 1)), `${at}: edge sources`);
    keys.add(key); prev = [e.from, e.to]; touched.add(e.from); touched.add(e.to);
    out.get(e.from).push(e.to); indegree.set(e.to, indegree.get(e.to) + 1);
  }
  need(touched.size === nodes.size, `${at}: every node needs an edge`);
  // 连通（按无向）且无环。
  const seen = new Set([row.nodes[0]]), stack = [row.nodes[0]];
  const undirected = new Map(row.nodes.map(n => [n, []]));
  for (const e of row.edges) { undirected.get(e.from).push(e.to); undirected.get(e.to).push(e.from); }
  while (stack.length) for (const n of undirected.get(stack.pop())) if (!seen.has(n)) { seen.add(n); stack.push(n); }
  need(seen.size === nodes.size, `${at}: a chain is one connected group`);
  const ready = row.nodes.filter(n => indegree.get(n) === 0); let visited = 0;
  while (ready.length) { visited++; for (const n of out.get(ready.pop())) { indegree.set(n, indegree.get(n) - 1); if (indegree.get(n) === 0) ready.push(n); } }
  need(visited === nodes.size, `${at}: chains are acyclic`);
}

const rowChecks = {
  categories(row) {
    const expected = CATEGORY_TABLE[row.id - 1];
    need(expected && row.key === expected[1] && row.label === expected[2] && row.memberKind === expected[4] && row.browse === expected[5], `categories/${row.id}: fixed category table mismatch`);
    need(expected[3] === null ? row.labelSource.state === 'wiki-named' : row.labelSource.state === 'game-text' && row.labelSource.stringId === expected[3], `categories/${row.id}: label source mismatch`);
  },
  catalogs: checkCatalog,
  chains: checkChain,
  itemLinks(row) {
    const key = l => [l.questId, ROLE_ORDER.indexOf(l.role), l.rank ?? 0, l.slot];
    for (const l of row.links) need((l.role === 'reward') === (l.rank !== null), `itemLinks/${row.id}: rank only on reward links`);
    need(row.links.every((l, i) => i === 0 || compareKey(key(row.links[i - 1]), key(l)) < 0), `itemLinks/${row.id}: links ascending and unique`);
  },
  pointMissions(row) {
    const awaken = row.category === 10 || row.category === 11;
    need(awaken === (row.source === 'AWAKEN_MISSION') && (awaken ? row.page === row.category - 9 : row.page === null), `pointMissions/${row.id}: category/source/page mismatch`);
    slotsAscending(row.goals, `pointMissions/${row.id}`);
  },
  questIndex(row) {
    categoryRule(row.categories, `questIndex/${row.id}`);
    need(ascending(row.rewardItemIds), `questIndex/${row.id}: rewardItemIds ascending and unique`);
  },
  quests: checkQuest,
  activeChests(row) {
    need(row.boxes.every((b, i) => b.threshold === BOXES[i]), `activeChests/${row.id}: boxes must be 50/100/150/200`);
    checkBand(row.levelBand, `activeChests/${row.id}`);
    for (const b of row.boxes) need(ascending(b.items.map(x => x.slot)), `activeChests/${row.id}: item slots ascending`);
  },
};
function compareKey(a, b) { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; }

export function assertRow(name, row) {
  need(own(collections, name), `unknown collection: ${name}`);
  shape(collections[name], row, `${name}/${row?.id}`);
  rowChecks[name]?.(row);
  return row;
}

// 分片文件：{formatVersion, collection, rows}。descriptor 是清单里的分片登记。
export function assertChunk(name, doc, descriptor) {
  need(own(collections, name) && isObject(doc) && Object.keys(doc).length === 3 && doc.formatVersion === formatVersion && doc.collection === name && Array.isArray(doc.rows), `invalid shard: ${name}`);
  need(doc.rows.length > 0 && doc.rows.length <= pageSize, `invalid shard length: ${name}`);
  let prev = 0;
  for (const row of doc.rows) {
    assertRow(name, row);
    need(row.id > prev, `invalid row order: ${name}/${row.id}`);
    prev = row.id;
  }
  if (descriptor) need(descriptor.count === doc.rows.length && descriptor.first === doc.rows[0].id && descriptor.last === prev, `shard range differs: ${name}`);
  return doc;
}

// ---- 关系派生（任务侧与道具侧共用同一份事实）-----------------------------------------------------------------
// 返回每条“任务—道具”关系；itemLinks 集合必须与之逐条一致，道具详情的「关联任务」据此读取。
export function questItemFacts(q) {
  const facts = [];
  const add = (item, role, slot, count, rank = null) => { const id = itemOf(item); if (id !== null) facts.push({ itemId: id, questId: q.id, role, slot, count, rank }); };
  for (const e of q.acquisition) add(e.item, 'acquireOnAccept', e.slot, e.count);
  for (const g of q.goals.items) if (g.kind === 'holdItem' || g.kind === 'useItem') add(g.item, 'goal', g.slot, g.count);
  for (const e of q.consumption) add(e.item, 'consume', e.slot, e.count);
  for (const t of q.rewards.tiers) if (t.state === 'resolved') for (const e of t.items) add(e.item, 'reward', e.slot, e.count, t.rank);
  return facts;
}
const itemIdsIn = rows => {
  const ids = new Set();
  const visit = v => {
    if (Array.isArray(v)) v.forEach(visit);
    else if (isObject(v)) {
      if (v.state === 'resolved' && Number.isSafeInteger(v.id) && Object.keys(v).length === 2 && own(v, 'id')) ids.add(v.id);
      Object.values(v).forEach(visit);
    }
  };
  visit(rows);
  return ids;
};

// ---- 整包一致性 ------------------------------------------------------------------------------------------
// rows: { 集合名: 全部行(按 id 升序) }。生产者出口与测试用；消费者按需读取时只能验证已读部分。
export function assertPackage(rows) {
  for (const name of collectionNames) {
    need(Array.isArray(rows[name]), `missing collection: ${name}`);
    let prev = 0;
    for (const row of rows[name]) { assertRow(name, row); need(row.id > prev, `invalid row order: ${name}/${row.id}`); prev = row.id; }
  }
  need(same(rows.categories.map(c => c.id), CATEGORY_TABLE.map(r => r[0])), 'categories must be the 18 fixed rows');
  const quests = new Map(rows.quests.map(q => [q.id, q]));
  need(same(rows.questIndex.map(r => r.id), rows.quests.map(q => q.id)), 'questIndex must cover exactly the quests');
  const itemNames = new Set(rows.items.map(i => i.id));

  // 搜索索引与详情同口径。
  for (const index of rows.questIndex) {
    const q = quests.get(index.id);
    const rewardIds = [...new Set(q.rewards.tiers.flatMap(t => t.state === 'resolved' ? t.items.map(e => itemOf(e.item)).filter(id => id !== null) : []))].sort((a, b) => a - b);
    need(index.name === q.name && same(index.categories, q.categories) && index.chainId === q.chainId && same(index.purpose, q.purpose) && same(index.rewardItemIds, rewardIds), `questIndex/${index.id}: differs from quests`);
  }

  // 大类计数与目录。
  const catalogs = new Map(rows.catalogs.map(c => [c.id, c]));
  for (const category of rows.categories) {
    const memberCount = category.memberKind === 'quest' ? rows.quests.filter(q => q.categories.includes(category.id)).length : rows.pointMissions.filter(p => p.category === category.id).length;
    need(category.memberCount === memberCount, `categories/${category.id}: memberCount ${category.memberCount} != ${memberCount}`);
    const hasCatalog = category.browse === 'catalog' || category.browse === 'chainOrder';
    // 目录型大类有成员（或有断引用）才有目录行；空大类不造空目录。
    need((hasCatalog && (memberCount > 0 || category.unresolvedReferenceCount > 0)) === catalogs.has(category.id), `categories/${category.id}: catalog row presence`);
    if (!catalogs.has(category.id)) continue;
    const catalog = catalogs.get(category.id), found = new Set();
    let unresolved = 0;
    for (const g of catalog.groups) for (const leaf of [g, ...g.children]) {
      unresolved += leaf.unresolvedQuestIds.length;
      for (const id of leaf.unresolvedQuestIds) need(!quests.has(id), `catalogs/${category.id}: unresolved id ${id} exists`);
      for (const m of leaf.members) { need(quests.has(m.questId), `catalogs/${category.id}: member ${m.questId} not in quests`); found.add(m.questId); }
    }
    const expected = rows.quests.filter(q => q.categories.includes(category.id)).map(q => q.id);
    need(found.size === expected.length && expected.every(id => found.has(id)), `catalogs/${category.id}: members differ from quests of this category`);
    need(category.unresolvedReferenceCount === unresolved, `categories/${category.id}: unresolvedReferenceCount differs from catalog`);
  }

  // 引用闭合：resolved 必须在包里，missing 必须不在。
  for (const q of rows.quests) {
    const check = (id, state, at) => need(quests.has(id) === (state === 'resolved'), `quests/${q.id}: ${at} ${id} is ${state} but ${quests.has(id) ? 'exists' : 'absent'}`);
    q.conditions.prerequisites.forEach(p => check(p.questId, p.state, 'prerequisite'));
    q.conditions.completionLimits.forEach(l => check(l.questId, l.state, 'completionLimit'));
    q.successors.forEach(s => check(s.questId, s.state, 'successor'));
    for (const g of q.goals.items) if (g.kind === 'completeQuest') need(quests.has(g.questId), `quests/${q.id}: goal quest ${g.questId} absent`);
  }

  // 任务链：ordinal 编号、成员唯一、边与前置／后续逐条对应。
  const chainOf = new Map(), edges = new Map();
  need(rows.chains.every((c, i) => c.id === i + 1 && (i === 0 || rows.chains[i - 1].nodes[0] < c.nodes[0])), 'chains numbered 1..n in order of their smallest quest id');
  for (const chain of rows.chains) {
    for (const n of chain.nodes) { need(quests.has(n) && !chainOf.has(n), `chains/${chain.id}: node ${n} absent or in another chain`); chainOf.set(n, chain.id); }
    for (const e of chain.edges) edges.set(`${e.from}>${e.to}`, e.sources);
  }
  for (const q of rows.quests) need((chainOf.get(q.id) ?? null) === q.chainId, `quests/${q.id}: chainId differs from chains`);
  // successors 是出边的并集（前置反向 + 显式后续）；chains 的边必须与它逐条一致，且每条前置都有对应出边。
  const outgoing = new Map();
  for (const q of rows.quests) for (const s of q.successors) if (s.state === 'resolved') outgoing.set(`${q.id}>${s.questId}`, s.sources);
  need(outgoing.size === edges.size && [...outgoing].every(([key, sources]) => same(edges.get(key), sources)), 'chain edges differ from successors');
  const viaPrerequisite = new Set();
  for (const q of rows.quests) for (const p of q.conditions.prerequisites) {
    if (p.state !== 'resolved') continue;
    const key = `${p.questId}>${q.id}`;
    viaPrerequisite.add(key);
    need(outgoing.get(key)?.includes('prerequisite'), `quests/${q.id}: prerequisite ${p.questId} has no matching successor edge`);
  }
  for (const [key, sources] of outgoing) need(!sources.includes('prerequisite') || viaPrerequisite.has(key), `successor edge ${key} claims a prerequisite that does not exist`);

  // 道具字典与双向关系。
  const used = itemIdsIn([rows.quests.map(q => [q.goals, q.acquisition, q.consumption, q.rewards]), rows.pointMissions.map(p => p.goals), rows.activeChests]);
  for (const id of used) need(itemNames.has(id), `items: resolved item ${id} missing from the dictionary`);
  const facts = rows.quests.flatMap(questItemFacts).sort((a, b) => a.itemId - b.itemId || compareKey([a.questId, ROLE_ORDER.indexOf(a.role), a.rank ?? 0, a.slot], [b.questId, ROLE_ORDER.indexOf(b.role), b.rank ?? 0, b.slot]));
  const expectedLinks = [];
  for (const f of facts) {
    const last = expectedLinks.at(-1);
    const link = { questId: f.questId, role: f.role, slot: f.slot, count: f.count, rank: f.rank };
    if (last?.id === f.itemId) last.links.push(link); else expectedLinks.push({ id: f.itemId, links: [link] });
  }
  need(same(rows.itemLinks, expectedLinks), 'itemLinks differ from the relations derived from quests');
  return rows;
}
