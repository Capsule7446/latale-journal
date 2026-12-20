import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { ToggleButton, ToggleButtonGroup } from "react-aria-components";
import { ArrowRight } from "lucide-react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { Empty } from "../../components";
import { groupEnchantRules } from "../../display-model";
import type { EnchantRuleRow } from "../../display-model";
import { ENCHANT_PARAMS } from "../../routes.ts";
import { formatPercentRange } from "../shared/format";
import { plainName, stripOrdinal, totalRange } from "./affix-format";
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

type EnchantKind = "normal" | "super";
const KIND_LABEL: Record<EnchantKind, string> = { normal: "普通", super: "超级" };
/** 规则里 `_EnchantType` 的取值：普通 1、超级 2（与 ENCHANT_TYPE_GROUPS 同口径）。 */
const SUPER_TYPE = 2;

/** 右上角「普通｜超级」分段（原型 O31jj 的 HStdi）：当前项黑底白字，另一项灰字。 */
function KindSwitch({ kind, onChange }: { kind: EnchantKind; onChange: (kind: EnchantKind) => void }) {
  return (
    <ToggleButtonGroup
      className="enchant-kind"
      aria-label="镶嵌类型"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[kind]}
      onSelectionChange={(keys) => {
        const [next] = keys;
        if (next === "normal" || next === "super") onChange(next);
      }}
      data-testid="enchant-kind"
    >
      {(Object.keys(KIND_LABEL) as EnchantKind[]).map((key) => (
        <ToggleButton key={key} id={key} className="enchant-kind-option">
          {KIND_LABEL[key]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

/**
 * 超级（`_EnchantType=2`）：游戏里的含义没有证实，只列资料里的原值——规则原文名称、结果词条的等级、
 * 初始范围、操作范围、规则成功率区间；不解释、不推断，也不进试算。
 */
function SuperRules({ rows }: { rows: readonly EnchantRuleRow[] }) {
  return (
    <section className="enchant-rows enchant-super" aria-label="超级规则" data-testid="enchant-super">
      <div className="enchant-head" aria-hidden="true">
        <span className="enchant-head-name">规则</span>
        <span>等级</span>
        <span>初始范围</span>
        <span>操作范围</span>
        <span>成功率</span>
      </div>
      <ul className="enchant-list">
        {rows.map(({ operation, option }) => (
          <li key={operation.id} data-operation={operation.id} className="enchant-row">
            <span className="enchant-name">{operation.label ? stripOrdinal(operation.label) : "—"}</span>
            <span className="enchant-cell" data-cell="level">
              {option ? `Lv.${option.level}` : "—"}
            </span>
            <span className="enchant-cell" data-cell="initial">
              {option ? totalRange(option.nameTemplate, option.initialRange.min, option.initialRange.max) : "—"}
            </span>
            <span className="enchant-cell" data-cell="operation">
              {option ? totalRange(option.nameTemplate, option.operationRange.min, option.operationRange.max) : "—"}
            </span>
            <span className="enchant-cell enchant-rate" data-cell="rate">
              {formatPercentRange(operation.probabilityRange.min, operation.probabilityRange.max)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 本件（按装备的 `_OptionType`）有哪些超级规则：每个属性组一段，组内按等级。没有就是空数组。 */
function useSuperRows(optionType: number | null): EnchantRuleRow[] {
  const { manifest } = useTabEnv();
  const operations = useAllRuleRows("enchantOperations", manifest);
  const options = useAllRuleRows("enchantOptions", manifest);
  return useMemo(() => {
    if (optionType === null || operations.status !== "ready" || options.status !== "ready") return [];
    const optionById = new Map(options.value.map((row) => [row.id, row]));
    const own = operations.value.filter((row) => row.prerequisite.optionType === optionType);
    const group = groupEnchantRules(own, optionById).find((entry) => entry.type === SUPER_TYPE);
    return group ? group.attributes.flatMap((attribute) => attribute.rows) : [];
  }, [optionType, operations, options]);
}

function EnchantBody({ settings }: { settings: RuleRows["itemEnchantSettings"] }) {
  const id = useItemId();
  const sub = useSubPage();
  const eligibility = useRelated("itemEnchantEligibility", id);
  const rejected = eligibility.status === "ready" && eligibility.value.rejection.state === "rejectedByText";
  const superRows = useSuperRows(eligibility.status === "ready" && !rejected ? eligibility.value.optionType : null);
  // 切换记在本件上：换了道具回到「普通」；没有超级规则时没有分段，也只显示普通。
  const [picked, setPicked] = useState<{ id: number; kind: EnchantKind }>({ id, kind: "normal" });
  const kind: EnchantKind = picked.id === id && picked.kind === "super" && superRows.length > 0 ? "super" : "normal";
  let rules: ReactNode;
  if (eligibility.status === "ready")
    rules = rejected ? (
      <Empty title="拒绝镶嵌">{eligibility.value.rejection.text}</Empty>
    ) : kind === "super" ? (
      <SuperRules rows={superRows} />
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
  if (sub === "sim" && !rejected && kind === "normal") return <>{rules}</>;
  return (
    <>
      <div className="enchant-top">
        <dl className="requirements enchant-counts" aria-label="镶嵌次数">
          <div>
            <dt>基础封印次数</dt>
            <dd data-testid="base-seal-count">{settings.baseSealCount}</dd>
          </div>
        </dl>
        {superRows.length > 0 && <KindSwitch kind={kind} onChange={(next) => setPicked({ id, kind: next })} />}
      </div>
      {rules}
    </>
  );
}

/**
 * 镶嵌：基础封印次数、每个属性一行（名称｜增量柱｜满级累计｜成功率｜试算）。
 * 点「试算 →」进试算子页（`sub=sim`）；原文拒绝的装备只显示限制。原型没有拼图重置，不画。
 * 本件有超级（`_EnchantType=2`）规则时，右上角出现「普通｜超级」分段，超级只列原值。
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
