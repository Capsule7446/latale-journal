import type { ComponentType } from "react";
import type { DetailPanelProps } from "../../ItemDetails";
import type { TabKey } from "../../detail-tabs";
import { UseEffectTab as EquipUseEffectTab } from "../equip/UseEffectTab";
import { SourceTab } from "../shared";
import { tabPanel } from "../shared/rule-data";
import { BeautySourceTab } from "./BeautySourceTab";
import { ConsumeUseEffectTab } from "./UseEffectTab";
import { SeedStageTab } from "./SeedStageTab";
import { UseTab } from "./UseTab";

/** Beauty vouchers (2/3) list the beauty shop rows instead of the common 获取方式 groups. */
const isBeautyVoucher = (props: DetailPanelProps) => props.item.placement.nativeType === "2/3";

/**
 * 消耗品栏 tab contents (J#23). `effects` and `sources` are keys other bags also use: this panel
 * takes the consumable bag's version and hands every other bag to the component it had before,
 * so the equipment 使用效果 and the common 获取方式 stay exactly as they were.
 */
export const consumeTabPanels: Partial<Record<TabKey, ComponentType<DetailPanelProps>>> = {
  effects: tabPanel((props) =>
    props.item.placement.bag === "consumables" ? <ConsumeUseEffectTab /> : <EquipUseEffectTab />,
  ),
  sources: tabPanel((props) => (isBeautyVoucher(props) ? <BeautySourceTab /> : <SourceTab />)),
  uses: tabPanel(UseTab),
  stages: tabPanel(SeedStageTab),
};
