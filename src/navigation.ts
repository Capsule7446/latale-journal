import { useEffect, useRef, useState } from "react";
import { currentCardScroll } from "./card-scroll.ts";
import { SIM_PARAMS } from "./routes.ts";

export type Patch = Record<string, string | null>;
export type Update = (patch: Patch, push?: boolean) => void;
type Position = { scroll: number; focus?: string; depth: number };

/**
 * Remembers on the current history entry which page opened it across the item/quest boundary
 * (道具 ↔ 任务, latale-journal#6), so the destination can word its back button and use the
 * browser's own back (which restores the origin's tab, page and scroll) instead of pushing.
 */
export type Origin = "item" | "quest";
export const originOf = (): Origin | undefined => history.state?.journal?.origin;
export function markOrigin(origin: Origin) {
  history.replaceState(
    { ...history.state, journal: { ...history.state?.journal, origin } },
    "",
    location.href,
  );
}

/** 普通左键点链接（没按 Ctrl／⌘／Shift／Alt）：页面自己处理；其余交给浏览器（新标签、新窗口等）。 */
export const isPlainClick = (event: {
  button: number;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}) => event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;

export function useNavigation() {
  const [search, setSearch] = useState(location.search);
  const restore = useRef<Position | null>(null);
  useEffect(() => {
    history.scrollRestoration = "manual";
    const onPop = () => {
      restore.current = history.state?.journal || { scroll: 0, depth: 0 };
      setSearch(location.search);
    };
    const save = () => {
      history.replaceState(
        {
          ...history.state,
          journal: {
            ...history.state?.journal,
            depth: history.state?.journal?.depth || 0,
            scroll: window.scrollY,
            focus: (document.activeElement as HTMLElement)?.id,
          },
        },
        "",
        location.href,
      );
    };
    addEventListener("popstate", onPop);
    addEventListener("scroll", save, { passive: true });
    addEventListener("focusin", save);
    return () => {
      removeEventListener("popstate", onPop);
      removeEventListener("scroll", save);
      removeEventListener("focusin", save);
    };
  }, []);
  useEffect(() => {
    if (!restore.current) return;
    const position = restore.current;
    // 列表用 useDeferredValue 渲染：返回时先画旧搜索词的列表，新列表在稍后的低优先级渲染里才出现。
    // 只试一帧的话，慢机器或整套测试里目标格还没画出来，焦点就丢了（static-items 的「返回列表」
    // 偶发失败即此因）。所以滚动先还原，焦点最多等 5 秒（整套测试里 CPU 被压慢时 1.5 秒不够），
    // 目标一出现就聚焦并再还原一次滚动；离开这一页（search 变）就停。
    let frame = 0;
    const deadline = performance.now() + 5000;
    const attempt = () => {
      window.scrollTo(0, position.scroll);
      const target = position.focus
        ? document.getElementById(position.focus)
        : null;
      if (position.focus && !target && performance.now() < deadline) {
        frame = requestAnimationFrame(attempt);
        return;
      }
      target?.focus({ preventScroll: true });
      restore.current = null;
    };
    frame = requestAnimationFrame(attempt);
    return () => cancelAnimationFrame(frame);
  }, [search]);
  const update: Update = (patch, push = false) => {
    const params = new URLSearchParams(location.search);
    const fromItem = params.get("item");
    // 换道具：上一件的目标阶和所选方案不属于新道具。
    if ("item" in patch) for (const key of SIM_PARAMS) params.delete(key);
    for (const [key, value] of Object.entries(patch))
      value === null || value === ""
        ? params.delete(key)
        : params.set(key, value);
    const next = params.size ? `?${params}` : location.pathname;
    if (push) {
      const depth = history.state?.journal?.depth || 0;
      // The open card's scroll is stored with the entry being left, read now: waiting for its scroll
      // event (a frame later) loses it when the reader follows a link right after scrolling.
      const cardScroll = currentCardScroll();
      history.replaceState(
        {
          ...history.state,
          journal: {
            ...history.state?.journal,
            depth,
            scroll: window.scrollY,
            focus: (document.activeElement as HTMLElement)?.id,
            ...(cardScroll === undefined ? {} : { cardScroll }),
          },
        },
        "",
        location.href,
      );
      history.pushState(
        { journal: { depth: depth + 1, scroll: 0, fromItem } },
        "",
        next,
      );
    } else history.replaceState(history.state, "", next);
    setSearch(location.search);
  };
  const back = () => {
    if (history.state?.journal?.depth) history.back();
    else {
      update({ item: null, tab: null, relation: null });
      window.scrollTo(0, 0);
    }
  };
  return { params: new URLSearchParams(search), update, back };
}
