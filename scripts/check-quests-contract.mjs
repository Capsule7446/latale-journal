import { readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";

// quests-v1：生成文件未漂移、固定文件清单与目录一致、内容身份可复算。
// 来源提交与内容哈希由消费方（latale-wiki-data）在合入后锁定；本脚本只证明工作区自洽，不冒充已冻结版本。
const run = (...args) => execFileSync(process.execPath, args, { encoding: "utf8" });
const identity = JSON.parse(run("contracts/quests-v1/build.mjs", "--check"));
const actual = readdirSync("contracts/quests-v1").sort();
if (JSON.stringify(actual) !== JSON.stringify(identity.files))
  throw new Error(`契约目录文件与清单不一致：${actual.join(",")} ≠ ${identity.files.join(",")}`);
console.log(`quests-v1 contract verified: ${identity.sha256}`);
