import type { Item } from "../item-data";

/**
 * 可拍卖的写法（原型 ksiZU／xyaYy）：「拍卖分类：大类 > 小类」。分类取道具包的 `auctionCategory`
 * （大类、小类两个节点）；包里没有分类（缺失或节点不全）就写「拍卖分类：—」，不另造字段。
 */
export function auctionYesText(category: Item["auctionCategory"]) {
  const [major, minor] = category.status === "success" ? category.nodes : [];
  return `拍卖分类：${major && minor ? `${major.label} > ${minor.label}` : "—"}`;
}
