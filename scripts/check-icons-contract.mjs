import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

// icons-v1：LOCK.md 记录的契约内容身份必须等于当前文件复算值，且记录的契约提交里每个文件的字节与当前一致。
// 契约文件改动后必须重新写 LOCK.md；该提交须在 epic／master 历史中（合并不 squash），否则这里会失败。
const identity = JSON.parse(execFileSync(process.execPath, ["contracts/icons-v1/build.mjs", "--check"], { encoding: "utf8" }));
const lock = readFileSync("contracts/icons-v1/LOCK.md", "utf8");
const field = (name) => lock.match(new RegExp(`^- ${name}：\`([a-f0-9]+)\``, "m"))?.[1];
const sha256 = field("契约内容身份");
const commit = field("契约提交");
if (!sha256 || !/^[a-f0-9]{64}$/.test(sha256) || !commit || !/^[a-f0-9]{40}$/.test(commit))
  throw new Error("contracts/icons-v1/LOCK.md 缺少契约内容身份或契约提交");
if (sha256 !== identity.sha256)
  throw new Error(`LOCK.md 记录 ${sha256}，契约文件实际为 ${identity.sha256}；契约改动后须重新锁定`);
for (const name of identity.files) {
  const file = `contracts/icons-v1/${name}`;
  const frozen = execFileSync("git", ["show", `${commit}:${file}`], { maxBuffer: 1 << 26 });
  if (!readFileSync(file).equals(frozen))
    throw new Error(`契约文件与锁定提交 ${commit} 不一致：${name}`);
}
console.log(`icons-v1 contract verified: ${commit} / ${sha256}`);
