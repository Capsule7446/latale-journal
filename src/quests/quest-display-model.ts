import type {
  CatalogsRow,
  CategoriesRow,
  ChainsRow,
  Conditions,
  Goal,
  Group,
  ItemRef,
  Leaf,
  LevelBand,
  PointMissionsRow,
  QuestsRow,
  Text,
} from "../../contracts/quests-v1/types.d.ts";

/**
 * Pure display model of one quest detail page. Every function here only decides *what* the page
 * may say from verified quests-v1 rows: a row whose meaning cannot be resolved is dropped, and a
 * section whose rows are all dropped disappears with its title. It never writes "-" or
 * "无限制", never turns unknown into zero, and never rewrites game text.
 */

export type Lookup = {
  /** Name of a quest in this package; undefined when the package has no such quest. */
  questName(id: number): string | undefined;
  /** Name of a public item in this package; undefined when the dictionary has no such item. */
  itemName(id: number): string | undefined;
};

/** One thing the page shows. `quest`/`item` carry the id so the page can link when allowed. */
export type Piece =
  | { kind: "text"; text: string }
  | { kind: "quest"; id: number; name: string | null }
  | { kind: "item"; id: number; name: string | null; count?: number };

export type Row = {
  /** Fixed interface wording for the row. */
  label: string;
  pieces: Piece[];
  /** Muted explanation beside the value (a reading that is not proven, a pairing, …). */
  note?: string;
};

export type Section = { key: string; title: string; rows: Row[]; footnote?: string };

const present = (text: Text | undefined) =>
  text?.state === "present" && text.value.trim() !== "" ? text.value : null;

const plain = (text: string): Piece => ({ kind: "text", text });

/**
 * Descriptions (原目的、补充说明、点数任务说明) carry the game's literal two-character `\n` as a
 * line break marker; the spec's reading rule restores it for display (the page shows these with
 * line breaks kept). Nothing else is changed, and names/NPC/place text never pass through here.
 */
export const restoreLineBreaks = (text: string) => text.replaceAll("\\n", "\n");
const prose = (text: Text | undefined) => {
  const value = present(text);
  return value === null ? null : restoreLineBreaks(value).trimEnd();
};

/** Item reference → piece. Missing keeps its number; excluded/unknown cannot be shown at all. */
function itemPiece(ref: ItemRef, count: number, lookup: Lookup): Piece | null {
  if (ref.state === "resolved")
    return { kind: "item", id: ref.id, name: lookup.itemName(ref.id) ?? null, count };
  if (ref.state === "missing") return { kind: "item", id: ref.id, name: null, count };
  return null;
}

/* ---------------- 基础说明 ---------------- */

/** Original purpose and note; an 活跃 quest adds its level band, activity value and raw weight. */
export function basicSection(
  quest: Pick<QuestsRow, "name" | "purpose" | "note">,
  placements: ActivityPlacement[],
): Section | null {
  const rows: Row[] = [];
  const purpose = prose(quest.purpose);
  if (purpose) rows.push({ label: "说明", pieces: [plain(purpose)] });
  const note = prose(quest.note);
  if (note) rows.push({ label: "补充说明", pieces: [plain(note)] });
  for (const place of placements) {
    rows.push({
      label: "活跃",
      pieces: [
        plain(
          `${place.kind} · ${levelBandText(place.levelBand)} · 活跃值 ${place.activityValueRaw} · 随机权重 ${place.randomWeightRaw}`,
        ),
      ],
      note: "权重是原值，不换算成概率",
    });
    if (place.title !== quest.name)
      rows.push({ label: "活跃短标题", pieces: [plain(place.title)] });
  }
  return rows.length ? { key: "basic", title: "基础说明", rows } : null;
}

/* ---------------- 领取条件与地点 ---------------- */

function range(min: number, max: number | null, unit: string) {
  if (max === null) return min > 0 ? `${unit}${min} 以上` : null;
  if (min <= 0) return `${unit}${max} 以下`;
  return min === max ? `${unit}${min}` : `${unit}${min}–${max}`;
}

