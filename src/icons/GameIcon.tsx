import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { placeholderText } from "./icon-text.ts";
import { useIcon } from "./use-icons.ts";
import type { IconTarget } from "./use-icons.ts";

/**
 * One icon slot (journal#36). A verified image renders at its native 32×32 (`pixelated`, never blurred
 * or stretched); anything else keeps `placeholder` and says why on hover. A load failure never affects
 * the text next to it.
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
  if (url && !broken)
    return (
      <span className={`item-icon has-image ${className}`.trim()} aria-hidden="true">
        <img
          className="pixel-icon"
          src={url}
          alt=""
          width="32"
          height="32"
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
