import { formatStat, groupBy, piecesForPartialSlot } from "../shared/format";
import {
  Gate,
  ItemRefView,
  Rule,
  Section,
  useItemId,
  useRelated,
} from "../shared/rule-data";

type Effect = { type: number; code: number; value: number };

/** Effect type 2 shows the effect's original name; any other type is an attribute line (template + unit). */
export function SetEffect({ effect }: { effect: Effect }) {
  if (effect.type === 2)
    return (
      <Rule name="growthEffects" id={effect.code} missing={<span>—</span>}>
        {(row) => <span>{row.name ?? `效果 #${effect.code}`}</span>}
      </Rule>
    );
  return (
    <Rule name="equipmentStatFormats" id={effect.code} missing={<span>—</span>}>
      {(format) => (
        <span>{formatStat(format, effect.value) ?? `属性 #${effect.code}`}</span>
      )}
    </Rule>
  );
}

function SetMembers({ setId, currentId }: { setId: number; currentId: number }) {
  const members = useRelated("equipmentSetMembers", setId);
  return (
    <Gate result={members} what={`套装 ${setId} 的成员`}>
      {(set) => (
        <Section title="套装成员">
          <ul className="set-members">
            {set.members.map((member) => (
              <li
                key={member.slot}
                aria-current={
                  member.item.state === "resolved" && member.item.id === currentId
                    ? "true"
                    : undefined
                }
              >
                <ItemRefView item={member.item} />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </Gate>
  );
}

function SetBody({ setId, currentId }: { setId: number; currentId: number }) {
  const rules = useRelated("equipmentSetRules", setId);
  return (
    <>
      {/* 套名 → 套装效果（件数｜效果）→ 套装成员（2026-12-11 用户裁定，原型 Wk578／cPMph）；缺效果规则时成员照常显示。 */}
      {rules.status === "ready" && (
        <h3 className="set-name" data-testid="set-name">
          {rules.value.name ?? `套装 #${rules.value.id}`}
        </h3>
      )}
      <Gate result={rules} what={`套装 ${setId} 的效果`}>
        {(set) => {
          const tiers = [...groupBy(set.partial, (entry) => entry.slot)].sort(
            ([a], [b]) => a - b,
          );
          return (
            <>
              <Section title="套装效果">
                <table className="rule-table set-table">
                  <thead>
                    <tr>
                      <th scope="col">件数</th>
                      <th scope="col">效果</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tiers.map(([slot, entries]) => (
                      <tr key={slot} data-pieces={piecesForPartialSlot(slot)}>
                        <th scope="row">({piecesForPartialSlot(slot)})</th>
                        <td>
                          <ul className="plain-list">
                            {entries.map((entry, index) => (
                              <li key={index}>
                                <SetEffect effect={entry} />
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    ))}
                    {set.full.length > 0 && (
                      <tr className="set-full" data-pieces="full">
                        <th scope="row">全套装属性 · {set.fullCount} 件</th>
                        <td>
                          <ul className="plain-list">
                            {set.full.map((entry) => (
                              <li key={entry.slot}>
                                <SetEffect effect={entry} />
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </Section>
            </>
          );
        }}
      </Gate>
      <SetMembers setId={setId} currentId={currentId} />
    </>
  );
}

/** 套装：套名、件数｜效果（满套单独一行）、成员（两列网格，当前件高亮、点成员跳转）。 */
export function SetTab() {
  const id = useItemId();
  const economy = useRelated("itemEconomyDetails", id);
  return (
    <Gate result={economy}>
      {(row) =>
        row.setId === null ? (
          <p className="muted" data-rule-status="absent">
            —
          </p>
        ) : (
          <SetBody setId={row.setId} currentId={id} />
        )
      }
    </Gate>
  );
}
