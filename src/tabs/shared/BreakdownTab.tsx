import type { ItemRef } from "../../../contracts/reading-rules-v1/types.d.ts";
import { Empty, Tabs } from "../../components";
import { formatEly } from "./format";
import {
  Gate,
  ItemRefView,
  Rule,
  Section,
  useRelated,
  useTabEnv,
  useItemId,
} from "./rule-data";

export const BREAKDOWN_QUALITY_PARAM = "breakdown-quality";

type Output = { slot: number; item: ItemRef; count: number; probabilityRaw: number };

/** One slot per row, duplicates kept; probability stays the raw value (I04: no percent without proof). */
export function BreakdownOutputs({ outputs }: { outputs: readonly Output[] }) {
  return (
    <table className="rule-table breakdown-table">
      <thead>
        <tr>
          <th scope="col">槽位</th>
          <th scope="col">产物</th>
          <th scope="col">数量</th>
          <th scope="col">概率（配置原值，未换算）</th>
        </tr>
      </thead>
      <tbody>
        {outputs.map((output) => (
          <tr key={output.slot}>
            <td>{output.slot}</td>
            <td>
              <ItemRefView item={output.item} />
            </td>
            <td>{output.count}</td>
            <td>{output.probabilityRaw}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function NormalRule({ ruleId }: { ruleId: number }) {
  return (
    <Rule name="breakdownRules" id={ruleId}>
      {(rule) => (
        <>
          <p className="muted">
            方案 #{rule.id} · 分解组 {rule.groupId} · 品质原值 {rule.quality}
          </p>
          <BreakdownOutputs outputs={rule.outputs} />
          <p className="muted">普通分解的费用（Ely）本版资料未导出，未接入。</p>
        </>
      )}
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
        const current =
          rules.find((rule) => String(rule.quality) === requested) ?? rules[0];
        if (!current)
          return <Empty title="无记录">该分解组没有方案记录。</Empty>;
        return (
          <>
            {rules.length > 1 && (
              <Tabs
                label="分解品质档"
                value={String(current.quality)}
                tabs={rules.map((rule) => [
                  String(rule.quality),
                  `品质 ${rule.quality}`,
                ])}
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
          <p className="muted">奈落装备用自己的分解规则（方案 #{rule.id}）。</p>
          <BreakdownOutputs outputs={rule.outputs} />
          <p>
            费用：<strong>{formatEly(rule.feeEly)}</strong>
            <small className="muted">（每个方案列一次，不按槽数相乘）</small>
          </p>
        </>
      )}
    </Rule>
  );
}

/**
 * 分解（各栏共用）：本件分解组 → 品质档 → 逐槽产物。奈落装备读自己的分解规则。
 * 显示的是客户端配置，不是拆一次的总收益或实得概率。
 */
export function BreakdownTab() {
  const id = useItemId();
  const economy = useRelated("itemEconomyDetails", id);
  const abyss = useRelated("abyssGear", id);
  const normalGroup =
    economy.status === "ready" ? economy.value.breakGroupId : null;
  return (
    <Section title="分解方案">
      {normalGroup !== null ? (
        <NormalBreakdown groupId={normalGroup} />
      ) : abyss.status === "ready" && abyss.value.breakRuleId !== null ? (
        <AbyssBreakdown ruleId={abyss.value.breakRuleId} />
      ) : economy.status === "ready" && abyss.status === "absent" ? (
        <Empty title="无记录">本件没有分解组记录；这不表示游戏里不能分解。</Empty>
      ) : (
        <Gate result={economy.status === "ready" ? abyss : economy}>
          {() => (
            <Empty title="无记录">本件没有分解规则记录。</Empty>
          )}
        </Gate>
      )}
    </Section>
  );
}
