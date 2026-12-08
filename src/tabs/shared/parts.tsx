import type { ReactNode } from "react";
import type { ItemRef } from "../../../contracts/reading-rules-v1/types.d.ts";
import { ItemRefView } from "./rule-data";

/** Material slots in slot order: item × count, one per line. Same item in two slots stays two lines. */
export function MaterialList({
  materials,
  showQuality = false,
}: {
  materials: readonly {
    slot: number;
    item: ItemRef;
    count: number;
    quality?: number;
  }[];
  /** Quality is a raw check value; shown only when asked and non-zero. */
  showQuality?: boolean;
}) {
  if (materials.length === 0) return <span className="muted">无另投材料</span>;
  return (
    <ul className="material-list">
      {materials.map((material) => (
        <li key={material.slot}>
          <ItemRefView item={material.item} count={material.count} />
          {showQuality && !!material.quality && (
            <small className="muted"> · 品质原值 {material.quality}</small>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Label/value rows for one scheme. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="fact-list">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
