import type { ComponentType } from "react";
import type { DetailPanelProps } from "../../ItemDetails";
import type { TabKey } from "../../detail-tabs";
import { tabPanel } from "../shared/rule-data";
import { FormationTab } from "./FormationTab";
import { PetBookTab } from "./PetBookTab";
import { PotentialTab } from "./PotentialTab";
import { RebirthTab } from "./RebirthTab";

/**
 * 宠物栏 tab contents (J#25). 灵宠 has only 展示, 转生 and 获取方式; there is no 拼图 tab
 * (all pets share one set of pet gems, listed from the gem side).
 */
export const petTabPanels: Partial<Record<TabKey, ComponentType<DetailPanelProps>>> = {
  potential: tabPanel(PotentialTab),
  petcodex: tabPanel(PetBookTab),
  formations: tabPanel(FormationTab),
  rebirth: tabPanel(RebirthTab),
};

export { PetShowBelow } from "./PetShowBelow";
