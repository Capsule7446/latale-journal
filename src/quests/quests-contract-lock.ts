// Pinned quests-v1 contract identity. The package must declare the same `contractSha256`;
// scripts/check-quests-contract.mjs fails CI when this file, contracts/quests-v1/LOCK.md and
// contracts/quests-v1 drift apart.
export const QUESTS_CONTRACT = {
  sourceCommit: "b2bafe632ad0a59ba49e319c253eae583547432f",
  sha256: "51c2dffae69a5a5fd6a39319ca6412916c841b31827d5b1fa0e1e1e7dee24072",
} as const;
