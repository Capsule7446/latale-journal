import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { BEAUTY_COLOR_REASONS, FRAME_REASONS, ITEM_REASONS } from "../contracts/icons-v1/model.mjs";
import { versionInput } from "../contracts/icons-v1/validate.mjs";
import { manifestFor, validPackage, webpSamples } from "../contracts/icons-v1/samples.mjs";
import { createIconsSource, IconsLoadError } from "../src/icons/load-icons.ts";
import { ICONS_CONTRACT } from "../src/icons/icons-contract-lock.ts";
import { MISSING_REASON_TEXT, iconsNoticeText, placeholderText } from "../src/icons/icon-text.ts";
import { resolveIcon } from "../src/icons/use-icons.ts";
import { fixtureFetcher } from "./fixture-package.ts";

const PREFIX = "/data/icons-v1/";
const ROOT = `http://localhost${PREFIX}`;
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
// One lossless WebP header per contract size stands in for every image of that size: the reader checks
// bytes, not pixels. Each image gets the size of the ok frames that use it (the sample has 32×32 and 54×54).
const webpOf = (size) => Buffer.from(webpSamples.valid.find((sample) => sample.size === size).bytes);
const webp = webpOf(32);
const webp54 = webpOf(54);

function build({ scope = "full-public", kind = "workspace-candidate", contract = ICONS_CONTRACT.sha256, sizeOf } = {}) {
  const rows = structuredClone(validPackage);
  // beauty color portraits share images with frames (same files/, 54×54 only)
  const frameSize = new Map([...rows.frames, ...rows.beautyColorIcons].filter((row) => row.frame.state === "ok").map((row) => [row.frame.file.slice(0, 64), row.frame.width]));
  const bytesOf = (pixelSha256) => webpOf(sizeOf?.(pixelSha256) ?? frameSize.get(pixelSha256));
  rows.images = rows.images.map((row) => ({
    pixelSha256: row.pixelSha256,
    bytes: bytesOf(row.pixelSha256).byteLength,
    sha256: sha(bytesOf(row.pixelSha256)),
  }));
  const manifest = manifestFor(rows, { scope, kind, contractSha256: contract }) ;
  const files = new Map();
  for (const name of ["beautyColorIcons", "frames", "images", "itemIcons"]) {
    const bytes = Buffer.from(JSON.stringify({ formatVersion: "icons-v1", collection: name, rows: rows[name] }));
    const part = manifest.collections[name].parts[0];
    part.bytes = bytes.byteLength;
    part.sha256 = sha(bytes);
    files.set(`${PREFIX}versions/PENDING/${name}/0.json`, bytes);
  }
  manifest.dataVersion = sha(versionInput(manifest));
  const base = `${PREFIX}versions/${manifest.dataVersion}/`;
  for (const [path, bytes] of [...files]) files.set(path.replace("versions/PENDING/", `versions/${manifest.dataVersion}/`), bytes), files.delete(path);
  const manifestBytes = Buffer.from(JSON.stringify(manifest));
  files.set(`${base}manifest.json`, manifestBytes);
  files.set(
    `${PREFIX}current.json`,
    Buffer.from(
      JSON.stringify({
        formatVersion: "icons-v1",
        dataVersion: manifest.dataVersion,
        manifest: { path: `versions/${manifest.dataVersion}/manifest.json`, bytes: manifestBytes.byteLength, sha256: sha(manifestBytes) },
      }),
    ),
  );
  for (const row of rows.images) files.set(`${PREFIX}files/${row.pixelSha256}.webp`, bytesOf(row.pixelSha256));
  return { files, manifest, rows, base };
}
const source = (files, requests = []) =>
  createIconsSource({ root: ROOT, contractSha256: ICONS_CONTRACT.sha256, fetcher: fixtureFetcher(files, requests) });
const code = (expected) => (error) => error instanceof IconsLoadError && error.code === expected;

test("an item resolves to its frame and a verified image", async () => {
  const { files } = build();
  const icons = source(files);
  const lookup = await icons.item(13000035);
  assert.equal(lookup.state, "ok");
  assert.ok(lookup.state === "ok" && lookup.bytes.byteLength === webp.byteLength);
});

test("a lookup carries the frame's real size: 32×32 for items, 54×54 for a beauty atlas frame", async () => {
  const icons = source(build().files);
  const item = await icons.item(13000035);
  assert.ok(item.state === "ok" && item.width === 32 && item.height === 32);
  const beauty = await icons.frame(10002105, 59);
  assert.ok(beauty.state === "ok" && beauty.width === 54 && beauty.height === 54);
  assert.equal(beauty.state === "ok" && beauty.bytes.byteLength, webp54.byteLength);
});

