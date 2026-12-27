import economy from './economy.mjs';
import enchant from './enchant.mjs';
import growth from './growth.mjs';
import world from './world.mjs';
import systems from './systems.mjs';
import { I, S, obj, opt, enm, list, item } from './shape.mjs';

export const formatVersion = 'reading-rules-v1';
export const pageSize = 1024;
// R2：单行体积差异极大的集合（itemUses 的行从 154 B 到 232 KB，固定 1024 行时单页最大 4.9 MB）改按字节分页：
// 每页取尽可能多的连续行，直到再加一行就超过 1 MiB 文件长度或满 1024 行；至少一行。其余集合仍是「除末页外每页满 1024 行」。
export const pageByteLimit = 1024 * 1024;
// R3：petPotentials（约 10 MB）、petFormationLinks（1.4 MB）、beautyStyles（1.05 MB）固定 1024 行会超 1 MiB，同样按字节分页。
export const byteBoundedCollections = Object.freeze(['itemUses', 'petPotentials', 'petFormationLinks', 'beautyStyles']);
const own = (o, k) => Object.hasOwn(o, k);
function requireValue(condition, message) { if (!condition) throw new Error(`reading-rules: ${message}`); }
export const collections = { publicItems: obj({ id: I, name: S }) };
for (const domain of [economy, enchant, growth, world, systems]) {
  for (const [key, schema] of Object.entries(domain)) {
    requireValue(/^[a-z][a-zA-Z0-9]*$/.test(key) && !own(collections, key) && schema.properties?.id, `invalid collection ${key}`);
    collections[key] = schema;
  }
}
export const collectionNames = Object.keys(collections).sort();
const nonnegative = { ...I, minimum: 0 }, positive = { ...I, minimum: 1 };
const sha = { type: 'string', pattern: '^[a-f0-9]{64}$' }, commit = { type: 'string', pattern: '^[a-f0-9]{40}$' };
// 游戏版本号取资料输入基线的版本，契约不写死具体值：四段十进制数字（如 11.2.2.1），每段无前导零。
const gameVersion = { type: 'string', pattern: '^(0|[1-9][0-9]*)(\\.(0|[1-9][0-9]*)){3}$' };
const part = obj({ path: S, bytes: positive, sha256: sha, count: positive, first: nonnegative, last: nonnegative });
export const manifestShape = obj({ formatVersion: enm(formatVersion), dataVersion: sha, gameVersion,
  kind: enm('workspace-candidate', 'versioned-export'), databaseSha256: sha, archiveSha256: sha,
  contractSha256: sha, contractCommit: opt(commit), producerSha256: sha, producerCommit: opt(commit),
  // J#95：装扮六类的「列出款数」（口径见 README 的 J#95 一节）。伤害数字与脚底特效同属 decorations，故不能用集合行数代替。
  listedCounts: obj({ damage: nonnegative, footEffect: nonnegative, card: nonnegative, mount: nonnegative, motion: nonnegative, weaponSkin: nonnegative }),
  collections: list(obj({ name: enm(...collectionNames), count: nonnegative, parts: list(part) })) });
// 列出款数对应的集合：每类的列出款数不会超过它所读集合的总行数（伤害数字＋脚底特效合计不超过 decorations）。
const listedSources = { decorations: ['damage', 'footEffect'], nameCardAppearances: ['card'], mountAppearances: ['mount'], motionDecorations: ['motion'], weaponAppearances: ['weaponSkin'] };
export const chunkShape = name => obj({ formatVersion: enm(formatVersion), collection: enm(name), rows: list(collections[name]) });

const compiled = new WeakMap();
function predicate(s) {
  if (compiled.has(s)) return compiled.get(s);
  let test;
  if (s.enum) { const values = new Set(s.enum); test = v => values.has(v); }
  else if (s.anyOf) { const choices = s.anyOf.map(predicate); test = v => choices.some(fn => fn(v)); }
  else if (s.type === 'integer') test = v => Number.isSafeInteger(v) && v >= s.minimum && v <= s.maximum;
  else if (s.type === 'number') test = Number.isFinite;
  else if (s.type === 'string') { const re = s.pattern ? new RegExp(s.pattern) : null; test = v => typeof v === 'string' && (!re || re.test(v)); }
  else if (s.type === 'boolean') test = v => typeof v === 'boolean';
  else if (s.type === 'null') test = v => v === null;
  else if (s.type === 'array') { const element = predicate(s.items), min = s.minItems ?? 0; test = v => Array.isArray(v) && v.length >= min && v.every(element); }
  else if (s.type === 'object') {
    const fields = Object.entries(s.properties).map(([k, sub]) => [k, predicate(sub)]);
    test = v => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === fields.length && fields.every(([k, check]) => own(v, k) && check(v[k]));
  } else throw new Error('reading-rules: unsupported schema node');
  compiled.set(s, test); return test;
}

