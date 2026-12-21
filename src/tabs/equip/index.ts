import type { ComponentType } from "react";
import type { DetailPanelProps, TabKey } from "../../detail-tabs";
import { tabPanel } from "../shared/rule-data";
import { AdvanceTab } from "./AdvanceTab";
import { AffixTab } from "./AffixTab";
import { AwakeningTab } from "./AwakeningTab";
import { EnchantTab } from "./EnchantTab";
import { ForgeTab } from "./ForgeTab";
import { GemSlotTab } from "./GemSlotTab";
import { MaterialTab } from "./MaterialTab";
import { PuppetPartsTab } from "./PuppetPartsTab";
import { SetTab } from "./SetTab";
import { UseEffectTab } from "../shared/UseEffectTab";

/** 装备栏 tab contents; the simulations live inside the tab components. */
export const equipTabPanels: Partial<Record<TabKey, ComponentType<DetailPanelProps>>> = {
  set: tabPanel(SetTab),
  candidates: tabPanel(AffixTab),
  enchant: tabPanel(EnchantTab),
  effects: tabPanel(UseEffectTab),
  awakening: tabPanel(AwakeningTab),
  strengthen: tabPanel(ForgeTab),
  advance: tabPanel(AdvanceTab),
  materials: tabPanel(MaterialTab),
  position: tabPanel(GemSlotTab),
  parts: tabPanel(PuppetPartsTab),
};
