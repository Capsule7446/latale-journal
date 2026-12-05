import schema from './schema.json' with { type: 'json' };

export const FORMAT_VERSION = 'items-v2';
const allowedKeywords = new Set(['$ref', 'const', 'enum', 'type', 'pattern', 'minLength', 'minimum', 'maximum', 'minItems', 'items', 'required', 'properties', 'additionalProperties']);
const roots = new Set(['equipment', 'consumables', 'other', 'quests', 'pets']);
const fail = (path, reason) => { throw new Error(`${path}: ${reason}`); };
const typeMatches = (type, value) => type === 'null' ? value === null
  : type === 'array' ? Array.isArray(value)
  : type === 'object' ? value !== null && typeof value === 'object' && !Array.isArray(value)
  : type === 'integer' ? Number.isSafeInteger(value)
  : typeof value === type;

// Interprets only the keywords used by this frozen schema; unknown keywords fail closed.
function check(rule, value, path) {
  for (const keyword of Object.keys(rule)) if (!allowedKeywords.has(keyword)) fail(path, `unsupported schema keyword ${keyword}`);
  if (rule.$ref) {
    if (!rule.$ref.startsWith('#/$defs/') || !Object.hasOwn(schema.$defs, rule.$ref.slice(8))) fail(path, 'unknown schema reference');
    return check(schema.$defs[rule.$ref.slice(8)], value, path);
  }
  if ('const' in rule && value !== rule.const) fail(path, 'constant mismatch');
  if (rule.enum && !rule.enum.includes(value)) fail(path, 'unsupported value');
  if (rule.type && ![rule.type].flat().some(type => typeMatches(type, value))) fail(path, 'invalid type');
  if (typeof value === 'string') {
    if (rule.minLength !== undefined && [...value].length < rule.minLength) fail(path, 'string too short');
    if (rule.pattern && !new RegExp(rule.pattern, 'u').test(value)) fail(path, 'invalid string');
  }
  if (typeof value === 'number' && ((rule.minimum !== undefined && value < rule.minimum) || (rule.maximum !== undefined && value > rule.maximum))) fail(path, 'number outside range');
  if (Array.isArray(value)) {
    if (rule.minItems !== undefined && value.length < rule.minItems) fail(path, 'array too short');
    if (rule.items) value.forEach((entry, index) => check(rule.items, entry, `${path}[${index}]`));
  }
  if (rule.properties) {
    for (const key of rule.required ?? []) if (!Object.hasOwn(value, key)) fail(path, `missing ${key}`);
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(rule.properties, key)) {
        if (rule.additionalProperties === false) fail(path, `unexpected ${key}`);
      } else check(rule.properties[key], value[key], `${path}.${key}`);
    }
  }
}

export function assertDocument(kind, value) {
  if (!['pointer', 'manifest', 'items'].includes(kind)) fail('$', 'unknown document');
  check(schema.$defs[kind], value, '$');
  if (kind === 'pointer' && value.manifest.path !== `versions/${value.dataVersion}/manifest.json`) fail('$', 'manifest path/version mismatch');
  if (kind === 'manifest') {
    if (value.items.path !== 'items.json') fail('$', 'invalid items path');
    if (value.databaseSha256 !== value.producer.inputSha256) fail('$', 'databaseSha256 must equal producer.inputSha256');
    const c = value.coverage;
    if (c.count > c.fullPublicCount) fail('$', 'invalid coverage count');
    if (c.kind === 'full-public' && (c.count !== c.fullPublicCount || c.selection.length !== 0)) fail('$', 'incomplete public coverage');
    if (c.kind === 'producer-test-subset' && (c.selection.length !== c.count || new Set(c.selection).size !== c.count)) fail('$', 'invalid subset selection');
  }
  if (kind === 'items') {
    let previous = 0;
    const merged = { typeLabels: new Map(), typeKeys: new Map(), secondLabels: new Map() };
    for (const item of value.items) {
      const id = Number(item.id);
      if (id <= previous || id > 4294967295) fail('$', 'item IDs must be unique and sorted numerically');
      previous = id;
      if ((item.description.status === 'missing') !== (item.description.value === '')) fail(`$.items.${item.id}`, 'description status/value mismatch');
      const category = item.category;
      const first = category.segments[0];
      if (!roots.has(first.key) || first.status !== 'success') fail(`$.items.${item.id}`, 'invalid category root');
      for (const segment of category.segments) {
        if ((segment.status === 'success') !== (typeof segment.label === 'string')) fail(`$.items.${item.id}`, 'category label/status mismatch');
      }
      if ((category.status === 'success') !== category.segments.every(segment => segment.status === 'success')) fail(`$.items.${item.id}`, 'category status/path mismatch');
      if (category.status !== 'success' && category.continuation !== 'unresolved') fail(`$.items.${item.id}`, 'incomplete category cannot declare a rule end');
      checkSearchFields(item, `$.items.${item.id}`, merged);
    }
  }
  return value;
}

