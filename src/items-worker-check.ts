import type { ItemsCheck, ItemsCheckResult } from "./load-items.ts";

/**
 * Worker 校验的上限。正式包（items.json 约 88.6 MB）在桌面 Chromium 上从新建 Worker 到收到回报，
 * 不限速中位 1.8 秒、最长 2.5 秒；CPU 降速 4 倍时最长 3.1 秒。取 10 秒，是所有实测最长值的 3 倍以上：
 * 慢机器照常等到 Worker 回报，只有 Worker 卡死或迟迟不回才放弃。
 */
export const WORKER_CHECK_TIMEOUT_MS = 10_000;

/** 校验用到的 Worker 接口（浏览器的 `Worker`；单测传假的）。 */
export type CheckWorker = {
  onmessage: ((event: MessageEvent<boolean>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(message: ArrayBuffer, transfer: Transferable[]): void;
  terminate(): void;
};

/**
 * items.json 的契约校验放进后台 Worker（`items-check.worker.ts`），本线程同时解析，不再在主线程
 * 上连着跑解析和整份校验。请求、长度和哈希校验仍在本线程（浏览器验收用的 `page.route` 拦得到）。
 * Worker 建不起来返回 `undefined`；加载失败、被取消或超时回报 `unchecked`，都由本线程照常校验。
 * 每次校验新开一个 Worker，有了结果就 `terminate()`。
 */
export function workerItemsCheck(
  createWorker: () => CheckWorker,
  timeoutMs = WORKER_CHECK_TIMEOUT_MS,
): ItemsCheck {
  return (bytes, signal) => {
    let worker: CheckWorker;
    try {
      worker = createWorker();
    } catch {
      return undefined;
    }
    return new Promise<ItemsCheckResult>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (result: ItemsCheckResult) => {
        clearTimeout(timer);
        worker.onmessage = null;
        worker.onerror = null;
        worker.terminate();
        signal?.removeEventListener("abort", onAbort);
        resolve(result);
      };
      const onAbort = () => finish("unchecked");
      worker.onmessage = (event) => finish(event.data === true ? "valid" : "invalid");
      worker.onerror = (event) => {
        event.preventDefault();
        finish("unchecked");
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      timer = setTimeout(() => finish("unchecked"), timeoutMs);
      const whole =
        bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
          ? bytes
          : bytes.slice();
      worker.postMessage(whole.buffer, [whole.buffer]);
    });
  };
}
