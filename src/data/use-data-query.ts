import { useCallback, useEffect, useMemo, useState } from "react";

/**
 * 三个分片资料包（规则、任务、图标）查询 hook 共用的状态机。
 * unconnected 没有配置资料根地址：资料未接入
 * idle        没有要查的（`scope` 为 null）；各 hook 自己决定这时显示什么
 * loading     这个 `scope` 的查询还没落定（含重试后的新一轮）
 * 其余        `settle` 落定的结果，原样返回
 */
export type DataQueryState<S> =
  | { status: "unconnected" }
  | { status: "idle" }
  | { status: "loading" }
  | S;
export type DataQueryResult<S> = { state: DataQueryState<S>; retry: () => void };

/**
 * `scope` 完整描述这次查询（变了才重查）；`settle` 不得拒绝，读取失败要换成各包自己的错误状态。
 * 过时的结果（`scope` 已变、重试过或组件已卸载）一律丢弃。
 */
export function useDataQuery<S>(
  root: string | undefined,
  scope: string | null,
  settle: (root: string) => Promise<S>,
): DataQueryResult<S> {
  const [attempt, setAttempt] = useState(0);
  const key = scope === null ? null : `${scope}\n${attempt}`;
  const [settled, setSettled] = useState<{ key: string; state: S }>();
  useEffect(() => {
    if (!root || key === null) return;
    let current = true;
    settle(root).then((state) => {
      if (current) setSettled({ key, state });
    });
    return () => {
      current = false;
    };
    // `settle` is fully described by `scope`.
  }, [root, key]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const state = useMemo<DataQueryState<S>>(
    () =>
      !root
        ? { status: "unconnected" }
        : key === null
          ? { status: "idle" }
          : settled?.key === key
            ? settled.state
            : { status: "loading" },
    [root, settled, key],
  );
  return { state, retry };
}
