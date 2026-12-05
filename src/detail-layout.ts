import { useSyncExternalStore } from "react";
import { SIM_PARAMS } from "./routes.ts";
import { TAB_PARAM } from "./detail-tabs.ts";

/**
 * 详情「展开」状态：桌面把列表收起、详情占满整宽。只记在本机浏览器，不进 URL、不分享。
 * 窄屏（容器宽度 < 1024px）本来就是全宽，按钮由样式隐藏，状态不起作用。
 */
export const EXPANDED_KEY = "journal-detail-expanded";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function readExpanded(storage: StorageLike | null): boolean {
  try {
    return storage?.getItem(EXPANDED_KEY) === "1";
  } catch {
    return false;
  }
}

const browserStorage = (): StorageLike | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

let current: boolean | undefined;
const listeners = new Set<() => void>();
const snapshot = () => (current ??= readExpanded(browserStorage()));
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === EXPANDED_KEY) {
      current = readExpanded(browserStorage());
      listener();
    }
  };
  addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    removeEventListener("storage", onStorage);
  };
};

export function setExpanded(value: boolean) {
  current = value;
  try {
    browserStorage()?.setItem(EXPANDED_KEY, value ? "1" : "0");
  } catch {
    /* 存储不可用：本次页面内仍然有效。 */
  }
  listeners.forEach((listener) => listener());
}

export function useDetailExpanded(): [boolean, (value: boolean) => void] {
  const expanded = useSyncExternalStore(subscribe, snapshot, () => false);
  return [expanded, setExpanded];
}

/**
 * 分享链接：只带道具、标签和模拟的目标阶／所选方案，不带列表筛选、页码、模拟结果、历史和本机设置。
 * 返回相对于当前页面的完整地址。
 */
export function shareUrl(params: URLSearchParams, base: string): string {
  const keep = new URLSearchParams();
  for (const key of ["item", TAB_PARAM, ...SIM_PARAMS]) {
    const value = params.get(key);
    if (value) keep.set(key, value);
  }
  const url = new URL(base);
  url.search = keep.toString();
  url.hash = "";
  return url.toString();
}
