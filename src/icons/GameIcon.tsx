import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { placeholderText } from "./icon-text.ts";
import { useIcon } from "./use-icons.ts";
import type { IconTarget } from "./use-icons.ts";

/**
 * One icon slot (journal#36). A verified image renders at its frame row's real size (journal#173): 32×32
 * for item atlases, 54×54 for a beauty atlas cell, `pixelated`, never blurred or stretched. The slot's CSS
 * may draw a 32×32 at an integer factor or fit it into a small inline slot, as before; a 54×54 is never
 * enlarged or cropped — it stays 54×54, centred, and only shrinks into a slot smaller than itself (the
 * slot's `--icon-fit`, see `styles.css`). Anything else keeps `placeholder` and says why on hover. A load
 * failure never affects the text next to it.
 *
 * `decorative` (list rows, inside a button): hidden from assistive tech, the reason stays as a tooltip.
 * Otherwise a non-image slot is an `img` role labelled with the reason.
 */
export function GameIcon({
  target,
  placeholder,
  unconnectedText,
  className = "",
  decorative = false,
}: {
  target: IconTarget | null;
  placeholder: ReactNode;
  unconnectedText: string;
  className?: string;
  decorative?: boolean;
}) {
  const view = useIcon(target);
  const [broken, setBroken] = useState(false);
  const url = view.status === "ok" ? view.url : null;
  useEffect(() => setBroken(false), [url]);
  if (view.status === "ok" && !broken)
    return (
      <span className={`item-icon has-image ${className}`.trim()} aria-hidden="true">
        <img
          className="pixel-icon"
          src={view.url}
          alt=""
          width={view.width}
          height={view.height}
          data-frame={`${view.width}x${view.height}`}
          onError={() => setBroken(true)}
        />
      </span>
    );
  const text =
    broken ? "图标读取失败：图片无法显示" : placeholderText(view, unconnectedText);
  return (
    <span
      className={`item-icon ${className}`.trim()}
      data-icon-status={broken ? "error" : view.status}
      data-icon-reason={view.status === "missing" ? view.reason : undefined}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": text ?? undefined })}
      title={text ?? undefined}
    >
      {placeholder}
    </span>
  );
}
