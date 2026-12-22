import { createHash } from "node:crypto";
import { computeStats, versionInput } from "../../../contracts/icons-v1/validate.mjs";
import type { BeautyColorIconsRow, FramesRow, ImagesRow, ItemIconsRow, Manifest } from "../../../contracts/icons-v1/types.d.ts";
import { ICONS_CONTRACT } from "../../../src/icons/icons-contract-lock.ts";

export const ICONS_PREFIX = "/data/icons-v1/";
const sha256 = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");

// SYNTHETIC lossless WebP files (checkerboards, exact alpha): red and blue are 32×32 (made with sharp), green
// is 54×54 like a beauty atlas cell (made with Pillow, lossless, exact). They are not game icons and carry no
// game data: they only prove the front end's read, verify and render chain. Real icons are checked against
// the producer's package by hand (journal#36), never from this fixture.
const WEBP = {
  red: Buffer.from("UklGRjQAAABXRUJQVlA4TCgAAAAvH8AHEDUgattGdMaf4BG4/uOhjfnvwI1HBVVQBVXz5ps337z55v0P", "base64"),
  blue: Buffer.from("UklGRjQAAABXRUJQVlA4TCgAAAAvH8AHEDUgattGtMf+CFz/8cAO2fx34I6HCqqgCqrmzTdvvnnzzfsf", "base64"),
  green54: Buffer.from("UklGRjoAAABXRUJQVlA4TC4AAAAvNUANEIWatpEY/iyO6dep//QaxOGcfwVpGzCdgasCdyI4RXrYkfoersFr838c", "base64"),
};
type ImageName = keyof typeof WEBP;
const NAMES = Object.keys(WEBP) as ImageName[];
// The reader checks bytes (length, SHA-256, container and size), not pixels, so any distinct 64-hex names do.
const PIXEL = { red: sha256("fixture-red"), blue: sha256("fixture-blue"), green54: sha256("fixture-green-54") };

/**
 * Names of the image files a fixture can serve (`files/<name>`); only those an ok frame uses are registered
 * and served, so the package has no orphan image. A frame row that uses `green54` must say
 * `width: 54, height: 54` (a beauty atlas frame); `red` and `blue` are 32×32.
 */
export const ICON_FILES = { red: `${PIXEL.red}.webp`, blue: `${PIXEL.blue}.webp`, green54: `${PIXEL.green54}.webp` };

export type IconsFixtureOptions = {
  items: ItemIconsRow[];
  frames: FramesRow[];
  /** Beauty style color portraits (54×54, `green54` only); none by default. */
  beautyColors?: BeautyColorIconsRow[];
  scope?: Manifest["scope"];
};
export type IconsFixture = ReturnType<typeof buildIconsFixture>;

/** A complete icons-v1 version (workspace-candidate, one shard per collection) under the pinned contract. */
export function buildIconsFixture({ items, frames, beautyColors = [], scope = "producer-test-subset" }: IconsFixtureOptions) {
  const used = new Set(
    [...frames, ...beautyColors].flatMap((row) => (row.frame.state === "ok" ? [row.frame.file] : [])),
  );
  const served = NAMES.filter((name) => used.has(ICON_FILES[name]));
  const images: ImagesRow[] = served
    .map((name) => ({ pixelSha256: PIXEL[name], bytes: WEBP[name].byteLength, sha256: sha256(WEBP[name]) }))
    .sort((a, b) => (a.pixelSha256 < b.pixelSha256 ? -1 : 1));
  const rows = { beautyColorIcons: beautyColors, frames, images, itemIcons: items };
  const shards = new Map<string, Buffer>();
  const parts = (name: keyof typeof rows, key: (row: any) => unknown) => {
    const list = rows[name] as any[];
    if (list.length === 0) return { count: 0, parts: [] };
    const bytes = Buffer.from(JSON.stringify({ formatVersion: "icons-v1", collection: name, rows: list }));
    shards.set(name, bytes);
    return {
      count: list.length,
      parts: [{ path: `${name}/0.json`, bytes: bytes.byteLength, sha256: sha256(bytes), count: list.length, first: key(list[0]), last: key(list.at(-1)) }],
    };
  };
  const manifest = {
    formatVersion: "icons-v1",
    dataVersion: "0".repeat(64),
    gameVersion: "11.2.1.1",
    kind: "workspace-candidate",
    scope,
    databaseSha256: sha256("fixture-database"),
    archiveSha256: sha256("fixture-archive"),
    contractSha256: ICONS_CONTRACT.sha256,
    contractCommit: null,
    producerSha256: sha256("fixture-producer"),
    producerCommit: null,
    collections: {
      beautyColorIcons: parts("beautyColorIcons", (r) => ({ styleId: r.styleId, slot: r.slot })),
      frames: parts("frames", (r) => ({ resourceId: r.resourceId, index: r.index })),
      images: parts("images", (r) => r.pixelSha256),
      itemIcons: parts("itemIcons", (r) => r.id),
    },
    stats: computeStats(rows),
  } as Manifest;
  manifest.dataVersion = sha256(versionInput(manifest));
  const base = `versions/${manifest.dataVersion}/`;
  const manifestBytes = Buffer.from(JSON.stringify(manifest));
  const files = new Map<string, Buffer>([
    [
      `${ICONS_PREFIX}current.json`,
      Buffer.from(
        JSON.stringify({
          formatVersion: "icons-v1",
          dataVersion: manifest.dataVersion,
          manifest: { path: `${base}manifest.json`, bytes: manifestBytes.byteLength, sha256: sha256(manifestBytes) },
        }),
      ),
    ],
    [`${ICONS_PREFIX}${base}manifest.json`, manifestBytes],
  ]);
  for (const [name, bytes] of shards) files.set(`${ICONS_PREFIX}${base}${name}/0.json`, bytes);
  for (const name of served) files.set(`${ICONS_PREFIX}files/${PIXEL[name]}.webp`, WEBP[name]);
  return { files, manifest, file: ICON_FILES };
}
