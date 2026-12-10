// Fixed program that produced rows.json: copies real rows out of a producer-made quests-v1
// version directory and closes them under every reference the contract checks. No game field
// is written by hand; the only rewrites are mechanical (chain numbers 1..n, counts, links).
//   node tests/fixtures/quests-v1/slice.mjs --version-dir <versions/dataVersion> [--out rows.json]
// J#49 transition: the rows now in rows.json predate the producer's NPC `positions` export (wiki-data#60), so
// every candidate and resolved submission NPC carries `positions: []` as a mechanical placeholder, NOT a real
// "no placement" fact; source.contractSha256/contractCommit were moved to the J#49 lock by hand for the same reason.
// J#73 transition: every levelBand in rows.json gained `scale`, derived mechanically from its own `isUlvRaw`
// (0 → inferred/level, 1 → inferred/transcend) per the contract rule; no new game fact was added.
// Re-run this program on a package exported after wiki-data#60 to replace them.
// The subset is NOT a producer package: package.ts repackages it with scope producer-test-subset.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertChunk,
  assertManifest,
  assertPackage,
  collectionNames,
  questItemFacts,
} from "../../../contracts/quests-v1/validate.mjs";

const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args[at + 1];
};
const versionArg = option("--version-dir");
assert(
  versionArg,
  "usage: node tests/fixtures/quests-v1/slice.mjs --version-dir <versions/dataVersion> [--out <file>]",
);
const dir = path.resolve(versionArg);
const out = path.resolve(
  option("--out") ?? fileURLToPath(new URL("rows.json", import.meta.url)),
);

const manifest = assertManifest(
  JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8")),
);
const full = {};
for (const { name, parts } of manifest.collections) {
  full[name] = parts.flatMap(
    (part) =>
      assertChunk(
        name,
        JSON.parse(readFileSync(path.join(dir, part.path), "utf8")),
        part,
      ).rows,
  );
}
const byId = (rows) => new Map(rows.map((row) => [row.id, row]));
const quests = byId(full.quests);
const chains = byId(full.chains);

// ---- seeds ------------------------------------------------------------------------------------
const seeds = new Set();
const members = (leaf) => leaf.members.map((member) => member.questId);
const leavesOf = (group) => [group, ...group.children];
const catalogOf = (id) => full.catalogs.find((row) => row.id === id);
// Ordered categories: the first group of each catalog (several for the shorter ones).
for (const [category, take] of [
  [1, 1], [2, 1], [5, 1], [6, 1], [7, 1], [8, 1], [9, 1], [12, 1], [15, 1],
]) {
  for (const group of catalogOf(category).groups.slice(0, take))
    for (const leaf of leavesOf(group)) members(leaf).forEach((id) => seeds.add(id));
}
// The side line's chapter whose chapter row is missing in the game tables (天衍来客).
const missing = catalogOf(2).groups.filter(
  (group) => group.label.state === "chapter_row_missing",
);
assert(missing.length > 0, "side catalog lost its chapter_row_missing group");
for (const group of missing)
  for (const leaf of leavesOf(group)) members(leaf).forEach((id) => seeds.add(id));
// Class changes are whole chains.
for (const id of [3, 4])
  for (const group of catalogOf(id).groups)
    for (const leaf of leavesOf(group)) members(leaf).forEach((seed) => seeds.add(seed));
// Paged categories: the first rows plus every quest sharing a name with one of them.
const PAGED = [[14, 70], [16, 60], [17, 50], [18, 130]];
const nameCount = new Map();
for (const quest of full.quests)
  nameCount.set(quest.name, (nameCount.get(quest.name) ?? 0) + 1);
for (const [category, take] of PAGED) {
  const rows = full.quests.filter((quest) => quest.categories.includes(category));
  for (const row of rows.slice(0, take)) seeds.add(row.id);
  // Same name, different id: take up to six such names so the list must show both.
  const twins = [...new Set(rows.filter((row) => nameCount.get(row.name) > 1).map((row) => row.name))];
  for (const name of twins.slice(0, 6))
    for (const row of full.quests) if (row.name === name) seeds.add(row.id);
}

// ---- close under every reference assertPackage checks -------------------------------------------
const keep = new Set();
const queue = [...seeds];
const add = (id) => {
  if (quests.has(id) && !keep.has(id)) {
    keep.add(id);
    queue.push(id);
  }
};
while (queue.length) {
  const id = queue.pop();
  keep.add(id);
  const quest = quests.get(id);
  if (quest.chainId !== null) chains.get(quest.chainId).nodes.forEach(add);
  quest.conditions.prerequisites.forEach((p) => add(p.questId));
  quest.conditions.completionLimits.forEach((l) => add(l.questId));
  quest.successors.forEach((s) => add(s.questId));
  for (const goal of quest.goals.items)
    if (goal.kind === "completeQuest") add(goal.questId);
}
assert(keep.size <= 2200, `subset too large: ${keep.size}`);

