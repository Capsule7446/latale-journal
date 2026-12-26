import test from "node:test";
import assert from "node:assert/strict";
import { createQuestsSource, openQuestsRelease, QuestsLoadError } from "../src/quests/load-quests.ts";
import { QUESTS_CONTRACT } from "../src/quests/quests-contract-lock.ts";
import { fixtureFetcher } from "./fixture-package.ts";
import {
  QUESTS_PREFIX,
  QUESTS_ROOT,
  buildQuestsPackage,
  contractSha256,
  sha256,
  slice,
} from "./fixtures/quests-v1/package.ts";
import type { QuestsPackage } from "./fixtures/quests-v1/package.ts";

// The real producer subset, repackaged under the contract this build ships (256 rows per shard,
// so questIndex and quests span several shards).
const pack = buildQuestsPackage();
const code = (expected: string) => (error: unknown) =>
  error instanceof QuestsLoadError && error.code === expected;
const source = (p: QuestsPackage, requests: string[] = [], contract = contractSha256) =>
  createQuestsSource({ root: QUESTS_ROOT, contractSha256: contract, fetcher: fixtureFetcher(p.files, requests) });

// Rewrite the served manifest and keep the pointer honest, so only the intended check can fail.
function withManifest(p: QuestsPackage, edit: (m: Record<string, unknown>) => void) {
  const files = new Map(p.files);
  const manifest = structuredClone(p.manifest) as unknown as Record<string, unknown>;
  edit(manifest);
  const bytes = Buffer.from(JSON.stringify(manifest) + "\n");
  files.set(`${p.base}manifest.json`, bytes);
  const pointer = {
    ...p.pointer,
    manifest: { ...p.pointer.manifest, bytes: bytes.byteLength, sha256: sha256(bytes) },
  };
  files.set(`${QUESTS_PREFIX}current.json`, Buffer.from(JSON.stringify(pointer)));
  return { ...p, files };
}

test("the pinned lock is the contract identity the fixture is built under", () => {
  assert.equal(QUESTS_CONTRACT.sha256, contractSha256);
  assert.equal(pack.manifest.contractSha256, QUESTS_CONTRACT.sha256);
  assert.equal(slice.scope, "producer-test-subset");
  assert.equal(pack.manifest.scope, "producer-test-subset");
});

test("all() reads every shard in id order and verifies each one", async () => {
  const requests: string[] = [];
  const quests = source(pack, requests);
  const index = await quests.all("questIndex");
  assert.deepEqual(index, slice.collections.questIndex);
  const shards = pack.manifest.collections.find((c) => c.name === "questIndex")!.parts.length;
  assert.ok(shards > 4);
  assert.equal(requests.filter((p) => p.includes("/questIndex/")).length, shards);
  // a second read is served from memory
  await quests.all("questIndex");
  assert.equal(requests.filter((p) => p.includes("/questIndex/")).length, shards);
  assert.deepEqual(await quests.all("categories"), slice.collections.categories);
  assert.equal((await quests.all("categories")).length, 18);
});

test("a package from another contract is rejected as 契约 before any shard is requested", async () => {
  const requests: string[] = [];
  await assert.rejects(source(pack, requests, "0".repeat(64)).all("categories"), code("contract"));
  assert.deepEqual(requests, [`${QUESTS_PREFIX}current.json`, `${pack.base}manifest.json`]);
  const foreign = buildQuestsPackage({ manifest: (m) => { m.contractSha256 = "0".repeat(64); } });
  await assert.rejects(source(foreign).all("categories"), code("contract"));
});

test("packages on any four-part game version open; a malformed one is a document failure", async () => {
  for (const gameVersion of ["11.2.1.1", "11.2.2.1"]) {
    const other = buildQuestsPackage({ manifest: (m) => { m.gameVersion = gameVersion; } });
    const opened = await openQuestsRelease({ root: QUESTS_ROOT, contractSha256, fetcher: fixtureFetcher(other.files) });
    assert.equal(opened.manifest.gameVersion, gameVersion);
    assert.deepEqual(await source(other).all("categories"), slice.collections.categories);
  }
  for (const gameVersion of ["", "11.2.2", "11.2.2.1.1", "11.2.2.a", "v11.2.2.1", "11.2.2.1 ", "011.2.2.1"]) {
    const bad = buildQuestsPackage({ manifest: (m) => { m.gameVersion = gameVersion; } });
    await assert.rejects(source(bad).all("categories"), code("document"), JSON.stringify(gameVersion));
  }
});

