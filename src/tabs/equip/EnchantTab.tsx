import type { ReactNode } from "react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { Empty } from "../../components";
import { groupEnchantRules } from "../../display-model";
import {
  fillRange,
  formatCount,
  formatPercentRange,
  templateName,
} from "../shared/format";
import { MaterialList } from "../shared/parts";
import {
  ACTION_LABEL,
  alternativeSlots,
  seriesOperations,
} from "./enchant-rules";
import { EnchantSim } from "./EnchantSim";
import type { Operation, SeriesRow } from "./enchant-rules";
import {
  Gate,
  ItemRefView,
  Rule,
  Section,
  Unproven,
  useAllRuleRows,
  useItemId,
  useRelated,
  useTabEnv,
} from "../shared/rule-data";

type Option = RuleRows["enchantOptions"];

const SCHEME_NUMBER = ["一", "二", "三", "四", "五", "六"];

function OperationMaterials({
  operation,
  choice,
}: {
  operation: Operation;
  choice: SeriesRow["materialChoice"] | undefined;
}) {
  const slots = alternativeSlots(choice);
  if (slots.length === 0)
    return <MaterialList materials={operation.materials} />;
  const chosen = operation.materials.filter((material) =>
    slots.includes(material.slot),
  );
  const others = operation.materials.filter(
    (material) => !slots.includes(material.slot),
  );
  return (
    <>
      <ul className="material-list either-of">
        {chosen.map((material, index) => (
          <li key={material.slot} data-scheme={index + 1}>
            方案{SCHEME_NUMBER[index] ?? index + 1}：
            <ItemRefView item={material.item} count={material.count} />
          </li>
        ))}
      </ul>
      <small className="muted">二选一，只扣所选方案</small>
      {others.length > 0 && <MaterialList materials={others} />}
    </>
  );
}

function OperationRow({
  operation,
  option,
  choice,
}: {
  operation: Operation;
  option: Option | undefined;
  choice: SeriesRow["materialChoice"] | undefined;
}) {
  const result =
    option === undefined ? (
      operation.resultState === "missing" ? (
        <span className="muted">结果词条 #{operation.resultOptionId}（目标缺失）</span>
      ) : (
        <span className="muted">无结果词条</span>
      )
    ) : (
      <>
        {templateName(option.nameTemplate) ?? `词条 #${option.id}`}{" "}
        {fillRange(
          option.rangeTemplate,
          operation.action === "addOption"
            ? option.initialRange.min
            : option.operationRange.min,
          operation.action === "addOption"
            ? option.initialRange.max
            : option.operationRange.max,
        )}
      </>
    );
  return (
    <tr data-operation={operation.id}>
      <th scope="row">
        {option ? `Lv.${option.level}` : "—"}
        <small className="muted"> · {ACTION_LABEL[operation.action]}</small>
      </th>
      <td>{result}</td>
      <td>
        {formatPercentRange(
          operation.probabilityRange.min,
          operation.probabilityRange.max,
        )}
        {operation.failureText && (
          <small className="muted"> · 失败：{operation.failureText}</small>
        )}
      </td>
      <td>{formatCount(operation.ely)}</td>
      <td>
        <OperationMaterials operation={operation} choice={choice} />
      </td>
    </tr>
  );
}

function OperationGroups({
  operations,
  options,
  series,
  showEmptyTypes = false,
}: {
  operations: Operation[];
  options: ReadonlyMap<number, Option>;
  series: ReadonlyMap<number, SeriesRow>;
  /** 本件规则区：四组总在，没有规则的组写“待证”；圣域逐件候选只列有规则的组。 */
  showEmptyTypes?: boolean;
}) {
  const types = groupEnchantRules(operations, options).filter(
    (entry) => showEmptyTypes || entry.attributes.length > 0,
  );
  return (
    <>
      {types.map(({ type, label, unproven, attributes }) => (
        <Section
          key={type}
          title={`${label}（类型 ${type}）`}
          note={
            attributes.length === 0 ? (
              <Unproven>
                待证：这一组不在已证系列内，本件是否适用未证，不按类型推；这不表示不能用
              </Unproven>
            ) : unproven ? (
              <Unproven>含义未证，只列原值，不模拟</Unproven>
            ) : undefined
          }
          aside={<span className="muted">{attributes.length} 个属性组</span>}
        >
          {attributes.map(({ group, sample, rows }) => (
            <details className="enchant-group" key={group} data-group={group}>
              <summary>
                {group === 0 ? "无结果词条" : `属性组 ${group}`}
                {sample && (
                  <small className="muted">
                    {" "}
                    · {templateName(sample.nameTemplate) ?? "名称未收录"}
                  </small>
                )}
                <small className="muted"> · {rows.length} 条规则</small>
              </summary>
              <table className="rule-table enchant-table">
                <thead>
                  <tr>
                    <th scope="col">升到</th>
                    <th scope="col">结果区间</th>
                    <th scope="col">成功率（配置）</th>
                    <th scope="col">Ely</th>
                    <th scope="col">材料</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ operation, option }) => (
                    <OperationRow
                      key={operation.id}
                      operation={operation}
                      option={option}
                      choice={series.get(operation.id)?.materialChoice}
                    />
                  ))}
                </tbody>
              </table>
            </details>
          ))}
        </Section>
      ))}
    </>
  );
}

/** 本件被已证系列覆盖：四组规则＋拼图块 Lv1～10 普通规则的模拟。 */
function CoveredRules({
  operations,
  options,
  series,
}: {
  operations: Operation[];
  options: ReadonlyMap<number, Option>;
  series: ReadonlyMap<number, SeriesRow>;
}) {
  return (
    <>
      <OperationGroups
        operations={operations}
        options={options}
        series={series}
        showEmptyTypes
      />
      <EnchantSim operations={operations} options={options} series={series} />
    </>
  );
}

