import { assertManifest, assertChunk, formatVersion } from './validate.mjs';

export function versionInput(m) {
  return JSON.stringify([formatVersion,m.gameVersion,m.kind,m.databaseSha256,m.archiveSha256,m.contractSha256,
    m.contractCommit,m.producerSha256,m.producerCommit,m.collections.map(c => [c.name,c.count,
      c.parts.map(p => [p.path,p.count,p.first,p.last,p.bytes,p.sha256])]),
    // J#95：追加在末尾，固定顺序（伤害数字、脚底特效、名片、坐骑、动作、武器外观）。
    [m.listedCounts.damage,m.listedCounts.footEffect,m.listedCounts.card,m.listedCounts.mount,m.listedCounts.motion,m.listedCounts.weaponSkin]]);
}
const hex = b => Array.from(new Uint8Array(b), v => v.toString(16).padStart(2,'0')).join('');
const digest = async bytes => hex(await globalThis.crypto.subtle.digest('SHA-256', bytes));
const decode = bytes => JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));

// readBytes is rooted at one immutable version, not at a mutable current pointer.
export async function openRules(readBytes, version, contractSha256) {
  if (!/^[a-f0-9]{64}$/.test(version) || !/^[a-f0-9]{64}$/.test(contractSha256)) throw new Error('missing pinned identity');
  const manifest = assertManifest(decode(await readBytes('manifest.json')));
  if (manifest.dataVersion !== version || manifest.contractSha256 !== contractSha256 ||
    await digest(new TextEncoder().encode(versionInput(manifest))) !== version) throw new Error('untrusted rules manifest');
  const index = new Map(structuredClone(manifest.collections).map(c => [c.name,c]));
  async function page(name, ordinal) {
    if (!Number.isSafeInteger(ordinal) || ordinal < 0) throw new RangeError('invalid shard number');
    const p = index.get(name)?.parts[ordinal];
    if (!p) throw new RangeError(`no such rules page: ${name}/${ordinal}`);
    const bytes = await readBytes(p.path);
    if (bytes.byteLength !== p.bytes || await digest(bytes) !== p.sha256) throw new Error(`damaged shard: ${p.path}`);
    return assertChunk(name, decode(bytes), p).rows;
  }
  async function find(name, id) {
    const c = index.get(name);
    if (!c || !Number.isSafeInteger(id) || id < 0) throw new RangeError('invalid collection or id');
    let lo=0, hi=c.parts.length-1;
    while (lo<=hi) {
      const mid=Math.floor((lo+hi)/2), p=c.parts[mid];
      if (id<p.first) hi=mid-1;
      else if (id>p.last) lo=mid+1;
      else return (await page(name,mid)).find(row=>row.id===id);
    }
  }
  return { manifest, page, find };
}