test("pointer, manifest, version and shard failures are classified and never shown as data", async () => {
  const open = (p: QuestsPackage, contract = contractSha256) =>
    openQuestsRelease({ root: QUESTS_ROOT, contractSha256: contract, fetcher: fixtureFetcher(p.files) });
  await assert.rejects(open(pack, "not-a-hash"), code("configuration"));
  await assert.rejects(
    openQuestsRelease({ root: "file:///private/", contractSha256, fetcher: fixtureFetcher(pack.files) }),
    code("configuration"),
  );
  await assert.rejects(open({ ...pack, files: new Map() }), code("request"));
  const badPointer = new Map(pack.files);
  badPointer.set(`${QUESTS_PREFIX}current.json`, Buffer.from('{"formatVersion":"reading-rules-v1"}'));
  await assert.rejects(open({ ...pack, files: badPointer }), code("document"));
  // manifest bytes differ from what the pointer promised (same length, still a well-formed game version)
  const tampered = new Map(pack.files);
  const { gameVersion } = pack.manifest;
  const original = pack.files.get(`${pack.base}manifest.json`)!.toString();
  const altered = original.replace(`"gameVersion":"${gameVersion}"`, `"gameVersion":"${gameVersion.slice(0, -1)}${gameVersion.endsWith("1") ? "2" : "1"}"`);
  assert.ok(altered !== original && altered.length === original.length);
  tampered.set(`${pack.base}manifest.json`, Buffer.from(altered));
  await assert.rejects(open({ ...pack, files: tampered }), code("integrity"));
  // identity that does not hash to its dataVersion, or disagrees with the pointer
  await assert.rejects(open(withManifest(pack, (m) => { m.databaseSha256 = "1".repeat(64); })), code("version"));
  await assert.rejects(open(withManifest(pack, (m) => { m.dataVersion = "0".repeat(64); })), code("version"));
  // a manifest that is not a quests-v1 manifest
  await assert.rejects(open(withManifest(pack, (m) => { m.scope = "everything"; })), code("document"));
  await assert.rejects(open(withManifest(pack, (m) => { m.contractCommit = null; })), code("document"));
  // shards: HTTP failure, wrong length, same-length corruption, wrong collection
  const shardUrl = `${pack.base}questIndex/0.json`;
  const lost = new Map(pack.files);
  lost.delete(shardUrl);
  await assert.rejects(source({ ...pack, files: lost }).page("questIndex", 0), code("request"));
  const short = new Map(pack.files);
  short.set(shardUrl, Buffer.from("{}"));
  await assert.rejects(source({ ...pack, files: short }).page("questIndex", 0), code("integrity"));
  const flipped = new Map(pack.files);
  const shard = Buffer.from(pack.files.get(shardUrl)!);
  shard[shard.length - 3] ^= 1;
  flipped.set(shardUrl, shard);
  await assert.rejects(source({ ...pack, files: flipped }).page("questIndex", 0), code("integrity"));
  // bytes that match the manifest but break the contract (a row with an undeclared field)
  const broken = buildQuestsPackage({
    rows: {
      categories: slice.collections.categories.map((row, at) =>
        at === 0 ? ({ ...row, extra: 1 } as typeof row) : row,
      ),
    },
  });
  await assert.rejects(source(broken).page("categories", 0), code("document"));
});

test("a failed read is remembered by neither page nor package, so retry succeeds", async () => {
  const files = new Map(pack.files);
  const shardUrl = `${pack.base}questIndex/1.json`;
  const shard = files.get(shardUrl)!;
  files.delete(shardUrl);
  const quests = source({ ...pack, files });
  await assert.rejects(quests.all("questIndex"), code("request"));
  files.set(shardUrl, shard);
  assert.deepEqual(await quests.all("questIndex"), slice.collections.questIndex);
  // package-level failure (no pointer yet) is retried as well
  const pending = new Map<string, Buffer>();
  const late = source({ ...pack, files: pending });
  await assert.rejects(late.all("categories"), code("request"));
  for (const [path, bytes] of pack.files) pending.set(path, bytes);
  assert.equal((await late.all("categories")).length, 18);
});

test("find() reads only the one shard whose id range holds the row; an id outside every range is undefined", async () => {
  const requests: string[] = [];
  const quests = source(pack, requests);
  const rows = slice.collections.quests;
  const target = rows[Math.floor(rows.length * 0.8)];
  const found = await quests.find("quests", target.id);
  assert.deepEqual(found, target);
  assert.equal(requests.filter((p) => p.includes("/quests/")).length, 1);
  // the first and the last row of the whole collection
  assert.deepEqual(await quests.find("quests", rows[0].id), rows[0]);
  assert.deepEqual(await quests.find("quests", rows.at(-1)!.id), rows.at(-1));
  // a number inside a shard's range but absent, and one beyond all shards, are both "not in the package"
  const ids = new Set(rows.map((row) => row.id));
  let gap = rows[0].id;
  while (ids.has(gap)) gap++;
  assert.equal(await quests.find("quests", gap), undefined);
  assert.equal(await quests.find("quests", 999999999999), undefined);
  // a collection with several rows per id lookup still works for catalogs and chains
  assert.deepEqual(await quests.find("chains", slice.collections.chains[3].id), slice.collections.chains[3]);
  // a failed read throws instead of looking like "not found"
  const broken = buildQuestsPackage();
  const path = `${broken.base}quests/0.json`;
  const shard = Buffer.from(broken.files.get(path)!);
  shard[shard.length - 3] ^= 1;
  broken.files.set(path, shard);
  await assert.rejects(source(broken).find("quests", rows[0].id), code("integrity"));
});

test("a bad cached copy of the manifest or a shard is read once more with cache: reload", async () => {
  for (const path of [`${pack.base}manifest.json`, `${pack.base}questIndex/0.json`]) {
    const modes: string[] = [];
    const good = fixtureFetcher(pack.files);
    const stale: typeof fetch = async (input, init) => {
      if (new URL(input.toString()).pathname === path) {
        modes.push(String(init?.cache));
        if (init?.cache === "force-cache") return new Response(new Uint8Array(pack.files.get(path)!.subarray(1)));
      }
      return good(input, init);
    };
    const quests = createQuestsSource({ root: QUESTS_ROOT, contractSha256, fetcher: stale });
    assert.ok((await quests.page("questIndex", 0)).length > 0);
    assert.deepEqual(modes, ["force-cache", "reload"]);
  }
});
