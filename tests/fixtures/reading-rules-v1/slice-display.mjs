// Fixed program that produced display-rows.json: runs the producer's own projectors
// (latale-wiki-data src/reading-export: display-panels, economy, growth) against the read-only
// game snapshot and copies the rows the 「展示」 panel reads for the chosen items. No game
// field is written by hand. The subset is NOT a producer package: wiki-data's epic exporter does
// not emit every contract collection yet, so no complete package exists to slice.
//   node tests/fixtures/reading-rules-v1/slice-display.mjs --wiki-data <repo root> --database <sqlite> [--out display-rows.json]
// Items: the 16 items of the items-v1 fixture plus 51000644 (PANELS acceptance item).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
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
  option("--out") ?? fileURLToPath(new URL("display-rows.json", import.meta.url)),
);
// Acceptance items that are not in the items-v1 fixture: 51000644 (set), 22224061 (限制级别
// 40～60), 180190104 (无要求行，品质 1). Only their rule rows are copied; tests key them to
// fixture items where the page needs an item record.
const PANEL_ITEMS = [51000644, 22224061, 180190104];
const fixtureDocument = new URL("../items-v1/", import.meta.url);
const current = JSON.parse(readFileSync(new URL("current.json", fixtureDocument), "utf8"));
const manifestUrl = new URL(current.manifest.path, fixtureDocument);
const manifest = JSON.parse(readFileSync(manifestUrl, "utf8"));
const itemsDocument = JSON.parse(
  readFileSync(new URL(manifest.items.path, manifestUrl), "utf8"),
);
const ids = [...new Set([...itemsDocument.items.map((item) => Number(item.id)), ...PANEL_ITEMS])];

const projector = (name) =>
  import(pathToFileURL(path.join(root, "src", "reading-export", name)).href);
const { readContext } = await projector("package.mjs");
const db = new DatabaseSync(path.resolve(database), { readOnly: true });
db.exec("PRAGMA query_only=ON; PRAGMA temp_store=MEMORY; BEGIN");
const { context } = readContext(db);
const all = {};
for (const domain of ["display-panels", "economy", "growth"])
  Object.assign(all, await (await projector(`${domain}.mjs`)).default(context));

const find = (name, id) => all[name].find((row) => row.id === id);
const collections = {
  itemDisplayPanels: [],
  itemEconomyDetails: [],
  equipmentSetRules: [],
  equipmentStatFormats: [],
  growthEffects: [],
  classes: [],
  // Global rows (id is always 1): fixed panel colours and client strings (J#53).
  panelColors: [],
  panelStrings: [],
};
const taken = Object.fromEntries(Object.keys(collections).map((name) => [name, new Set()]));
const take = (name, id) => {
  if (taken[name].has(id)) return;
  const row = find(name, id);
  if (!row) return; // a missing target stays missing; the page must say so
  taken[name].add(id);
  collections[name].push(row);
};
take("panelColors", 1);
take("panelStrings", 1);
for (const id of ids) {
  const panel = find("itemDisplayPanels", id);
  assert(panel, `item ${id} has no display panel`);
  take("itemDisplayPanels", id);
  for (const effect of panel.equipmentEffects) take("growthEffects", effect.effectId);
  const classes = panel.requirements.classes;
  if (classes.state === "required") for (const cls of classes.value) take("classes", cls);
  const economy = find("itemEconomyDetails", id);
  if (!economy) continue;
  take("itemEconomyDetails", id);
  for (const attribute of economy.attributes) take("equipmentStatFormats", attribute.type);
  if (economy.setId === null) continue;
  take("equipmentSetRules", economy.setId);
  const set = find("equipmentSetRules", economy.setId);
  for (const entry of [...set.partial, ...set.full]) {
    if (entry.type === 1) take("equipmentStatFormats", entry.code);
    if (entry.type === 2) take("growthEffects", entry.code);
  }
}
// R2 (journal#31): growthEffects.buffName / buffDescription are EFFECT._Buff_Name / _Buff_Description.
// The wiki-data projector does not emit them yet, so they are read from the same read-only snapshot
// with the producer's own text rule (public-name filter, backslash-n → newline, empty → null).
const buffText = (value) =>
  typeof value === "string" && value.trim() && context.allowName(value)
    ? value.replaceAll(String.raw`\n`, "\n")
    : null;
const buffRow = db.prepare("SELECT _Buff_Name, _Buff_Description FROM raw_EFFECT WHERE _RowId = ?");
collections.growthEffects = collections.growthEffects.map((row) => {
  const raw = buffRow.get(row.id);
  assert(raw, `EFFECT ${row.id} is not in the snapshot`);
  const { id, name, description, ...rest } = row;
  return { id, name, description, buffName: buffText(raw._Buff_Name), buffDescription: buffText(raw._Buff_Description), ...rest };
});
db.close();
for (const rows of Object.values(collections)) rows.sort((a, b) => a.id - b.id);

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
      producer: "latale-wiki-data epic/static-items src/reading-export display-panels, economy, growth projectors, run directly",
    },
    scope: `subset: rows for ${ids.length} items (the items-v1 fixture items and ${PANEL_ITEMS.join("、")}), the global panelColors／panelStrings rows, and the effect, stat-format, class and set rows they reference`,
    items: ids,
    collections,
  }) + "\n",
);
console.log(
  JSON.stringify({ out, rows: Object.fromEntries(Object.entries(collections).map(([k, v]) => [k, v.length])) }),
);
