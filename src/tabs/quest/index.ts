import type { ComponentType } from "react";
import type { DetailPanelProps } from "../../ItemDetails";
import type { TabKey } from "../../detail-tabs";
import { tabPanel } from "../shared/rule-data";
import { BoxTab } from "./BoxTab";
import { ExchangeTab } from "./ExchangeTab";
import { MonsterBookTab } from "./MonsterBookTab";
import { QuestRelTab } from "./QuestRelTab";

/**
 * 任务栏 tab contents (J#25). 获取方式 and 用途 are the shared tabs; 获取方式 carries no quest
 * giving/reward and 用途 no quest submission (those live in 关联任务).
 */
export const questTabPanels: Partial<Record<TabKey, ComponentType<DetailPanelProps>>> = {
  quests: tabPanel(QuestRelTab),
  openbox: tabPanel(BoxTab),
  exchange: tabPanel(ExchangeTab),
  codex: tabPanel(MonsterBookTab),
};