export function conditionRows(conditions: Conditions, lookup: Lookup): Row[] {
  const rows: Row[] = [];
  if (conditions.level.state === "range") {
    const text = range(conditions.level.min, conditions.level.max, "Lv");
    if (text) rows.push({ label: "等级", pieces: [plain(text)] });
  }
  if (conditions.rank.state === "range") {
    const text = range(conditions.rank.min, conditions.rank.max, "");
    if (text)
      rows.push({
        label: "级别",
        pieces: [plain(text)],
        note: "读法待证，与等级分开",
      });
  }
  if (conditions.transcend1.state === "required")
    rows.push({ label: "超越Ⅰ等级", pieces: [plain(String(conditions.transcend1.value))] });
  if (conditions.transcend2.state === "required")
    rows.push({ label: "超越2 SLv", pieces: [plain(conditions.transcend2.value)] });
  if (conditions.classes.state === "required") {
    const groups = conditions.classes.groups.map((group) => {
      const name = present(group.groupName);
      const ids = group.classIds.join("、");
      return name ? `${name}（职业编号 ${ids}）` : `职业编号 ${ids}`;
    });
    if (groups.length)
      rows.push({
        label: "职业",
        pieces: groups.map(plain),
        note: groups.length > 1 ? "满足其中任一组" : undefined,
      });
  }
  if (conditions.familyLevel.state === "range") {
    const text = range(conditions.familyLevel.min, conditions.familyLevel.max, "Lv");
    if (text) rows.push({ label: "家族等级", pieces: [plain(text)] });
  }
  for (const skill of conditions.learnedSkills)
    rows.push({
      label: "已学技能",
      pieces: [
        plain(`${skill.skillName ?? `技能编号 ${skill.skillId}`} Lv${skill.level}`),
      ],
    });
  if (conditions.prerequisites.length)
    rows.push({
      label: "前置任务",
      pieces: conditions.prerequisites.map((pre) => ({
        kind: "quest" as const,
        id: pre.questId,
        name: pre.state === "resolved" ? (lookup.questName(pre.questId) ?? null) : null,
      })),
    });
  // `completionLimits` is deliberately not shown: whether to show it is undecided, and it must
  // never be turned into 可重复／每日／终身 (see the contract).
  return rows;
}

export function giverRows(giver: QuestsRow["giver"]): Row[] {
  const rows: Row[] = [];
  const text = present(giver.text);
  if (text) rows.push({ label: "领取", pieces: [plain(text)] });
  const place = present(giver.place);
  if (place) rows.push({ label: "领取地点", pieces: [plain(place)] });
  // Candidate NPCs are listed one by one (never merged by name); a name equal to the printed
  // text adds nothing but its number, a different name is shown next to the text.
  if (giver.candidates.length)
    rows.push({
      label: "领取 NPC",
      pieces: giver.candidates.map((npc) =>
        plain(npc.name ? `${npc.name}（NPC #${npc.npcId}）` : `NPC #${npc.npcId}`),
      ),
    });
  return rows;
}

export function acquisitionRows(quest: QuestsRow, lookup: Lookup): Row[] {
  const pieces = quest.acquisition.flatMap(
    (entry) => itemPiece(entry.item, entry.count, lookup) ?? [],
  );
  return pieces.length ? [{ label: "领取时获得", pieces }] : [];
}

export function conditionsSection(quest: QuestsRow, lookup: Lookup): Section | null {
  const rows = [
    ...conditionRows(quest.conditions, lookup),
    ...giverRows(quest.giver),
    ...acquisitionRows(quest, lookup),
  ];
  return rows.length ? { key: "conditions", title: "领取条件与地点", rows } : null;
}

/* ---------------- 完成目标 ---------------- */

export function goalText(goal: Goal, lookup: Lookup): Piece {
  switch (goal.kind) {
    case "kill":
      return plain(`击败 ${goal.mobName} ×${goal.count}`);
    case "holdItem":
      return { kind: "item", id: goal.item.id, name: lookup.itemName(goal.item.id) ?? null, count: goal.count };
    case "useItem":
      return { kind: "item", id: goal.item.id, name: lookup.itemName(goal.item.id) ?? null, count: goal.count };
    case "event":
      return plain(goal.text);
    case "completeQuest":
      return { kind: "quest", id: goal.questId, name: lookup.questName(goal.questId) ?? null };
    case "reachLevel":
      return plain(`达到 Lv${goal.level}`);
    case "castSkill":
      return plain(`施放技能 ${goal.skillName}`);
  }
}

