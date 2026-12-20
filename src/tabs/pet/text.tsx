import { fillRange } from "../shared/format";
import { Rule } from "../shared/rule-data";

/** The client's own effect text (name, then description), as written. Missing text stays visible as missing. */
export function EffectText({ id }: { id: number }) {
  return (
    <Rule
      name="growthEffects"
      id={id}
      missing={
        <span data-effect-id={id} className="muted">
          —
        </span>
      }
    >
      {(row) =>
        row.name === null && row.description === null ? (
          <span data-effect-id={id} className="muted">
            —
          </span>
        ) : (
          <span data-effect-id={id}>
            {row.name !== null && <strong>{row.name}</strong>}
            {row.description !== null && (
              <small className="original-text block">{row.description}</small>
            )}
          </span>
        )
      }
    </Rule>
  );
}

/**
 * One attribute line with a value range from the client template of its attribute code
 * (`+最小～最大`, unit follows the template; ‰ stays ‰). No template → raw code and range.
 */
export function StatRange({
  code,
  min,
  max,
}: {
  code: number;
  min: number;
  max: number;
}) {
  return (
    <Rule
      name="equipmentStatFormats"
      id={code}
      missing={
        <span data-stat-code={code}>
          属性 #{code} {min === max ? min : `${min}～${max}`}
        </span>
      }
    >
      {(format) => (
        <span data-stat-code={code}>
          {fillRange(format.template, min, max, format.unit)}
        </span>
      )}
    </Rule>
  );
}
