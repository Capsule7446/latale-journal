import { formatEly } from "../shared/format";
import {
  Gate,
  ItemRefView,
  Limited,
  Section,
  Unproven,
  useItemId,
  useRelated,
} from "../shared/rule-data";
import { BOX_RESULT_LIMIT } from "./links";

/**
 * 开包内容：顶部另需的钥匙（有才显示）；一种结果一行：道具 × 数量（＋Ely）。
 * 机率原值未证，不显示、不换算。
 */
export function BoxTab() {
  const id = useItemId();
  const result = useRelated("openBoxContents", id);
  return (
    <Gate result={result} what="本件的开包内容">
      {(row) => (
        <div className="box-contents" data-testid="box-contents">
          {row.keys.length > 0 && (
            <Section title="另需钥匙">
              <ul className="plain-list box-keys">
                {row.keys.map((key) => (
                  <li key={key.slot}>
                    <ItemRefView item={key.item} count={key.count} />
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <Section
            title="开出结果"
            note={
              <>
                共 {row.results.length} 种结果
                <Unproven>机率原值未证，不显示也不换算</Unproven>
              </>
            }
          >
            <ul className="source-list box-results">
              <Limited
                rows={row.results.map((entry) => (
                  <li
                    className="source-row"
                    key={entry.slot}
                    data-box-result={entry.slot}
                  >
                    {entry.item ? (
                      <ItemRefView item={entry.item} count={entry.count} />
                    ) : entry.ely === null ? (
                      <span className="muted">空槽</span>
                    ) : null}
                    {entry.ely !== null && (
                      <small className="quantity" data-ely={entry.ely}>
                        {entry.item ? " ＋ " : ""}
                        {formatEly(entry.ely)}
                      </small>
                    )}
                  </li>
                ))}
                limit={BOX_RESULT_LIMIT}
                label="结果"
                noun="种"
              />
            </ul>
          </Section>
        </div>
      )}
    </Gate>
  );
}
