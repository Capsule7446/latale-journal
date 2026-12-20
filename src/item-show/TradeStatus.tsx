import { Check, X } from "lucide-react";
import type { Item } from "../item-data";
import { auctionYesText } from "./auction-text";

type Tri = Item["states"]["trade"];

/** 固定界面文字：能 → 「✓ 可交易」，不能 → 「× 不可交易」（拍卖写「不能拍卖」，照原型）。缺值 → 「交易 —」。 */
const SLOTS = [
  { key: "trade", yes: "可交易", no: "不可交易", label: "交易" },
  { key: "storage", yes: "可存仓", no: "不可存仓", label: "存仓" },
  { key: "auction", yes: "可拍卖", no: "不能拍卖", label: "拍卖" },
] as const;

/**
 * 详情头部名称下方的交易状态行（#113 第 21 条，原型 s3l7Yl／xyaYy）。三项取道具包的
 * 交易、存仓、拍卖属性（`item.states`，与展示面板四状态同源）；`unknown` 写「—」，不当成能或不能。
 */
export function TradeStatus({ item }: { item: Item }) {
  return (
    <ul className="trade-status" aria-label="交易状态">
      {SLOTS.map(({ key, yes, no, label }) => {
        const state: Tri = item.states[key];
        return (
          <li key={key} className="trade-status-chip" data-trade-state={key} data-state={state}>
            {state === "yes" && (
              <>
                <Check aria-hidden="true" />
                {key === "auction" ? auctionYesText(item.auctionCategory) : yes}
              </>
            )}
            {state === "no" && (
              <>
                <X aria-hidden="true" />
                {no}
              </>
            )}
            {state === "unknown" && `${label} —`}
          </li>
        );
      })}
    </ul>
  );
}
