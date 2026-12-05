import type { Item } from "./item-data";
import { categoryStates } from "./item-data";

/**
 * The 展示 tab's current body: original description and category state from the items package.
 * Every item has this tab and it opens by default; the game-panel layout itself is #21.
 * The frame (header, tab bar, URL) lives in ItemDetails.tsx.
 */
export function DisplayPanel({ item }: { item: Item }) {
  return (
    <>
      <section className="item-notes">
        <h3>道具原说明</h3>
        {item.description.status === "success" ? (
          <p className="original-text" data-description-status="success">
            {item.description.value}
          </p>
        ) : (
          <p className="muted" data-description-status="missing">
            说明缺失
          </p>
        )}
      </section>
      <section>
        <h3>分类状态</h3>
        <p>{categoryStates[item.category.status]}</p>
        {item.category.continuation === "unresolved" && (
          <p className="muted">后续分类尚未辨识。</p>
        )}
        {item.placement.status === "missing" && (
          <p className="muted">道具类型未辨识，只显示基本身份与原说明。</p>
        )}
      </section>
      <section className="unconnected-fields">
        <h3>其他资料</h3>
        <p className="muted">
          图标、初始形态、等级、属性、Buff、套装、获取方式和用途资料未接入。
        </p>
      </section>
    </>
  );
}
