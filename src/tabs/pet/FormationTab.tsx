import { Paged } from "../../components";
import { SetEffect } from "../equip/SetTab";
import {
  Gate,
  Rule,
  Section,
  useItemId,
  useRelated,
  useTabEnv,
} from "../shared/rule-data";
import { FORMATION_KIND_LABEL, FORMATION_SIZES, dedupeFormations } from "./logic";
import type { FormationEntry } from "./logic";
import { EffectText } from "./text";

/** The bonus numbers of one scheme and the client's effect text. Required pets are not listed here. */
function Bonus({ bonusId }: { bonusId: number }) {
  return (
    <Rule
      name="petFormationBonuses"
      id={bonusId}
      missing={<p className="muted">加成 #{bonusId} 无记录</p>}
    >
      {(bonus) =>
        bonus.attributes.length + bonus.effects.length === 0 ? (
          <p className="muted">此加成没有数值或特效记录</p>
        ) : (
          <>
            {bonus.attributes.length > 0 && (
              <table className="rule-table formation-values">
                <thead>
                  <tr>
                    <th scope="col">数值</th>
                  </tr>
                </thead>
                <tbody>
                  {bonus.attributes.map((attribute) => (
                    <tr key={attribute.slot}>
                      <td>
                        <SetEffect
                          effect={{ type: 1, code: attribute.code, value: attribute.value }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {bonus.effects.length > 0 && (
              <ul className="plain-list formation-effects" aria-label="特效原文">
                {bonus.effects.map((effect) => (
                  <li key={effect.slot}>
                    <EffectText id={effect.id} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )
      }
    </Rule>
  );
}

function SchemeBody({ entry }: { entry: FormationEntry }) {
  return entry.source === "petFixedFormations" ? (
    <Rule
      name="petFixedFormations"
      id={entry.formationId}
      missing={<p className="muted">方案资料无记录</p>}
    >
      {(row) => <Bonus bonusId={row.bonusId} />}
    </Rule>
  ) : (
    <Rule
      name="petCategoryFormations"
      id={entry.formationId}
      missing={<p className="muted">方案资料无记录</p>}
    >
      {(row) => <Bonus bonusId={row.bonusId} />}
    </Rule>
  );
}

/**
 * 配合的阵容：按方案去重，每方案一张卡（数值表＋特效原文），每页 3 条，可选 3／5／10。
 * 不列六宠配队，不显示已激活，不推荐组合。
 */
export function FormationTab() {
  const id = useItemId();
  const { params, update } = useTabEnv();
  const result = useRelated("petFormationLinks", id);
  return (
    <Gate result={result} what="本件的配合阵容">
      {(row) => {
        const schemes = dedupeFormations(row.formations);
        return (
          <Section
            title="配合的阵容"
            note={`本件参与 ${schemes.length} 个加成方案；同一方案只列一次。`}
          >
            <div className="pet-formations" data-testid="pet-formations">
              <Paged
                rows={schemes.map((entry) => (
                  <article
                    className="relation-card"
                    key={`${entry.source}:${entry.formationId}`}
                    data-formation={entry.formationId}
                    data-source={entry.source}
                  >
                    <h4>
                      方案 {entry.formationId}
                      <small className="muted"> · {FORMATION_KIND_LABEL[entry.source]}</small>
                    </h4>
                    <SchemeBody entry={entry} />
                  </article>
                ))}
                params={params}
                update={update}
                prefix="formations-"
                sizes={FORMATION_SIZES}
              />
            </div>
          </Section>
        );
      }}
    </Gate>
  );
}
