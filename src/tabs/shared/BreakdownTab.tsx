import type { ItemRef } from "../../../contracts/reading-rules-v1/types.d.ts";
import { Tabs } from "../../components";
import { formatEly } from "./format";
import { MaterialRow } from "./RecipeBlock";
import { Gate, Rule, Section, useRelated, useTabEnv, useItemId } from "./rule-data";

export const BREAKDOWN_QUALITY_PARAM = "breakdown-quality";

type Output = { slot: number; item: ItemRef; count: number; probabilityRaw: number };

/** 一槽一行（重复的保留）：产物用材料行（24px 图标、蓝色名称、× 数量），概率只给配置原值。 */
export function BreakdownOutputs({ outputs }: { outputs: readonly Output[] }) {
  return (
    <table className="rule-table breakdown-table">
      <thead>
        <tr>
          <th scope="col">产物</th>
          <th scope="col">概率</th>
        </tr>
      </thead>
      <tbody>
        {outputs.map((output) => (
          <tr key={output.slot} data-slot={output.slot}>
            <th scope="row">
              <ul className="material-rows">
                <MaterialRow item={output.item} count={output.count} />
              </ul>
            </th>
            <td data-testid="breakdown-probability">{output.probabilityRaw}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function NormalRule({ ruleId }: { ruleId: number }) {
  return (
    <Rule name="breakdownRules" id={ruleId}>
      {(rule) => <BreakdownOutputs outputs={rule.outputs} />}
    </Rule>
  );
}

function NormalBreakdown({ groupId }: { groupId: number }) {
  const { params, update } = useTabEnv();
  const group = useRelated("breakdownRuleGroups", groupId);
  return (
    <Gate result={group} what={`分解组 ${groupId}`}>
      {(row) => {
        const rules = [...row.rules].sort((a, b) => a.quality - b.quality);
        const requested = params.get(BREAKDOWN_QUALITY_PARAM);
        const current = rules.find((rule) => String(rule.quality) === requested) ?? rules[0];
        if (!current) return <p className="muted">—</p>;
        return (
          <>
            {rules.length > 1 && (
              <Tabs
                label="分解品质档"
                value={String(current.quality)}
                tabs={rules.map((rule) => [String(rule.quality), `品质 ${rule.quality}`])}
                onChange={(value) => update({ [BREAKDOWN_QUALITY_PARAM]: value })}
              />
            )}
            <NormalRule ruleId={current.ruleId} />
          </>
        );
      }}
    </Gate>
  );
}

function AbyssBreakdown({ ruleId }: { ruleId: number }) {
  return (
    <Rule name="abyssBreakdownRules" id={ruleId}>
      {(rule) => (
        <>
          <BreakdownOutputs outputs={rule.outputs} />
          <dl className="requirements" data-testid="breakdown-fee">
            <div>
              <dt>费用</dt>
              <dd>{formatEly(rule.feeEly)}</dd>
            </div>
          </dl>
        </>
      )}
    </Rule>
  );
}

/**
 * 分解（各栏共用）：本件分解组 → 品质档 → 逐槽产物。奈落装备读自己的分解规则。
 * 界面是模板：只放产物行、概率原值与费用，没有说明句子；没有记录的写「—」。
 */
export function BreakdownTab() {
  const id = useItemId();
  const economy = useRelated("itemEconomyDetails", id);
  const abyss = useRelated("abyssGear", id);
  const normalGroup = economy.status === "ready" ? economy.value.breakGroupId : null;
  return (
    <Section title="分解方案">
      {normalGroup !== null ? (
        <NormalBreakdown groupId={normalGroup} />
      ) : abyss.status === "ready" && abyss.value.breakRuleId !== null ? (
        <AbyssBreakdown ruleId={abyss.value.breakRuleId} />
      ) : economy.status === "ready" && abyss.status === "absent" ? (
        <p className="muted">—</p>
      ) : (
        <Gate result={economy.status === "ready" ? abyss : economy}>{() => <p className="muted">—</p>}</Gate>
      )}
    </Section>
  );
}
