import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  collectionNames,
  pageSize,
  versionInput,
} from "../../../contracts/quests-v1/validate.mjs";
import type {
  CollectionRows,
  Manifest,
  Pointer,
} from "../../../contracts/quests-v1/types.d.ts";

export const QUESTS_PREFIX = "/data/quests-v1/";
export const QUESTS_ROOT = `http://localhost${QUESTS_PREFIX}`;
export const sha256 = (bytes: string | Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

const contractDirectory = new URL("../../../contracts/quests-v1/", import.meta.url);
// Same identity algorithm as contracts/quests-v1/build.mjs and vite.config.ts.
export const contractSha256 = sha256(
  [
    "README.md", "build.mjs", "model.mjs", "samples.mjs", "schema.json", "shape.mjs",
    "types.d.ts", "validate.d.mts", "validate.mjs",
  ]
    .sort()
    .map((file) => `${sha256(readFileSync(new URL(file, contractDirectory)))}  ${file}\n`)
    .join(""),
);

export type Rows = { [K in keyof CollectionRows]: CollectionRows[K][] };
type Slice = {
  source: Omit<Manifest, "dataVersion" | "collections" | "scope">;
  scope: "producer-test-subset";
  collections: Rows;
};
// Real rows copied from a producer package by slice.mjs; never edited by hand.
export const slice: Slice = JSON.parse(
  readFileSync(new URL("rows.json", import.meta.url), "utf8"),
);

/**
 * Repackages the real subset as an immutable quests-v1 version under the contract this build
 * ships. `edit` may rewrite a collection's rows (to build broken packages for rejection tests);
 * the manifest, pointer and hashes are then recomputed so only the intended check can fail.
 */
export function buildQuestsPackage(
  options: {
    rows?: Partial<Rows>;
    manifest?: (manifest: Manifest) => void;
  } = {},
) {
  const files = new Map<string, Buffer>();
  const perPage = pageSize;
  const collections = collectionNames.map((name) => {
    const rows = (options.rows?.[name] ?? slice.collections[name]) as { id: number }[];
    const parts = [];
    for (let at = 0, ordinal = 0; at < rows.length; at += perPage, ordinal++) {
      const chunk = rows.slice(at, at + perPage);
      const bytes = Buffer.from(
        JSON.stringify({ formatVersion: "quests-v1", collection: name, rows: chunk }) + "\n",
      );
      const path = `${name}/${ordinal}.json`;
      files.set(path, bytes);
      parts.push({
        path,
        bytes: bytes.byteLength,
        sha256: sha256(bytes),
        count: chunk.length,
        first: chunk[0].id,
        last: chunk.at(-1)!.id,
      });
    }
    return { name, count: rows.length, parts };
  });
  const manifest = {
    ...slice.source,
    scope: slice.scope,
    dataVersion: "",
    collections,
  } as Manifest;
  options.manifest?.(manifest);
  manifest.dataVersion = sha256(versionInput(manifest));
  const manifestBytes = Buffer.from(JSON.stringify(manifest) + "\n");
  const base = `${QUESTS_PREFIX}versions/${manifest.dataVersion}/`;
  const served = new Map<string, Buffer>([
    [`${base}manifest.json`, manifestBytes],
    ...[...files].map(([path, bytes]) => [`${base}${path}`, bytes] as const),
  ]);
  const pointer: Pointer = {
    formatVersion: "quests-v1",
    dataVersion: manifest.dataVersion,
    manifest: {
      path: `versions/${manifest.dataVersion}/manifest.json`,
      bytes: manifestBytes.byteLength,
      sha256: sha256(manifestBytes),
    },
  };
  served.set(`${QUESTS_PREFIX}current.json`, Buffer.from(JSON.stringify(pointer) + "\n"));
  return { files: served, manifest, pointer, base };
}
export type QuestsPackage = ReturnType<typeof buildQuestsPackage>;
