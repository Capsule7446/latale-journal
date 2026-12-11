import { Gate, ItemRefView, Section, useItemId, useRelated } from "../shared/rule-data";

/**
 * 包含部件：部位｜部件道具，点部件跳转。非公开部件只显示名称，不暴露编号；
 * 部位用资料原编号（部位名称对照资料未接入，不猜）。
 */
export function PuppetPartsTab() {
  const id = useItemId();
  const result = useRelated("puppetFashionPacks", id);
  return (
    <Gate result={result} what="本件的包含部件">
      {(row) => (
        <Section
          title="包含部件"
          aside={<span className="muted">{row.parts.length} 个部件</span>}
        >
          <table className="rule-table puppet-parts">
            <thead>
              <tr>
                <th scope="col">部位</th>
                <th scope="col">部件道具</th>
              </tr>
            </thead>
            <tbody>
              {row.parts.map((part) => (
                <tr key={part.slot} data-part={part.part}>
                  <th scope="row">部位 {part.part}</th>
                  <td>
                    {part.item === null && part.name === null ? (
                      <span className="muted">—</span>
                    ) : (
                      <ItemRefView item={part.item} fallbackName={part.name} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
    </Gate>
  );
}
