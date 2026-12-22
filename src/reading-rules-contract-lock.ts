// reading-rules-v1 契约身份的前端锁（与 contracts/reading-rules-v1/LOCK.md 相同）：资料包声明的 `contractSha256` 必须等于这里；本文件、LOCK.md 与契约文件三者不一致时，scripts/check-reading-contract.mjs 让 CI 失败。
export const READING_RULES_CONTRACT = {
  sourceCommit: "1d5714272a862e5bfe8242294d35120504b29c72",
  sha256: "9af790a71321935a3773e74a6f91621b7cfa51738c16e7a9d5075f09e73e40b3",
} as const;
