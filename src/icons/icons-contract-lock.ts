// Pinned icons-v1 contract identity (contracts/icons-v1/LOCK.md). The package must declare the same
// `contractSha256`; scripts/check-icons-contract.mjs fails CI when this file and the contract drift apart.
export const ICONS_CONTRACT = {
  sourceCommit: "bdbfb79b70bc7956ff4fe03372aa844ec7f29d06",
  sha256: "782b18109909d15b727df7ec0e8bc0f14a3a85a2472f5aa10b092a0b2d624147",
} as const;
