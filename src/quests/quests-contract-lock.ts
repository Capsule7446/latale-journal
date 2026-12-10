// Pinned quests-v1 contract identity. The package must declare the same `contractSha256`;
// scripts/check-quests-contract.mjs fails CI when this file, contracts/quests-v1/LOCK.md and
// contracts/quests-v1 drift apart.
export const QUESTS_CONTRACT = {
  sourceCommit: "fd88f4c7c33239bdb20f6f8e473f81ec0747751a",
  sha256: "ef467af3c3955e4c098e3c1bd7769b9558e5e11232f45fd8d0a3cd87dbb20e3b",
} as const;
