// Pinned quests-v1 contract identity. The package must declare the same `contractSha256`;
// scripts/check-quests-contract.mjs fails CI when this file and contracts/quests-v1 drift apart.
export const QUESTS_CONTRACT = {
  sourceCommit: "2d5fb6c6b44eb433c33ed2d658c2e0968f648526",
  sha256: "d775a59ced94c965ce78863d98a4d282885bbdca341154736f5465c5da5cc5e7",
} as const;
