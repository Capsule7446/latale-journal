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
        placeholder="未定价"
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
    </span>
  );
}
