import type { ReactNode } from "react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { Empty } from "../../components";
import {
  fillRange,
  formatCount,
  formatPercentRange,
  groupBy,
  templateName,
} from "../shared/format";
import { MaterialList } from "../shared/parts";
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

type Operation = RuleRows["enchantOperations"];
type Option = RuleRows["enchantOptions"];
type SeriesRow = RuleRows["enchantOperationSeries"];

/** 规则按 _EnchantType 分四组；超级、降级的含义未证，只列原值。 */
export const ENCHANT_TYPES: readonly { type: number; label: string; unproven?: boolean }[] = [
  { type: 1, label: "普通" },
  { type: 2, label: "超级", unproven: true },
  { type: 3, label: "降级", unproven: true },
  { type: 4, label: "洗练" },
];

export const ACTION_LABEL: Record<Operation["action"], string> = {
  addOption: "添加词条",
  accumulate: "累加",
  replace: "替换",
  changeGroup: "换组",
  advanceOption: "升级词条",
  downgrade: "降级",
  remove: "移除",
  unverified: "含义未证",
};

const SCHEME_NUMBER = ["一", "二", "三", "四", "五", "六"];

/** Operations of the proven series whose prerequisite type equals the item's own option type. */
export function seriesOperations(
  operations: readonly Operation[],
  series: ReadonlyMap<number, SeriesRow>,
  optionType: number,
) {
  return operations.filter(
    (operation) =>
      series.has(operation.id) && operation.prerequisite.optionType === optionType,
  );
}

function OperationMaterials({
  operation,
  choice,
}: {
  operation: Operation;
  choice: SeriesRow["materialChoice"] | undefined;
}) {
  if (choice?.state !== "eitherOfSlots")
    return <MaterialList materials={operation.materials} />;
  const chosen = operation.materials.filter((material) =>
    choice.slots.includes(material.slot),
  );
  const others = operation.materials.filter(
    (material) => !choice.slots.includes(material.slot),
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
}: {
  operations: Operation[];
  options: ReadonlyMap<number, Option>;
  series: ReadonlyMap<number, SeriesRow>;
}) {
  const byType = groupBy(operations, (operation) => operation.type);
  return (
    <>
      {ENCHANT_TYPES.flatMap(({ type, label, unproven }) => {
        const rows = byType.get(type);
        if (!rows) return [];
        const byGroup = groupBy(rows, (operation) => {
          const option =
            operation.resultOptionId === null
              ? undefined
              : options.get(operation.resultOptionId);
          return option?.group ?? 0;
        });
        return [
          <Section
            key={type}
            title={`${label}（类型 ${type}）`}
            note={unproven ? <Unproven>含义未证，只列原值</Unproven> : undefined}
            aside={<span className="muted">{byGroup.size} 个属性组</span>}
          >
            {[...byGroup].map(([group, groupRows]) => {
              const sample =
                groupRows[0].resultOptionId === null
                  ? undefined
                  : options.get(groupRows[0].resultOptionId);
              return (
                <details className="enchant-group" key={group} data-group={group}>
                  <summary>
                    {group === 0 ? "无结果词条" : `属性组 ${group}`}
                    {sample && (
                      <small className="muted">
                        {" "}
                        · {templateName(sample.nameTemplate) ?? "名称未收录"}
                      </small>
                    )}
                    <small className="muted"> · {groupRows.length} 条规则</small>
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
                      {[...groupRows]
                        .sort(
                          (a, b) =>
                            (options.get(a.resultOptionId ?? -1)?.level ?? 0) -
                              (options.get(b.resultOptionId ?? -1)?.level ?? 0) ||
                            a.id - b.id,
                        )
                        .map((operation) => (
                          <OperationRow
                            key={operation.id}
                            operation={operation}
                            option={
                              operation.resultOptionId === null
                                ? undefined
                                : options.get(operation.resultOptionId)
                            }
                            choice={series.get(operation.id)?.materialChoice}
                          />
                        ))}
                    </tbody>
                  </table>
                </details>
              );
            })}
          </Section>,
        ];
      })}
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
                      <OperationGroups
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
          <dd data-testid="enchantable-count">{settings.enchantableCount}</dd>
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
 * 原文拒绝的装备只显示限制。不含模拟（J#10 在此基础上加）。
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
