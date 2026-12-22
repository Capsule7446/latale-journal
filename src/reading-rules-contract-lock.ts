// Pinned reading-rules-v1 contract identity (contracts/reading-rules-v1/LOCK.md). The package must declare the
// same `contractSha256`; scripts/check-reading-contract.mjs fails CI when this file, LOCK.md and
// contracts/reading-rules-v1 drift apart.
export const READING_RULES_CONTRACT = {
  sourceCommit: "1d5714272a862e5bfe8242294d35120504b29c72",
  sha256: "9af790a71321935a3773e74a6f91621b7cfa51738c16e7a9d5075f09e73e40b3",
} as const;
