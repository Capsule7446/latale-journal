import { stageCountLabel } from "./growth-chain";
import { CHAIN_LIMIT } from "./growth-chain";
import {
  CHAIN_END_NOTE,
  ForgeRows,
  RefiningRows,
  useForgeChain,
  useRefiningChain,
} from "./growth";
import {
  Gate,
  ItemRefView,
  Section,
  itemRef,
  useItemId,
  useRelated,
  useTabEnv,
} from "../shared/rule-data";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";

function ForgeBody({ id, links }: { id: number; links: RuleRows["itemGrowthLinks"] }) {
  const { manifest } = useTabEnv();
  const chain = useForgeChain("strengthen", id, CHAIN_LIMIT, manifest);
  const refining = useRefiningChain(id, manifest);
  const hasStrengthen = links.routes.some((route) => route.kind === "strengthen");
  const hasRefining = links.refiningRecipeIds.length > 0;
  return (
    <>
      {hasStrengthen && (
        <Gate result={chain} what="强化路线">
          {(line) => (
            <Section
              title="普通强化"
              aside={
                <span className="muted" data-testid="stage-count">
                  {stageCountLabel(line.stages.length)}
                  {line.end === "fork" || line.end === "limit" ? "以上" : ""}
                </span>
              }
              note="从本件逐阶列出；同一阶的多行是同一主件的不同方案，失败后得到的道具按原表列出。"
            >
              {line.stages.map((stage, index) => (
                <section className="growth-stage" key={stage.fromId} data-stage={index + 1}>
                  <h4>
                    第 {index + 1} 阶 · 从 <ItemRefView item={itemRef(stage.fromId)} />
                    {stage.options.length > 1 && (
                      <small className="muted"> · {stage.options.length} 个方案</small>
                    )}
                  </h4>
                  <ForgeRows options={stage.options} resultLabel="成品" />
                </section>
              ))}
              <p className="muted" data-testid="chain-end">
                {CHAIN_END_NOTE[line.end]}
                {line.end === "fork" && (
                  <> 分叉成品：{line.forkResults.map((result) => (
                    <span key={result} className="fork-result">
                      <ItemRefView item={itemRef(result)} />{" "}
                    </span>
                  ))}</>
                )}
              </p>
            </Section>
          )}
        </Gate>
      )}
      {hasRefining && (
        <Gate result={refining} what="奈落燃练路线">
          {(line) => (
            <Section
              title="奈落燃练"
              aside={<span className="muted">{stageCountLabel(line.stages.length)}</span>}
              note="燃练线和普通强化线不相连，分开列出；每阶各自的材料和 Ely。"
            >
              {line.stages.map((stage, index) => (
                <section className="growth-stage" key={stage.fromId} data-stage={index + 1}>
                  <h4>
                    第 {index + 1} 阶 · 从 <ItemRefView item={itemRef(stage.fromId)} />
                  </h4>
                  <RefiningRows options={stage.options} />
                </section>
              ))}
              <p className="muted">{CHAIN_END_NOTE[line.end]}</p>
            </Section>
          )}
        </Gate>
      )}
      <p className="muted">普通强化的费用（Ely）本版资料未导出，未接入。不含模拟。</p>
    </>
  );
}

/** 强化：按「主件 → 成品」逐阶列出整条路线（不靠名称或编号连接）；燃练另成一组。不含模拟。 */
export function ForgeTab() {
  const id = useItemId();
  const links = useRelated("itemGrowthLinks", id);
  return (
    <Gate result={links} what="本件的强化路线">
      {(row) => <ForgeBody id={id} links={row} />}
    </Gate>
  );
}
