import { useDataQuery } from "../data/use-data-query.ts";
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
  const { state, retry } = useDataQuery<QuestsState<T>>(
    questsRoot(),
    enabled ? scope : null,
    (root) =>
      run(questsSource(root)).then(
        (value) => ({ status: "ready", value }),
        (error) => ({ status: "error", error: questsErrorText(error) }),
      ),
  );
  return { ...state, retry };
}
