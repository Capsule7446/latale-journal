import { Empty } from "../../components";
import { Gate, ItemRefView, Section, useItemId, useRelated } from "../shared/rule-data";

/** 兑换成：点击兑换物后换成哪件，点击跳转（一对一）。 */
export function ExchangeTab() {
  const id = useItemId();
  const result = useRelated("itemExchangeResults", id);
  return (
    <Gate result={result} what="本件的兑换结果">
      {(row) =>
        row.result === null ? (
          <Empty title="无记录">本件没有兑换结果记录；这不表示游戏里没有。</Empty>
        ) : (
          <Section title="兑换成" note="点击兑换物后得到下列道具。">
            <p className="exchange-result" data-testid="exchange-result">
              <ItemRefView item={row.result} count={row.count} />
              {row.count === null && (
                <small className="muted" data-testid="exchange-count-unproven">
                  {" "}
                  · 数量未证
                </small>
              )}
            </p>
          </Section>
        )
      }
    </Gate>
  );
}
