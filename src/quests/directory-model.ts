import type {
  ActiveChestsRow,
  CatalogsRow,
  Group,
  ItemRef,
  Leaf,
  Member,
  PointMissionsRow,
} from "../../contracts/quests-v1/types.d.ts";
import { normalize } from "../catalog.ts";
import { DASH, levelBandText, thousands } from "./quest-display-model.ts";

/**
 * Pure model of the directory-type categories (主线、支线、一转／二转、觉醒、召唤兽激活、传奇、
 * 圣石、超能、活跃). It only reads the `catalogs` rows of the quests-v1 package: the order of
 * groups and members there IS the reading order. Nothing here is guessed from names or numbers.
 */

/** A group node: a top-level group, or one of its sub-groups. */
export type GroupNode = Group | Leaf;

/**
 * A place that directly holds members. A group without sub-groups is its own leaf (path "2");
 * otherwise each sub-group is a leaf (path "2.5"). A path is made of positions in the package,
 * not of game numbers, so it stays unique even when two groups carry the same label.
 */
export type LeafRef = {
  path: string;
  groupIndex: number;
  childIndex: number | null;
  group: Group;
  node: GroupNode;
  members: Member[];
};

/** One reading-order position: a member inside a leaf. The same quest may occupy several. */
export type Stop = {
  key: string;
  path: string;
  questId: number;
  groupIndex: number;
  childIndex: number | null;
  member: Member;
};

export const stopKey = (path: string, questId: number) => `${path}:${questId}`;

export function parseStopKey(key: string | null): { path: string; questId: number } | null {
  const match = /^(\d+(?:\.\d+)?):(\d+)$/.exec(key ?? "");
  return match ? { path: match[1], questId: Number(match[2]) } : null;
}

export function leavesOf(catalog: CatalogsRow): LeafRef[] {
  return catalog.groups.flatMap((group, groupIndex): LeafRef[] =>
    group.children.length
      ? group.children.map((child, childIndex) => ({
          path: `${groupIndex}.${childIndex}`,
          groupIndex,
          childIndex,
          group,
          node: child,
          members: child.members,
        }))
      : [
          {
            path: String(groupIndex),
            groupIndex,
            childIndex: null,
            group,
            node: group,
            members: group.members,
          },
        ],
  );
}

/** Every position in reading order: group by group, sub-group by sub-group, member by member. */
export function stopsOf(catalog: CatalogsRow): Stop[] {
  return leavesOf(catalog).flatMap((leaf) =>
    leaf.members.map((member) => ({
      key: stopKey(leaf.path, member.questId),
      path: leaf.path,
      questId: member.questId,
      groupIndex: leaf.groupIndex,
      childIndex: leaf.childIndex,
      member,
    })),
  );
}

/**
 * 上一项／下一项: the neighbours in reading order. This is NOT a prerequisite relation: it is
 * the order the directory lists things in, and it says nothing about what must be done first.
 * With `within` the walk stays inside the leaf (小节／等级段) the position sits in: the first
 * quest of a level band has no previous even when another band precedes it.
 */
export function neighbours(stops: Stop[], key: string, within = false) {
  const at = stops.findIndex((stop) => stop.key === key);
  if (at < 0) return undefined;
  const stop = stops[at];
  const scope = within ? stops.filter((other) => other.path === stop.path) : stops;
  const index = scope.indexOf(stop);
  return { stop, previous: scope[index - 1], next: scope[index + 1] };
}

export const membersTotal = (node: Group | Leaf) =>
  node.members.length +
  ("children" in node ? node.children.reduce((sum, child) => sum + child.members.length, 0) : 0);

/** A leaf with its (possibly filtered) members, as the page lists it. */
export type Section = { leaf: LeafRef; members: Member[] };
/** A top-level group with the sections it lists and the number of rows in them. */
export type DirectoryGroup = {
  groupIndex: number;
  group: Group;
  count: number;
  sections: Section[];
};

/**
 * Search result inside one directory: every hit, grouped by the directory, not paged. A group's
 * count is exactly the number of rows listed under it (a quest that sits in two groups is a row
 * in each), so a count and the rows under it can never disagree. Empty groups are dropped.
 */
