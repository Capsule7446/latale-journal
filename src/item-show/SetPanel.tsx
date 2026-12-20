import type { Manifest } from "../../contracts/items-v1/types.d.ts";
import { useRuleRow } from "../use-reading-rules";
import { EffectLine, Gate, StatLine } from "./parts";
import { colorCss, setLine, tierPieces } from "./format";
import type { SetEntry } from "./format";

/** One tier entry: an attribute (client template) or an effect (client text). */
function Entry({
  entry,
  manifest,
}: {
  entry: SetEntry;
  manifest: Manifest | undefined;
}) {
  const line = setLine(entry);
  if (line.kind === "stat")
    return <StatLine type={line.code} value={line.value} manifest={manifest} />;
  if (line.kind === "effect")
    return <EffectLine effectId={line.effectId} manifest={manifest} />;
  return (
    <li className="show-stat" data-rule-status="unrecognized">
      <span className="show-note">
        未识别的套装效果类型 {line.type}（编号 {line.code}，值 {line.value}）
      </span>
    </li>
  );
}

/**
 * The set panel beside the item panel: set name | purple 全套装属性 + full effects | (2)套装 …
 * tiers (prototype order, B19). Tier k is the (k+1)-piece tier and tiers are listed separately,
 * never added up.
 * Members and the 套装 tab belong to the set tab; the panel only needs the rule row.
 */
export function SetPanel({
  setId,
  manifest,
}: {
  setId: number;
  manifest: Manifest | undefined;
}) {
  const rule = useRuleRow("equipmentSetRules", setId, manifest);
  const colorRow = useRuleRow("panelColors", 1, manifest);
  const headerColor = colorCss(colorRow.status === "ready" ? colorRow.value.set.header : undefined);
  return (
    <aside className="game-panel set-panel" aria-label="套装面板" data-set-id={setId}>
      <Gate result={rule} what="套装规则">
        {(row) => (
          <>
            <h3 className="game-name set-name">{row.name ?? `套装 ${setId}（名称缺失）`}</h3>
            {row.full.length > 0 && (
              <section className="show-set-full" data-full-count={row.fullCount}>
                <h4 className="show-set-full-title" style={{ color: headerColor }}>
                  全套装属性
                </h4>
                <ul className="show-lines">
                  {row.full.map((entry) => (
                    <Entry key={entry.slot} entry={entry} manifest={manifest} />
                  ))}
                </ul>
              </section>
            )}
            {row.partial.length > 0 && (
              <ul className="show-set-tiers" aria-label="套装档位">
                {row.partial.map((entry) => (
                  <li key={entry.slot} data-pieces={tierPieces(entry.slot)}>
                    <span className="show-set-pieces">({tierPieces(entry.slot)})套装</span>
                    <ul className="show-lines">
                      <Entry entry={entry} manifest={manifest} />
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Gate>
    </aside>
  );
}