const GOAL_LABEL: Record<Goal["kind"], string> = {
  kill: "击败",
  holdItem: "所需道具",
  useItem: "使用道具",
  event: "事件",
  completeQuest: "完成任务",
  reachLevel: "等级",
  castSkill: "技能",
};

export function goalsSection(quest: QuestsRow, lookup: Lookup): Section | null {
  const { goals } = quest;
  // unconfigured: nothing configured; withheld: ruled not to be parsed (活跃). Either way no title.
  if (goals.completeness !== "complete" && goals.completeness !== "partial") return null;
  if (!goals.items.length) return null;
  const rows: Row[] = goals.items.map((goal) => ({
    label: GOAL_LABEL[goal.kind],
    pieces: [goalText(goal, lookup)],
    note: goal.kind === "completeQuest" ? "完成该任务" : undefined,
  }));
  return {
    key: "goals",
    title: "完成目标",
    rows,
    footnote:
      goals.completeness === "partial" ? "部分目标暂无法完整解析，上面只列出已解析的目标。" : undefined,
  };
}

/* ---------------- 提交消耗 ---------------- */

export function consumptionSection(quest: QuestsRow, lookup: Lookup): Section | null {
  const rows: Row[] = [];
  for (const entry of quest.consumption) {
    const piece = itemPiece(entry.item, entry.count, lookup);
    if (!piece) continue;
    rows.push({
      label: "提交",
      pieces: [piece],
      note:
        entry.pairedGoalSlot !== null
          ? `与完成目标第 ${entry.pairedGoalSlot} 项是同一道具、同数量`
          : undefined,
    });
  }
  return rows.length ? { key: "consumption", title: "提交消耗", rows } : null;
}

/* ---------------- 相关副本 ---------------- */

const BASIS_TEXT = {
  targetMonsterConfigured: "目标怪物在该副本刷怪里",
  requiredItemKnownDrop: "所需道具是该副本怪物的任务掉落",
} as const;

export function dungeonsSection(quest: QuestsRow): Section | null {
  // An empty list only means no evidence path: it is not "unrelated to dungeons".
  const rows: Row[] = quest.dungeons.map((dungeon) => ({
    label: "副本",
    pieces: [plain(dungeon.name)],
    note: dungeon.basis.map((basis) => BASIS_TEXT[basis]).join("；"),
  }));
  return rows.length ? { key: "dungeons", title: "相关副本", rows } : null;
}

/* ---------------- 提交方式 ---------------- */

export function submissionSection(quest: QuestsRow): Section | null {
  const { submission } = quest;
  const rows: Row[] = [];
  const text = present(submission.text);
  if (text) rows.push({ label: "提交", pieces: [plain(text)] });
  const place = present(submission.place);
  if (place) rows.push({ label: "提交地点", pieces: [plain(place)] });
  if (submission.npc.state === "resolved")
    rows.push({
      label: "提交 NPC",
      pieces: [
        plain(
          submission.npc.name
            ? `${submission.npc.name}（NPC #${submission.npc.id}）`
            : `NPC #${submission.npc.id}`,
        ),
      ],
    });
  else if (submission.npc.state === "missing")
    rows.push({
      label: "提交 NPC",
      pieces: [plain(`NPC #${submission.npc.id}`)],
      note: "资料里没有该 NPC 的定义",
    });
  // `_Complete_Remote` only proves a configuration flag, not how the game executes it.
  if (submission.remoteFlag === 1)
    rows.push({
      label: "远程提交标记",
      pieces: [plain("1")],
      note: "资料中的配置原值，不代表游戏端的执行方式",
    });
  return rows.length ? { key: "submission", title: "提交方式", rows } : null;
}

/* ---------------- 分档奖励 ---------------- */

export type TierView = {
  rank: number;
  rewardId: number;
  /** "missing": the reward row does not exist; nothing is invented for it. */
  state: "resolved" | "missing";
  rows: Row[];
};

