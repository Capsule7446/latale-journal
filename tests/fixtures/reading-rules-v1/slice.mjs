// Fixed program that produced rows.json: copies a few real rows out of a producer-made
// reading-rules-v1 version directory. No game field is written by hand.
//   node tests/fixtures/reading-rules-v1/slice.mjs --version-dir <versions/dataVersion> [--out rows.json]
// The subset is NOT a producer package: tests repackage it with package.ts.
import assert from "node:assert/strict";
import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { openRules } from "../../../contracts/reading-rules-v1/read.mjs";
import { visitItemRefs } from "../../../contracts/reading-rules-v1/validate.mjs";

const ROWS_PER_COLLECTION = 3;
const PICKED = ["consumableBuffSlots", "forgeRecipes"];
const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args[at + 1];
};
const versionArg = option("--version-dir");
assert(
  versionArg,
  "usage: node tests/fixtures/reading-rules-v1/slice.mjs --version-dir <versions/dataVersion> [--out <file>]",
);
const dir = path.resolve(versionArg);
const out = path.resolve(
  option("--out") ?? fileURLToPath(new URL("rows.json", import.meta.url)),
);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const contractFiles = [
  "README.md", "build.mjs", "economy.mjs", "enchant.mjs", "growth.mjs", "read.mjs",
  "read.d.mts", "schema.json", "shape.mjs", "systems.mjs", "types.d.ts", "validate.mjs", "world.mjs",
].sort();
const contractDir = new URL("../../../contracts/reading-rules-v1/", import.meta.url);
const contractSha256 = hash(
  contractFiles
    .map((file) => `${hash(readFileSync(new URL(file, contractDir)))}  ${file}\n`)
    .join(""),
);
const reader = await openRules(
  (file) => {
    const target = path.join(dir, file);
    assert(lstatSync(target).isFile());
    return readFileSync(target);
  },
  path.basename(dir),
  contractSha256,
);

const collections = {};
const wanted = new Set();
for (const name of PICKED) {
  const rows = (await reader.page(name, 0)).slice(0, ROWS_PER_COLLECTION);
  assert.equal(rows.length, ROWS_PER_COLLECTION, `${name} has too few rows`);
  collections[name] = rows;
  for (const row of rows)
    visitItemRefs(name, row, (ref) => {
      if (ref.state === "resolved") wanted.add(ref.id);
    });
}
const dictionary = [];
const publicItems = reader.manifest.collections.find((c) => c.name === "publicItems");
for (let ordinal = 0; ordinal < publicItems.parts.length; ordinal++)
  for (const row of await reader.page("publicItems", ordinal))
    if (wanted.has(row.id)) dictionary.push(row);
assert.equal(dictionary.length, wanted.size, "a resolved reference is not in publicItems");
collections.publicItems = dictionary;

const m = reader.manifest;
writeFileSync(
  out,
  JSON.stringify({
    source: {
      dataVersion: m.dataVersion, gameVersion: m.gameVersion, kind: m.kind,
      databaseSha256: m.databaseSha256, archiveSha256: m.archiveSha256,
      contractSha256: m.contractSha256, contractCommit: m.contractCommit,
      producerSha256: m.producerSha256, producerCommit: m.producerCommit,
    },
    scope: `subset: first ${ROWS_PER_COLLECTION} rows of page 0 of ${PICKED.join(", ")} plus the publicItems rows they resolve`,
    collections,
  }) + "\n",
);
console.log(JSON.stringify({ out, rows: Object.fromEntries(Object.entries(collections).map(([k, v]) => [k, v.length])) }));
