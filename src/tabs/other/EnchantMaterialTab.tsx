import type { ReactNode } from "react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { Empty } from "../../components";
import { fillRange, formatCount, formatPercentRange, templateName } from "../shared/format";
import {
  Gate,
  ItemRefView,
  Section,
  useItemId,
  useRelated,
  useRuleRowsByIds,
  useTabEnv,
} from "../shared/rule-data";
import { enchantKindLines, enchantOperationIds, mergeOperations, prerequisiteText, splitMaterials } from "./enchant-material";
import type { MergedOperation } from "./enchant-material";

type Option = RuleRows["enchantOptions"];
type Material = RuleRows["enchantOperations"]["materials"][number];

const range = (min: number, max: number) => (min === max ? formatCount(min) : `${formatCount(min)}～${formatCount(max)}`);

function Materials({ row }: { row: MergedOperation }) {
  const { choice, required } = splitMaterials(row.operation, row.series);
  const line = (material: Material) => (
    <ItemRefView key={material.slot} item={material.item} count={material.count} />
  );
  const joined = (materials: Material[], separator: string): ReactNode[] =>
    materials.flatMap((material, index) =>
      index === 0 ? [line(material)] : [<span key={`s${material.slot}`}> {separator} </span>, line(material)],
    );
  return (
    <>
      {choice.length > 0 && (
        <span className="either-of" data-either-of="true">
          {joined(choice, "或")}
          <small className="muted"> · 二选一，只扣所选</small>
        </span>
      )}
      {required.length > 0 && (
        <span className="required-materials">
          {choice.length > 0 && <small className="muted"> ＋ </small>}
          {joined(required, "＋")}
        </span>
      )}
      {choice.length + required.length === 0 && <span className="muted">无材料</span>}
    </>
  );
}

function Result({ row, option }: { row: MergedOperation; option: Option | undefined }) {
  const { operation } = row;
  if (!option)
    return operation.resultState === "missing" ? (
      <span className="muted">结果词条 #{operation.resultOptionId}（目标缺失）</span>
    ) : (
      <span className="muted">无结果词条</span>
    );
  const span = operation.action === "addOption" ? option.initialRange : option.operationRange;
  return (
    <>
      {templateName(option.nameTemplate) ?? `词条 #${option.id}`}{" "}
      {fillRange(option.rangeTemplate, span.min, span.max)}
      <small className="muted"> · Lv.{option.level}</small>
    </>
  );
}

function Rows({
  rows,
  options,
}: {
  rows: MergedOperation[];
  options: ReadonlyMap<number, Option>;
}) {
  return (
    <table className="rule-table enchant-material-table">
      <thead>
        <tr>
          <th scope="col">操作</th>
          <th scope="col">材料</th>
          <th scope="col">前置</th>
          <th scope="col">结果区间</th>
          <th scope="col">适用装备</th>
          <th scope="col">Ely</th>
          <th scope="col">成功率（配置）</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} data-operations={row.ids.join(",")}>
            <th scope="row">{row.label}</th>
            <td>
              <Materials row={row} />
            </td>
            <td>{prerequisiteText(row.operation.prerequisite)}</td>
            <td>
              <Result
                row={row}
                option={row.operation.resultOptionId === null ? undefined : options.get(row.operation.resultOptionId)}
              />
            </td>
            <td data-option-types={row.optionTypes.join(",")}>
              装备类型码 {row.optionTypes.join("、")}
              <small className="muted block">按部位计件：对照资料未接入，只列规则表里的类型码原值</small>
            </td>
            <td>{range(row.ely.min, row.ely.max)}</td>
            <td>{formatPercentRange(row.probability.min, row.probability.max)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Operations({ ids }: { ids: number[] }) {
  const { manifest } = useTabEnv();
  const operations = useRuleRowsByIds("enchantOperations", ids, manifest);
  return (
    <Gate result={operations} what="本件作材料的镶嵌规则">
      {(found) => <Resolved ids={ids} operations={[...found.values()]} />}
    </Gate>
  );
}

function Resolved({
  ids,
  operations,
}: {
  ids: number[];
  operations: RuleRows["enchantOperations"][];
}) {
  const { manifest } = useTabEnv();
  const optionIds = [
    ...new Set(operations.flatMap((operation) => (operation.resultOptionId === null ? [] : [operation.resultOptionId]))),
  ].sort((a, b) => a - b);
  const options = useRuleRowsByIds("enchantOptions", optionIds, manifest);
  const series = useRuleRowsByIds("enchantOperationSeries", ids, manifest);
  const missing = ids.filter((id) => !operations.some((operation) => operation.id === id));
  return (
    <Gate result={options} what="结果词条">
      {(optionRows) => (
        <Gate result={series} what="二选一系列标记">
          {(seriesRows) => (
            <>
              <Rows rows={mergeOperations(operations, seriesRows)} options={optionRows} />
              {missing.length > 0 && (
                <p className="muted" data-missing-operations={missing.join(",")}>
                  规则 {missing.map((id) => `#${id}`).join("、")} 在规则资料里无记录，未列出。
                </p>
              )}
            </>
          )}
        </Gate>
      )}
    </Gate>
  );
}

/**
 * 镶嵌（作材料时）：装备「镶嵌」的反向视图。顶部一行写材料说明里「可使用的种类／可附加种类」原文；
 * 表格同一操作＋材料＋结果＋前置合并一行，二选一写「A ×1 或 B ×N」，适用装备以规则表为准而不看说明文字。
 */
export function EnchantMaterialTab() {
  const id = useItemId();
  const { item } = useTabEnv();
  const uses = useRelated("itemUses", id);
  const lines = enchantKindLines(item.description.status === "success" ? item.description.value : null);
  return (
    <Gate result={uses} what="本件作镶嵌材料的记录">
      {(row) => {
        const ids = enchantOperationIds(row.entries);
        if (ids.length === 0)
          return (
            <Empty title="无记录">本件没有作为镶嵌材料的规则记录；这不表示游戏里没有。</Empty>
          );
        return (
          <div data-testid="enchant-material">
            <Section title="可使用的种类">
              {lines.length > 0 ? (
                lines.map((line) => (
                  <p className="original-text" key={line}>
                    {line}
                  </p>
                ))
              ) : (
                <p className="muted">材料说明里没有「可使用的种类／可附加种类」一行。</p>
              )}
            </Section>
            <Section
              title="镶嵌规则"
              note="成功率是规则配置的上下界；适用装备以规则表为准，不按说明文字。"
            >
              <Operations ids={ids} />
            </Section>
          </div>
        );
      }}
    </Gate>
  );
}
