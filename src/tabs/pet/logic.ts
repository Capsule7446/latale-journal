import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";

/* Pure rules of the pet tabs (no React): grouping, de-duplication, which values are shown. */

/* ---- 潜力 ---------------------------------------------------------------------------------- */

export type PotentialTier = RuleRows["petPotentials"]["tiers"][number];
export type PotentialMaterial = RuleRows["petPotentials"]["activationMaterials"][number];

/** 候选潜能 two groups, in this order; a group the pet has no tier for is not drawn. */
export const POTENTIAL_MODES = [
  { mode: "normal", label: "普通激活" },
  { mode: "aliceArrow", label: "爱丽丝之矢" },
] as const satisfies readonly { mode: PotentialTier["mode"]; label: string }[];

export type PotentialGroup = {
  mode: PotentialTier["mode"];
  label: string;
  tiers: PotentialTier[];
};

/** Tiers by level (ascending), then slot; every level keeps its own row. */
export function groupPotentialTiers(tiers: readonly PotentialTier[]): PotentialGroup[] {
  return POTENTIAL_MODES.map(({ mode, label }) => ({
    mode,
    label,
    tiers: tiers
      .filter((tier) => tier.mode === mode)
      .sort((a, b) => a.level - b.level || a.slot - b.slot),
  })).filter((group) => group.tiers.length > 0);
}

/** Level span of a group, e.g. `1～5`. */
export function levelSpan(tiers: readonly PotentialTier[]): string {
  const levels = tiers.map((tier) => tier.level);
  const min = Math.min(...levels);
  const max = Math.max(...levels);
  return min === max ? String(min) : `${min}～${max}`;
}

/**
 * A material slot whose count is 0 is kept: the zero is the producer's raw value and it is not read as
 * "free" or dropped. It is written as 数量 0（原值）.
 */
export const materialCountText = (count: number) =>
  count === 0 ? "数量 0（原值）" : `× ${count}`;

/* ---- 配合的阵容 ---------------------------------------------------------------------------- */

export type FormationEntry = RuleRows["petFormationLinks"]["formations"][number];
export const FORMATION_SIZES = [3, 5, 10];

export const FORMATION_KIND_LABEL: Record<FormationEntry["source"], string> = {
  petFixedFormations: "固定组合",
  petCategoryFormations: "分类组合",
};

/** One scheme once: the same source table and formation id seen again (any slot) is dropped. */
export function dedupeFormations(
  formations: readonly FormationEntry[],
): FormationEntry[] {
  const seen = new Set<string>();
  return [...formations]
    .sort((a, b) => a.slot - b.slot)
    .filter((entry) => {
      const key = `${entry.source}:${entry.formationId}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/* ---- 战斗宠物段 ---------------------------------------------------------------------------- */

export type BattlePetProfile = RuleRows["battlePetProfiles"];

/**
 * Level cap lines. The table value and the cap the description states are different facts: when they
 * differ both are shown, otherwise one line. A description that states nothing adds nothing.
 */
export function levelCapLines(profile: BattlePetProfile): [label: string, value: number][] {
  if (profile.statedLevelCap === null || profile.statedLevelCap === profile.levelCap)
    return [["等级上限", profile.levelCap]];
  return [
    ["等级上限（资料表）", profile.levelCap],
    ["等级上限（说明所写）", profile.statedLevelCap],
  ];
}

/** 成长类型 as exported: the producer's label when it has one, otherwise the raw value. */
export const growthTypeText = (profile: BattlePetProfile) =>
  profile.growthTypeLabel ?? `类型 ${profile.growthType}（原值）`;
