import { useCallback, useEffect, useRef, useState } from "react";
import type { Manifest } from "../contracts/items-v1/types.d.ts";
import { ITEMS_CONTRACT } from "./items-contract-lock";
import { ItemsLoadError, loadItemsRelease } from "./load-items";
import type {
  ItemsCheck,
  ItemsCheckResult,
  ItemsRelease,
  VerifiedMark,
} from "./load-items";

/** 本机记的「已校验」标记（见 `VerifiedMark`），不属于本机配置，不进配置导出。 */
const VERIFIED_KEY = "journal-items-verified-v1";
const localMark: VerifiedMark = {
  read: () => localStorage.getItem(VERIFIED_KEY),
  write: (value) => localStorage.setItem(VERIFIED_KEY, value),
};

/**
 * items.json 的契约校验放进后台 Worker（`items-check.worker.ts`），本线程同时解析，不再在主线程
 * 上连着跑解析和整份校验。请求、长度和哈希校验仍在本线程（浏览器验收用的 `page.route` 拦得到）。
 * Worker 建不起来返回 `undefined`、加载失败回报 `unchecked`，两种都由本线程照常校验。
 */
const checkInWorker: ItemsCheck = (bytes, signal) => {
  let worker: Worker;
  try {
    worker = new Worker(new URL("./items-check.worker.ts", import.meta.url), {
      type: "module",
    });
  } catch {
    return undefined;
  }
  return new Promise<ItemsCheckResult>((resolve) => {
    const finish = (result: ItemsCheckResult) => {
      worker.terminate();
      signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const onAbort = () => finish("unchecked");
    worker.onmessage = (event: MessageEvent<boolean>) =>
      finish(event.data === true ? "valid" : "invalid");
    worker.onerror = (event) => {
      event.preventDefault();
      finish("unchecked");
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    const whole =
      bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
        ? bytes
        : bytes.slice();
    worker.postMessage(whole.buffer, [whole.buffer]);
  });
};

type LoadState = {
  status: "unconnected" | "loading" | "ready" | "error";
  release?: ItemsRelease;
  /** 第一次读取时已通过校验、items.json 还没读完的清单。 */
  early?: Manifest;
  error?: string;
};

export function useItems() {
  const root = document
    .querySelector<HTMLMetaElement>('meta[name="items-data-root"]')
    ?.content.trim();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState>({
    status: root ? "loading" : "unconnected",
  });
  // 最近一次读到的 release：再检查时入口的资料版本和清单登记都没变，就原样沿用，不再请求 items.json（清单照常请求并校验）。
  const latest = useRef<ItemsRelease | undefined>(undefined);
  latest.current = state.release;
  useEffect(() => {
    if (!root) return;
    const controller = new AbortController();
    setState((previous) => ({ status: "loading", release: previous.release }));
    loadItemsRelease({
      root,
      contract: ITEMS_CONTRACT,
      signal: controller.signal,
      checkItems: typeof Worker === "undefined" ? undefined : checkInWorker,
      verified: localMark,
      previous: latest.current,
      onManifest: (manifest) => {
        if (!controller.signal.aborted)
          setState((previous) =>
            previous.status === "loading" && !previous.release
              ? { ...previous, early: manifest }
              : previous,
          );
      },
    }).then(
      (release) => {
        if (!controller.signal.aborted) setState({ status: "ready", release });
      },
      (error) => {
        if (!controller.signal.aborted)
          setState((previous) => ({
            status: "error",
            release: previous.release,
            error:
              error instanceof ItemsLoadError
                ? error.message
                : "资料读取失败，请重试。",
          }));
      },
    );
    return () => controller.abort();
  }, [root, attempt]);
  // 重新联网时重新读一次资料入口（设置里的「联网」胶囊只显示状态，读取出错时点它重试）。
  useEffect(() => {
    if (!root) return;
    const onOnline = () => setAttempt((value) => value + 1);
    addEventListener("online", onOnline);
    return () => removeEventListener("online", onOnline);
  }, [root]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const { early, ...rest } = state;
  /**
   * 只需要清单的界面（外壳的版本号和计数、首页状态行、羁绊）用它：有 release 就是 release 的清单
   * （新版本整体切换，读取中、失败都继续用已验证的旧版）；第一次读取时清单一验证完就提前给出；
   * 第一次就失败时没有。
   */
  const manifest =
    state.release?.manifest ?? (state.status === "loading" ? early : undefined);
  return { ...rest, manifest, retry };
}
