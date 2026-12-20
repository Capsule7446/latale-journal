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
  | { kind: "text"; text: string; /** NPC 行：名称段和各处摆放分开，窄屏换行只在两处之间。`text` 是它们拼出的整行。 */ npc?: { head: string; places: string[] } }
  | { kind: "quest"; id: number; name: string | null; /** Write the number after the name (前置任务). */ showId?: boolean }
  | { kind: "item"; id: number; name: string | null; count?: number };

export type Row = {
  /** Fixed interface wording for the row. */
  label: string;
  pieces: Piece[];
};

export type Section = { key: string; title: string; rows: Row[] };

/** Missing value in the template (epic #68 ruling 2): the dash, never prose. */
export const DASH = "—";

/** Whole numbers with thousands separators (经验、Ely); anything else stays as written. */
export const thousands = (value: number | string) => {
  const number = typeof value === "number" ? value : /^\d+$/.test(value.trim()) ? Number(value) : NaN;
  return Number.isSafeInteger(number) ? number.toLocaleString("en-US") : String(value);
};

/**
 * 领取／提交 NPC 的一行（用户裁决 C19）：「NPC名(#编号) 地图(x,y)」。
 * 多处摆放逐处列出、用「、」分隔；地图名查不到（契约里为 null）写「—(x,y)」；没有摆放只写「NPC名(#编号)」，
 * 不写坐标；NPC 没有名称时名称位写「—」。不推断、不合并同名。
 */
export const npcLine = (
  name: string | null,
  id: number,
  positions: ReadonlyArray<{ mapName: string | null; x: number; y: number }>,
) => {
  const { head, places } = npcParts(name, id, positions);
  return places.length ? `${head} ${places.join("、")}` : head;
};

function npcParts(
  name: string | null,
  id: number,
  positions: ReadonlyArray<{ mapName: string | null; x: number; y: number }>,
) {
  // 同一 NPC 同场景同坐标的重复摆放只写一次（C-R4-4）；不同坐标仍逐处列出。
  return {
    head: `${name ?? DASH}(#${id})`,
    places: [...new Set(positions.map((at) => `${at.mapName ?? DASH}(${at.x},${at.y})`))],
  };
}

/** 同 npcLine 的文字，但每处摆放是独立一段，窄屏换行只在两处之间，不从场景名中间断开。 */
export const npcPiece = (
  name: string | null,
  id: number,
  positions: ReadonlyArray<{ mapName: string | null; x: number; y: number }>,
): Piece => ({ kind: "text", text: npcLine(name, id, positions), npc: npcParts(name, id, positions) });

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
export function itemPiece(ref: ItemRef, count: number, lookup: Lookup): Piece | null {
  if (ref.state === "resolved")
    return { kind: "item", id: ref.id, name: lookup.itemName(ref.id) ?? null, count };
  if (ref.state === "missing") return { kind: "item", id: ref.id, name: null, count };
  return null;
}

/* ---------------- 基础说明 ---------------- */

/** Original purpose and note; an 活跃 quest adds the level band it was entered from and its 活跃值. */
export function basicSection(
  quest: Pick<QuestsRow, "name" | "purpose" | "note">,
  placement: ActivityPlacement | null = null,
): Section | null {
  const rows: Row[] = [];
  const purpose = prose(quest.purpose);
  if (purpose) rows.push({ label: "说明", pieces: [plain(purpose)] });
  const note = prose(quest.note);
  if (note) rows.push({ label: "补充说明", pieces: [plain(note)] });
  if (placement) {
    // 「活跃：<种类> · Lv60–80 · 活跃值 200 · 随机权重 20」plus the short title (C28).
    rows.push({
      label: "活跃",
      pieces: [
        plain(
          [
            placement.kind ?? DASH,
            levelBandText(placement.levelBand),
            `活跃值 ${placement.activityValueRaw}`,
            `随机权重 ${placement.randomWeightRaw}`,
          ].join(" · "),
        ),
      ],
    });
    rows.push({ label: "活跃短标题", pieces: [plain(placement.title?.trim() ? placement.title : DASH)] });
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
    const text = range(conditions.level.min, conditions.level.max, "");
    if (text) rows.push({ label: "等级", pieces: [plain(text)] });
  }
  if (conditions.rank.state === "range") {
    const text = range(conditions.rank.min, conditions.rank.max, "");
    if (text)
      rows.push({ label: "级别", pieces: [plain(text)] });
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
    if (groups.length) rows.push({ label: "职业", pieces: groups.map(plain) });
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
        showId: true,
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
  if (giver.candidates.length) {
    rows.push({
      label: "领取 NPC",
      pieces: giver.candidates.map((npc) => npcPiece(npc.name, npc.npcId, npc.positions)),
    });
  }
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
      return plain(`${goal.mobName} ×${goal.count}`);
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
  }));
  return { key: "goals", title: "完成目标", rows };
}

