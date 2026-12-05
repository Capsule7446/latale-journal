import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { fillRange, formatCount, templateName } from "../shared/format";
import { Facts, MaterialList } from "../shared/parts";
import { AwakeningSimulation } from "./AwakeningSimulation";
import {
  Gate,
  Rule,
  useItemId,
  useRelated,
  useRuleRowsByIds,
  useTabEnv,
} from "../shared/rule-data";

type Stage = RuleRows["equipmentAwakeningStages"];
type Candidate = RuleRows["equipmentAwakeningPools"]["candidates"][number];

export const candidateName = (candidate: Candidate) =>
  templateName(candidate.nameTemplate) ??
  `属性 #${candidate.attributeId}（模板缺失）`;

function PoolTable({ candidates }: { candidates: Candidate[] }) {
  return (
    <table className="rule-table awakening-pool">
      <thead>
        <tr>
          <th scope="col">词条</th>
          <th scope="col">数值</th>
        </tr>
      </thead>
      <tbody>
        {candidates.map((candidate) => (
          <tr key={candidate.id} data-candidate={candidate.id}>
            <th scope="row">{candidateName(candidate)}</th>
            <td>
              {fillRange(candidate.rangeTemplate, candidate.range.min, candidate.range.max)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function StageSection({ stage }: { stage: Stage }) {
  return (
    <section className="awakening-step" data-step={stage.step} aria-labelledby={`awakening-${stage.id}`}>
      <h4 id={`awakening-${stage.id}`}>
        第 {stage.step} 阶段<small className="muted"> · #{stage.id}</small>
      </h4>
      <Facts
        rows={[
          ["材料", <MaterialList key="m" materials={stage.materials} />],
          ["Ely", formatCount(stage.ely)],
          [
            "条数门槛（配置原值）",
            `${stage.countThresholdPercents.join(" / ")}（不是互斥概率）`,
          ],
        ]}
      />
      <Rule
        name="equipmentAwakeningPools"
        id={stage.poolId}
        missing={<p className="muted">候选池 #{stage.poolId} 在资料中没有记录（断链，不借相邻池）。</p>}
      >
        {(pool) => (
          <>
            <p className="muted">
              候选池 #{pool.id} · {pool.candidates.length} 个候选，按原顺序全部展开
            </p>
            <PoolTable candidates={pool.candidates} />
          </>
        )}
      </Rule>
    </section>
  );
}

function Stages({ stageIds }: { stageIds: number[] }) {
  const { manifest } = useTabEnv();
  const result = useRuleRowsByIds("equipmentAwakeningStages", stageIds, manifest);
  return (
    <Gate result={result} what="觉醒阶段">
      {(stages) => {
        const ordered = [...stages.values()].sort((a, b) => a.step - b.step);
        return (
        <>
          {ordered.map((stage) => (
            <StageSection key={stage.id} stage={stage} />
          ))}
          {/* J#11：觉醒模拟，入参 ordered（按 step 排序的阶段行，含 poolId）。 */}
          <div data-simulation-slot="awakening">
            <AwakeningSimulation stages={ordered} nameOf={candidateName} />
          </div>
          {stages.size < stageIds.length && (
            <p className="muted">
              有 {stageIds.length - stages.size} 个阶段编号在资料中没有记录，已保留不列。
            </p>
          )}
        </>
        );
      }}
    </Gate>
  );
}

/**
 * 觉醒词条（装备觉醒）：按阶段分组全部展开、不分页；各阶段的材料与 Ely，候选按原顺序。
 * 不给 85%，不写几率或命中率。末尾的觉醒模拟（J#11）是推算模型，标「推算，非官方」。
 */
export function AwakeningTab() {
  const id = useItemId();
  const result = useRelated("equipmentAwakenings", id);
  return (
    <Gate result={result} what="本件的装备觉醒">
      {(row) => (
        <>
          <p className="muted">
            装备觉醒，不是角色觉醒。候选只是配置，不表示已抽中或可同时获得；这里不写几率。
          </p>
          <Stages stageIds={row.stageIds} />
        </>
      )}
    </Gate>
  );
}