// ---- repackage -----------------------------------------------------------------------------------
const kept = (rows) => rows.filter((row) => keep.has(row.id));
const subsetQuests = kept(full.quests);
const subsetIndex = kept(full.questIndex);

// Chains stay whole (closure above); only their numbers are renumbered 1..n, as assertPackage requires.
const chainNumber = new Map();
const subsetChains = full.chains
  .filter((chain) => chain.nodes.every((node) => keep.has(node)))
  .map((chain, index) => {
    chainNumber.set(chain.id, index + 1);
    return { ...chain, id: index + 1 };
  });
const renumber = (row) =>
  row.chainId === null ? row : { ...row, chainId: chainNumber.get(row.chainId) };
const questRows = subsetQuests.map(renumber);
const indexRows = subsetIndex.map(renumber);

// Catalogs keep their shape; groups lose members outside the subset, empty groups disappear.
const trimLeaf = (leaf) => ({
  ...leaf,
  members: leaf.members.filter((member) => keep.has(member.questId)),
});
const hasContent = (leaf) => leaf.members.length > 0 || leaf.unresolvedQuestIds.length > 0;
const subsetCatalogs = full.catalogs
  .map((catalog) => ({
    ...catalog,
    groups: catalog.groups
      .map((group) => {
        const children = group.children.map(trimLeaf).filter(hasContent);
        const leaf = trimLeaf(group);
        return hasContent(leaf) || children.length ? { ...leaf, children } : null;
      })
      .filter(Boolean),
  }))
  .filter((catalog) => catalog.groups.length > 0);
const catalogIds = new Set(subsetCatalogs.map((catalog) => catalog.id));
const unresolvedIn = (catalog) =>
  catalog.groups.reduce(
    (sum, group) =>
      sum + [group, ...group.children].reduce((n, leaf) => n + leaf.unresolvedQuestIds.length, 0),
    0,
  );
const categories = full.categories.map((category) => {
  const memberCount =
    category.memberKind === "quest"
      ? questRows.filter((quest) => quest.categories.includes(category.id)).length
      : full.pointMissions.filter((point) => point.category === category.id).length;
  const catalog = subsetCatalogs.find((row) => row.id === category.id);
  return {
    ...category,
    memberCount,
    unresolvedReferenceCount: catalog ? unresolvedIn(catalog) : category.unresolvedReferenceCount,
  };
});
for (const category of categories) {
  const needs = category.browse === "catalog" || category.browse === "chainOrder";
  // A catalog category with no member and no unresolved id would have no catalog row.
  assert(
    !needs || catalogIds.has(category.id) === (category.memberCount > 0 || category.unresolvedReferenceCount > 0),
    `category ${category.id} catalog presence`,
  );
}

// Items: only the public names the subset points at; links derived the way the contract derives them.
const used = new Set();
const visit = (value) => {
  if (Array.isArray(value)) value.forEach(visit);
  else if (value && typeof value === "object") {
    if (value.state === "resolved" && Object.keys(value).length === 2 && Number.isSafeInteger(value.id))
      used.add(value.id);
    Object.values(value).forEach(visit);
  }
};
visit([
  questRows.map((q) => [q.goals, q.acquisition, q.consumption, q.rewards]),
  full.pointMissions.map((p) => p.goals),
  full.activeChests,
]);
const items = full.items.filter((item) => used.has(item.id));
const ROLE = ["acquireOnAccept", "goal", "consume", "reward"];
const facts = questRows
  .flatMap(questItemFacts)
  .sort(
    (a, b) =>
      a.itemId - b.itemId ||
      a.questId - b.questId ||
      ROLE.indexOf(a.role) - ROLE.indexOf(b.role) ||
      (a.rank ?? 0) - (b.rank ?? 0) ||
      a.slot - b.slot,
  );
const itemLinks = [];
for (const fact of facts) {
  const link = { questId: fact.questId, role: fact.role, slot: fact.slot, count: fact.count, rank: fact.rank };
  const last = itemLinks.at(-1);
  if (last?.id === fact.itemId) last.links.push(link);
  else itemLinks.push({ id: fact.itemId, links: [link] });
}

const rows = {
  activeChests: full.activeChests,
  catalogs: subsetCatalogs,
  categories,
  chains: subsetChains,
  itemLinks,
  items,
  pointMissions: full.pointMissions,
  questIndex: indexRows,
  quests: questRows,
};
assertPackage(rows);
assert.deepEqual(Object.keys(rows).sort(), [...collectionNames].sort());

const { collections: _collections, dataVersion: _dataVersion, scope: _scope, ...source } = manifest;
writeFileSync(
  out,
  JSON.stringify({
    source,
    scope: "producer-test-subset",
    collections: rows,
  }) + "\n",
);
console.log(
  JSON.stringify(
    Object.fromEntries(Object.entries(rows).map(([name, list]) => [name, list.length])),
  ),
);
