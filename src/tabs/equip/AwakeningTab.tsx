import { Tab, TabList, TabPanel, Tabs } from "react-aria-components";
import { ArrowRight } from "lucide-react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { AWAKEN_PARAMS, readInteger } from "../../routes.ts";
import { formatCount } from "../shared/format";
import { plainName, plainRange, plainValue } from "./affix-format";
import { MaterialRows } from "../shared/RecipeBlock";
import { AwakeningSimulation } from "./AwakeningSimulation";
import { SubLink, useSubPage } from "./sub-pages";
import { Gate, Rule, useItemId, useRelated, useRuleRowsByIds, useTabEnv } from "../shared/rule-data";

type Stage = RuleRows["equipmentAwakeningStages"];
type Candidate = RuleRows["equipmentAwakeningPools"]["candidates"][number];

export const candidateName = (candidate: Candidate) =>
  plainName(candidate.nameTemplate) ?? `属性 #${candidate.attributeId}`;

/** 候选表（原型 znKjI）：词条｜范围（最小 ~ 最大）｜85% 参考。85% 参考是生产者算好的 `reference85`（journal#146），读不到写「—」。 */
function PoolTable({ candidates }: { candidates: Candidate[] }) {
  return (
    <table className="rule-table awakening-pool">
      <thead>
        <tr>
          <th scope="col">词条</th>
          <th scope="col" className="num">
            范围（最小 ~ 最大）
          </th>
          <th scope="col" className="num">
            85% 参考
          </th>
        </tr>
      </thead>
      <tbody>
        {candidates.map((candidate) => (
          <tr key={candidate.id} data-candidate={candidate.id}>
            <th scope="row">{candidateName(candidate)}</th>
            <td className="num">
              {plainRange(candidate.nameTemplate, candidate.range.min, candidate.range.max)}
            </td>
            <td className="num" data-testid="awakening-reference85">
              {candidate.reference85 == null ? "—" : plainValue(candidate.nameTemplate, candidate.reference85)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 条数门槛（配置原值，百分数）：「100% / 50% / 3% / 0.1%」。 */
const thresholdText = (percents: number[]) => percents.map((percent) => `${percent}%`).join(" / ");

/** 一个阶段：材料、Ely、条数门槛各占一行；条数门槛下面是「洗练试算」入口，再下面是候选池。 */
function StagePanel({ stage }: { stage: Stage }) {
  return (
    <div className="awakening-step" data-step={stage.step}>
      <dl className="awakening-facts">
        <div data-row="materials">
          <dt>材料</dt>
          <dd>
            <MaterialRows materials={stage.materials} />
          </dd>
        </div>
        <div data-row="ely">
          <dt>Ely</dt>
          <dd data-testid="awakening-ely">{formatCount(stage.ely)}</dd>
        </div>
        <div data-row="thresholds">
          <dt>条数门槛</dt>
          <dd data-testid="awakening-thresholds">{thresholdText(stage.countThresholdPercents)}</dd>
        </div>
      </dl>
      <div className="awakening-entry">
        <SubLink
          sub="sim"
          testId="entry-awakening-sim"
          className="sub-link sub-link-capsule"
          patch={{
            [AWAKEN_PARAMS.stage]: String(stage.id),
            [AWAKEN_PARAMS.attribute]: null,
            [AWAKEN_PARAMS.value]: null,
          }}
        >
          洗练试算
          <ArrowRight aria-hidden="true" />
        </SubLink>
      </div>
      <Rule name="equipmentAwakeningPools" id={stage.poolId} missing={<p className="muted">—</p>}>
        {(pool) => <PoolTable candidates={pool.candidates} />}
      </Rule>
    </div>
  );
}

function Stages({ stageIds }: { stageIds: number[] }) {
  const { manifest, params, update } = useTabEnv();
  const sub = useSubPage();
  const result = useRuleRowsByIds("equipmentAwakeningStages", stageIds, manifest);
  return (
    <Gate result={result} what="觉醒阶段">
      {(stages) => {
        const ordered = [...stages.values()].sort((a, b) => a.step - b.step);
        if (sub === "sim") return <AwakeningSimulation stages={ordered} nameOf={candidateName} />;
        if (ordered.length === 0) return null;
        const picked = ordered.find((stage) => stage.id === readInteger(params, AWAKEN_PARAMS.stage)) ?? ordered[0]!;
        return (
          <Tabs
            className="stage-tabs"
            selectedKey={String(picked.id)}
            onSelectionChange={(key) =>
              update({
                [AWAKEN_PARAMS.stage]: String(key),
                [AWAKEN_PARAMS.attribute]: null,
                [AWAKEN_PARAMS.value]: null,
              })
            }
          >
            <TabList className="stage-tablist" aria-label="觉醒阶段">
              {ordered.map((stage) => (
                <Tab key={stage.id} id={String(stage.id)} className="stage-tab" data-testid={`stage-tab-${stage.step}`}>
                  第 {stage.step} 阶段
                </Tab>
              ))}
            </TabList>
            {ordered.map((stage) => (
              <TabPanel key={stage.id} id={String(stage.id)} className="stage-panel">
                <StagePanel stage={stage} />
              </TabPanel>
            ))}
          </Tabs>
        );
      }}
    </Gate>
  );
}

/**
 * 觉醒词条（装备觉醒）：阶段改成下划线标签，一次只展开所选阶段；材料、Ely、条数门槛各占一行，
 * 「洗练试算」白底描边胶囊进试算子页（`sub=sim`），阶段由入口带进去。
 */
export function AwakeningTab() {
  const id = useItemId();
  const result = useRelated("equipmentAwakenings", id);
  return (
    <Gate result={result} what="本件的装备觉醒">
      {(row) => <Stages stageIds={row.stageIds} />}
    </Gate>
  );
}
