import { useMemo } from "react";
import type { Manifest } from "../../contracts/items-v1/types.d.ts";
import { useAllRuleRows, useRuleRowsByIds } from "../tabs/shared/rule-data";
import {
  buildSupporters,
  regionChips,
  rewardItemIdsBySupporter,
} from "./bond-model";
import type { RewardGroupRow, RewardRow } from "./bond-model";

/**
 * 羁绊列表要读的四个集合：地区、支援者等级行、奖励行、奖励组。都很小（12／252／252／178 行），
 * 一次读全，筛选和搜索在内存里做。道具名只在搜索时才去读（一个人的奖励要查道具名才能搜）。
 *
 * loading     还在读（含等道具资料）
 * unconnected 没配规则资料地址
 * error       任一集合读失败，`retry` 重读
 * absent      资料包里没有支援者
 * ready       可显示
 */
export type BondList =
  | { status: "loading" | "unconnected" | "absent"; retry: () => void }
  | { status: "error"; error: string; retry: () => void }
  | {
      status: "ready";
      supporters: ReturnType<typeof buildSupporters>;
      regions: ReturnType<typeof regionChips>;
      rewardItems: ReturnType<typeof rewardItemIdsBySupporter>;
      rewardById: ReadonlyMap<number, RewardRow>;
      groupById: ReadonlyMap<number, RewardGroupRow>;
      retry: () => void;
    };

export function useBondList(manifest: Manifest | undefined): BondList {
  const areas = useAllRuleRows("diplomacyAreas", manifest);
  const supports = useAllRuleRows("diplomacySupports", manifest);
  const rewards = useAllRuleRows("diplomacyRewards", manifest);
  const groups = useAllRuleRows("diplomacyRewardGroups", manifest);
  const all = [areas, supports, rewards, groups];
  const retry = () => {
    for (const part of all) if (part.status === "error") part.retry();
  };
  const ready =
    areas.status === "ready" &&
    supports.status === "ready" &&
    rewards.status === "ready" &&
    groups.status === "ready";
  const built = useMemo(() => {
    if (!ready) return undefined;
    const supporters = buildSupporters(areas.value, supports.value);
    return {
      supporters,
      regions: regionChips(areas.value),
      rewardItems: rewardItemIdsBySupporter(supporters, rewards.value, groups.value),
      rewardById: new Map(rewards.value.map((row) => [row.id, row])),
      groupById: new Map(groups.value.map((row) => [row.id, row])),
    };
    // 各集合读到后不再变，这里的依赖只是对象身份。
  }, [ready, areas, supports, rewards, groups]);

  const failed = all.find((part) => part.status === "error");
  if (failed?.status === "error")
    return { status: "error", error: failed.error, retry };
  if (all.some((part) => part.status === "unconnected"))
    return { status: "unconnected", retry };
  // 支援者读到但没有任何行，才是「资料里没有」；读失败不会走到这里。
  if (supports.status === "absent") return { status: "absent", retry };
  if (!built) return { status: "loading", retry };
  return { status: "ready", ...built, retry };
}

/**
 * 搜索支援奖励用：把奖励道具编号换成道具名。`enabled` 为 false（搜索框是空的）时不读任何道具页。
 * 返回 undefined 表示还没读到或读失败，此时只按人物名搜，不会把没读到当成没有。
 */
export function useRewardItemNames(
  manifest: Manifest | undefined,
  ids: readonly number[],
  enabled: boolean,
) {
  const result = useRuleRowsByIds("publicItems", enabled ? ids : [], manifest);
  return useMemo(
    () =>
      enabled && result.status === "ready"
        ? new Map([...result.value].map(([id, row]) => [id, row.name]))
        : undefined,
    [enabled, result],
  );
}

/**
 * 一个人的喜爱礼物（名称取自 publicItems）。`enabled` 为 false 时不读。礼物集合 5,487 行，一次读全；
 * 名称用 `useRewardItemNames` 按礼物编号去查（同一个读法）。
 */
export function useBondGifts(manifest: Manifest | undefined, enabled: boolean) {
  return useAllRuleRows("diplomacyGifts", enabled ? manifest : undefined);
}
