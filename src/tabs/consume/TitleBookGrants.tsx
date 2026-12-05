import type { ReactNode } from "react";
import type { Manifest } from "../../../contracts/items-v1/types.d.ts";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { useRuleRow } from "../../use-reading-rules";
import { formatStat } from "../shared/format";
import { grantTitleLabel, titleRate } from "./title-book";

type Grants = RuleRows["titleBookGrants"];
type Grant = Grants["grants"][number];

const COMPARISON: Record<Grant["comparison"], string | null> = {
  agrees: "书面与配置一致",
  conflict: "书面与配置不一致，两者照原样并列",
  notComparable: null,
};

function Attribute({
  code,
  value,
  manifest,
}: {
  code: number;
  value: number;
  manifest: Manifest | undefined;
}) {
  const format = useRuleRow("growthAttributeTypes", code, manifest);
  if (format.status !== "ready")
    return (
      <li>
        属性类型 {code}：{value}
        <small className="muted">
          {" "}
          · {format.status === "loading" ? "读取中…" : "文字模板无记录"}
        </small>
      </li>
    );
  return (
    <li>
      {formatStat(
        { template: format.value.template, unit: format.value.unit },
        value,
      ) ?? `属性类型 ${code}：${value}`}
    </li>
  );
}

function GrantTitle({
  grant,
  manifest,
  detail,
}: {
  grant: Grant;
  manifest: Manifest | undefined;
  detail: boolean;
}) {
  // A missing target is never looked up by name or linked (PANELS 五「目标称号缺失不造链接」).
  const title = useRuleRow("titles", grant.titleId, grant.targetPresent ? manifest : undefined);
  const row = title.status === "ready" ? title.value : undefined;
  const label = grantTitleLabel(grant, row?.name);
  return (
    <>
      <strong data-title-id={grant.titleId}>{label}</strong>
      {grant.targetPresent && title.status === "absent" && (
        <small className="muted"> · 名称未收录</small>
      )}
      {grant.targetPresent && title.status === "error" && (
        <small className="muted" role="alert">
          {" "}
          · 读取失败{" "}
          <button className="link-button" type="button" onClick={title.retry}>
            重试
          </button>
        </small>
      )}
      {detail && row && (
        <>
          {row.description && <p className="original-text">{row.description}</p>}
          {row.attributes.length > 0 && (
            <ul className="plain-list title-attributes">
              {row.attributes.map((attribute) => (
                <Attribute
                  key={attribute.slot}
                  code={attribute.code}
                  value={attribute.value}
                  manifest={manifest}
                />
              ))}
            </ul>
          )}
          {row.effects.map((effect) => (
            <p className="original-text" key={effect.slot}>
              {effect.description ?? `特效 #${effect.id}（原说明未收录）`}
            </p>
          ))}
        </>
      )}
    </>
  );
}

function Table({
  row,
  manifest,
  detail,
}: {
  row: Grants;
  manifest: Manifest | undefined;
  detail: boolean;
}) {
  return (
    <table className="rule-table title-book-table">
      <thead>
        <tr>
          <th scope="col">所授称号</th>
          <th scope="col">配置成功率</th>
          <th scope="col">书面成功率</th>
        </tr>
      </thead>
      <tbody>
        {row.grants.map((grant) => {
          const rate = titleRate(row, grant);
          const note = COMPARISON[rate.comparison];
          return (
            <tr key={grant.slot} data-grant={grant.slot} data-comparison={rate.comparison}>
              <th scope="row">
                <GrantTitle grant={grant} manifest={manifest} detail={detail} />
              </th>
              <td>
                {rate.configured}
                <small className="muted"> · 效果槽配置，不是实得概率</small>
              </td>
              <td>
                {rate.stated ?? <span className="muted">说明未写</span>}
                {note && <small className="muted"> · {note}</small>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * 称号书授予：所授称号、配置成功率与说明里的书面成功率并列。目标称号缺失只留编号、不造链接。
 * 只有称号书才有这一行资料：没有记录就什么也不画（不声称它不是称号书）；读取失败给重试。
 * 用在消耗品「使用效果」（`detail` 关）和其他栏／任务栏「展示」面板下方（`detail` 开：另列已证称号属性与特效）。
 */
export function TitleBookGrants({
  id,
  manifest,
  detail = false,
  heading,
}: {
  id: number;
  manifest: Manifest | undefined;
  detail?: boolean;
  heading?: ReactNode;
}) {
  const result = useRuleRow("titleBookGrants", id, manifest);
  if (result.status === "error")
    return (
      <p className="muted" role="alert">
        称号书授予资料读取失败：{result.error}{" "}
        <button className="link-button" type="button" onClick={result.retry}>
          重试
        </button>
      </p>
    );
  if (result.status !== "ready" || result.value.grants.length === 0) return null;
  return (
    <section className="title-book" data-testid="title-book">
      {heading ?? <h3>称号书授予</h3>}
      <Table row={result.value} manifest={manifest} detail={detail} />
    </section>
  );
}
