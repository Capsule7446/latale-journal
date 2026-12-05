import assert from 'node:assert/strict';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { openRules } from '../contracts/reading-rules-v1/read.mjs';

const args=process.argv.slice(2);
assert(args.length===2 && args[0]==='--version-dir','usage: npm run verify:rules-package -- --version-dir <versions/dataVersion>');
const dir=path.resolve(args[1]),version=path.basename(dir),contract=new URL('../contracts/reading-rules-v1/',import.meta.url);
const hash=b=>createHash('sha256').update(b).digest('hex');
const files=['README.md','build.mjs','economy.mjs','enchant.mjs','growth.mjs','read.mjs','read.d.mts','samples.mjs','schema.json','shape.mjs','systems.mjs','types.d.ts','validate.mjs','world.mjs'].sort();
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
console.log(JSON.stringify({format:reader.manifest.formatVersion,dataVersion:version,kind:reader.manifest.kind,collections:reader.manifest.collections.length,shards,rows:count}));