test("an image whose size differs from its frame row is an integrity failure", async () => {
  // the 54×54 frame is served a valid 32×32 file (registered with matching length and hash)
  const icons = source(build({ sizeOf: () => 32 }).files);
  await assert.rejects(icons.frame(10002105, 59), code("integrity"));
  assert.equal((await icons.item(13000035)).state, "ok");
});

test("a package with beauty color portraits opens; a color resolves to its own 54×54 image or reason", async () => {
  const requests = [];
  const icons = source(build().files, requests);
  // existing lookups are unaffected by the new collection
  assert.equal((await icons.item(13000035)).state, "ok");
  const shared = await icons.beautyColor(12480, 1);
  assert.ok(shared.state === "ok" && shared.width === 54 && shared.height === 54);
  assert.equal(shared.bytes.byteLength, webp54.byteLength);
  // same pixels as the beauty frame 10002105:59: one file, read once, whichever asks first
  assert.equal(shared.file, validPackage.frames.find((row) => row.resourceId === 10002105).frame.file);
  const beauty = await icons.frame(10002105, 59);
  assert.ok(beauty.state === "ok" && beauty.bytes === shared.bytes);
  assert.equal(requests.filter((p) => p.endsWith(shared.file)).length, 1);
  assert.equal((await icons.beautyColor(12480, 2)).state, "ok");
  const reasons = [];
  for (const row of validPackage.beautyColorIcons) {
    if (row.frame.state !== "missing") continue;
    assert.deepEqual(await icons.beautyColor(row.styleId, row.slot), { state: "missing", reason: row.frame.reason });
    reasons.push(row.frame.reason);
  }
  assert.deepEqual([...new Set(reasons)].sort(), [...BEAUTY_COLOR_REASONS].sort());
  assert.equal(requests.filter((p) => p.includes("/beautyColorIcons/")).length, 1);
});

test("a beauty color the full package lacks is incomplete; a test subset says uncovered", async () => {
  await assert.rejects(source(build().files).beautyColor(12480, 6), code("incomplete"));
  assert.deepEqual(await source(build({ scope: "producer-test-subset" }).files).beautyColor(12480, 6), { state: "uncovered" });
});

test("a beauty color portrait that is not a 54×54 lossless WebP is an integrity failure", async () => {
  const only = validPackage.beautyColorIcons.find((row) => row.styleId === 12480 && row.slot === 2).frame.file.slice(0, 64);
  // registered 32×32 file (length and hash match the images row) for a 54×54 portrait
  await assert.rejects(source(build({ sizeOf: (pixel) => (pixel === only ? 32 : undefined) }).files).beautyColor(12480, 2), code("integrity"));
  const { files } = build();
  const path = [...files.keys()].find((p) => p.endsWith(`/files/${only}.webp`));
  const lossy = new Map(files);
  lossy.set(path, Buffer.from(webpSamples.invalid[0].bytes));
  await assert.rejects(source(lossy).beautyColor(12480, 2), code("integrity"));
});

test("item-level and frame-level reasons come back as the fixed vocabulary", async () => {
  const icons = source(build().files);
  assert.deepEqual(await icons.item(1986300), { state: "missing", reason: "noResource" });
  assert.deepEqual(await icons.item(130128508), { state: "missing", reason: "notConfigured" });
  // the item points at a frame that exists but has no image: the reason lives on the frame
  assert.deepEqual(await icons.item(170199001), { state: "missing", reason: "blank" });
  assert.deepEqual(await icons.frame(22002102, 40), { state: "missing", reason: "badIndex" });
  assert.deepEqual(await icons.frame(22002102, 42), { state: "missing", reason: "undecodable" });
  assert.deepEqual(await icons.frame(10001117, 1), { state: "missing", reason: "noAtlas" });
});

test("a frame key that is not in a full package is an error, not 'no icon'", async () => {
  const icons = source(build().files);
  await assert.rejects(icons.frame(99999999, 1), code("incomplete"));
  await assert.rejects(icons.item(2), code("incomplete"));
});

test("a test subset that does not cover a key is 'uncovered' (图标资料未接入)", async () => {
  const icons = source(build({ scope: "producer-test-subset" }).files);
  assert.deepEqual(await icons.frame(99999999, 1), { state: "uncovered" });
  assert.deepEqual(await icons.item(2), { state: "uncovered" });
});