/** Each tier stays on its own; nothing here adds tiers, experience, ely or counts together. */
export function rewardTiers(quest: QuestsRow, lookup: Lookup): TierView[] {
  if (quest.rewards.state !== "configured") return [];
  return quest.rewards.tiers.map((tier) => {
    if (tier.state === "missing")
      return { rank: tier.rank, rewardId: tier.rewardId, state: "missing", rows: [] };
    const rows: Row[] = [];
    if (tier.experience !== null)
      rows.push({ label: "经验", pieces: [plain(tier.experience)] });
    if (tier.ely !== null)
      rows.push({ label: "Ely", pieces: [plain(tier.ely.toLocaleString("zh-CN"))] });
    const items = tier.items.flatMap((entry) => itemPiece(entry.item, entry.count, lookup) ?? []);
    if (items.length) rows.push({ label: "道具", pieces: items });
    if (tier.probability !== null)
      rows.push({
        label: "机率原值",
        pieces: [plain(String(tier.probability))],
        note: "单位未证，不换算成百分比",
      });
    return { rank: tier.rank, rewardId: tier.rewardId, state: "resolved", rows };
  });
}

/* ---------------- 直接后续 ---------------- */

export type SuccessorView = {
  questId: number;
  name: string | null;
  linkable: boolean;
  sources: string[];
};

const SOURCE_TEXT = { prerequisite: "前置关系", explicitNext: "显式后续" } as const;

export function successorViews(quest: QuestsRow, lookup: Lookup): SuccessorView[] {
  return quest.successors.map((next) => ({
    questId: next.questId,
    name: next.state === "resolved" ? (lookup.questName(next.questId) ?? null) : null,
    linkable: next.state === "resolved" && lookup.questName(next.questId) !== undefined,
    sources: next.sources.map((source) => SOURCE_TEXT[source]),
  }));
}

/* ---------------- 任务链 ---------------- */

export type ChainNode = {
  id: number;
  name: string | null;
  /** Longest distance from a start of the chain: nodes of one layer can be done side by side. */
  layer: number;
  from: number[];
  to: number[];
  current: boolean;
};
export type ChainLayer = { layer: number; nodes: ChainNode[] };

/**
 * Lays the chain out by layers. Forks (several `to`) and merges (several `from`) are kept as
 * edges, never flattened: a node with two predecessors appears once and names both.
 */
export function chainLayers(chain: ChainsRow, currentId: number, lookup: Lookup): ChainLayer[] {
  const from = new Map<number, number[]>();
  const to = new Map<number, number[]>();
  for (const edge of chain.edges) {
    (to.get(edge.from) ?? to.set(edge.from, []).get(edge.from)!).push(edge.to);
    (from.get(edge.to) ?? from.set(edge.to, []).get(edge.to)!).push(edge.from);
  }
  // Longest-path layering over a DAG (the contract forbids cycles); a visiting guard keeps a
  // broken edge from looping forever.
  const layerOf = new Map<number, number>();
  const visiting = new Set<number>();
  const layer = (id: number): number => {
    const known = layerOf.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const value = Math.max(-1, ...(from.get(id) ?? []).map(layer)) + 1;
    visiting.delete(id);
    layerOf.set(id, value);
    return value;
  };
  const layers = new Map<number, ChainNode[]>();
  for (const id of chain.nodes) {
    const at = layer(id);
    const node: ChainNode = {
      id,
      name: lookup.questName(id) ?? null,
      layer: at,
      from: from.get(id) ?? [],
      to: to.get(id) ?? [],
      current: id === currentId,
    };
    (layers.get(at) ?? layers.set(at, []).get(at)!).push(node);
  }
  return [...layers.entries()]
    .sort(([a], [b]) => a - b)
    .map(([at, nodes]) => ({ layer: at, nodes }));
}

/* ---------------- 目录里的上一项／下一项 ---------------- */

/** One stop of a category's reading order, with the directory path it sits under. */
export type ReadingStop = { questId: number; path: string[] };

