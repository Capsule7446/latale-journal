import { useEffect } from "react";

/** 页面在时把浏览器标题换成 `title`，离开或换标题时还原成原来的；`undefined` 不动标题。 */
export function useDocumentTitle(title: string | undefined) {
  useEffect(() => {
    if (title === undefined) return;
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
