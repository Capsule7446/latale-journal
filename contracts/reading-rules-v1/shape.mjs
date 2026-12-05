export const I = { type: 'integer', minimum: Number.MIN_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER };
export const N = { type: 'number' };
export const S = { type: 'string' };
export const B = { type: 'boolean' };
export const Dec = { type: 'string', pattern: '^(0|[1-9][0-9]*)$' };
export const Dec2 = { type: 'string', pattern: '^(0|[1-9][0-9]*)(\\.[0-9]{1,2})?$' };
export const enm = (...values) => ({ enum: values });
// 三态要求：有要求（带值）｜没有要求｜未知。状态与值在结构上绑定，没有要求或未知时 value 必为 null。
export const requirement = value => ({ anyOf: [
  { type: 'object', properties: { state: enm('required'), value }, required: ['state', 'value'], additionalProperties: false },
  { type: 'object', properties: { state: enm('none'), value: { type: 'null' } }, required: ['state', 'value'], additionalProperties: false },
  { type: 'object', properties: { state: enm('unknown'), value: { type: 'null' } }, required: ['state', 'value'], additionalProperties: false }] });
export const opt = rule => ({ anyOf: [{ type: 'null' }, rule] });
export const list = items => ({ type: 'array', items });
export const obj = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
export const item = { anyOf: [obj({ id: { ...I, minimum: 1 }, state: enm('resolved', 'missing') }),
  obj({ id: { type: 'null' }, state: enm('excluded') })] };