const labelText = (label: Group["label"] | Leaf["label"]) =>
  label.state === "text" ? label.value : label.state === "chapter_row_missing" ? "章缺失" : "未命名";

/**
 * The reading order of a directory category: its groups in table order, each leaf group's members
 * in order. A quest shared by several groups (传奇 across classes) appears once per group, so a
 * position — not the quest id alone — identifies where the reader is.
 *
 * #4 (directory browsing) owns the directory UI. This is the whole interface the detail page
 * needs from it: a flat ordered list. Align the URL position key with #4's when they merge.
 */
export function readingOrder(catalog: CatalogsRow | undefined): ReadingStop[] {
  if (!catalog) return [];
  const stops: ReadingStop[] = [];
  for (const group of catalog.groups) {
    const parts = group.children.length ? group.children : [group];
    for (const part of parts) {
      const path =
        part === group ? [labelText(group.label)] : [labelText(group.label), labelText(part.label)];
      for (const member of part.members) stops.push({ questId: member.questId, path });
    }
  }
  return stops;
}

export type Neighbors = {
  position: number;
  previous: (ReadingStop & { position: number }) | null;
  next: (ReadingStop & { position: number }) | null;
};

/**
 * Previous/next in reading order (not the same as prerequisites). `position` from the URL is used
 * when it really points at this quest; otherwise the first occurrence. No occurrence → null.
 */
export function neighbors(
  stops: ReadingStop[],
  questId: number,
  position: number | null,
): Neighbors | null {
  const at =
    position !== null && stops[position]?.questId === questId
      ? position
      : stops.findIndex((stop) => stop.questId === questId);
  if (at < 0) return null;
  return {
    position: at,
    previous: at > 0 ? { ...stops[at - 1], position: at - 1 } : null,
    next: at + 1 < stops.length ? { ...stops[at + 1], position: at + 1 } : null,
  };
}

/* ---------------- 活跃任务 ---------------- */

export type ActivityPlacement = {
  kind: string;
  levelBand: LevelBand | null;
  title: string;
  activityValueRaw: number;
  randomWeightRaw: number;
};

/** Where an 活跃 quest sits in the catalog: kind → level band, with its raw value and weight. */
export function activityPlacements(
  catalog: CatalogsRow | undefined,
  questId: number,
): ActivityPlacement[] {
  const found: ActivityPlacement[] = [];
  for (const kind of catalog?.groups ?? [])
    for (const band of kind.children)
      for (const member of band.members)
        if (member.questId === questId && member.activity)
          found.push({
            kind: labelText(kind.label),
            levelBand: band.levelBand,
            title: member.activity.title,
            activityValueRaw: member.activity.activityValueRaw,
            randomWeightRaw: member.activity.randomWeightRaw,
          });
  return found;
}

export const levelBandText = (band: LevelBand | null) =>
  band ? `Lv${band.minLv}–${band.maxLv}` : "等级段未标注";

/* ---------------- 所属大类 ---------------- */

/**
 * The category the page shows the quest under: the one in the URL when the quest really belongs
 * to it, else the first one in table order (an item link lands there).
 */
export function detailCategory(
  quest: Pick<QuestsRow, "categories">,
  categories: CategoriesRow[],
  requestedKey: string | null,
): CategoriesRow | undefined {
  const own = categories.filter((row) => quest.categories.includes(row.id));
  return own.find((row) => row.key === requestedKey) ?? own[0];
}

/* ---------------- 点数任务 ---------------- */

export type PointView = {
  name: string;
  description: string | null;
  goals: Row[];
  rewardPoints: number;
};

export function pointView(mission: PointMissionsRow, lookup: Lookup): PointView {
  const goals: Row[] = mission.goals.map((goal) =>
    goal.kind === "kill"
      ? { label: "击败", pieces: [plain(`${goal.mobName} ×${goal.count}`)] }
      : {
          label: "所需道具",
          pieces: [
            {
              kind: "item" as const,
              id: goal.item.id,
              name: lookup.itemName(goal.item.id) ?? null,
              count: goal.count,
            },
          ],
        },
  );
  return {
    name: mission.name,
    description: prose(mission.description),
    goals,
    rewardPoints: mission.rewardPoints,
  };
}