export function searchDirectory(catalog: CatalogsRow, hits: ReadonlySet<number>) {
  const groups: DirectoryGroup[] = [];
  for (const leaf of leavesOf(catalog)) {
    const members = leaf.members.filter((member) => hits.has(member.questId));
    if (!members.length) continue;
    let group = groups.at(-1);
    if (group?.groupIndex !== leaf.groupIndex)
      groups.push((group = { groupIndex: leaf.groupIndex, group: leaf.group, count: 0, sections: [] }));
    group.count += members.length;
    group.sections.push({ leaf, members });
  }
  return { groups, rows: groups.reduce((sum, group) => sum + group.count, 0) };
}

/**
 * The folded cards of one top-level group: its leaves that hold members, in package order. A
 * leaf without members is not drawn (no data → the block is left out, never an empty card).
 */
export const cardsOf = (catalog: CatalogsRow, groupIndex: number): LeafRef[] =>
  leavesOf(catalog).filter((leaf) => leaf.groupIndex === groupIndex && leaf.members.length > 0);

/** How many cards are open when the URL says nothing (`qopen` absent). */
export const DEFAULT_OPEN_CARDS = 2;
/** 活跃（含活跃度宝箱）的卡片多、每张都长，原型只展开第一张（C33）。 */
export const ACTIVITY_OPEN_CARDS = 1;
/** `qopen` value that means "every card folded" (an empty value would drop the key). */
export const NONE_OPEN = "-";

/**
 * Which cards are open: `qopen` (comma separated leaf paths, `-` for none) or, without it, the
 * first `defaultOpen` (two unless the category says otherwise). The card that holds the selected
 * position (`qsel`) is always open so Back and the detail's 返回 land on a row that is on screen.
 */
export function openCards(
  qopen: string | null,
  cards: readonly { path: string }[],
  selectedPath: string | null,
  defaultOpen: number = DEFAULT_OPEN_CARDS,
): Set<string> {
  const valid = new Set(cards.map((card) => card.path));
  const open = new Set(
    qopen === null
      ? cards.slice(0, defaultOpen).map((card) => card.path)
      : qopen.split(",").filter((path) => valid.has(path)),
  );
  if (selectedPath !== null && valid.has(selectedPath)) open.add(selectedPath);
  return open;
}

/** The `qopen` value after one card is opened or folded, in card order. */
export function toggleCard(
  open: ReadonlySet<string>,
  cards: readonly { path: string }[],
  path: string,
  expanded: boolean,
): string {
  const next = new Set(open);
  if (expanded) next.add(path);
  else next.delete(path);
  const list = cards.filter((card) => next.has(card.path)).map((card) => card.path);
  return list.length ? list.join(",") : NONE_OPEN;
}

/** The group and leaf a browse position (`qg`, `qs`) names; anything out of range opens the first. */
export function browsePosition(
  catalog: CatalogsRow,
  qg: string | null,
  qs: string | null,
): { groupIndex: number; childIndex: number | null } {
  const index = (value: string | null, size: number) => {
    const number = Number(value);
    return value !== null && /^\d+$/.test(value) && number < size ? number : 0;
  };
  const groupIndex = index(qg, catalog.groups.length);
  const group = catalog.groups[groupIndex];
  return {
    groupIndex,
    childIndex: group?.children.length ? index(qs, group.children.length) : null,
  };
}

export type NodeName = {
  text: string;
  /** The text is a Wiki name, not game text: the page marks it. */
  wikiNamed: boolean;
  /** Extra identity the label cannot carry: applicable classes, the raw IsULV flag. */
  detail: string | null;
};

const ids = (list: number[]) => list.join("、");

/**
 * The label of a directory group as the page words it.
 * - game text stays as written; a Wiki-named label (活跃 kinds) is flagged;
 * - `chapter_row_missing` is the game tables' own gap: 章缺失, never a neighbour's name;
 * - an unnamed group is described by what the package does carry (class ids, level band),
 *   never by an invented name. Class names live in another package, so ids are shown.
 */
