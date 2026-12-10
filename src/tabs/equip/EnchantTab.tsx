import { useMemo } from "react";
import type { ReactNode } from "react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { Empty } from "../../components";
import { ENCHANT_PARAMS } from "../../routes.ts";
import { fillRange, formatCount, formatPercentRange, templateName } from "../shared/format";
import { MaterialRow } from "../shared/RecipeBlock";
import { seriesOperations } from "./enchant-rules";
import { EnchantSim } from "./EnchantSim";
import { buildChains, summarizeChain } from "./enchant-sim-plan";
import type { SimChain } from "./enchant-sim-plan";
import { SubLink, useSubPage } from "./sub-pages";
import {
  Gate,
  Rule,
  Section,
  useAllRuleRows,
  useItemId,
  useRelated,
  useTabEnv,
} from "../shared/rule-data";

type Option = RuleRows["enchantOptions"];

/**
 * 镶嵌主页（评审第六、十二节；J#59）：顶部只留基础封印次数；每个属性一行，
 * 名称｜增量条｜满级累计｜成功率，成功率写在表头，整行点进试算。
 * 只列已证系列里拼图块 Lv1～10 的普通规则；其余类型不在这里出现。
 */
function AttributeRows({ chains }: { chains: readonly SimChain[] }) {
  const summaries = chains.map((chain) => ({ chain, summary: summarizeChain(chain) }));
  const rows = summaries.flatMap(({ chain, summary }) => (summary ? [{ chain, summary }] : []));
  const widest = Math.max(1, ...rows.map(({ summary }) => summary.total.max));
  if (rows.length === 0) return null;
  return (
    <section className="enchant-rows" aria-label="镶嵌属性" data-testid="enchant-rows">
      <div className="enchant-head" aria-hidden="true">
        <span>属性</span>
        <span>增量</span>
        <span>满级累计</span>
        <span>成功率</span>
      </div>
      <ul className="enchant-list">
        {rows.map(({ chain, summary }) => {
          const name = templateName(chain.option.nameTemplate) ?? "—";
          return (
            <li key={chain.group} data-group={chain.group}>
              <SubLink
                sub="sim"
                testId={`enchant-row-${chain.group}`}
                className="sub-link enchant-row-link"
                patch={{
                  [ENCHANT_PARAMS.group]: String(chain.group),
                  [ENCHANT_PARAMS.start]: null,
                  [ENCHANT_PARAMS.target]: null,
                  [ENCHANT_PARAMS.rules]: null,
                }}
              >
                <span className="enchant-name">{name}</span>
                <span
                  className="enchant-bar"
                  aria-hidden="true"
                  data-levels={summary.levels.length}
                  style={{ width: `${Math.max(8, Math.round((summary.total.max / widest) * 100))}%` }}
                >
                  {summary.levels.map(({ level, increment }) => (
                    <i key={level} style={{ flexGrow: Math.max(1, increment.max) }} />
                  ))}
                </span>
                <span className="enchant-total" data-testid="enchant-total">
                  {fillRange(chain.option.rangeTemplate, summary.total.min, summary.total.max)}
                </span>
                <span className="enchant-rate" data-testid="enchant-rate">
                  {formatPercentRange(summary.rate.min, summary.rate.max)}
                </span>
              </SubLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** 本件被已证系列覆盖才有行；子页 `sub=sim` 换成试算。 */
function Rules({ optionType }: { optionType: number }) {
  const { manifest } = useTabEnv();
  const sub = useSubPage();
  const operations = useAllRuleRows("enchantOperations", manifest);
  const options = useAllRuleRows("enchantOptions", manifest);
  const series = useAllRuleRows("enchantOperationSeries", manifest);
  const coverage = useRelated("enchantSeriesEquipment", 1);
  return (
    <Gate result={operations} what="镶嵌规则">
      {(allOperations) => (
        <Gate result={options} what="镶嵌词条定义">
          {(allOptions) => (
            <Gate result={series} what="镶嵌系列标记">
              {(allSeries) => (
                <CoveredRules
                  covered={
                    coverage.status === "ready" && coverage.value.equipmentOptionTypes.includes(optionType)
                  }
                  operations={allOperations}
                  options={allOptions}
                  series={allSeries}
                  optionType={optionType}
                  sim={sub === "sim"}
                />
              )}
            </Gate>
          )}
        </Gate>
      )}
    </Gate>
  );
}

function CoveredRules({
  covered,
  operations,
  options,
  series,
  optionType,
  sim,
}: {
  covered: boolean;
  operations: RuleRows["enchantOperations"][];
  options: Option[];
  series: RuleRows["enchantOperationSeries"][];
  optionType: number;
  sim: boolean;
}) {
  const optionById = useMemo(() => new Map(options.map((row) => [row.id, row])), [options]);
  const seriesById = useMemo(() => new Map(series.map((row) => [row.id, row])), [series]);
  const own = useMemo(
    () => (covered ? seriesOperations(operations, seriesById, optionType) : []),
    [covered, operations, seriesById, optionType],
  );
  const chains = useMemo(() => buildChains(own, optionById, seriesById), [own, optionById, seriesById]);
  if (sim)
    return (
      <EnchantSim
        operations={own}
        options={optionById}
        series={seriesById}
      />
    );
  return <AttributeRows chains={chains} />;
}

function FeeBand({ id }: { id: number }) {
  return (
    <Rule name="puzzleResetFeeBands" id={id}>
      {(band) => (
        <li data-fee-band={band.id}>
          等级 {band.levels.min}～{band.levels.max}
          <ul className="material-rows material-rows-inline">
            <MaterialRow item={band.material} count={band.material ? band.count : null} />
          </ul>
          <small className="muted"> · Ely 因子 {formatCount(band.elyFactor)}</small>
        </li>
      )}
    </Rule>
  );
}

const ELIGIBILITY_LABEL: Record<RuleRows["puzzleResetCandidates"]["eligibility"], string> = {
  disabledByText: "不可重置",
  listedByText: "可重置",
  unverified: "—",
};

/** 拼图重置：只列配置，不模拟；原文明确禁用就不列费用档。 */
function PuzzleReset() {
  const id = useItemId();
  const candidate = useRelated("puzzleResetCandidates", id);
  if (candidate.status !== "ready") return null;
  const row = candidate.value;
  const disabled = row.eligibility === "disabledByText";
  return (
    <Section title="拼图重置">
      <p data-eligibility={row.eligibility}>
        {ELIGIBILITY_LABEL[row.eligibility]}
        {row.fixedLevel !== null && <small className="muted"> · 固定等级 {row.fixedLevel}</small>}
      </p>
      {!disabled && row.groupId !== null && (
        <Rule name="puzzleResetGroups" id={row.groupId}>
          {(group) => (
            <p className="muted">
              可换词条组 {row.groupId} · 共 {group.lists.length} 个候选列表
            </p>
          )}
        </Rule>
      )}
      {!disabled && row.feeBandIds.length > 0 && (
        <ul className="plain-list">
          {row.feeBandIds.map((bandId) => (
            <FeeBand key={bandId} id={bandId} />
          ))}
        </ul>
      )}
    </Section>
  );
}

function EnchantBody({ settings }: { settings: RuleRows["itemEnchantSettings"] }) {
  const id = useItemId();
  const sub = useSubPage();
  const eligibility = useRelated("itemEnchantEligibility", id);
  const rejected = eligibility.status === "ready" && eligibility.value.rejection.state === "rejectedByText";
  let rules: ReactNode;
  if (eligibility.status === "ready")
    rules = rejected ? (
      <Empty title="拒绝镶嵌">{eligibility.value.rejection.text}</Empty>
    ) : (
      <Rules optionType={eligibility.value.optionType} />
    );
  else
    rules = (
      <Gate result={eligibility} what="本件的镶嵌资格">
        {() => null}
      </Gate>
    );
  // 试算子页只有试算本身；返回键在 EnchantSim 里。
  if (sub === "sim" && !rejected) return <>{rules}</>;
  return (
    <>
      <dl className="requirements enchant-counts" aria-label="镶嵌次数">
        <div>
          <dt>基础封印次数</dt>
          <dd data-testid="base-seal-count">{settings.baseSealCount}</dd>
        </div>
      </dl>
      {rules}
      {!rejected && <PuzzleReset />}
    </>
  );
}

/**
 * 镶嵌：基础封印次数、每个属性一行（名称｜增量条｜满级累计｜成功率）、拼图重置。
 * 点属性行进试算子页（`sub=sim`）；原文拒绝的装备只显示限制。
 */
export function EnchantTab() {
  const id = useItemId();
  const settings = useRelated("itemEnchantSettings", id);
  return (
    <Gate result={settings} what="本件的镶嵌设置">
      {(row) => <EnchantBody settings={row} />}
    </Gate>
  );
}
