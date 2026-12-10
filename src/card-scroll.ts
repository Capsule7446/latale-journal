import { useEffect } from "react";
import type { RefObject } from "react";

/**
 * 弹出卡（道具详情、任务详情）自己是滚动容器，下面的页面被锁住，所以卡片的滚动位置跟着历史记录走：
 * 换一件新的从顶部开始；回到某一条历史（浏览器后退，或从别处返回）就滚回读者离开时的位置，
 * 内容够高了才滚。读者自己滚动、点按或敲键盘就结束还原。
 */
export function useCardScroll(card: RefObject<HTMLElement | null>, key: string) {
  useEffect(() => {
    const el = card.current;
    if (!el) return;
    const saved: number = history.state?.journal?.cardScroll ?? 0;
    el.scrollTop = 0;
    let settled = saved <= 0;
    let frame = 0;
    let frames = 0;
    const settle = () => {
      settled = true;
    };
    const restore = () => {
      if (settled) return;
      if (el.scrollHeight - el.clientHeight >= saved - 1) {
        el.scrollTop = saved;
        settled = true;
      } else if (++frames < 180) frame = requestAnimationFrame(restore);
    };
    // The reader taking over the scroll ends the restore.
    for (const type of ["wheel", "touchstart", "keydown"] as const)
      el.addEventListener(type, settle, { once: true, passive: true });
    restore();
    let queued = 0;
    const save = () => {
      if (!settled || queued) return;
      queued = requestAnimationFrame(() => {
        queued = 0;
        history.replaceState(
          { ...history.state, journal: { ...history.state?.journal, cardScroll: el.scrollTop } },
          "",
          location.href,
        );
      });
    };
    el.addEventListener("scroll", save, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(queued);
      el.removeEventListener("scroll", save);
      for (const type of ["wheel", "touchstart", "keydown"] as const)
        el.removeEventListener(type, settle);
    };
  }, [card, key]);
}
