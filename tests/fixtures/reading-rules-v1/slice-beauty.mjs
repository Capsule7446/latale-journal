// Fixed program that produced beauty-rows.json: runs the producer's own beautyStyles projector
// (latale-wiki-data src/reading-export/world.mjs, wiki-data#25) against the read-only game snapshot
// and copies the WHOLE collection (11.2.1.1: the producer's 1,611 public styles plus the 20 hair 普通
// styles below, 1,631) plus the publicItems rows those styles resolve. No game field is written by
// hand. The rows are NOT a producer package: wiki-data's epic exporter does not emit every contract collection yet, so no complete package
// exists to slice; tests repackage them with package.ts.
//
// J#173 / wiki-data#89: the producer at epic/static-items still drops the 20 hair styles of grade 普通
// (`_PartsIndex=1`, `_CategoryDetail=0`: 11101～11110, 12101～12110) because every item they reference is
// the non-public placeholder 「头发测试」; the game's 美容店 does list them (journal#173). Until wiki-data#89
// widens that inclusion rule, this program widens it for exactly those 20 rows and nothing else: only the
// producer's inclusion pass (the un-ordered `SELECT * FROM raw_BEAUTY_SHOP WHERE _CategoryView=1`) sees their
// main item as their public 普通发型券; every field of every row is still the projector's own output. The
// override touches nothing else, so once the producer includes them itself it changes nothing: remove it then
// and re-slice from the producer's own package.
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
const NORMAL_HAIR = [
  ...Array.from({ length: 10 }, (_, i) => 11101 + i),
  ...Array.from({ length: 10 }, (_, i) => 12101 + i),
];
const INCLUSION = "SELECT * FROM raw_BEAUTY_SHOP WHERE _CategoryView=1";
let inclusionPasses = 0;
const widened = {
  prepare(sql) {
    const statement = db.prepare(sql);
    if (sql !== INCLUSION) return statement;
    inclusionPasses++;
    return {
      *iterate(...params) {
        for (const row of statement.iterate(...params)) {
          if (!NORMAL_HAIR.includes(row._RowId)) yield row;
          else {
            assert(row._PartsIndex === 1 && row._CategoryDetail === 0, `style ${row._RowId} is not hair 普通`);
            const ticket = row._D_RequireItem1;
            assert.equal(context.itemRef(ticket)?.state, "resolved", `style ${row._RowId}: ticket ${ticket} is not public`);
            yield { ...row, _ItemID: ticket };
          }
        }
      },
    };
  },
};
const rows = beautyStyles({ ...context, db: widened }).sort((a, b) => a.id - b.id);
assert.equal(inclusionPasses, 1, "the producer's beauty inclusion query changed: review the J#173 override");
db.close();
const normal = rows.filter((row) => NORMAL_HAIR.includes(row.id));
assert.deepEqual(normal.map((row) => row.id), NORMAL_HAIR, "a hair 普通 style is missing");
assert(normal.every((row) => row.position === 3 && row.category === 0), "a widened row is not hair 普通");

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
      producer:
        "latale-wiki-data epic/static-items src/reading-export world.mjs beautyStyles projector, run directly; " +
        "inclusion widened for the 20 hair 普通 styles 11101～11110, 12101～12110 (journal#173, wiki-data#89)",
    },
    scope: `full collection: all ${rows.length} public beautyStyles rows (with the 20 hair 普通 styles) plus the ${publicItems.length} publicItems rows they resolve`,
    collections: { beautyStyles: rows, publicItems },
  }) + "\n",
);
console.log(JSON.stringify({ out, beautyStyles: rows.length, publicItems: publicItems.length }));
