// Fixed program that produced bond-rows.json: runs the producer's own systems projector
// (latale-wiki-data src/reading-export systems.mjs, the `guild` group) against the read-only game
// snapshot and copies the WHOLE five diplomacy collections the bond page reads (diplomacyAreas,
// diplomacySupports, diplomacyRewards, diplomacyRewardGroups, diplomacyGifts) plus the publicItems
// rows they resolve. No game field is written by hand. The rows are NOT a producer package:
// tests repackage them with package.ts.
//   node tests/fixtures/reading-rules-v1/slice-bond.mjs --wiki-data <repo root> --database <sqlite> [--out bond-rows.json]
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args[at + 1];
};
const root = option("--wiki-data");
const database = option("--database");
assert(root && database, "usage: --wiki-data <repo root> --database <sqlite> [--out <file>]");
const out = path.resolve(
  option("--out") ?? fileURLToPath(new URL("bond-rows.json", import.meta.url)),
);
const projector = (name) =>
  import(pathToFileURL(path.join(root, "src", "reading-export", name)).href);
const { readContext } = await projector("package.mjs");
const { default: exportSystems } = await projector("systems.mjs");
const db = new DatabaseSync(path.resolve(database), { readOnly: true });
db.exec("PRAGMA query_only=ON; PRAGMA temp_store=MEMORY; BEGIN");
const { context, dictionary } = readContext(db);
const all = exportSystems(context);
db.close();

const NAMES = [
  "diplomacyAreas",
  "diplomacySupports",
  "diplomacyRewards",
  "diplomacyRewardGroups",
  "diplomacyGifts",
];
const collections = {};
for (const name of NAMES) collections[name] = all[name].sort((a, b) => a.id - b.id);

const wanted = new Set();
const note = (ref) => {
  if (ref?.state === "resolved") wanted.add(ref.id);
};
for (const group of collections.diplomacyRewardGroups) {
  for (const entry of group.entries) note(entry.item);
  for (const share of group.itemShares) note(share.item);
}
for (const gift of collections.diplomacyGifts) wanted.add(gift.id);
const publicItems = dictionary.filter((entry) => wanted.has(entry.id)).sort((a, b) => a.id - b.id);
// A gift row exists only for visible items, so every gift id must be in the public dictionary.
for (const gift of collections.diplomacyGifts)
  assert(publicItems.some((entry) => entry.id === gift.id), `gift ${gift.id} not public`);
const publicIds = new Set(dictionary.map((entry) => entry.id));
for (const id of wanted) assert(publicIds.has(id), `resolved reference ${id} is not in the public dictionary`);
collections.publicItems = publicItems;

const hash = await new Promise((resolve, reject) => {
  const sha = createHash("sha256");
  createReadStream(path.resolve(database))
    .on("data", (chunk) => sha.update(chunk))
    .on("end", () => resolve(sha.digest("hex")))
    .on("error", reject);
});
writeFileSync(
  out,
  JSON.stringify({
    source: {
      gameVersion: "11.2.1.1",
      databaseSha256: hash,
      producer: "latale-wiki-data epic/static-items src/reading-export systems.mjs (guild group), run directly",
    },
    scope: `full collections: ${NAMES.map((name) => `${collections[name].length} ${name}`).join(", ")}, plus the ${publicItems.length} publicItems rows they resolve`,
    collections,
  }) + "\n",
);
console.log(JSON.stringify({ out, ...Object.fromEntries(Object.entries(collections).map(([k, v]) => [k, v.length])) }));
