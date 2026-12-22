// Pinned icons-v1 contract identity (contracts/icons-v1/LOCK.md). The package must declare the same
// `contractSha256`; scripts/check-icons-contract.mjs fails CI when this file and the contract drift apart.
export const ICONS_CONTRACT = {
  sourceCommit: "e45e7428e30af52062c396fd56fe2db0550a2a2b",
  sha256: "9756395cd910b8d8c86ef352abc4feaa9ff3c353a917af1520cf2c02f1cceaaa",
} as const;
