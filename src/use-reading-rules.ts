import type { Manifest } from "../contracts/items-v1/types.d.ts";
import type { RuleRows } from "../contracts/reading-rules-v1/types.d.ts";
import { useDataQuery } from "./data/use-data-query.ts";
import { rulesMatchItems } from "./item-data.ts";
import { READING_RULES_CONTRACT } from "./reading-rules-contract-lock.ts";
import { RulesLoadError, createRulesSource } from "./load-reading-rules.ts";
import type { RuleName, RulesSource } from "./load-reading-rules.ts";

/**
 * loading     request in flight (also while the items release is not ready yet)
 * unconnected no rules data root configured: 资料未接入
 * error       the package could not be read or failed a check; retry() is offered
 * absent      package read and verified, and it holds no record for this key
 * ready       record(s) found
 */
export type RuleState<T> =
  | { status: "loading" | "unconnected" }
  | { status: "error"; error: string }
  | { status: "absent" }
  | { status: "ready"; value: T };
export type RuleResult<T> = RuleState<T> & { retry: () => void };

/** A failed read is `error`, never `absent`; only a verified index without the key is. */
export async function settleRule<T>(
  run: () => Promise<T | undefined>,
  isEmpty: (value: T) => boolean = () => false,
): Promise<RuleState<T>> {
  try {
    const value = await run();
    return value === undefined || isEmpty(value)
      ? { status: "absent" }
      : { status: "ready", value };
  } catch (error) {
    return {
      status: "error",
      error:
        error instanceof RulesLoadError
          ? error.message
          : "规则资料读取失败，请重试。",
    };
  }
}

const sources = new Map<string, RulesSource>();

export function rulesRoot() {
  return document
    .querySelector<HTMLMetaElement>('meta[name="rules-data-root"]')
    ?.content.trim();
}

/** One shared source (and in-memory page cache) per root and items release. */
function sourceFor(root: string, items: Manifest) {
  const key = `${root}\n${READING_RULES_CONTRACT.sha256}\n${items.dataVersion}`;
  let source = sources.get(key);
  if (!source) {
    source = createRulesSource({
      root,
      contractSha256: READING_RULES_CONTRACT.sha256,
      sameRelease: (rules) => rulesMatchItems(items, rules),
    });
    sources.set(key, source);
  }
  return source;
}

/**
 * 道具清单一到就打开配对的规则包（入口、清单、配对校验），之后页面的查询直接用已打开的读取器。
 * 失败不出声：打开失败会被资料源忘掉，页面自己的查询照常报错并可重试。
 */
export function preopenRules(items: Manifest) {
  const root = rulesRoot();
  if (root) sourceFor(root, items).reader().catch(() => {});
}

export function useRuleQuery<T>(
  items: Manifest | undefined,
  scope: string,
  run: (source: RulesSource) => Promise<T | undefined>,
  isEmpty: (value: T) => boolean = () => false,
): RuleResult<T> {
  // 道具清单没到之前不查，显示加载中。
  const { state, retry } = useDataQuery<RuleState<T>>(
    rulesRoot(),
    items ? `${items.dataVersion}\n${scope}` : null,
    (root) => settleRule(() => run(sourceFor(root, items!)), isEmpty),
  );
  return { ...(state.status === "idle" ? { status: "loading" } : state), retry };
}

/** One record by business id: 加载中 / 未接入 / 读取失败 / 无记录 / 有记录. */
export function useRuleRow<K extends RuleName>(
  name: K,
  id: number,
  items: Manifest | undefined,
) {
  return useRuleQuery<RuleRows[K]>(items, `row\n${name}\n${id}`, (source) =>
    source.find(name, id),
  );
}

/**
 * For each named collection: does the verified package hold at least one row of it? A declared but
 * empty collection means the producer has not exported it (资料未接入), not that an item has no record.
 * Pass `items` undefined to skip the read (state stays `loading`).
 */
export function useCollectionsExported(
  names: readonly RuleName[],
  items: Manifest | undefined,
) {
  return useRuleQuery<Map<RuleName, boolean>>(
    items,
    `exported\n${names.join(",")}`,
    async (source) => {
      const { collections } = (await source.reader()).manifest;
      return new Map(
        names.map((name) => [
          name,
          (collections.find((entry) => entry.name === name)?.count ?? 0) > 0,
        ]),
      );
    },
  );
}

/** One page of a collection; an empty page is reported as 无记录. */
export function useRuleRows<K extends RuleName>(
  name: K,
  ordinal: number,
  items: Manifest | undefined,
) {
  return useRuleQuery<RuleRows[K][]>(
    items,
    `page\n${name}\n${ordinal}`,
    async (source) => {
      const collection = (await source.reader()).manifest.collections.find(
        (c) => c.name === name,
      );
      // An empty collection or a page past the last one is "no record", not a failure.
      return collection?.parts[ordinal] ? source.page(name, ordinal) : undefined;
    },
    (rows) => rows.length === 0,
  );
}
