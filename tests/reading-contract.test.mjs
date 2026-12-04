import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { assertManifest, assertChunk, collectionNames, formatVersion } from '../contracts/reading-rules-v1/validate.mjs';
import { openRules, versionInput } from '../contracts/reading-rules-v1/read.mjs';

const hash = v => createHash('sha256').update(v).digest('hex');
const zero='0'.repeat(64);
function emptyManifest() {
  const m={formatVersion,dataVersion:zero,gameVersion:'11.2.1.1',kind:'workspace-candidate',databaseSha256:zero,
    archiveSha256:zero,contractSha256:zero,contractCommit:null,producerSha256:zero,producerCommit:null,
    collections:collectionNames.map(name=>({name,count:0,parts:[]}))};
  m.dataVersion=hash(versionInput(m));return m;
}
test('规则清单不接受缺集合、旧格式或冒充冻结的工作区',()=>{
  const m=emptyManifest();assertManifest(m);
  assert.throws(()=>assertManifest({...m,collections:m.collections.slice(1)}));
  assert.throws(()=>assertManifest({...m,formatVersion:'items-v1'}));
  assert.throws(()=>assertManifest({...m,kind:'versioned-export'}));
});
test('静态读取拒绝版本错配，不对空集合发多余请求',async()=>{
  const m=emptyManifest(),requests=[];
  const get=async p=>{requests.push(p);return new TextEncoder().encode(JSON.stringify(m));};
  await assert.rejects(openRules(get,zero,zero));
  const reader=await openRules(get,m.dataVersion,zero);
  assert.equal(await reader.find('publicItems',1),undefined);
  await assert.rejects(reader.page('publicItems',0));
  assert.deepEqual(requests,['manifest.json','manifest.json']);
});
test('规则页须符合封闭结构，不接受空分片和未声明原表字段',()=>{
  assert.throws(()=>assertChunk('publicItems',{formatVersion,collection:'publicItems',rows:[]}));
  assert.throws(()=>assertChunk('publicItems',{formatVersion,collection:'publicItems',rows:[{id:1,name:'',_row_index:0}]}));
  assert.throws(()=>assertChunk('notACollection',{}));
});
test('分片哈希不符必须报错，不能按无记录处理',async()=>{
  const m=emptyManifest(),c=m.collections.find(x=>x.name==='publicItems');
  c.count=1;c.parts=[{path:'publicItems/0.json',first:1,last:1,count:1,bytes:2,sha256:zero}];m.dataVersion=hash(versionInput(m));
  const get=async p=>new TextEncoder().encode(p==='manifest.json'?JSON.stringify(m):'{}');
  const reader=await openRules(get,m.dataVersion,zero);
  await assert.rejects(reader.find('publicItems',1),/damaged shard/);
});
