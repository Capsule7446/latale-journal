/**
 * 后台校验 items.json：收到已通过长度和 SHA-256 校验的字节（转移过来的 ArrayBuffer），用应用自带的
 * 同一份 `contracts/items-v1/validate.mjs` 解析并 `assertDocument("items", …)`，只回报通过（true）
 * 或不通过（false），不回传解析结果——主线程自己同时解析一份来用。每次校验新开一个 Worker，
 * 回报后由主线程 `terminate()`（`items-worker-check.ts`）。
 */
import { assertDocument } from "../contracts/items-v1/validate.mjs";

declare const WorkerGlobalScope: (abstract new () => object) | undefined;
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  const scope = self as unknown as {
    postMessage(message: boolean): void;
    onmessage: ((event: MessageEvent<ArrayBuffer>) => void) | null;
  };
  scope.onmessage = (event) => {
    let valid = true;
    try {
      assertDocument(
        "items",
        JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(event.data)),
      );
    } catch {
      valid = false;
    }
    scope.postMessage(valid);
  };
}
