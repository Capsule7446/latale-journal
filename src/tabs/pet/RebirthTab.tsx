import { Facts } from "../shared/parts";
import {
  Gate,
  ItemRefView,
  Rule,
  Section,
  Unproven,
  useItemId,
  useRelated,
} from "../shared/rule-data";

/**
 * 转生：这件灵宠可由哪些转生配置得到。每个来源一张卡：条件（灵宠、等级、材料）＋可能结果
 * （评价值｜结果形态），本件所在的结果高亮。评价值只给原值；结果等级与机率没有导出，不推算。
 */
function Source({ configurationId, currentId }: { configurationId: number; currentId: number }) {
  return (
    <Rule
      name="spiritRebirthConfigurations"
      id={configurationId}
      missing={
        <p className="muted" data-rebirth={configurationId}>
          转生配置 #{configurationId} 无记录
        </p>
      }
    >
      {(config) => (
        <article className="relation-card" data-rebirth={configurationId}>
          <h4>转生配置 #{configurationId}</h4>
          <Facts
            rows={[
              ["转生的灵宠", <ItemRefView item={config.form} />],
              ["所需等级", `Lv.${config.level}`],
              [
                "所需材料",
                config.material ? (
                  <ItemRefView item={config.material} />
                ) : (
                  <span className="muted">无材料记录</span>
                ),
              ],
            ]}
          />
          <table className="rule-table rebirth-results">
            <thead>
              <tr>
                <th scope="col">评价值（高于）</th>
                <th scope="col">结果形态</th>
              </tr>
            </thead>
            <tbody>
              {[...config.tiers]
                .sort((a, b) => a.slot - b.slot)
                .map((tier) => {
                  const own =
                    tier.result.state === "resolved" && tier.result.id === currentId;
                  return (
                    <tr
                      key={tier.slot}
                      data-tier={tier.slot}
                      aria-current={own ? "true" : undefined}
                    >
                      <th scope="row">{tier.modelScoreExclusiveLowerBound}</th>
                      <td>
                        <ItemRefView item={tier.result} />
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </article>
      )}
    </Rule>
  );
}

export function RebirthTab() {
  const id = useItemId();
  const result = useRelated("spiritRebirthSources", id);
  return (
    <Gate result={result} what="本件的转生来源">
      {(row) => (
        <Section
          title="转生"
          note={
            <>
              评价值是配置原值<Unproven>读法待证</Unproven>；结果等级与机率没有导出，不推算。
            </>
          }
        >
          <div className="pet-rebirth" data-testid="pet-rebirth">
            {[...row.sources]
              .sort((a, b) => a.slot - b.slot)
              .map((source) => (
                <Source
                  key={source.slot}
                  configurationId={source.configurationId}
                  currentId={id}
                />
              ))}
          </div>
        </Section>
      )}
    </Gate>
  );
}