/** Rules for an item whose own type is covered by the proven series (never by Type/Class/hole). */
function Rules({ optionType }: { optionType: number }) {
  const { manifest } = useTabEnv();
  const id = useItemId();
  const operations = useAllRuleRows("enchantOperations", manifest);
  const options = useAllRuleRows("enchantOptions", manifest);
  const series = useAllRuleRows("enchantOperationSeries", manifest);
  const coverage = useRelated("enchantSeriesEquipment", 1);
  const sanctuary = useRelated("sanctuaryEnchantCandidates", id);
  return (
    <Gate result={operations} what="镶嵌规则">
      {(allOperations) => (
        <Gate result={options} what="镶嵌词条定义">
          {(allOptions) => (
            <Gate result={series} what="镶嵌系列标记">
              {(allSeries) => {
                const optionById = new Map(allOptions.map((row) => [row.id, row]));
                const seriesById = new Map(allSeries.map((row) => [row.id, row]));
                const covered =
                  coverage.status === "ready" &&
                  coverage.value.equipmentOptionTypes.includes(optionType);
                const operationById = new Map(allOperations.map((row) => [row.id, row]));
                const sanctuaryOperations =
                  sanctuary.status === "ready"
                    ? sanctuary.value.operationIds.flatMap(
                        (operationId) => operationById.get(operationId) ?? [],
                      )
                    : [];
                return (
                  <>
                    {covered ? (
                      <CoveredRules
                        operations={seriesOperations(allOperations, seriesById, optionType)}
                        options={optionById}
                        series={seriesById}
                      />
                    ) : (
                      <Empty title={coverage.status === "ready" ? "资格未证" : "资料未接入"}>
                        {coverage.status === "ready"
                          ? "本件类型未被已证系列覆盖，没有可列的规则；这不表示不能镶嵌。"
                          : "镶嵌系列覆盖资料未接入，不能列出本件的规则。"}
                      </Empty>
                    )}
                    {sanctuaryOperations.length > 0 && (
                      <Section
                        title="圣域（逐件候选）"
                        note={<Unproven>待证</Unproven>}
                      >
                        <OperationGroups
                          operations={sanctuaryOperations}
                          options={optionById}
                          series={seriesById}
                        />
                      </Section>
                    )}
                  </>
                );
              }}
            </Gate>
          )}
        </Gate>
      )}
    </Gate>
  );
}

const ELIGIBILITY_LABEL: Record<RuleRows["puzzleResetCandidates"]["eligibility"], string> = {
  disabledByText: "原说明明确禁用重置",
  listedByText: "原说明列出可重置",
  unverified: "资格未证",
};

function FeeBand({ id }: { id: number }) {
  return (
    <Rule name="puzzleResetFeeBands" id={id}>
      {(band) => (
        <li data-fee-band={band.id}>
          等级 {band.levels.min}～{band.levels.max}：
          {band.material ? (
            <ItemRefView item={band.material} count={band.count} />
          ) : (
            <span className="muted">无材料</span>
          )}
          <small className="muted"> · Ely 因子 {formatCount(band.elyFactor)}</small>
        </li>
      )}
    </Rule>
  );
}

/** 拼图重置：只列规则，不模拟；禁用优先，费档不能看起来像可执行报价。 */
function PuzzleReset() {
  const id = useItemId();
  const candidate = useRelated("puzzleResetCandidates", id);
  if (candidate.status !== "ready") return null;
  const row = candidate.value;
  const disabled = row.eligibility === "disabledByText";
  return (
    <Section title="拼图重置" note="只列配置，不模拟；命中费档不等于有资格。">
      <p data-eligibility={row.eligibility}>
        {ELIGIBILITY_LABEL[row.eligibility]}
        {row.fixedLevel !== null && (
          <small className="muted"> · 固定等级 {row.fixedLevel}</small>
        )}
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
      {!disabled &&
        (row.feeBandIds.length > 0 ? (
          <ul className="plain-list">
            {row.feeBandIds.map((bandId) => (
              <FeeBand key={bandId} id={bandId} />
            ))}
          </ul>
        ) : (
          <p className="muted">没有匹配的费用档（不是免费）。</p>
        ))}
    </Section>
  );
}

function EnchantBody({ settings }: { settings: RuleRows["itemEnchantSettings"] }) {
  const id = useItemId();
  const eligibility = useRelated("itemEnchantEligibility", id);
  const rejected =
    eligibility.status === "ready" &&
    eligibility.value.rejection.state === "rejectedByText";
  let rules: ReactNode;
  if (eligibility.status === "ready")
    rules = rejected ? (
      <Empty title="原文拒绝镶嵌">
        {eligibility.value.rejection.text}
      </Empty>
    ) : (
      <Rules optionType={eligibility.value.optionType} />
    );
  else
    rules = (
      <Gate result={eligibility} what="本件的镶嵌资格">
        {() => null}
      </Gate>
    );
  return (
    <>
      <dl className="requirements enchant-counts" aria-label="镶嵌次数">
        <div>
          <dt>可镶嵌次数</dt>
          {/* null＝没有已证来源（journal#30）：写「未知」，不是 0 次，也不是不可镶嵌。 */}
          <dd data-testid="enchantable-count">
            {settings.enchantableCount ?? "未知"}
          </dd>
        </div>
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
 * 镶嵌：次数、规则区（普通／超级／降级／洗练，按属性组折叠，每级一行，二选一方案）、拼图重置。
 * 原文拒绝的装备只显示限制。模拟见 EnchantSim.tsx（J#10）。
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
