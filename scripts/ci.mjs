import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";

// 测试自动收录 tests/*.test.{ts,mjs} 与 src/**/*.test.ts，新增测试无需改清单。
const found = (dir, ok) => readdirSync(dir, { recursive: true }).map(String).filter(ok).map(f => `${dir}/${f.replaceAll("\\", "/")}`);
const tests = [...found("tests", f => !f.includes("browser") && /\.test\.(ts|mjs)$/.test(f)), ...found("src", f => f.endsWith(".test.ts"))].sort();

for (const args of [
  ["contracts/items-v1/build.mjs", "--check"],
  ["scripts/check-items-contract.mjs"],
  ["contracts/reading-rules-v1/build.mjs", "--check"],
  ["scripts/check-reading-contract.mjs"],
  ["contracts/icons-v1/build.mjs", "--check"],
  ["scripts/check-icons-contract.mjs"],
  ["scripts/check.mjs"],
  ["--test", "scripts/policy.test.mjs", ...tests],
  ["node_modules/typescript/bin/tsc", "--noEmit"],
  ["node_modules/vite/bin/vite.js", "build"],
  ["scripts/check-quests-contract.mjs"],
]) {
  execFileSync(process.execPath, args, { stdio: "inherit" });
}
