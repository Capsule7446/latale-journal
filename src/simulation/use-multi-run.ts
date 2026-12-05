import { useCallback, useEffect, useRef, useState } from "react";
import type { Progress, RunHandle } from "./client.ts";

export type RunState =
  | { status: "idle" }
  | { status: "running"; done: number; total: number }
  | { status: "cancelled" }
  | { status: "error"; message: string };

/** 多次模拟可选的轮数，默认最后一项（10,000）。 */
export const MULTI_ROUNDS = [100, 1_000, 10_000] as const;
export const DEFAULT_ROUNDS = 10_000;

/**
 * 管理一次后台多轮模拟：进度、取消、出错。同一时间只有一次；离开页面（组件卸载）自动取消。
 * 取消后 `start` 得到 `null`，调用方不显示任何结果。
 */
export function useMultiRun() {
  const [state, setState] = useState<RunState>({ status: "idle" });
  const current = useRef<RunHandle<unknown> | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      current.current?.cancel();
    };
  }, []);

  const start = useCallback(async <T>(begin: (onProgress: Progress) => RunHandle<T>): Promise<T | null> => {
    current.current?.cancel();
    setState({ status: "running", done: 0, total: 0 });
    let handle: RunHandle<T>;
    try {
      handle = begin((done, total) => {
        if (mounted.current && current.current === handle) setState({ status: "running", done, total });
      });
    } catch (error) {
      setState({ status: "error", message: error instanceof Error ? error.message : String(error) });
      return null;
    }
    current.current = handle;
    try {
      const value = await handle.result;
      if (current.current !== handle) return null;
      current.current = null;
      if (mounted.current) setState(value === null ? { status: "cancelled" } : { status: "idle" });
      return value;
    } catch (error) {
      if (current.current === handle) current.current = null;
      if (mounted.current)
        setState({ status: "error", message: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }, []);

  const cancel = useCallback(() => current.current?.cancel(), []);
  const reset = useCallback(() => setState({ status: "idle" }), []);
  return { state, start, cancel, reset };
}
