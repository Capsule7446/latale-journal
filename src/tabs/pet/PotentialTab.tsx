import { Gate, ItemRefView, Section, useItemId, useRelated } from "../shared/rule-data";
import { groupPotentialTiers, levelSpan, materialCountText } from "./logic";
import { StatRange } from "./text";

/**
 * 潜力：上，激活潜能材料 × 数字；下，候选潜能两组折叠（普通激活｜爱丽丝之矢），每级一行：属性 ＋最小～最大。
 * 候选不是已有潜能，不写机率。
 */
export function PotentialTab() {
  const id = useItemId();
  const result = useRelated("petPotentials", id);
  return (
    <Gate result={result} what="本件的潜力">
      {(row) => {
        const groups = groupPotentialTiers(row.tiers);
        return (
          <div className="pet-potential" data-testid="pet-potential">
            {row.activationMaterials.length > 0 && (
              <Section
                title="激活潜能材料"
                note={
                  row.activationMaterials.some((m) => m.count === 0)
                    ? "数量 0 是资料原值，不当作免费，也不隐藏。"
                    : undefined
                }
              >
                <ul className="material-list" data-testid="potential-materials">
                  {row.activationMaterials.map((material) => (
                    <li key={material.slot} data-count={material.count}>
                      <ItemRefView item={material.item} />
                      <small
                        className={material.count === 0 ? "muted" : "quantity"}
                        data-zero-count={material.count === 0 ? "true" : undefined}
                      >
                        {" "}
                        {materialCountText(material.count)}
                      </small>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            {groups.length > 0 && (
              <Section
                title="候选潜能"
                note="这是可能出现的候选，不是已有潜能，不写机率。"
              >
                {groups.map((group) => (
                  <details
                    className="enchant-group potential-group"
                    key={group.mode}
                    data-mode={group.mode}
                  >
                    <summary>
                      {group.label}
                      <small className="muted"> · 等级 {levelSpan(group.tiers)}</small>
                    </summary>
                    <table className="rule-table">
                      <thead>
                        <tr>
                          <th scope="col">等级</th>
                          <th scope="col">属性</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.tiers.map((tier) => (
                          <tr key={tier.slot} data-level={tier.level}>
                            <th scope="row">Lv.{tier.level}</th>
                            <td>
                              <ul className="plain-list">
                                {tier.attributes.map((attribute) => (
                                  <li key={attribute.slot}>
                                    <StatRange
                                      code={attribute.code}
                                      min={attribute.min}
                                      max={attribute.max}
                                    />
                                  </li>
                                ))}
                              </ul>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </details>
                ))}
              </Section>
            )}
          </div>
        );
      }}
    </Gate>
  );
}
