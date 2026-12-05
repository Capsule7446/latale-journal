import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";

type Dreamling = RuleRows["dreamlings"];

export type Stage = { stage: number; count: number };

/**
 * 三阶段所需碎片数（棕熊碎片：10／50／200 片）。阶段按资料顺序编号；数量缺项不补，
 * 不是三项也照原样列出，不凑成三阶段。
 */
export const fragmentStages = (counts: Dreamling["fragmentCounts"]): Stage[] =>
  counts.map((count, index) => ({ stage: index + 1, count }));

export const stagesLine = (stages: readonly Stage[]) =>
  stages.map((stage) => stage.count).join("／");