// Bag = first number of the native Type/SubType (PANELS 二). Type 7 (dream items) is filtered by the producer, so it is rejected here.
const bagOfType = { 1: 'equipment', 2: 'consumables', 3: 'other', 4: 'quests', 5: 'pets', 6: 'housing', 8: 'pets', 100: 'consumables', 101: 'consumables' };
// Exclusions that follow from the native type alone; the other reasons depend on per-item evidence the producer owns.
const typeExclusion = new Map([['2/3', 'beauty-voucher'], ['2/5', 'locator-follow-grab'], ['2/6', 'locator-follow-grab'], ['2/7', 'locator-follow-grab'], ['100/0', 'seed'], ['101/0', 'seed']]);
const typeDerived = new Set(['housing-bag', ...typeExclusion.values()]);

function checkLayer(layer, size, path) {
  if (layer.nodes.length !== (layer.status === 'success' ? size : 0)) fail(path, 'layer status/nodes mismatch');
}

function remember(map, key, label, path) {
  if (map.has(key) && map.get(key) !== label) fail(path, `inconsistent label for ${key}`);
  map.set(key, label);
}

function checkSearchFields(item, path, merged) {
  const { placement, search, states, auctionCategory, initialForm, requirements } = item;

  // Placement: unproven type stays unproven; a proven type decides the bag.
  checkLayer(placement.second, 1, path);
  if (placement.status === 'success') {
    if ([placement.nativeType, placement.bag, placement.typeKey, placement.typeLabel].some(field => field === null)) fail(path, 'placement is missing fields');
    const bag = bagOfType[placement.nativeType.split('/')[0]];
    if (bag === undefined) fail(path, 'unsupported native item type');
    if (placement.bag !== bag) fail(path, 'bag does not match native item type');
    remember(merged.typeLabels, `${bag}|${placement.typeKey}`, placement.typeLabel, path);
    remember(merged.typeKeys, `${bag}|${placement.typeLabel}`, placement.typeKey, path);
    for (const node of placement.second.nodes) remember(merged.secondLabels, `${bag}|${placement.typeKey}|${node.key}`, node.label, path);
  } else {
    if ([placement.nativeType, placement.bag, placement.typeKey, placement.typeLabel].some(field => field !== null) || placement.second.status !== 'missing') fail(path, 'unproven placement must not carry values');
  }

  // Search scope: type-derived exclusions are enforced in both directions.
  if ((search.scope === 'excluded') !== (search.exclusion !== null)) fail(path, 'search scope/exclusion mismatch');
  if (placement.status !== 'success') {
    if (search.scope !== 'unknown') fail(path, 'unproven placement must have unknown search scope');
  } else {
    const derived = placement.bag === 'housing' ? 'housing-bag' : typeExclusion.get(placement.nativeType);
    if (derived !== undefined && search.exclusion !== derived) fail(path, `native type requires exclusion ${derived}`);
    if (derived === undefined && typeDerived.has(search.exclusion)) fail(path, 'exclusion does not match native type');
  }

  // Trade / storage / auction. Auction needs trade; the category exists exactly when auction is yes.
  if (states.trade === 'no' && states.auction !== 'no') fail(path, 'untradable item cannot be auctionable');
  checkLayer(auctionCategory, 2, path);
  if (auctionCategory.status !== { yes: 'success', no: 'none', unknown: 'missing' }[states.auction]) fail(path, 'auction state/category mismatch');

  // Initial form applies to the equipment bag only.
  const applicable = placement.status !== 'success' ? null : placement.bag === 'equipment';
  const expected = applicable === null ? ['missing'] : applicable ? ['success', 'missing'] : ['not-applicable'];
  if (!expected.includes(initialForm.status)) fail(path, 'initial form applicability mismatch');
  if ((initialForm.status === 'success') !== (typeof initialForm.value === 'boolean')) fail(path, 'initial form status/value mismatch');

  // Requirements: required carries the value or members, none/unknown carry nothing.
  const { classes, level, transcend1, transcend2 } = requirements;
  if (classes.status === 'required') {
    if (classes.members.length === 0) fail(path, 'required classes need members');
    classes.members.forEach((member, index) => { if (index > 0 && member.key <= classes.members[index - 1].key) fail(path, 'class members must be unique and sorted by key'); });
  } else if (classes.members.length !== 0) fail(path, 'class members only allowed when required');
  for (const [name, entry, decimals] of [['level', level, 0], ['transcend1', transcend1, 0], ['transcend2', transcend2, 2]]) {
    if ((entry.status === 'required') !== (entry.value !== null)) fail(path, `${name} status/value mismatch`);
    if (entry.value === null) continue;
    const scaled = entry.value * 10 ** decimals;
    if (!(entry.value > 0) || Math.abs(scaled - Math.round(scaled)) > 1e-9) fail(path, `${name} must be positive with at most ${decimals} decimals`);
  }
}

// Same UTF-8 canonical identity in Node and the browser; timestamps and paths are absent.
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

export function releaseIdentity(manifest) {
  const { dataVersion: _version, ...identity } = manifest;
  return canonicalJson(identity);
}
