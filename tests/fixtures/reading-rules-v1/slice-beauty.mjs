// Fixed program that produced beauty-rows.json: runs the producer's own beautyStyles projector
// (latale-wiki-data src/reading-export/world.mjs, wiki-data#25) against the read-only game snapshot
// and copies the WHOLE collection (all 1,611 public styles of 11.2.1.1) plus the publicItems rows
// those styles resolve. No game field is written by hand. The rows are NOT a producer package:
// wiki-data's epic exporter does not emit every contract collection yet, so no complete package
// exists to slice; tests repackage them with package.ts.
//   node tests/fixtures/reading-rules-v1/slice-beauty.mjs --wiki-data <repo root> --database <sqlite> [--out beauty-rows.json]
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
  option("--out") ?? fileURLToPath(new URL("beauty-rows.json", import.meta.url)),
);
const projector = (name) =>
  import(pathToFileURL(path.join(root, "src", "reading-export", name)).href);
const { readContext } = await projector("package.mjs");
const { beautyStyles } = await projector("world.mjs");
const db = new DatabaseSync(path.resolve(database), { readOnly: true });
db.exec("PRAGMA query_only=ON; PRAGMA temp_store=MEMORY; BEGIN");
const { context, dictionary } = readContext(db);
const rows = beautyStyles(context).sort((a, b) => a.id - b.id);
db.close();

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
const publicItems = dictionary.filter((entry) => wanted.has(entry.id)).sort((a, b) => a.id - b.id);
assert.equal(publicItems.length, wanted.size, "a resolved reference is not in the public dictionary");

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
      producer: "latale-wiki-data epic/static-items src/reading-export world.mjs beautyStyles projector, run directly",
    },
    scope: `full collection: all ${rows.length} public beautyStyles rows plus the ${publicItems.length} publicItems rows they resolve`,
    collections: { beautyStyles: rows, publicItems },
  }) + "\n",
);
console.log(JSON.stringify({ out, beautyStyles: rows.length, publicItems: publicItems.length }));