/* ---------------- 提交消耗 ---------------- */

export function consumptionSection(quest: QuestsRow, lookup: Lookup): Section | null {
  const rows: Row[] = [];
  for (const entry of quest.consumption) {
    const piece = itemPiece(entry.item, entry.count, lookup);
    if (!piece) continue;
    rows.push({ label: "提交", pieces: [piece] });
  }
  return rows.length ? { key: "consumption", title: "提交消耗", rows } : null;
}

/* ---------------- 相关副本 ---------------- */

export function dungeonsSection(quest: QuestsRow): Section | null {
  // An empty list only means no evidence path: it is not "unrelated to dungeons".
  const rows: Row[] = quest.dungeons.map((dungeon) => ({
    label: "副本",
    pieces: [plain(dungeon.name)],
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
  if (submission.npc.state === "resolved") {
    rows.push({
      label: "提交 NPC",
      pieces: [
        npcPiece(submission.npc.name, submission.npc.id, submission.npc.positions),
      ],
    });
  } else if (submission.npc.state === "missing")
    // The NPC is named by number only; there is no definition, hence no placements to show.
    rows.push({
      label: "提交 NPC",
      pieces: [npcPiece(null, submission.npc.id, [])],
    });
  // `_Complete_Remote` only proves a configuration flag: shown as the raw value.
  if (submission.remoteFlag === 1)
    rows.push({ label: "远程提交标记", pieces: [plain("1")] });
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
      rows.push({ label: "经验", pieces: [plain(thousands(tier.experience))] });
    if (tier.ely !== null) rows.push({ label: "Ely", pieces: [plain(thousands(tier.ely))] });
    const items = tier.items.flatMap((entry) => itemPiece(entry.item, entry.count, lookup) ?? []);
    if (items.length) rows.push({ label: "道具", pieces: items });
    if (tier.probability !== null)
      rows.push({ label: "机率原值", pieces: [plain(String(tier.probability))] });
    return { rank: tier.rank, rewardId: tier.rewardId, state: "resolved", rows };
  });
}

/* ---------------- 直接后续 ---------------- */

/** 直接后续只写名称和编号，不写来源（来源属于证据说明）。 */
export type SuccessorView = {
  questId: number;
  name: string | null;
  linkable: boolean;
};

export function successorViews(quest: QuestsRow, lookup: Lookup): SuccessorView[] {
  return quest.successors.map((next) => ({
    questId: next.questId,
    name: next.state === "resolved" ? (lookup.questName(next.questId) ?? null) : null,
    linkable: next.state === "resolved" && lookup.questName(next.questId) !== undefined,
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

/* 上一项／下一项使用 #4 的目录模型（directory-model.ts），这里不另建阅读顺序。 */

/* ---------------- 活跃任务 ---------------- */

/** The level band an 活跃 quest was entered from and its activity value there (one per band). */
export type ActivityPlacement = {
  levelBand: LevelBand | null;
  activityValueRaw: number;
  randomWeightRaw: number;
  /** The 种类 the quest was entered from (the chip's own label); null when it cannot be told. */
  kind: string | null;
  /** The 活跃 short title; null when the row has none. */
  title: string | null;
};

/**
 * 「Lv60–80」; a band whose scale is `transcend` reads 「超越 Lv0–500」. The scale is the
 * producer's verified reading of `_IsULV` (wiki-data#66): `level` and `unknown` both stay plain
 * Lv, only `transcend` adds the word. No band → the dash.
 */
export const levelBandText = (
  band: { minLv: number; maxLv: number; scale?: LevelBand["scale"] } | null,
) =>
  band
    ? `${band.scale?.status === "inferred" && band.scale.value === "transcend" ? "超越 " : ""}Lv${band.minLv}–${band.maxLv}`
    : DASH;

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
