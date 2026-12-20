// Fixed program that produced beauty-rows.json: copies real rows out of a producer package
// (latale-wiki-data `npm run export:rules -- --database <sqlite> --out <dir>`, a reading-rules-v1 versioned export).
// It copies the WHOLE beautyStyles collection (11.2.1.1: 1,631 public styles, hair 1,211 with the 20 普通 styles
// 11101～11110, 12101～12110 of journal#173 / wiki-data#89) plus the publicItems rows those styles resolve.
// No game field is written by hand; rows are copied unchanged, only selected. Tests repackage them with package.ts.
//
// J#173: until wiki-data#89 the producer dropped the 20 hair 普通 styles, so this program used to run the producer's
// projector with a widened inclusion pass. wiki-data#89 includes them itself (wiki-data 8a79f06); the override is gone
// and the rows now come from the producer's own package. The program still checks that all 20 are there.
//
// wiki-data#90: the producer fills `listOrder` from `BEAUTY_SHOP._PositionIndex`, the order of one beauty-shop page
// (same `_Gender`, part, `_CategoryDetail`): the rank of each public style in its page by `_PositionIndex`, so every
// page is 1..n. It equals `_PositionIndex` where the whole page is public; the two 特殊 hair pages drop the unlisted
// 11202/11201, 12202/12201 (positions 2, 3) and the 29 styles after them move up by 2, order unchanged.
// Current input: the wiki-data#90 versioned export (producer 1440493, dataVersion 077cc144…4045,
// artifacts/order-1221/rules). The program checks that every page (gender, part, quality) is exactly 1..n.
//   node tests/fixtures/reading-rules-v1/slice-beauty.mjs --package <package>/versions/<dataVersion> [--out beauty-rows.json]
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
  option("--out") ?? fileURLToPath(new URL("beauty-rows.json", import.meta.url)),
);
const manifest = JSON.parse(readFileSync(path.join(base, "manifest.json"), "utf8"));
assert.equal(manifest.formatVersion, "reading-rules-v1", "not a reading-rules-v1 package");
const rowsOf = (name) => {
  const collection = manifest.collections.find((entry) => entry.name === name);
  assert(collection?.parts.length, `package has no rows for ${name}`);
  const rows = collection.parts.flatMap(
    (part) => JSON.parse(readFileSync(path.join(base, part.path), "utf8")).rows,
  );
  assert.equal(rows.length, collection.count, `${name}: row count differs from the manifest`);
  return rows;
};

const rows = rowsOf("beautyStyles").sort((a, b) => a.id - b.id);
const NORMAL_HAIR = [
  ...Array.from({ length: 10 }, (_, i) => 11101 + i),
  ...Array.from({ length: 10 }, (_, i) => 12101 + i),
];
const normal = rows.filter((row) => NORMAL_HAIR.includes(row.id));
assert.deepEqual(normal.map((row) => row.id), NORMAL_HAIR, "a hair 普通 style is missing (wiki-data#89)");
assert(normal.every((row) => row.position === 3 && row.category === 0), "a hair 普通 row is not hair 普通");
const pages = new Map();
for (const row of rows) {
  assert(Number.isInteger(row.listOrder) && row.listOrder > 0, `${row.id}: no listOrder (wiki-data#90)`);
  const page = `${row.gender}/${row.position}/${row.category}`;
  const seen = pages.get(page) ?? new Set();
  assert(!seen.has(row.listOrder), `${row.id}: listOrder ${row.listOrder} repeats in page ${page}`);
  pages.set(page, seen.add(row.listOrder));
}
for (const [page, seen] of pages)
  assert(Math.max(...seen) === seen.size, `page ${page}: listOrder is not 1..${seen.size} (wiki-data#90)`);

const wanted = new Set();
const note = (ref) => {
  if (ref?.state === "resolved") wanted.add(ref.id);
};
for (const row of rows) {
  note(row.mainItem);
  note(row.randomColorItem);
  for (const color of row.colors) note(color.item);
  for (const entry of [...row.dItems, ...row.pItems]) note(entry.item);
}
const dictionary = new Map(rowsOf("publicItems").map((row) => [row.id, row]));
for (const id of wanted)
  assert(dictionary.has(id), `resolved reference ${id} is not in the public dictionary`);
const publicItems = [...wanted].sort((a, b) => a - b).map((id) => dictionary.get(id));

writeFileSync(
  out,
  JSON.stringify({
    source: {
      gameVersion: manifest.gameVersion,
      databaseSha256: manifest.databaseSha256,
      producer: `latale-wiki-data (producer ${manifest.producerCommit ?? "?"}) reading-rules-v1 ${manifest.kind}, dataVersion ${manifest.dataVersion}`,
    },
    scope: `full collection: all ${rows.length} public beautyStyles rows (with the 20 hair 普通 styles) plus the ${publicItems.length} publicItems rows they resolve`,
    collections: { beautyStyles: rows, publicItems },
  }) + "\n",
);
console.log(JSON.stringify({ out, beautyStyles: rows.length, publicItems: publicItems.length }));
