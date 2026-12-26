// 描述符 DSL：model.mjs 用它声明字段，validate.mjs 解释它，build.mjs 由它生成 schema.json 与 types.d.ts。
// 只使用 validate.mjs 实际解释的关键词；封闭对象不接收未声明字段，可空字段必须显式写 null。
export const MAX = Number.MAX_SAFE_INTEGER;
export const I = { type: 'integer', minimum: -MAX, maximum: MAX };
export const nonneg = { type: 'integer', minimum: 0, maximum: MAX };
export const pos = { type: 'integer', minimum: 1, maximum: MAX };
export const between = (minimum, maximum) => ({ type: 'integer', minimum, maximum });
export const S = { type: 'string' };
export const NonEmpty = { type: 'string', minLength: 1 };
export const Null = { type: 'null' };
// 十进制字符串：精确保存超过安全整数或带小数的原值（经验值有 2563533398.5 这类小数）。
export const Decimal = { type: 'string', pattern: '^(0|[1-9][0-9]*)(\\.[0-9]+)?$' };
export const Dec2 = { type: 'string', pattern: '^(0|[1-9][0-9]*)(\\.[0-9]{1,2})?$' };
// 地图编号：MAPEVENT 的 <_StageID>-<_MapGroupID>，按数字规范化（无前导零），如 "198-0"、"88-10"。
export const MapId = { type: 'string', pattern: '^(0|[1-9][0-9]*)-(0|[1-9][0-9]*)$' };
export const Hash = { type: 'string', pattern: '^[a-f0-9]{64}$' };
export const Commit = { type: 'string', pattern: '^[a-f0-9]{40}$' };
// 游戏版本号：取资料输入基线的版本，不写死具体值。四段十进制数字（如 "11.2.2.1"），每段无前导零。
export const GameVersion = { type: 'string', pattern: '^(0|[1-9][0-9]*)(\\.(0|[1-9][0-9]*)){3}$' };

export const enm = (...values) => ({ enum: values });
export const opt = rule => ({ anyOf: [Null, rule] });
export const union = (...rules) => ({ anyOf: rules });
export const list = (items, { min, max } = {}) => ({ type: 'array', items, ...(min !== undefined && { minItems: min }), ...(max !== undefined && { maxItems: max }) });
export const obj = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
// 带 state 标签的封闭对象：状态与值在结构上绑定。
export const tag = (state, extra = {}) => obj({ state: enm(state), ...extra });

// 命名类型：schema.json 写成 $defs 引用，types.d.ts 写成独立类型。
export const defs = new Map();
export function define(name, rule) {
  if (defs.has(name)) throw new Error(`duplicate definition ${name}`);
  defs.set(name, rule);
  return rule;
}
export const nameOf = rule => { for (const [name, known] of defs) if (known === rule) return name; };