export function nodeName(node: GroupNode, position: number): NodeName {
  const { label } = node;
  const classes = node.classIds.length ? `适用职业编号（${node.classIds.length}）：${ids(node.classIds)}` : null;
  if (label.state === "text")
    return {
      text: label.value,
      wikiNamed: label.source === "wiki-named",
      detail: node.kind === "class" && node.classIds.length ? `职业编号：${ids(node.classIds)}` : classes,
    };
  if (label.state === "chapter_row_missing")
    return {
      text: node.number === null ? "章缺失" : `第 ${node.number} 章 · 章缺失`,
      wikiNamed: false,
      detail: null,
    };
  switch (node.kind) {
    case "levelBand":
      return node.levelBand
        ? { text: levelBandText(node.levelBand), wikiNamed: false, detail: null }
        : { text: "未命名", wikiNamed: false, detail: null };
    case "class":
      return {
        text: node.classIds.length ? `职业 #${ids(node.classIds)}` : "未命名",
        wikiNamed: false,
        detail: null,
      };
    case "route":
      return { text: `开启路线 ${position}`, wikiNamed: false, detail: classes };
    case "chain":
      return { text: "任务链顺序", wikiNamed: false, detail: null };
    default:
      return { text: "未命名", wikiNamed: false, detail: classes };
  }
}

/** The word a group kind goes by in a picker's accessible name. */
export const kindWord: Record<Group["kind"], string> = {
  chapter: "章",
  section: "小节",
  chain: "任务链",
  route: "开启路线",
  partner: "召唤兽",
  class: "职业",
  legendChapter: "章节",
  relic: "圣物",
  seal: "印章",
  activityKind: "活跃种类",
  levelBand: "等级段",
};

/** What a member row says about 活跃: the short title and the two raw values, as stored. */
export function activityLine(member: Member) {
  return member.activity
    ? {
        title: member.activity.title,
        value: member.activity.activityValueRaw,
        weight: member.activity.randomWeightRaw,
      }
    : null;
}

/** An item reference as the page words it: a name, the bare number when the dictionary lacks it, else the dash. */
export function itemRefName(ref: ItemRef, names: ReadonlyMap<number, string>) {
  switch (ref.state) {
    case "resolved":
      return names.get(ref.id) ?? `#${ref.id}`;
    case "missing":
      return `#${ref.id}`;
    default:
      return DASH;
  }
}

/** The virtual 「活跃度宝箱」 chip of 活跃 (`qg=chests`): it is not a catalog group. */
export const CHESTS_GROUP = "chests";

/** One value row of a chest box: a label and one or more values (the dash when nothing is configured). */
export type ChestRow = { label: string; values: string[] };

/**
 * One chest box as four rows: 经验、Ely、G 点、道具. A `null` field is a configured-empty value:
 * it reads 「—」, never 0. Numbers carry thousands separators; the 家族点数 field is the game's
 * 「G 点」 (用户 12-10 沿用资料清单的叫法).
 */
export function chestRows(
  box: ActiveChestsRow["boxes"][number],
  names: ReadonlyMap<number, string>,
): ChestRow[] {
  const number = (value: number | string | null) => [value === null ? DASH : thousands(value)];
  return [
    { label: "经验", values: number(box.experience) },
    { label: "Ely", values: number(box.ely) },
    { label: "G 点", values: number(box.familyPoints) },
    {
      label: "道具",
      values: box.items.length
        ? box.items.map((entry) => `${itemRefName(entry.item, names)} ×${thousands(entry.count)}`)
        : [DASH],
    },
  ];
}

/** Point missions of one category (觉醒1／觉醒2／超能点数), searched by name only. */
export function searchPointMissions(
  rows: PointMissionsRow[],
  categoryId: number,
  query: string,
) {
  const text = normalize(query);
  return rows.filter(
    (row) => row.category === categoryId && (!text || normalize(row.name).includes(text)),
  );
}

/** A point-mission goal as the page words it; only the two proven kinds exist. */
export function pointGoalText(
  goal: PointMissionsRow["goals"][number],
  names: ReadonlyMap<number, string>,
) {
  return goal.kind === "kill"
    ? `击败 ${goal.mobName} ×${goal.count}`
    : `所需道具 ${names.get(goal.item.id) ?? `#${goal.item.id}`} ×${goal.count}`;
}
