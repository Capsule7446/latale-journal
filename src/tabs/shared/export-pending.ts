import type { RuleName } from "../../detail-tabs.ts";

/**
 * Collections that may still be unexported in a shipped package although a tab already reads them.
 * When the package declares such a collection empty, its tab is 资料未接入 (disabled), not 无记录
 * (hidden). Remove a name here once its producer export has landed in every package the site serves.
 */
export const EXPORT_PENDING: ReadonlySet<RuleName> = new Set<RuleName>([
  "itemQuestLinks", // wiki-data#9
]);
