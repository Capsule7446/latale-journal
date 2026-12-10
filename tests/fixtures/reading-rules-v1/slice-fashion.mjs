// Fixed program that produced fashion-rows.json: copies real rows out of a producer package
// (latale-wiki-data epic/static-items, `npm run export:rules -- --candidate --database <sqlite> --out <dir>`,
// J#50 装扮七类 export, wiki-data#61) for the six fashion pages J#65 builds. No game field is written by
// hand; rows are copied unchanged, only selected.
//
// Whole collections (so counts and filters are real): decorations, nameCardAppearances, mountAppearances,
// motionDecorations, weaponAppearances, weaponSkinGroups, fashionRenewalItems.
// Reachable rows only: for every activation item of those six collections, its itemSources row, its
// dungeonPassRewards row (+ the dungeons it names) and the exchange chain (npcExchangeGoods →
// npcExchangeGroups → npcExchangeLists → npcs) down to the NPC placements; plus the publicItems rows
// every resolved reference above points at.
//   node tests/fixtures/reading-rules-v1/slice-fashion.mjs --package <package>/versions/<dataVersion> [--out fashion-rows.json]
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args[at + 1];
};
const base = option("--package");
assert(base, "usage: --package <package>/versions/<dataVersion> [--out <file>]");
const out = path.resolve(
  option("--out") ?? fileURLToPath(new URL("fashion-rows.json", import.meta.url)),
);
const manifest = JSON.parse(readFileSync(path.join(base, "manifest.json"), "utf8"));
const rowsOf = (name) => {
  const collection = manifest.collections.find((entry) => entry.name === name);
  assert(collection?.parts.length, `package has no rows for ${name}`);
  return collection.parts.flatMap(
    (part) => JSON.parse(readFileSync(path.join(base, part.path), "utf8")).rows,
  );
};
const byId = (rows) => new Map(rows.map((row) => [row.id, row]));

const WHOLE = [
  "decorations",
  "nameCardAppearances",
  "mountAppearances",
  "motionDecorations",
  "weaponAppearances",
  "weaponSkinGroups",
  "fashionRenewalItems",
];
const collections = Object.fromEntries(WHOLE.map((name) => [name, rowsOf(name)]));

const resolved = (ref) => (ref?.state === "resolved" ? ref.id : null);
const wanted = new Set();
const note = (ref) => {
  const id = resolved(ref);
  if (id !== null) wanted.add(id);
};

// Activation items of the five categories that show 兑换 / 副本 sources.
const activation = new Set();
for (const row of [
  ...collections.decorations,
  ...collections.mountAppearances,
  ...collections.motionDecorations,
  ...collections.weaponAppearances,
]) {
  for (const key of ["activationItem", "eventItem", "extraItem"]) {
    const id = resolved(row[key]);
    if (id !== null) activation.add(id);
  }
}
for (const id of activation) wanted.add(id);
for (const row of collections.nameCardAppearances)
  for (const entry of [...row.dItems, ...row.pItems]) note(entry.item);
for (const row of collections.fashionRenewalItems) note(row.item);

const sourceRows = byId(rowsOf("itemSources"));
const itemSources = [...activation]
  .sort((a, b) => a - b)
  .flatMap((id) => (sourceRows.has(id) ? [sourceRows.get(id)] : []));

const goodsIds = new Set();
for (const row of itemSources)
  for (const entry of row.entries)
    if (entry.source === "npcExchangeGoods") goodsIds.add(entry.sourceId);
const goods = rowsOf("npcExchangeGoods").filter((row) => goodsIds.has(row.id));
for (const row of goods) {
  note(row.item);
  for (const material of row.materials) note(material.item);
}

// Goods → group (reward type 1 lists goods in `entries`) → list → NPC exchange menu.
const groups = rowsOf("npcExchangeGroups").filter((row) =>
  row.entries?.some((entry) => goodsIds.has(entry.targetId)),
);
const groupIds = new Set(groups.map((row) => row.id));
const lists = rowsOf("npcExchangeLists").filter((row) =>
  row.groups.some((entry) => groupIds.has(entry.targetId)),
);
const listIds = new Set(lists.map((row) => row.id));
const npcs = rowsOf("npcs").filter((row) =>
  row.menus.some((menu) => menu.kind === "exchange" && listIds.has(menu.targetId)),
);
for (const row of groups) for (const material of row.materials) note(material.item);

const passRows = byId(rowsOf("dungeonPassRewards"));
const dungeonPassRewards = [...activation]
  .sort((a, b) => a - b)
  .flatMap((id) => (passRows.has(id) ? [passRows.get(id)] : []));
const dungeonIds = new Set(
  dungeonPassRewards.flatMap((row) => row.sources.map((source) => source.dungeonId)),
);
const dungeons = rowsOf("dungeons").filter((row) => dungeonIds.has(row.id));

Object.assign(collections, {
  itemSources,
  npcExchangeGoods: goods,
  npcExchangeGroups: groups,
  npcExchangeLists: lists,
  npcs,
  dungeonPassRewards,
  dungeons,
});

const dictionary = new Map(rowsOf("publicItems").map((row) => [row.id, row]));
collections.publicItems = [...wanted]
  .sort((a, b) => a - b)
  .flatMap((id) => (dictionary.has(id) ? [dictionary.get(id)] : []));
for (const id of wanted)
  assert(dictionary.has(id), `resolved reference ${id} is not in the public dictionary`);

writeFileSync(
  out,
  JSON.stringify({
    source: {
      gameVersion: manifest.gameVersion,
      databaseSha256: manifest.databaseSha256,
      producer: `latale-wiki-data epic/static-items (producer ${manifest.producerCommit ?? "?"}) reading-rules-v1 candidate export, dataVersion ${manifest.dataVersion}`,
    },
    scope:
      "whole collections: decorations, nameCardAppearances, mountAppearances, motionDecorations, weaponAppearances, weaponSkinGroups, fashionRenewalItems; " +
      "reachable rows only: itemSources, dungeonPassRewards, dungeons, npcExchangeGoods/Groups/Lists, npcs and the publicItems they resolve",
    collections,
  }) + "\n",
);
console.log(
  JSON.stringify({
    out,
    ...Object.fromEntries(Object.entries(collections).map(([name, rows]) => [name, rows.length])),
  }),
);
