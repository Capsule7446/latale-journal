import { Empty } from "../../components";
import { SOURCE_LIMIT } from "../shared/source-groups";
import {
  Gate,
  ItemRefView,
  Limited,
  Rule,
  Section,
  Unproven,
  useItemId,
  useRelated,
} from "../shared/rule-data";
import { activationRows, beautyStyleIds } from "./beauty";

function Vouchers({ row }: { row: ReturnType<typeof activationRows>[number] }) {
  if (row.vouchers.length === 0)
    return (
      <span className="muted">
        {row.relation.kind === "none" ? "没有激活券" : "券资料缺失"}
      </span>
    );
  return (
    <ul className="material-list">
      {row.vouchers.map((voucher) => (
        <li key={voucher.slot}>
          <ItemRefView item={voucher.item} count={voucher.count} />
        </li>
      ))}
    </ul>
  );
}

function StyleSource({ id }: { id: number }) {
  return (
    <li className="source-row" data-source="beautyStyles" data-style={id}>
      <Rule name="beautyStyles" id={id}>
        {(style) => (
          <>
            <strong>{style.name ?? `款式 #${id}`}</strong>
            <table className="rule-table beauty-activation">
              <tbody>
                {activationRows(style).map((row) => (
                  <tr key={row.key} data-activation={row.key}>
                    <th scope="row">{row.label}</th>
                    <td>
                      <Vouchers row={row} />
                      {row.unproven && (
                        <Unproven>两张券「都要」还是「任选一」未证</Unproven>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Rule>
    </li>
  );
}

/**
 * 获取方式（美容券 2/3）：美容店两行——暂时激活｜永久激活，各列所需券 × 数量。
 * 只列美容店款式；没有这类记录不表示无法获得。
 */
export function BeautySourceTab() {
  const id = useItemId();
  const result = useRelated("itemSources", id);
  return (
    <Gate result={result} what="本件的获取方式">
      {(row) => {
        const styles = beautyStyleIds(row.entries);
        if (styles.length === 0)
          return (
            <Empty title="无美容店记录">
              本件没有美容店激活记录；这不表示游戏里没有。
            </Empty>
          );
        return (
          <div className="source-groups" data-testid="beauty-sources">
            <Section title="美容店" note="按款式列出，每款两行；券的数量为资料原值。">
              <ul className="source-list" data-how="beautyShop">
                <Limited
                  rows={styles.map((style) => <StyleSource key={style} id={style} />)}
                  limit={SOURCE_LIMIT}
                  label="美容店款式"
                />
              </ul>
            </Section>
          </div>
        );
      }}
    </Gate>
  );
}
