import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { versionInput } from "../../../contracts/reading-rules-v1/read.mjs";
// validate.mjs ships no declaration file (adding one would change the contract identity).
import {
  byteBoundedCollections,
  pageByteLimit,
  // @ts-expect-error TS7016
} from "../../../contracts/reading-rules-v1/validate.mjs";
import type {
  RuleManifest,
  RuleRows,
} from "../../../contracts/reading-rules-v1/types.d.ts";

export const RULES_PREFIX = "/data/reading-rules-v1/";
export const RULES_ROOT = `http://localhost${RULES_PREFIX}`;
export const sha256 = (bytes: string | Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

const contractDirectory = new URL(
  "../../../contracts/reading-rules-v1/",
  import.meta.url,
);
// Same identity algorithm as scripts/verify-reading-version.mjs and scripts/check-reading-contract.mjs.
export const contractSha256 = sha256(
  [
    "README.md", "build.mjs", "economy.mjs", "enchant.mjs", "growth.mjs",
    "read.mjs", "read.d.mts", "schema.json", "shape.mjs", "systems.mjs",
    "types.d.ts", "validate.mjs", "world.mjs",
  ]
    .sort()
    .map(
      (file) =>
        `${sha256(readFileSync(new URL(file, contractDirectory)))}  ${file}\n`,
    )
    .join(""),
);

type Rows = { [K in keyof RuleRows]?: RuleRows[K][] };
type Slice = {
  source: Omit<RuleManifest, "dataVersion" | "collections" | "listedCounts">;
  scope: string;
  collections: Rows;
};
// Real rows copied from a producer package by slice.mjs; never edited by hand.
export const slice: Slice = JSON.parse(
  readFileSync(new URL("rows.json", import.meta.url), "utf8"),
);
const collectionNames: string[] = (
  JSON.parse(readFileSync(new URL("schema.json", contractDirectory), "utf8"))
    .$defs.manifest.properties.collections.items.properties.name
    .enum as string[]
)
  .slice()
  .sort();

const PAGE_SIZE = 1024;

/**
 * Repackages the real subset as an immutable reading-rules-v1 version under the contract
 * this build ships: pages of at most 1024 rows per non-empty collection, every other collection
 * declared empty.
 * Only identity fields may be overridden, to build same-database and other-database pairs
 * (and packages on another game version: the contract fixes only its four-part format).
 */
export function buildRulesPackage(
  override: Partial<Pick<RuleManifest, "databaseSha256" | "contractSha256" | "gameVersion">> = {},
) {
  const files = new Map<string, Buffer>();
  const collections = collectionNames.map((name) => {
    const rows = (slice.collections as Record<string, unknown[]>)[name] ?? [];
    if (!rows.length) return { name, count: 0, parts: [] };
    // Same paging as the producer: at most PAGE_SIZE rows per shard, ids ascending.
    const parts: Array<{
      path: string;
      bytes: number;
      sha256: string;
      count: number;
      first: number;
      last: number;
    }> = [];
    // Byte-bounded collections (R2/R3): as many consecutive rows as fit in 1 MiB, at most
    // PAGE_SIZE and at least one; everything else keeps full PAGE_SIZE pages.
    const byteBounded = (byteBoundedCollections as readonly string[]).includes(name);
    const envelope = Buffer.byteLength(
      JSON.stringify({ formatVersion: "reading-rules-v1", collection: name, rows: [] }) + "\n",
    );
    for (let offset = 0; offset < rows.length; ) {
      let end = Math.min(offset + PAGE_SIZE, rows.length);
      if (byteBounded) {
        let bytes = envelope, n = 0;
        end = offset;
        while (end < rows.length && n < PAGE_SIZE) {
          const next = bytes + Buffer.byteLength(JSON.stringify(rows[end])) + (n > 0 ? 1 : 0);
          if (n > 0 && next > pageByteLimit) break;
          bytes = next; end++; n++;
        }
      }
      const block = rows.slice(offset, end);
      offset = end;
      const bytes = Buffer.from(
        JSON.stringify({
          formatVersion: "reading-rules-v1",
          collection: name,
          rows: block,
        }) + "\n",
      );
      const path = `${name}/${parts.length}.json`;
      files.set(path, bytes);
      parts.push({
        path,
        bytes: bytes.byteLength,
        sha256: sha256(bytes),
        count: block.length,
        first: (block[0] as { id: number }).id,
        last: (block.at(-1) as { id: number }).id,
      });
    }
    return { name, count: rows.length, parts };
  });
  // J#95: 列出款数 by the contract rule (README「J#95 修订」), counted over the fixture's own rows.
  const decorations = (slice.collections.decorations ?? []).filter((r) => !r.isDefault);
  const listedCounts = {
    damage: decorations.filter((r) => r.type === 1).length,
    footEffect: decorations.filter((r) => r.type === 2).length,
    card: (slice.collections.nameCardAppearances ?? []).filter((r) => !r.isDefault && r.view === 1).length,
    mount: (slice.collections.mountAppearances ?? []).filter((r) => !r.isDefault).length,
    motion: (slice.collections.motionDecorations ?? []).filter((r) => !r.isDefault).length,
    weaponSkin: (slice.collections.weaponAppearances ?? []).filter((r) => !r.isDefault).length,
  };
  const manifest = {
    ...slice.source,
    ...override,
    formatVersion: "reading-rules-v1",
    dataVersion: "",
    listedCounts,
    collections,
  } as RuleManifest;
  if (!override.contractSha256) manifest.contractSha256 = contractSha256;
  manifest.dataVersion = sha256(versionInput(manifest));
  const manifestBytes = Buffer.from(JSON.stringify(manifest) + "\n");
  const base = `${RULES_PREFIX}versions/${manifest.dataVersion}/`;
  const served = new Map<string, Buffer>([
    [`${base}manifest.json`, manifestBytes],
    ...[...files].map(([path, bytes]) => [`${base}${path}`, bytes] as const),
  ]);
  const pointer = {
    formatVersion: "reading-rules-v1",
    dataVersion: manifest.dataVersion,
    manifest: {
      path: `versions/${manifest.dataVersion}/manifest.json`,
      bytes: manifestBytes.byteLength,
      sha256: sha256(manifestBytes),
    },
  };
  served.set(
    `${RULES_PREFIX}current.json`,
    Buffer.from(JSON.stringify(pointer) + "\n"),
  );
  return { files: served, manifest, pointer, base };
}
export type RulesPackage = ReturnType<typeof buildRulesPackage>;
