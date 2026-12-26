// reading-rules-v1 契约身份的前端锁（与 contracts/reading-rules-v1/LOCK.md 相同）：资料包声明的 `contractSha256` 必须等于这里；本文件、LOCK.md 与契约文件三者不一致时，scripts/check-reading-contract.mjs 让 CI 失败。
export const READING_RULES_CONTRACT = {
  sourceCommit: "bdbfb79b70bc7956ff4fe03372aa844ec7f29d06",
  sha256: "ede2a3080b0ba81d4f145e7b1ec9e5e8e8b6ca86c7b3bbce9728d322015c74f3",
} as const;
