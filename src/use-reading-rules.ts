import { useCallback, useEffect, useMemo, useState } from "react";
import type { Manifest } from "../contracts/items-v1/types.d.ts";
import type { RuleRows } from "../contracts/reading-rules-v1/types.d.ts";
import { rulesMatchItems } from "./item-data.ts";
import { RulesLoadError, createRulesSource } from "./load-reading-rules.ts";
import type { RuleName, RulesSource } from "./load-reading-rules.ts";

// Injected by vite.config.ts from the contract files this build ships.
declare const __READING_RULES_CONTRACT_SHA256__: string;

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
  const key = `${root}\n${__READING_RULES_CONTRACT_SHA256__}\n${items.dataVersion}`;
  let source = sources.get(key);
  if (!source) {
    source = createRulesSource({
      root,
      contractSha256: __READING_RULES_CONTRACT_SHA256__,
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
  const root = rulesRoot();
  const [attempt, setAttempt] = useState(0);
  const queryKey = `${items?.dataVersion}\n${scope}\n${attempt}`;
  const [settled, setSettled] = useState<{
    key: string;
    state: RuleState<T>;
  }>();
  useEffect(() => {
    if (!root || !items) return;
    let current = true;
    settleRule(() => run(sourceFor(root, items)), isEmpty).then((state) => {
      if (current) setSettled({ key: queryKey, state });
    });
    return () => {
      current = false;
    };
    // `run` and `isEmpty` are fully described by `scope` and `items`.
  }, [root, items, queryKey]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const state = useMemo<RuleState<T>>(
    () =>
      !root
        ? { status: "unconnected" }
        : settled?.key === queryKey
          ? settled.state
          : { status: "loading" },
    [root, settled, queryKey],
  );
  return { ...state, retry };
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
