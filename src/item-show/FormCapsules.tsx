import { useEffect, useMemo, useRef } from "react";
import type { Manifest } from "../../contracts/items-v1/types.d.ts";
import { SEGMENTED_TAB, SEGMENTED_TABLIST } from "../SegmentedTabs";
import { useForgeBackStages, useForgeChain } from "../tabs/equip/growth";
import { useRuleRowsByIds } from "../tabs/shared/rule-data";
import { FORM_LIMIT, formEntries, seriesIds } from "./forge-series";
import type { BackStage } from "./forge-series";

const resolved = (ref: { id: number | null; state: string } | null | undefined) =>
  ref && ref.state === "resolved" ? ref.id : null;

/**
 * 强化形态胶囊（原型 B1）：初始、☆、★、★☆、★★、★★☆、★★★，当前所在的形态高亮，点一个就换到那件道具。
 * 系列由强化配方连出（往前用来源倒着找，往后沿配方走）；没有强化系列、系列不是 ☆／★ 形态、
 * 资料还没读到时整行不画（模板不写说明句）。
 */
export function FormCapsules({
  id,
  manifest,
  onOpen,
}: {
  id: number;
  manifest: Manifest | undefined;
  onOpen: (id: string) => void;
}) {
  const back = useForgeBackStages(id, manifest);
  const forward = useForgeChain("strengthen", id, FORM_LIMIT, manifest);
  const ids = useMemo(() => {
    if (back.status !== "ready" || forward.status !== "ready") return [];
    const before: BackStage[] = back.value.map((options) => ({
      main: resolved(options[0]?.recipe?.mainItem),
      strengthenOnly: options.every(({ route }) => route.kind === "strengthen"),
    }));
    const after = forward.value.stages.map((stage) => [
      ...new Set(stage.options.flatMap(({ recipe }) => resolved(recipe?.result) ?? [])),
    ]);
    return seriesIds(id, before, after) ?? [];
  }, [id, back, forward]);
  const sortedIds = useMemo(() => [...ids].sort((a, b) => a - b), [ids]);
  const rows = useRuleRowsByIds("publicItems", sortedIds, manifest);
  const entries = useMemo(() => {
    if (rows.status !== "ready" || ids.length === 0) return null;
    return formEntries(ids, new Map([...rows.value].map(([itemId, row]) => [itemId, row.name])));
  }, [ids, rows]);

  const strip = useRef<HTMLDivElement>(null);
  // 手机上放不下时，当前形态始终滚进可见范围；只滚这一条，不带动页面。
  useEffect(() => {
    const bar = strip.current;
    const current = bar?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!bar || !current) return;
    const area = bar.getBoundingClientRect();
    const box = current.getBoundingClientRect();
    if (box.left < area.left) bar.scrollLeft += box.left - area.left - 12;
    else if (box.right > area.right) bar.scrollLeft += box.right - area.right + 12;
  }, [entries, id]);

  if (!entries) return null;
  return (
    <div
      className={`${SEGMENTED_TABLIST} form-capsules`}
      role="group"
      aria-label="强化形态"
      data-testid="form-capsules"
      ref={strip}
    >
      {entries.map((entry) => {
        const current = entry.id === id;
        return (
          <button
            key={entry.id}
            type="button"
            className={SEGMENTED_TAB}
            data-form-id={entry.id}
            data-current={current || undefined}
            data-selected={current || undefined}
            aria-pressed={current}
            onClick={() => !current && onOpen(String(entry.id))}
          >
            {entry.label}
          </button>
        );
      })}
    </div>
  );
}
