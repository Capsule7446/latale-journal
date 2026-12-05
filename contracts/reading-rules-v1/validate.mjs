import economy from './economy.mjs';
import enchant from './enchant.mjs';
import growth from './growth.mjs';
import world from './world.mjs';
import systems from './systems.mjs';
import { I, S, obj, opt, enm, list, item } from './shape.mjs';

export const formatVersion = 'reading-rules-v1';
export const pageSize = 1024;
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
const part = obj({ path: S, bytes: positive, sha256: sha, count: positive, first: nonnegative, last: nonnegative });
export const manifestShape = obj({ formatVersion: enm(formatVersion), dataVersion: sha, gameVersion: enm('11.2.1.1'),
  kind: enm('workspace-candidate', 'versioned-export'), databaseSha256: sha, archiveSha256: sha,
  contractSha256: sha, contractCommit: opt(commit), producerSha256: sha, producerCommit: opt(commit),
  collections: list(obj({ name: enm(...collectionNames), count: nonnegative, parts: list(part) })) });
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
    parts.forEach((p, j) => {
      requireValue(p.path === `${name}/${j}.json` && p.first > last && p.last >= p.first && p.count <= pageSize && (j === parts.length - 1 || p.count === pageSize), `invalid shard index: ${name}/${j}`);
      last = p.last; total += p.count;
    });
    requireValue(total === count, `coverage differs: ${name}`);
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
