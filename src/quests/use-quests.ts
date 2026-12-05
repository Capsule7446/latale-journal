import { useCallback, useEffect, useMemo, useState } from "react";
import { QuestsLoadError, createQuestsSource } from "./load-quests.ts";
import type { QuestsSource } from "./load-quests.ts";
import { QUESTS_CONTRACT } from "./quests-contract-lock.ts";

/**
 * idle        nothing asked for yet
 * unconnected no quests data root configured: 资料未接入
 * loading     request in flight
 * error       the package could not be read or failed a check; retry() is offered
 * ready       verified rows
 * A failed read is `error`, never an empty result.
 */
export type QuestsState<T> =
  | { status: "idle" | "loading" | "unconnected" }
  | { status: "error"; error: string }
  | { status: "ready"; value: T };
export type QuestsResult<T> = QuestsState<T> & { retry: () => void };

export function questsRoot() {
  return document
    .querySelector<HTMLMetaElement>('meta[name="quests-data-root"]')
    ?.content.trim();
}

const sources = new Map<string, QuestsSource>();
/** One shared source (and in-memory page cache) per root. */
export function questsSource(root: string) {
  const key = `${root}\n${QUESTS_CONTRACT.sha256}`;
  let source = sources.get(key);
  if (!source) {
    source = createQuestsSource({ root, contractSha256: QUESTS_CONTRACT.sha256 });
    sources.set(key, source);
  }
  return source;
}

export const questsErrorText = (error: unknown) =>
  error instanceof QuestsLoadError ? error.message : "任务资料读取失败，请重试。";

/** Runs `run` against the shared source whenever `scope` changes; `enabled` false stays idle. */
export function useQuestsQuery<T>(
  scope: string,
  run: (source: QuestsSource) => Promise<T>,
  enabled = true,
): QuestsResult<T> {
  const root = questsRoot();
  const [attempt, setAttempt] = useState(0);
  const queryKey = `${scope}\n${attempt}`;
  const [settled, setSettled] = useState<{ key: string; state: QuestsState<T> }>();
  useEffect(() => {
    if (!root || !enabled) return;
    let current = true;
    run(questsSource(root)).then(
      (value) => {
        if (current) setSettled({ key: queryKey, state: { status: "ready", value } });
      },
      (error) => {
        if (current)
          setSettled({
            key: queryKey,
            state: { status: "error", error: questsErrorText(error) },
          });
      },
    );
    return () => {
      current = false;
    };
    // `run` is fully described by `scope`.
  }, [root, enabled, queryKey]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const state = useMemo<QuestsState<T>>(
    () =>
      !root
        ? { status: "unconnected" }
        : !enabled
          ? { status: "idle" }
          : settled?.key === queryKey
            ? settled.state
            : { status: "loading" },
    [root, enabled, settled, queryKey],
  );
  return { ...state, retry };
}
