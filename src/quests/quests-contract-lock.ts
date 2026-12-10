// Pinned quests-v1 contract identity. The package must declare the same `contractSha256`;
// scripts/check-quests-contract.mjs fails CI when this file, contracts/quests-v1/LOCK.md and
// contracts/quests-v1 drift apart.
export const QUESTS_CONTRACT = {
  sourceCommit: "af17074f53fa1def873dde7a7cfb671831253717",
  sha256: "7094e14391d85f3ee5a5b0e8ea25f7260b7157406d0ef58fd4b4facd5f7d1429",
} as const;
