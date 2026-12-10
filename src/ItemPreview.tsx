import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AnchorHTMLAttributes, PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { Manifest } from "../contracts/items-v1/types.d.ts";
import { ItemShow } from "./item-show/ItemShow";
import { useItemCatalog } from "./item-catalog";
import type { Item } from "./item-data";

/** 悬停多久弹出、移开多久收起、长按多久弹出、手指移动超过多少算滑动（毫秒／像素）。 */
export const HOVER_DELAY = 300;
export const HIDE_DELAY = 200;
export const LONG_PRESS_DELAY = 500;
const MOVE_TOLERANCE = 10;
const PANEL_WIDTH = 440; // 两块 204 的面板并排 + 间距 + 浮窗内边距与描边
const GAP = 6;

type Mode = "hover" | "touch";
type Place = { left: number; top?: number; bottom?: number; maxHeight: number };

/**
 * 详情里出现的其他道具：桌面悬停（键盘聚焦同样）、手机长按弹出它的「展示」面板；
 * 点击仍是链接本身的跳转。道具不在当前资料版本里时，不出预览，链接照常。
 */
export function PreviewLink({
  itemId,
  children,
  onClick,
  ...anchor
}: { itemId: number | string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const catalog = useItemCatalog();
  const item = catalog?.byId.get(String(itemId));
  const link = useRef<HTMLAnchorElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const press = useRef<{ x: number; y: number } | null>(null);
  const suppress = useRef(false);

  const clear = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
  };
  const close = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    setMode(null);
  }, []);
  const open = (next: Mode) => {
    const rect = link.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.max(8, Math.min(rect.left, innerWidth - Math.min(PANEL_WIDTH, innerWidth - 16) - 8));
    const below = innerHeight - rect.bottom - GAP - 8;
    const above = rect.top - GAP - 8;
    setPlace(
      below >= 280 || below >= above
        ? { left, top: rect.bottom + GAP, maxHeight: Math.max(160, below) }
        : { left, bottom: innerHeight - rect.top + GAP, maxHeight: Math.max(160, above) },
    );
    setMode(next);
  };
  const schedule = (action: () => void, delay: number) => {
    clear();
    timer.current = setTimeout(action, delay);
  };
  useEffect(() => clear, []);

  // 弹出后：点别处、按 Esc、滚动（悬停定位已过期）都收起。
  useEffect(() => {
    if (!mode) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !link.current?.contains(target)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onScroll = () => mode === "hover" && close();
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
      removeEventListener("scroll", onScroll, { capture: true } as EventListenerOptions);
    };
  }, [mode, close]);

  if (!item) {
    return (
      <a {...anchor} onClick={onClick}>
        {children}
      </a>
    );
  }

  const handlers = {
    onPointerEnter: (event: ReactPointerEvent) => {
      if (event.pointerType === "touch") return;
      schedule(() => open("hover"), HOVER_DELAY);
    },
    onPointerLeave: (event: ReactPointerEvent) => {
      if (event.pointerType === "touch") return;
      if (mode === "hover") schedule(close, HIDE_DELAY);
      else clear();
    },
    onPointerDown: (event: ReactPointerEvent) => {
      if (event.pointerType !== "touch") return;
      suppress.current = false;
      press.current = { x: event.clientX, y: event.clientY };
      schedule(() => {
        suppress.current = true;
        press.current = null;
        open("touch");
      }, LONG_PRESS_DELAY);
    },
    onPointerMove: (event: ReactPointerEvent) => {
      const start = press.current;
      if (!start) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE) {
        press.current = null;
        clear();
      }
    },
    onPointerUp: () => {
      if (press.current) {
        press.current = null;
        clear();
      }
    },
    onPointerCancel: () => {
      press.current = null;
      clear();
    },
    // 手机长按会触发系统菜单，长按预览期间不要它。
    onContextMenu: (event: React.MouseEvent) => {
      if (suppress.current || press.current) event.preventDefault();
    },
    onFocus: (event: React.FocusEvent<HTMLAnchorElement>) => {
      if (event.currentTarget.matches(":focus-visible")) schedule(() => open("hover"), HOVER_DELAY);
    },
    onBlur: () => {
      if (mode === "hover") schedule(close, HIDE_DELAY);
      else clear();
    },
    // 预览开着时，Esc 只收预览；不让它继续冒泡去关详情弹出卡。
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === "Escape" && mode) {
        event.stopPropagation();
        close();
      }
    },
    onClick: (event: React.MouseEvent<HTMLAnchorElement>) => {
      if (suppress.current) {
        // 长按结束抬手触发的点击：只留预览，不跳转。
        suppress.current = false;
        event.preventDefault();
        return;
      }
      close();
      onClick?.(event);
    },
  };

  return (
    <>
      <a
        {...anchor}
        ref={link}
        className={["item-preview-link", anchor.className].filter(Boolean).join(" ")}
        aria-describedby={mode ? `item-preview-${itemId}` : undefined}
        {...handlers}
      >
        {children}
      </a>
      {mode &&
        place &&
        createPortal(
          <div
            ref={panel}
            id={`item-preview-${itemId}`}
            className="item-preview"
            role="dialog"
            aria-label={`${item.name}的展示`}
            data-item-preview={itemId}
            data-mode={mode}
            style={place}
            onPointerEnter={() => mode === "hover" && clear()}
            onPointerLeave={() => mode === "hover" && schedule(close, HIDE_DELAY)}
          >
            {mode === "touch" && (
              <div className="item-preview-bar">
                <a
                  href={anchor.href}
                  onClick={(event) => {
                    close();
                    onClick?.(event);
                  }}
                >
                  打开详情
                </a>
                <button type="button" className="icon-button" aria-label="关闭预览" onClick={close}>
                  <X />
                </button>
              </div>
            )}
            <ItemShow item={item} manifest={catalog?.manifest} />
          </div>,
          // 在详情弹出卡里时，预览挂进卡片：点预览不算「点了卡片外面」，不会把卡片关掉。
          link.current?.closest(".item-modal") ?? document.body,
        )}
    </>
  );
}

