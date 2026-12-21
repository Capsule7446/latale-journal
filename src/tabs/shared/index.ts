import type { ComponentType } from "react";
import type { DetailPanelProps, TabKey } from "../../detail-tabs";
import { BreakdownTab } from "./BreakdownTab";
import { SourceTab } from "./SourceTab";
import { tabPanel } from "./rule-data";

/** Tabs every bag uses; the bag-specific panels register their own keys next to these. */
export const sharedTabPanels: Partial<Record<TabKey, ComponentType<DetailPanelProps>>> = {
  sources: tabPanel(SourceTab),
  breakdown: tabPanel(BreakdownTab),
};

export { BreakdownTab, SourceTab };
