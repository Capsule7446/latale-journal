import type { ComponentType } from "react";
import type { DetailPanelProps } from "../../ItemDetails";
import type { TabKey } from "../../detail-tabs";
import { BreakdownTab } from "./BreakdownTab";
import { SourceTab } from "./SourceTab";
import { tabPanel } from "./rule-data";

/**
 * Tabs every bag uses. J#23 (消耗品／其他栏) and J#25 (任务／宠物栏) reuse these two as they are and
 * register only their own keys next to them.
 */
export const sharedTabPanels: Partial<Record<TabKey, ComponentType<DetailPanelProps>>> = {
  sources: tabPanel(SourceTab),
  breakdown: tabPanel(BreakdownTab),
};

export { BreakdownTab, SourceTab };