const CELL_PANEL_WIDTH = 204;
const CELL_GAP = 8;
/** 只有能悬停的大屏才出浮窗；手机没有悬停，点格子直接进详情。 */
const HOVER_QUERY = "(hover: hover) and (min-width: 768px)";

/**
 * 图鉴道具格的悬停浮窗（#57，评审记录第十节）：悬停（键盘聚焦同样）300ms 后，在格子右侧弹出
 * 204 宽的「展示」面板，右边放不下就放左边；移开、点击、Esc、滚动都收起。浮窗不接收指针，
 * 不挡后面的格子。返回给格子用的事件和浮窗节点。
 */
export function useCellPreview<T extends HTMLElement>(item: Item, manifest: Manifest | undefined) {
  const ref = useRef<T>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const open = anchor !== null;

  const close = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    setAnchor(null);
  }, []);
  const schedule = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!matchMedia(HOVER_QUERY).matches) return;
      const rect = ref.current?.getBoundingClientRect();
      if (rect) setAnchor(rect);
    }, HOVER_DELAY);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  // 面板量出高度后再定位：右侧放得下就放右侧，否则放左侧；竖直方向尽量与格子顶对齐，不出屏。
  useLayoutEffect(() => {
    const node = panel.current;
    if (!anchor || !node) return;
    const right = anchor.right + CELL_GAP;
    const fits = right + CELL_PANEL_WIDTH <= innerWidth - 8;
    node.style.left = `${fits ? right : Math.max(8, anchor.left - CELL_GAP - CELL_PANEL_WIDTH)}px`;
    node.style.top = `${Math.max(8, Math.min(anchor.top, innerHeight - node.offsetHeight - 8))}px`;
  }, [anchor]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    addEventListener("scroll", close, { capture: true, passive: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      removeEventListener("scroll", close, { capture: true } as EventListenerOptions);
    };
  }, [open, close]);

  const id = `cell-preview-${item.id}`;
  return {
    ref,
    props: {
      "aria-describedby": open ? id : undefined,
      onPointerEnter: (event: ReactPointerEvent) => {
        if (event.pointerType !== "touch") schedule();
      },
      onPointerLeave: close,
      onFocus: (event: React.FocusEvent<HTMLElement>) => {
        if (event.currentTarget.matches(":focus-visible")) schedule();
      },
      onBlur: close,
      onClick: close,
    },
    node: open
      ? createPortal(
          <div
            ref={panel}
            id={id}
            className="cell-preview"
            role="tooltip"
            data-cell-preview={item.id}
          >
            <ItemShow item={item} manifest={manifest} />
          </div>,
          document.body,
        )
      : null,
  };
}
