export const I = { type: 'integer', minimum: Number.MIN_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER };
export const N = { type: 'number' };
export const S = { type: 'string' };
export const B = { type: 'boolean' };
export const Dec = { type: 'string', pattern: '^(0|[1-9][0-9]*)$' };
export const enm = (...values) => ({ enum: values });
export const opt = rule => ({ anyOf: [{ type: 'null' }, rule] });
export const list = items => ({ type: 'array', items });
export const obj = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
export const item = { anyOf: [obj({ id: { ...I, minimum: 1 }, state: enm('resolved', 'missing') }),
  obj({ id: { type: 'null' }, state: enm('excluded') })] };
