import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { formatPercentRange } from "../shared/format.ts";

export type QuestLink = RuleRows["itemQuestLinks"]["links"][number];
export type QuestRole = QuestLink["role"];

/**
 * 关联任务 groups, top to bottom (PANELS 六): 接任务时得到｜任务目标｜交任务时扣除｜完成奖励.
 * `holdRequirement` is not one of them: holding is not consuming, so it never joins the four.
 */
export const QUEST_GROUPS = [
  { role: "acquireOnAccept", label: "接任务时得到" },
  { role: "goal", label: "任务目标" },
  { role: "consume", label: "交任务时扣除" },
  { role: "reward", label: "完成奖励" },
] as const satisfies readonly { role: QuestRole; label: string }[];

export const HOLD_LABEL = "持有要求";
/** Quests link a very common item many times; first rows only, the rest behind「等 N 条」. */
export const QUEST_LIMIT = 10;

/** PANELS 六：开包内容一种结果一行，超过 6 种折叠。 */
export const BOX_RESULT_LIMIT = 6;

/** 收录率 is the effect's configured rate, not a drop rate. A value outside 0–100 is shown raw. */
export const registrationText = (percent: number) =>
  formatPercentRange(percent, percent);

export type QuestGroup ={ role: QuestRole; label: string; rows: QuestLink[] };

/**
 * Fixed group order, slot order inside a group, empty groups dropped. Same quest in two slots stays two
 * rows (reward tiers are separate, never added). Hold requirements come back apart.
 */
export function groupQuestLinks(links: readonly QuestLink[]): {
  groups: QuestGroup[];
  holds: QuestLink[];
} {
  const bySlot = (a: QuestLink, b: QuestLink) => a.slot - b.slot;
  return {
    groups: QUEST_GROUPS.map(({ role, label }) => ({
      role,
      label,
      rows: links.filter((link) => link.role === role).sort(bySlot),
    })).filter((group) => group.rows.length > 0),
    holds: links.filter((link) => link.role === "holdRequirement").sort(bySlot),
  };
}
