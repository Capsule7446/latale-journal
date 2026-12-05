import { Empty } from "../../components";
import { Gate, Rule, Section, useItemId, useRelated } from "../shared/rule-data";
import { fragmentStages, stagesLine } from "./dreamling";

/**
 * 梦灵（梦灵碎片 3/2）：对应梦灵｜三阶段所需碎片数。梦灵没有独立页面，只写名称，不造链接。
 * 找不到对应梦灵的记录时保留编号，不按名称去猜。
 */
export function DreamlingTab() {
  const id = useItemId();
  const link = useRelated("dreamlingFragments", id);
  return (
    <Gate result={link} what="本件的对应梦灵">
      {(row) => (
        <div data-testid="dreamling">
          <Section title="对应梦灵">
            <Rule
              name="dreamlings"
              id={row.dreamlingId}
              missing={
                <span data-dreamling={row.dreamlingId}>
                  梦灵 #{row.dreamlingId}
                  <small className="muted"> · 梦灵资料无记录</small>
                </span>
              }
            >
              {(dreamling) => {
                const stages = fragmentStages(dreamling.fragmentCounts);
                return (
                  <div data-dreamling={dreamling.id}>
                    <p>
                      <strong>{dreamling.name ?? `梦灵 #${dreamling.id}`}</strong>
                      {stages.length > 0 && (
                        <small className="muted"> · 所需碎片 {stagesLine(stages)} 片</small>
                      )}
                    </p>
                    {stages.length > 0 ? (
                      <table className="rule-table dreamling-table">
                        <thead>
                          <tr>
                            <th scope="col">阶段</th>
                            <th scope="col">所需碎片</th>
                          </tr>
                        </thead>
                        <tbody>
                          {stages.map((stage) => (
                            <tr key={stage.stage} data-stage={stage.stage}>
                              <th scope="row">第 {stage.stage} 阶段</th>
                              <td>{stage.count} 片</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <Empty title="阶段数量未收录">该梦灵没有碎片数量记录。</Empty>
                    )}
                  </div>
                );
              }}
            </Rule>
          </Section>
        </div>
      )}
    </Gate>
  );
}
