// Pinned icons-v1 contract identity (contracts/icons-v1/LOCK.md). The package must declare the same
// `contractSha256`; scripts/check-icons-contract.mjs fails CI when this file and the contract drift apart.
export const ICONS_CONTRACT = {
  sourceCommit: "1e0a06948756b040334f89564ffb33fc1e23d504",
  sha256: "ae9fa4706382ace85a8ff322d138fdab43746689aa51445d5e5d933d37cc6144",
} as const;
