import type { ReactNode } from "react";
import { Gate, Rule, useItemId, useRelated } from "../shared/rule-data";
import { SetEffect } from "../equip/SetTab";
import { registrationText } from "./links";

function MonsterName({ id }: { id: number | null }) {
  if (id === null) return <span className="muted">怪物未对应</span>;
  return (
    <Rule
      name="monsters"
      id={id}
      missing={
        <span data-monster-id={id}>
          怪物 #{id}
          <small className="muted"> · 怪物资料无记录</small>
        </span>
      }
    >
      {(monster) => (
        <span data-monster-id={id}>
          {monster.name ?? (
            <>
              怪物 #{id}
              <small className="muted"> · 名称未收录</small>
            </>
          )}
        </span>
      )}
    </Rule>
  );
}

function CollectionSet({ id }: { id: number }) {
  return (
    <Rule
      name="monsterCollectionSets"
      id={id}
      missing={<span className="muted">图鉴套装 #{id} 无记录</span>}
    >
      {(set) => (
        <div data-collection-set={id}>
          <strong>{set.name ?? `图鉴套装 #${id}（名称未收录）`}</strong>
          <small className="muted"> · 集齐 {set.requiredCount} 张</small>
          {set.bonuses.length > 0 && (
            <ul className="plain-list">
              {set.bonuses.map((bonus) => (
                <li key={bonus.slot}>
                  <SetEffect
                    effect={{ type: bonus.type, code: bonus.targetId, value: bonus.value }}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Rule>
  );
}

/** Member row → 收录加成 (its stat lines) and the 图鉴套装 it belongs to, each with its own read state. */
function Member({ id, part }: { id: number | null; part: "bonus" | "set" }): ReactNode {
  if (id === null) return <span className="muted">未对应图鉴成员</span>;
  return (
    <Rule
      name="monsterCollectionMembers"
      id={id}
      missing={<span className="muted">图鉴成员 #{id} 无记录</span>}
    >
      {(member) =>
        part === "bonus" ? (
          member.stats.length > 0 ? (
            <ul className="plain-list">
              {member.stats.map((stat) => (
                <li key={stat.slot}>
                  <SetEffect effect={{ type: 1, code: stat.statId, value: stat.value }} />
                </li>
              ))}
            </ul>
          ) : (
            <span className="muted">无加成记录</span>
          )
        ) : member.setId === null ? (
          <span className="muted">不属于图鉴套装</span>
        ) : (
          <CollectionSet id={member.setId} />
        )
      }
    </Rule>
  );
}

/**
 * 图鉴：对应怪物｜收录率｜收录加成｜图鉴套装（集齐几张＋加成）。
 * 收录率＝效果配置率，不是掉卡率。
 */
export function MonsterBookTab() {
  const id = useItemId();
  const result = useRelated("monsterCards", id);
  return (
    <Gate result={result} what="本件的图鉴">
      {(row) => (
        <>
          <p className="muted">收录率是效果的配置率，不是掉卡率。</p>
          <table className="rule-table monster-book" data-testid="monster-book">
            <thead>
              <tr>
                <th scope="col">对应怪物</th>
                <th scope="col">收录率</th>
                <th scope="col">收录加成</th>
                <th scope="col">图鉴套装</th>
              </tr>
            </thead>
            <tbody>
              {row.effects.map((effect) => (
                <tr key={effect.slot} data-card-slot={effect.slot}>
                  <th scope="row">
                    <MonsterName id={effect.monsterId} />
                  </th>
                  <td data-registration={effect.registrationPercent}>
                    {registrationText(effect.registrationPercent)}
                  </td>
                  <td>
                    <Member id={effect.memberId} part="bonus" />
                  </td>
                  <td>
                    <Member id={effect.memberId} part="set" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Gate>
  );
}
