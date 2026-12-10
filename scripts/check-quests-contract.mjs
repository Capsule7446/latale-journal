import { readdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

// quests-v1：生成文件未漂移、固定文件清单与目录一致、内容身份可复算。
// LOCK.md 记录的契约内容身份必须等于当前文件复算值，且记录的契约提交里每个文件的字节与当前一致；
// 前端锁 src/quests/quests-contract-lock.ts 必须与 LOCK.md 相同。
// 契约文件改动后必须重新写 LOCK.md；该提交须在 epic／master 历史中（合并不 squash，快进即可），否则这里会失败。
const directory = "contracts/quests-v1/";
const run = (...args) => execFileSync(process.execPath, args, { encoding: "utf8" });
const identity = JSON.parse(run(`${directory}build.mjs`, "--check"));
// LOCK.md 记录身份本身，不在固定清单内（含它会自引用）。
const actual = readdirSync(directory).filter((name) => name !== "LOCK.md").sort();
if (JSON.stringify(actual) !== JSON.stringify(identity.files))
  throw new Error(`契约目录文件与清单不一致：${actual.join(",")} ≠ ${identity.files.join(",")}`);

const lock = readFileSync(`${directory}LOCK.md`, "utf8");
const field = (name) => lock.match(new RegExp(`^- ${name}：\`([a-f0-9]+)\``, "m"))?.[1];
const sha256 = field("契约内容身份");
const commit = field("契约提交");
if (!sha256 || !/^[a-f0-9]{64}$/.test(sha256) || !commit || !/^[a-f0-9]{40}$/.test(commit))
  throw new Error(`${directory}LOCK.md 缺少契约内容身份或契约提交`);
if (sha256 !== identity.sha256)
  throw new Error(`LOCK.md 记录 ${sha256}，契约文件实际为 ${identity.sha256}；契约改动后须重新锁定`);
for (const name of identity.files) {
  const frozen = execFileSync("git", ["show", `${commit}:${directory}${name}`], { maxBuffer: 1 << 26 });
  if (!readFileSync(directory + name).equals(frozen))
    throw new Error(`契约文件与锁定提交 ${commit} 不一致：${name}`);
}

// 前端锁定的身份必须与随构建发布的契约文件一致，否则加载器会按旧身份拒绝（或误信）资料包。
const frontend = readFileSync("src/quests/quests-contract-lock.ts", "utf8");
const pinned = (name) => frontend.match(new RegExp(`${name}:\\s*"([a-f0-9]+)"`))?.[1];
if (pinned("sha256") !== sha256 || pinned("sourceCommit") !== commit)
  throw new Error(`src/quests/quests-contract-lock.ts 与 LOCK.md 不一致：${pinned("sha256")}/${pinned("sourceCommit")} ≠ ${sha256}/${commit}`);
console.log(`quests-v1 contract verified: ${commit} / ${sha256}`);