function refWalker(s) {
  if (s === item) return (v, visit) => visit(v);
  if (s.items) { const fn=refWalker(s.items); if(fn) return (v,visit)=>{ for(const x of v) fn(x,visit); }; }
  if (s.properties) {
    const fields=Object.entries(s.properties).map(([k,node])=>[k,refWalker(node)]).filter(([,fn])=>fn);
    if(fields.length) return (v,visit)=>{ for(const [k,fn] of fields) fn(v[k],visit); };
  }
  if (s.anyOf) {
    const branches=s.anyOf.map(node=>[predicate(node),refWalker(node)]).filter(([,fn])=>fn);
    if(branches.length) return (v,visit)=>{ if(v!==null) for(const [test,fn] of branches) if(test(v)) { fn(v,visit); break; } };
  }
}
const walkers = new Map(Object.entries(collections).map(([name,node])=>[name,refWalker(node)]));
export function visitItemRefs(name, validatedRow, visit) { walkers.get(name)?.(validatedRow,visit); }

export function assertManifest(m) {
  requireValue(predicate(manifestShape)(m), 'invalid manifest fields');
  if (m.kind === 'versioned-export') requireValue(m.contractCommit && m.producerCommit, 'unfrozen versioned export');
  requireValue(m.collections.length === collectionNames.length, 'incomplete collection inventory');
  m.collections.forEach(({ name, count, parts }, i) => {
    requireValue(name === collectionNames[i], `unexpected collection: ${name}`);
    let last = -1, total = 0;
    const byBytes = byteBoundedCollections.includes(name);
    parts.forEach((p, j) => {
      // 按字节分页的集合：页不必满 1024 行，但文件不得超过 1 MiB（单行本身超过时独占一页）。
      const fits = byBytes ? p.bytes <= pageByteLimit || p.count === 1 : j === parts.length - 1 || p.count === pageSize;
      requireValue(p.path === `${name}/${j}.json` && p.first > last && p.last >= p.first && p.count <= pageSize && fits, `invalid shard index: ${name}/${j}`);
      last = p.last; total += p.count;
    });
    requireValue(total === count, `coverage differs: ${name}`);
    const kinds = listedSources[name];
    if (kinds) requireValue(kinds.reduce((sum, k) => sum + m.listedCounts[k], 0) <= count, `listed count exceeds rows: ${name}`);
  });
  return m;
}

function invalidField(s, v, at) {
  if (s.anyOf && v !== null) {
    const branch=s.anyOf.find(x=>x.type!=='null');
    if(branch) return invalidField(branch,v,at);
  }
  if (s.properties && v && typeof v==='object') {
    for(const k of Object.keys(v)) if(!own(s.properties,k)) return `${at}.${k} (undeclared)`;
    for(const [k,sub] of Object.entries(s.properties)) if(!own(v,k) || !predicate(sub)(v[k])) return invalidField(sub,v[k],`${at}.${k}`);
  }
  if (s.items && Array.isArray(v)) { const i=v.findIndex(x=>!predicate(s.items)(x)); if(i>=0) return invalidField(s.items,v[i],`${at}[${i}]`); }
  return at;
}

export function assertChunk(name, doc, descriptor) {
  requireValue(own(collections, name) && doc && Object.keys(doc).length === 3 && doc.formatVersion === formatVersion && doc.collection === name && Array.isArray(doc.rows), `invalid shard: ${name}`);
  requireValue(doc.rows.length > 0 && doc.rows.length <= pageSize, `invalid shard length: ${name}`);
  const isRow = predicate(collections[name]); let prev = -1;
  for (const row of doc.rows) {
    if(!isRow(row)) throw new Error(`invalid field: ${invalidField(collections[name],row,`${name}/${row?.id}`)}`);
    requireValue(Number.isSafeInteger(row.id) && row.id > prev, `invalid row order: ${name}/${row.id}`);
    prev = row.id;
  }
  if (descriptor) requireValue(descriptor.count === doc.rows.length && descriptor.first === doc.rows[0].id && descriptor.last === prev, `shard range differs: ${name}`);
  return doc;
}
