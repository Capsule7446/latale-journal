import { useEffect, useState } from "react";
import { parsePriceInput, setPrice, useSimSettings } from "./settings.ts";

/** 单价：当场填，不保存（只在内存里，刷新或换道具就清空）。强化、镶嵌、觉醒的试算材料表共用。 */
export function PriceInput({ id, label }: { id: string; label: string }) {
  const { settings, store } = useSimSettings();
  const stored = settings.prices[id];
  const [draft, setDraft] = useState(stored === undefined ? "" : String(stored));
  useEffect(() => setDraft(stored === undefined ? "" : String(stored)), [stored]);
  const invalid = parsePriceInput(draft).kind === "invalid";
  return (
    <span className="price-input">
      <input
        aria-label={`${label} 单价`}
        inputMode="decimal"
        autoComplete="off"
        placeholder="—"
        value={draft}
        aria-invalid={invalid}
        data-material={id}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          const next = parsePriceInput(text);
          if (next.kind === "clear") store.update((s) => setPrice(s, id, null));
          else if (next.kind === "value") store.update((s) => setPrice(s, id, next.value));
        }}
      />
      <span className="muted">Ely</span>
    </span>
  );
}

/** 开了「减少动效」：不播动画，计算中不刷新分布，直接显示最终结果。 */
export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return reduced;
}
