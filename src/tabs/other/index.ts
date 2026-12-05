import type { ComponentType } from "react";
import type { DetailPanelProps } from "../../ItemDetails";
import type { TabKey } from "../../detail-tabs";
import { tabPanel } from "../shared/rule-data";
import { DreamlingTab } from "./DreamlingTab";
import { EnchantMaterialTab } from "./EnchantMaterialTab";

/** 其他栏 tab contents (J#23). 用途、获取方式、分解用共用的和消耗品栏登记的组件。 */
export const otherTabPanels: Partial<Record<TabKey, ComponentType<DetailPanelProps>>> = {
  "enchant-material": tabPanel(EnchantMaterialTab),
  dreamling: tabPanel(DreamlingTab),
};
