// Pinned quests-v1 contract identity. The package must declare the same `contractSha256`;
// scripts/check-quests-contract.mjs fails CI when this file, contracts/quests-v1/LOCK.md and
// contracts/quests-v1 drift apart.
export const QUESTS_CONTRACT = {
  sourceCommit: "ad6c3b110417b56d3889fbe3fb28c9bcbdd5c432",
  sha256: "35af6b20ac64158a13f1e53cf61a21b0e7286fcbb905967e3b756b26bc55aa81",
} as const;
