import { useMemo } from "react";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { Empty } from "../../components";
import { ENCHANT_PARAMS } from "../../routes.ts";
import { formatPercentRange } from "../shared/format";
import { plainName, totalRange } from "./affix-format";
import { seriesOperations } from "./enchant-rules";
import { EnchantSim } from "./EnchantSim";
import { buildChains, summarizeChain } from "./enchant-sim-plan";
import type { SimChain } from "./enchant-sim-plan";
import { SubLink, useSubPage } from "./sub-pages";
import {
  Gate,
  useAllRuleRows,
  useItemId,
  useRelated,
  useTabEnv,
} from "../shared/rule-data";

type Option = RuleRows["enchantOptions"];

/**
 * 镶嵌主页（评审第六、十二节；J#59；原型 O31jj）：顶部只留基础封印次数；每个属性一行，
 * 名称｜Lv.1～10 十根竖柱｜满级累计｜成功率｜「试算 →」胶囊，只有胶囊进试算，整行不是链接。
 * 只列已证系列里拼图块 Lv1～10 的普通规则；其余类型不在这里出现。
 */
/** Lv.1～10 十根竖柱：每级一格灰底，蓝色填充高度按该属性各级增量上限的相对大小。 */
const BAR_LEVELS = Array.from({ length: 10 }, (_, index) => index + 1);

function AttributeRows({ chains }: { chains: readonly SimChain[] }) {
  const summaries = chains.map((chain) => ({ chain, summary: summarizeChain(chain) }));
  const rows = summaries.flatMap(({ chain, summary }) => (summary ? [{ chain, summary }] : []));
  if (rows.length === 0) return null;
  return (
    <section className="enchant-rows" aria-label="镶嵌属性" data-testid="enchant-rows">
      <div className="enchant-head" aria-hidden="true">
        <span className="enchant-head-name">属性</span>
        <span>Lv.1～10 各级增量</span>
        <span className="enchant-head-total">满级累计</span>
        <span>成功率</span>
        <span />
      </div>
      <ul className="enchant-list">
        {rows.map(({ chain, summary }) => {
          const name = plainName(chain.option.nameTemplate) ?? "—";
          const tallest = Math.max(1, ...summary.levels.map(({ increment }) => increment.max));
          return (
            <li key={chain.group} data-group={chain.group} className="enchant-row">
              <span className="enchant-name">{name}</span>
              <span className="enchant-bar" aria-hidden="true" data-levels={summary.levels.length}>
                {BAR_LEVELS.map((level) => {
                  const entry = summary.levels.find((candidate) => candidate.level === level);
                  return (
                    <i key={level}>
                      {entry && (
                        <b style={{ height: `${Math.max(8, Math.round((entry.increment.max / tallest) * 100))}%` }} />
                      )}
                    </i>
                  );
                })}
              </span>
              <span className="enchant-total" data-testid="enchant-total">
                {totalRange(chain.option.nameTemplate, summary.total.min, summary.total.max)}
              </span>
              <span className="enchant-rate" data-testid="enchant-rate">
                {formatPercentRange(summary.rate.min, summary.rate.max)}
              </span>
              <SubLink
                sub="sim"
                testId={`enchant-row-${chain.group}`}
                className="sub-link sub-link-capsule enchant-try"
                patch={{
                  [ENCHANT_PARAMS.group]: String(chain.group),
                  [ENCHANT_PARAMS.start]: null,
                  [ENCHANT_PARAMS.target]: null,
                  [ENCHANT_PARAMS.rules]: null,
                }}
              >
                试算
                <span className="visually-hidden"> {name}</span>
                <ArrowRight aria-hidden="true" />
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
    </>
  );
}

/**
 * 镶嵌：基础封印次数、每个属性一行（名称｜增量柱｜满级累计｜成功率｜试算）。
 * 点「试算 →」进试算子页（`sub=sim`）；原文拒绝的装备只显示限制。原型没有拼图重置，不画。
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
