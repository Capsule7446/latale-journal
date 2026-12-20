import { useEffect } from "react";
import type { RefObject } from "react";

/** What gets scrolled: a card, or the page itself (the phone's detail pages). */
type Scroller = {
  get(): number;
  set(top: number): void;
  /** How far it can scroll at most right now. */
  room(): number;
  events: EventTarget;
};

const cardScroller = (el: HTMLElement): Scroller => ({
  get: () => el.scrollTop,
  set: (top) => {
    el.scrollTop = top;
  },
  room: () => el.scrollHeight - el.clientHeight,
  events: el,
});

const pageScroller = (): Scroller => ({
  get: () => window.scrollY,
  set: (top) => window.scrollTo(0, top),
  room: () => document.documentElement.scrollHeight - window.innerHeight,
  events: window,
});

/** The scroller being followed right now and whether its restore is over (the reader's own position). */
let active: { scroller: Scroller; settled: () => boolean } | null = null;

/**
 * Where the open card (or detail page) is scrolled, read at this very moment; undefined while nothing
 * is followed or while a restore is still under way (then the position is not the reader's yet).
 * 离开当前历史记录之前现取：scroll 事件要等下一帧才派发，存档又排在它之后的一帧，
 * 刚滚完就点链接时两者都来不及，返回后位置就丢成 0。
 */
export function currentCardScroll(): number | undefined {
  return active?.settled() ? active.scroller.get() : undefined;
}

function follow(scroller: Scroller) {
  const saved: number = history.state?.journal?.cardScroll ?? 0;
  scroller.set(0);
  let settled = saved <= 0;
  const self = { scroller, settled: () => settled };
  active = self;
  let frame = 0;
  let frames = 0;
  const settle = () => {
    settled = true;
  };
  const restore = () => {
    if (settled) return;
    if (scroller.room() >= saved - 1) {
      scroller.set(saved);
      settled = true;
    } else if (++frames < 180) frame = requestAnimationFrame(restore);
  };
  // The reader taking over the scroll ends the restore.
  for (const type of ["wheel", "touchstart", "keydown"] as const)
    scroller.events.addEventListener(type, settle, { once: true, passive: true });
  restore();
  let queued = 0;
  const save = () => {
    if (!settled || queued) return;
    queued = requestAnimationFrame(() => {
      queued = 0;
      history.replaceState(
        { ...history.state, journal: { ...history.state?.journal, cardScroll: scroller.get() } },
        "",
        location.href,
      );
    });
  };
  scroller.events.addEventListener("scroll", save, { passive: true });
  return () => {
    if (active === self) active = null;
    cancelAnimationFrame(frame);
    cancelAnimationFrame(queued);
    scroller.events.removeEventListener("scroll", save);
    for (const type of ["wheel", "touchstart", "keydown"] as const)
      scroller.events.removeEventListener(type, settle);
  };
}

/**
 * 弹出卡（道具详情、任务详情）自己是滚动容器，下面的页面被锁住，所以卡片的滚动位置跟着历史记录走：
 * 换一件新的从顶部开始；回到某一条历史（浏览器后退，或从别处返回）就滚回读者离开时的位置，
 * 内容够高了才滚。读者自己滚动、点按或敲键盘就结束还原。
 */
export function useCardScroll(card: RefObject<HTMLElement | null>, key: string) {
  useEffect(() => {
    const el = card.current;
    if (!el) return;
    return follow(cardScroller(el));
  }, [card, key]);
}

/** The same for a detail that is a page of its own (手机任务详情): the window scrolls, not a card. */
export function usePageScroll(key: string) {
  useEffect(() => follow(pageScroller()), [key]);
}
