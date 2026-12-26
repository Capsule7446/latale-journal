// Pinned quests-v1 contract identity. The package must declare the same `contractSha256`;
// scripts/check-quests-contract.mjs fails CI when this file, contracts/quests-v1/LOCK.md and
// contracts/quests-v1 drift apart.
export const QUESTS_CONTRACT = {
  sourceCommit: "bdbfb79b70bc7956ff4fe03372aa844ec7f29d06",
  sha256: "d787a5c0083f7b170e7e50bee4387db7566853ac9d92de001e6c59344c16456a",
} as const;
