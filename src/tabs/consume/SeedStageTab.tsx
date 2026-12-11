import { Gate, Section, useItemId, useRelated } from "../shared/rule-data";

/**
 * 关卡（种子，小游戏）：出现在几个小关、属于哪几个大关、每关上限。
 * 关卡编号写资料原值，不配名称；上限缺失写「—」，不写成 0 或不限。
 */
export function SeedStageTab() {
  const id = useItemId();
  const result = useRelated("seedStages", id);
  return (
    <Gate result={result} what="本件的关卡">
      {(row) => {
        const gates = new Set(row.levels.flatMap((level) => level.gateIds));
        return (
          <div data-testid="seed-stages">
            <Section
              title="关卡"
              aside={<span className="muted">{row.levels.length} 个小关 · {gates.size} 个大关</span>}
            >
              <table className="rule-table seed-stage-table">
                <thead>
                  <tr>
                    <th scope="col">小关</th>
                    <th scope="col">所属大关</th>
                    <th scope="col">每关上限</th>
                  </tr>
                </thead>
                <tbody>
                  {row.levels.map((level) => (
                    <tr key={level.slot} data-level={level.levelId}>
                      <th scope="row">#{level.levelId}</th>
                      <td>
                        {level.gateIds.length > 0 ? (
                          level.gateIds.map((gate) => `#${gate}`).join("、")
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        {level.limit ?? <span className="muted">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          </div>
        );
      }}
    </Gate>
  );
}
