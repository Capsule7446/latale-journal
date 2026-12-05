import { execFileSync } from "node:child_process";

for (const args of [
  ["contracts/items-v1/build.mjs", "--check"],
  ["scripts/check-items-contract.mjs"],
  ["contracts/reading-rules-v1/build.mjs", "--check"],
  ["scripts/check.mjs"],
  [
    "--test",
    "scripts/policy.test.mjs",
    "tests/catalog.test.ts",
    "tests/routes.test.ts",
    "tests/load-items.test.ts",
    "tests/reading-contract.test.mjs",
    "src/simulation/rng.test.ts", "src/simulation/engine.test.ts", "src/simulation/stats.test.ts", "src/simulation/worker.test.ts",
    "tests/load-reading-rules.test.ts",
    "tests/detail-tabs.test.ts",
    "tests/equip-tabs.test.ts",
    "tests/quests-contract.test.mjs",
  ],
  ["node_modules/typescript/bin/tsc", "--noEmit"],
  ["node_modules/vite/bin/vite.js", "build"],
  ["scripts/check-quests-contract.mjs"],
]) {
  execFileSync(process.execPath, args, { stdio: "inherit" });
}
