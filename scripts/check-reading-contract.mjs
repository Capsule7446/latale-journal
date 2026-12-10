import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

// reading-rules-v1：LOCK.md 记录的契约内容身份必须等于当前文件复算值，且记录的契约提交里每个文件的字节与当前一致。
// 契约文件改动后必须重新写 LOCK.md；该提交须在 epic／master 历史中（合并不 squash，快进即可），否则这里会失败。
const directory = "contracts/reading-rules-v1/";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
// 与 scripts/verify-reading-version.mjs、vite.config.ts、测试夹具同一份清单：不含 samples.mjs 与 LOCK.md。
const files = [
  "README.md", "build.mjs", "economy.mjs", "enchant.mjs", "growth.mjs",
  "read.mjs", "read.d.mts", "schema.json", "shape.mjs", "systems.mjs",
  "types.d.ts", "validate.mjs", "world.mjs",
].sort();
const identity = sha256(
  files.map((file) => `${sha256(readFileSync(directory + file))}  ${file}\n`).join(""),
);

const lock = readFileSync(`${directory}LOCK.md`, "utf8");
const field = (name) => lock.match(new RegExp(`^- ${name}：\`([a-f0-9]+)\``, "m"))?.[1];
const recordedIdentity = field("契约内容身份");
const commit = field("契约提交");
if (!recordedIdentity || !/^[a-f0-9]{64}$/.test(recordedIdentity) || !commit || !/^[a-f0-9]{40}$/.test(commit))
  throw new Error(`${directory}LOCK.md 缺少契约内容身份或契约提交`);
if (recordedIdentity !== identity)
  throw new Error(`LOCK.md 记录 ${recordedIdentity}，契约文件实际为 ${identity}；契约改动后须重新锁定`);
for (const file of files) {
  const frozen = execFileSync("git", ["show", `${commit}:${directory}${file}`], { maxBuffer: 1 << 26 });
  if (!readFileSync(directory + file).equals(frozen))
    throw new Error(`契约文件与锁定提交 ${commit} 不一致：${file}`);
}
console.log(`reading-rules-v1 contract verified: ${commit} / ${identity}`);
