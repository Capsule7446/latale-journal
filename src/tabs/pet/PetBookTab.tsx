import { SetEffect } from "../equip/SetTab";
import { Facts } from "../shared/parts";
import {
  Gate,
  ItemRefView,
  Rule,
  Section,
  useItemId,
  useRelated,
} from "../shared/rule-data";
import { EffectText } from "./text";

function Codex({ id }: { id: number }) {
  return (
    <Rule
      name="petCodexEntries"
      id={id}
      missing={
        <p className="muted" data-codex={id}>
          图鉴 #{id} 无记录
        </p>
      }
    >
      {(entry) => (
        <article className="relation-card" data-codex={id}>
          <h4>{entry.name ?? `图鉴 #${id}（名称未收录）`}</h4>
          <Facts
            rows={[
              [
                "收录加成",
                entry.attributes.length + entry.effects.length > 0 ? (
                  <ul className="plain-list">
                    {entry.attributes.map((attribute) => (
                      <li key={`a${attribute.slot}`}>
                        <SetEffect
                          effect={{ type: 1, code: attribute.code, value: attribute.value }}
                        />
                      </li>
                    ))}
                    {entry.effects.map((effect) => (
                      <li key={`e${effect.slot}`}>
                        <EffectText id={effect.id} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="muted">无加成记录</span>
                ),
              ],
              [
                "开启所需",
                entry.unlockItems.length > 0 ? (
                  <ul className="material-list">
                    {entry.unlockItems.map((unlock) => (
                      <li key={unlock.slot}>
                        <ItemRefView item={unlock.item} count={unlock.count} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="muted">无开启条件记录</span>
                ),
              ],
            ]}
          />
        </article>
      )}
    </Rule>
  );
}

/** 宠物图鉴：图鉴名｜收录加成｜开启所需。 */
export function PetBookTab() {
  const id = useItemId();
  const result = useRelated("petCodexLinks", id);
  return (
    <Gate result={result} what="本件的宠物图鉴">
      {(row) => (
        <Section
          title="宠物图鉴"
          note={`本件对应 ${row.codexIds.length} 个图鉴。`}
        >
          <div className="pet-codex" data-testid="pet-codex">
            {row.codexIds.map((codexId) => (
              <Codex key={codexId} id={codexId} />
            ))}
          </div>
        </Section>
      )}
    </Gate>
  );
}
