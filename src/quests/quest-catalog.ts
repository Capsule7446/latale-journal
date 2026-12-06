import type {
  CategoriesRow,
  ChainsRow,
  ItemsRow,
  QuestIndexRow,
} from "../../contracts/quests-v1/types.d.ts";
import { normalize } from "../catalog.ts";

export type Category = CategoriesRow;

/** The category the 任务 entry opens: the first one in table order (主线). */
export const DEFAULT_CATEGORY_KEY: Category["key"] = "main";

export function currentCategory(
  categories: Category[],
  key: string | null,
): Category | undefined {
  return categories.find((row) => row.key === key) ?? categories[0];
}

/**
 * The category a quest opens in when it is reached from outside the quests area (an item's
 * 关联任务): the first one in table order among those it belongs to. `categories` is in table order.
 */
export const openingCategory = (categories: Category[], quest: { categories: number[] }) =>
  categories.find((row) => quest.categories.includes(row.id));

export const isWikiNamed =(category: Category) =>
  category.labelSource.state === "wiki-named";

/** Where the tab text comes from, said in the page's own words. */
export const labelSourceText = (category: Category) =>
  category.labelSource.state === "game-text"
    ? `游戏原文（字符串 ${category.labelSource.stringId}）`
    : "Wiki 定名";

/** Flat lists of quests, sorted and paged like the item list. */
export const isPagedList = (category: Category) => category.browse === "pagedList";
/** Directory-type categories: browse by the package's `catalogs` order; a search is not paged. */
export const isDirectory = (category: Category) =>
  category.browse === "catalog" || category.browse === "chainOrder";
/** 觉醒1／觉醒2／超能点数: point missions, not QUEST entities. */
export const isPointList = (category: Category) => category.browse === "pointList";

/** Quest members of one category, in id order (the package is id-ordered). */
export const questsOf = (index: QuestIndexRow[], category: Category) =>
  category.memberKind === "quest"
    ? index.filter((row) => row.categories.includes(category.id))
    : [];

/**
 * Directory group label as the page words it. `chapter_row_missing` is the game tables'
 * own gap (the chapter row does not exist): shown as 章缺失, never attached to a
 * neighbouring chapter and never given an invented name.
 */
export function groupLabelText(label: {
  state: "text" | "chapter_row_missing" | "unnamed";
  value: string | null;
}) {
  if (label.state === "text") return label.value ?? "";
  return label.state === "chapter_row_missing" ? "章缺失" : "未命名";
}

/** Search needs more than the index only for a text query; digits are an exact id. */
export const isNumericQuery = (query: string) => /^\d+$/.test(normalize(query));
export const needsSearchAux = (query: string) =>
  normalize(query) !== "" && !isNumericQuery(query);

export type SearchAux = { chains: ChainsRow[]; items: ItemsRow[] };

const normalizedNames = new WeakMap<QuestIndexRow[], string[]>();
const namesOf = (index: QuestIndexRow[]) => {
  let names = normalizedNames.get(index);
  if (!names) {
    names = index.map((row) => normalize(row.name));
    normalizedNames.set(index, names);
  }
  return names;
};

type Prepared = {
  chainNames: Map<number, string[]>;
  itemNames: Map<number, string>;
};
const preparedAux = new WeakMap<QuestIndexRow[], WeakMap<SearchAux, Prepared>>();
function prepare(index: QuestIndexRow[], aux: SearchAux): Prepared {
  let byAux = preparedAux.get(index);
  if (!byAux) preparedAux.set(index, (byAux = new WeakMap()));
  let prepared = byAux.get(aux);
  if (!prepared) {
    const names = namesOf(index);
    const byId = new Map(index.map((row, at) => [row.id, names[at]]));
    prepared = {
      chainNames: new Map(
        aux.chains.map((chain) => [
          chain.id,
          chain.nodes.flatMap((id) => byId.get(id) ?? []),
        ]),
      ),
      itemNames: new Map(aux.items.map((item) => [item.id, normalize(item.name)])),
    };
    byAux.set(aux, prepared);
  }
  return prepared;
}

/**
 * Search inside one category only (there is no cross-category search): name contains, an
 * all-digit query is an exact quest number, a name in the same quest chain, or the name of an
 * item the quest actually rewards. Submission materials, goals and NPC names never take part.
 * Same-name quests with different numbers stay separate rows. A whole-name match comes first,
 * then ascending number, like the item list.
 */
export function searchCategory(
  index: QuestIndexRow[],
  category: Category,
  query: string,
  aux?: SearchAux,
): QuestIndexRow[] {
  const members = questsOf(index, category);
  const text = normalize(query);
  if (!text) return members;
  if (isNumericQuery(query)) return members.filter((row) => String(row.id) === text);
  if (!aux) throw new RangeError("text search needs the chain and item dictionaries");
  const names = namesOf(index);
  const position = new Map(index.map((row, at) => [row.id, at]));
  const { chainNames, itemNames } = prepare(index, aux);
  const exact: QuestIndexRow[] = [];
  const rest: QuestIndexRow[] = [];
  for (const row of members) {
    const name = names[position.get(row.id)!];
    const hit =
      name.includes(text) ||
      (row.chainId !== null &&
        (chainNames.get(row.chainId) ?? []).some((member) => member.includes(text))) ||
      row.rewardItemIds.some((id) => itemNames.get(id)?.includes(text));
    if (hit) (name === text ? exact : rest).push(row);
  }
  return exact.concat(rest);
}
