import { useCallback, useState } from "react";

/**
 * 模拟结果的暂存：从路线表或预览追查材料、再按浏览器「返回」回来时，恢复本次模拟结果。
 *
 * 只在本次浏览会话里保留（内存 + sessionStorage），不进 URL、不进 localStorage，所以分享链接、
 * 新窗口和下次打开都看不到它；它不是历史记录（历史见 history.ts）。
 */

const PREFIX = "journal-sim-result-v1:";
const memory = new Map<string, unknown>();

function session(): Pick<Storage, "getItem" | "setItem" | "removeItem"> | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

export function loadResult<T>(key: string): T | null {
  if (memory.has(key)) return (memory.get(key) as T | null) ?? null;
  try {
    const raw = session()?.getItem(PREFIX + key);
    if (!raw) return null;
    const value = JSON.parse(raw) as T;
    memory.set(key, value);
    return value;
  } catch {
    return null;
  }
}

export function saveResult<T>(key: string, value: T | null): void {
  if (value === null) memory.delete(key);
  else memory.set(key, value);
  try {
    if (value === null) session()?.removeItem(PREFIX + key);
    else session()?.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* 存储满或不可用：内存里的仍有效。 */
  }
}

/** 一个会随返回恢复的状态。`key` 应含道具与模拟范围（强化／镶嵌／觉醒）。 */
export function useRestoredResult<T>(key: string): [T | null, (value: T | null) => void] {
  const [value, setValue] = useState<T | null>(() => loadResult<T>(key));
  const set = useCallback(
    (next: T | null) => {
      setValue(next);
      saveResult(key, next);
    },
    [key],
  );
  return [value, set];
}
