// Pinned icons-v1 contract identity (contracts/icons-v1/LOCK.md). The package must declare the same
// `contractSha256`; scripts/check-icons-contract.mjs fails CI when this file and the contract drift apart.
export const ICONS_CONTRACT = {
  sourceCommit: "c26bf072481109ad24083c95cd2ec0c5a618348a",
  sha256: "abd5cd73bcc0530069af93bd1c65f4aebda412b55b2ef3ea9711c2d281b8a5b2",
} as const;
