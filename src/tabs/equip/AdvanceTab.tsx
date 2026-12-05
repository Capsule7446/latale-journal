import { Empty } from "../../components";
import { ForgeRows, useForgeChain } from "./growth";
import {
  Gate,
  ItemRefView,
  Section,
  useItemId,
  useRelated,
  useTabEnv,
} from "../shared/rule-data";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";

function Recipes({ id }: { id: number }) {
  const { manifest } = useTabEnv();
  const chain = useForgeChain("advance", id, 1, manifest);
  return (
    <Gate result={chain} what="升阶方案">
      {(line) =>
        line.stages.length === 0 ? null : (
          <Section
            title="升阶方案"
            note="升阶＝成品换了名字（如 +8 → [觉醒]）；点成品跳转。"
          >
            <ForgeRows
              options={line.stages[0].options}
              resultLabel="升级成"
              showPartChange
            />
            <p className="muted">升阶费用（Ely）本版资料未导出，未接入。不含模拟。</p>
          </Section>
        )
      }
    </Gate>
  );
}

function SpecialUpgrades({ rows }: { rows: RuleRows["itemGrowthLinks"]["specialUpgrades"] }) {
  if (rows.length === 0) return null;
  return (
    <Section
      title="特效升级"
      note="随机结果；概率是配置原值，没有证实的换算，不写成百分比。"
    >
      <table className="rule-table special-upgrades">
        <thead>
          <tr>
            <th scope="col">结果</th>
            <th scope="col">概率（配置原值）</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.slot}>
              <th scope="row">
                <ItemRefView item={row.result} />
              </th>
              <td>{row.probabilityRaw}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

/** 升阶：升级成｜主件品质｜另投材料｜成功率｜失败，点成品跳转；特效物品另有「特效升级」。 */
export function AdvanceTab() {
  const id = useItemId();
  const links = useRelated("itemGrowthLinks", id);
  return (
    <Gate result={links} what="本件的升阶路线">
      {(row) => {
        const hasAdvance = row.routes.some((route) => route.kind === "advance");
        return (
          <>
            {hasAdvance && <Recipes id={id} />}
            <SpecialUpgrades rows={row.specialUpgrades} />
            {!hasAdvance && row.specialUpgrades.length === 0 && (
              <Empty title="无记录">本件没有升阶方案记录。</Empty>
            )}
          </>
        );
      }}
    </Gate>
  );
}
