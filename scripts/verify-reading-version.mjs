import assert from 'node:assert/strict';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { openRules } from '../contracts/reading-rules-v1/read.mjs';

const args=process.argv.slice(2);
assert(args.length===2 && args[0]==='--version-dir','usage: npm run verify:rules-package -- --version-dir <versions/dataVersion>');
const dir=path.resolve(args[1]),version=path.basename(dir),contract=new URL('../contracts/reading-rules-v1/',import.meta.url);
const hash=b=>createHash('sha256').update(b).digest('hex');
// 与 scripts/check-reading-contract.mjs、tests/fixtures/reading-rules-v1 同一份清单：不含 samples.mjs（它只是结构样本，不进内容身份，应用运行时也不会拿它算身份）。
const files=['README.md','build.mjs','economy.mjs','enchant.mjs','growth.mjs','read.mjs','read.d.mts','schema.json','shape.mjs','systems.mjs','types.d.ts','validate.mjs','world.mjs'].sort();
const identity=hash(files.map(f=>`${hash(readFileSync(new URL(f,contract)))}  ${f}\n`).join(''));
assert(lstatSync(dir).isDirectory());
const read=p=>{
  const file=path.join(dir,p);
  assert(lstatSync(path.dirname(file)).isDirectory() && lstatSync(file).isFile());
  return readFileSync(file);
};
const reader=await openRules(read,version,identity);
let count=0,shards=0;
for(const c of reader.manifest.collections) {
  for(let i=0;i<c.parts.length;i++) { count+=(await reader.page(c.name,i)).length; shards++; }
}
assert.equal((await reader.find('enchantOperations',16177))?.action,'replace');
assert.equal((await reader.find('puzzleResetCandidates',166200100))?.eligibility,'disabledByText');
assert.equal((await reader.find('diplomacyRewards',600101))?.groups[0].groupId,600111);
// 模拟字段（J#15）：称号 720 +5% 适用锻造和镶嵌；规则 782 两个材料槽二选一；40100101 原文拒绝镶嵌。
const bonusRows=[],bonus=reader.manifest.collections.find(c=>c.name==='successRateBonusSources');
for(let i=0;i<bonus.parts.length;i++) bonusRows.push(...await reader.page('successRateBonusSources',i));
const title720=bonusRows.find(r=>r.source.kind==='title' && r.source.sourceId===720);
assert(title720 && title720.appliesTo==='both' && title720.addedPercent==='5','successRateBonusSources: title 720 must be +5% for forge and enchant');
assert.deepEqual((await reader.find('enchantOperationSeries',782))?.materialChoice,{state:'eitherOfSlots',slots:[1,2]});
assert.equal((await reader.find('itemEnchantEligibility',40100101))?.rejection.state,'rejectedByText');
console.log(JSON.stringify({format:reader.manifest.formatVersion,dataVersion:version,kind:reader.manifest.kind,collections:reader.manifest.collections.length,shards,rows:count}));
