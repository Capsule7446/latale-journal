import { useCallback, useSyncExternalStore } from "react";

/** 手机宽度：与外壳底栏的断点一致。 */
export const NARROW_QUERY = "(max-width: 767px)";

/** 媒体查询是否命中；首屏就读当前值，之后随窗口变化。没有 `matchMedia` 的预渲染按不命中。 */
export function useMediaQuery(query: string) {
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => matchMedia(query).matches,
    () => false,
  );
}

export const useNarrow = () => useMediaQuery(NARROW_QUERY);
