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
// 带证据等级的值（J#40）：status 为 ok（已证；ok: false 表示目前只可能是推定，证明后再升级契约）或 inferred（推定，须 inferred: true 才允许）时必带值；
// absent 类状态（游戏不画这一行、没有配置行等，由调用方列出）与 unknown（未证）时 value 恒为 null。
// 未证写 unknown，不写 0、不写默认值；inferred 不得冒充 ok。契约只放数据，说明文字进 README 不进界面。
export const graded = (value, { ok = true, inferred = false, absent = [] } = {}) => ({ anyOf: [
  ...(ok ? [obj({ status: enm('ok'), value })] : []),
  ...(inferred ? [obj({ status: enm('inferred'), value })] : []),
  ...[...absent, 'unknown'].map(status => obj({ status: enm(status), value: { type: 'null' } }))] });
export const opt = rule => ({ anyOf: [{ type: 'null' }, rule] });
export const list = items => ({ type: 'array', items });
export const obj = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
export const item = { anyOf: [obj({ id: { ...I, minimum: 1 }, state: enm('resolved', 'missing') }),
  obj({ id: { type: 'null' }, state: enm('excluded') })] };
// RGB 三通道 0～255 整数（客户端 float32 分量 × 255 取整后的值）。
export const channel = { ...I, minimum: 0, maximum: 255 };
export const rgb = obj({ red: channel, green: channel, blue: channel });
// 原文颜色标记解析后的文字段（J#40，读法 wiki-data K 节）：text 是去掉标记后的文字，bold 来自粗体开关，
// color 的 status：ok＝[C][r,g,b] 写法；inferred＝<#&#ARGB…#/#> 写法（通道顺序推定）；none＝该段没有颜色标记（value 为 null）。
// 没有任何标记的文字不出 segments（字段为 null），由所在行的普通文字字段给出全文。
export const textSegments = list(obj({ text: S, bold: B, color: graded(rgb, { inferred: true, absent: ['none'] }) }));
// 成功率加成的互斥组（J#40，wiki-data#51）：同组最多生效一个。title＝称号单选；enchantElixir＝镶嵌神药组（高级神药、镶嵌神药）；
// enchantTonic＝镶嵌妙药组（高级妙药、镶嵌妙药）。枚举就是已核验的边界：新增组须先证明、再升级契约；状态类型 369 的同类增益是否叠加未证，不设组。
// J#47（wiki-data#57）：diplomacyBalt／diplomacyMary＝外交羁绊的一组档位（Lv.1～5 共用同一 _BuffID、只差 _BuffLv），同时只生效一档；
// 巴尔特（DIPLOMACY_SUP 100201～100205，锻造）与玛丽（500201～500205，镶嵌）各一组。组归属只是结构推定（共用 Buff），导出写 inferred，不写 ok。
export const bonusGroup = enm('title', 'enchantElixir', 'enchantTonic', 'diplomacyBalt', 'diplomacyMary');
