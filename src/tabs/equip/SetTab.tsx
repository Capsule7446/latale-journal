import { Empty } from "../../components";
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
      <Rule
        name="growthEffects"
        id={effect.code}
        missing={<span>效果 #{effect.code}<small className="muted"> · 名称未收录</small></span>}
      >
        {(row) => <span>{row.name ?? `效果 #${effect.code}`}</span>}
      </Rule>
    );
  return (
    <Rule
      name="equipmentStatFormats"
      id={effect.code}
      missing={
        <span>
          属性 #{effect.code} 值 {effect.value}
          <small className="muted"> · 模板未收录</small>
        </span>
      }
    >
      {(format) => (
        <span>{formatStat(format, effect.value) ?? `属性 #${effect.code}`}</span>
      )}
    </Rule>
  );
}

function SetBody({ setId, currentId }: { setId: number; currentId: number }) {
  const rules = useRelated("equipmentSetRules", setId);
  const members = useRelated("equipmentSetMembers", setId);
  return (
    <>
      <Gate result={rules} what={`套装 ${setId} 的效果`}>
        {(set) => {
          const tiers = [...groupBy(set.partial, (entry) => entry.slot)].sort(
            ([a], [b]) => a - b,
          );
          return (
            <>
              <h3 className="set-name" data-testid="set-name">
                {set.name ?? `套装 #${set.id}（名称未收录）`}
              </h3>
              <Section title="套装效果" note="各档效果不相加；满套单独一行。">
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
                        <th scope="row">
                          全套装属性
                          <small className="muted"> · {set.fullCount} 件</small>
                        </th>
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
      <Gate result={members} what={`套装 ${setId} 的成员`}>
        {(set) => (
          <Section
            title="套装成员"
            note={`共 ${set.members.length} 个位置；当前件已高亮，非公开成员不显示名称。`}
          >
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
    </>
  );
}

/** 套装：套名、成员（当前件高亮、点成员跳转）、几件｜效果，满套单独一行。 */
export function SetTab() {
  const id = useItemId();
  const economy = useRelated("itemEconomyDetails", id);
  return (
    <Gate result={economy}>
      {(row) =>
        row.setId === null ? (
          <Empty title="无记录">本件没有套装记录；这不表示游戏里没有。</Empty>
        ) : (
          <SetBody setId={row.setId} currentId={id} />
        )
      }
    </Gate>
  );
}