test("a workspace-candidate manifest opens and says so", async () => {
  const icons = source(build({ kind: "workspace-candidate" }).files);
  const { manifest } = await icons.reader();
  assert.equal(manifest.kind, "workspace-candidate");
  assert.match(iconsNoticeText(manifest) ?? "", /候选/);
  const release = source(build({ kind: "versioned-export", scope: "full-public" }).files);
  // versioned-export needs commits; the sample has none, so the contract rejects it as a document
  await assert.rejects(release.reader(), code("document"));
});

test("only the shard that holds a key is requested, and pages are reused", async () => {
  const requests = [];
  const icons = source(build().files, requests);
  await icons.item(13000035);
  await icons.item(84905009);
  assert.equal(requests.filter((p) => p.includes("/itemIcons/")).length, 1);
  assert.equal(requests.filter((p) => p.endsWith(".webp")).length, 2);
});

test("a package from another contract is refused before any shard is read", async () => {
  const { files } = build({ contract: "1".repeat(64) });
  const requests = [];
  await assert.rejects(source(files, requests).item(13000035), code("contract"));
  assert.ok(!requests.some((p) => p.includes("/itemIcons/")));
});

test("changed shard, image or length are integrity failures and are not cached", async () => {
  const { files, base } = build();
  const shard = `${base}itemIcons/0.json`;
  const broken = new Map(files);
  broken.set(shard, Buffer.from(files.get(shard).toString().replace("13000035", "13000036")));
  await assert.rejects(source(broken).item(13000035), code("integrity"));

  // the image of item 13000035 (frame 22002102:15)
  const used = validPackage.frames.find((row) => row.resourceId === 22002102 && row.index === 15).frame.file;
  const image = [...files.keys()].find((p) => p.endsWith(`/files/${used}`));
  const lossy = new Map(files);
  lossy.set(image, Buffer.from(webpSamples.invalid[0].bytes));
  const icons = source(lossy);
  await assert.rejects(icons.item(13000035), code("integrity"));
  // a retry reads again: the failure was forgotten
  lossy.set(image, webp);
  assert.equal((await icons.item(13000035)).state, "ok");

  const flipped = Buffer.from(webp);
  flipped[flipped.byteLength - 1] ^= 1;
  const tampered = new Map(files);
  for (const key of files.keys()) if (key.endsWith(".webp")) tampered.set(key, flipped);
  await assert.rejects(source(tampered).item(13000035), code("integrity"));
});

test("an unreachable or missing pointer is a read failure", async () => {
  await assert.rejects(source(new Map()).item(13000035), code("request"));
});

test("resolveIcon: null resource id is noResource; ok gives an object URL", async () => {
  const icons = source(build().files);
  assert.deepEqual(await resolveIcon(icons, { kind: "frame", resourceId: null, index: 5 }), {
    status: "missing",
    reason: "noResource",
  });
  const view = await resolveIcon(icons, { kind: "item", id: 13000035 });
  assert.ok(view.status === "ok" && view.url.startsWith("blob:"));
  // the view carries the frame row's real size, so the slot draws it as is (journal#173)
  assert.ok(view.status === "ok" && view.width === 32 && view.height === 32);
  const beauty = await resolveIcon(icons, { kind: "frame", resourceId: 10002105, index: 59 });
  assert.ok(beauty.status === "ok" && beauty.width === 54 && beauty.height === 54 && beauty.url.startsWith("blob:"));
  assert.deepEqual(await resolveIcon(icons, { kind: "item", id: 1986300 }), { status: "missing", reason: "noResource" });
  const subset = source(build({ scope: "producer-test-subset" }).files);
  assert.deepEqual(await resolveIcon(subset, { kind: "item", id: 2 }), { status: "unconnected" });
});

test("every reason in the contract vocabulary has fixed wording, and the states are told apart", () => {
  for (const reason of new Set([...FRAME_REASONS, ...ITEM_REASONS]))
    assert.ok(MISSING_REASON_TEXT[reason], reason);
  assert.equal(new Set(Object.values(MISSING_REASON_TEXT)).size, Object.keys(MISSING_REASON_TEXT).length);
  assert.equal(placeholderText({ status: "unconnected" }, "图标资料未接入"), "图标资料未接入");
  assert.match(placeholderText({ status: "error", message: "校验失败" }, "x") ?? "", /^图标读取失败/);
  assert.equal(placeholderText({ status: "ok", url: "blob:x", width: 32, height: 32 }, "x"), null);
});
