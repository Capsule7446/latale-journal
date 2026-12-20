// Pinned icons-v1 contract identity (contracts/icons-v1/LOCK.md). The package must declare the same
// `contractSha256`; scripts/check-icons-contract.mjs fails CI when this file and the contract drift apart.
export const ICONS_CONTRACT = {
  sourceCommit: "0e798d9aceddcd85ca3869bb31576531e66055fe",
  sha256: "b0b8dde6a4b07e68730548e40c0fd6306df14003cb951c38edb073bf63881e2c",
} as const;
