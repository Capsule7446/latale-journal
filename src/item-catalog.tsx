import { createContext, useContext } from "react";
import type { Manifest } from "../contracts/items-v1/types.d.ts";
import type { Item } from "./item-data";

/**
 * 当前资料版本的道具表与清单，供详情里「预览」按 ID 取到道具记录。
 * 没有提供者（或道具不在表里）时预览不出现，链接照常跳转。
 */
export type ItemCatalog = {
  byId: ReadonlyMap<string, Item>;
  manifest: Manifest | undefined;
};

export const ItemCatalogContext = createContext<ItemCatalog | null>(null);

export const useItemCatalog = () => useContext(ItemCatalogContext);
