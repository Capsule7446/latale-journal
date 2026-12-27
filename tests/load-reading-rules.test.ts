import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { rulesMatchItems } from "../src/item-data.ts";
import { openRules } from "../contracts/reading-rules-v1/read.mjs";
import {
  READER_MESSAGES,
  RulesLoadError,
  classify,
  createRulesSource,
  openRulesRelease,
} from "../src/load-reading-rules.ts";
import { settleRule, useRuleRow, useRuleRows } from "../src/use-reading-rules.ts";
import { fixtureFetcher, readFixture } from "./fixture-package.ts";
import {
  RULES_PREFIX,
  RULES_ROOT,
  buildRulesPackage,
  contractSha256,
  sha256,
  slice,
} from "./fixtures/reading-rules-v1/package.ts";
import type { RulesPackage } from "./fixtures/reading-rules-v1/package.ts";

// items fixture (20261103 database) and a rules package declared on that same database
const items = readFixture().manifest;
const paired = buildRulesPackage({
  databaseSha256: items.databaseSha256,
});
// the unmodified producer subset names the 20261119 database: a different release
const foreign = buildRulesPackage();
const sameRelease = (rules: Parameters<typeof rulesMatchItems>[1]) =>
  rulesMatchItems(items, rules);

const buffSlots = slice.collections.consumableBuffSlots!;
const forgeRecipes = slice.collections.forgeRecipes!;

const source = (
  pack: RulesPackage,
  requests: string[] = [],
  options: { pair?: boolean; contract?: string } = {},
) =>
  createRulesSource({
    root: RULES_ROOT,
    contractSha256: options.contract ?? contractSha256,
    sameRelease: options.pair === false ? undefined : sameRelease,
    fetcher: fixtureFetcher(pack.files, requests),
  });
const code = (expected: string) => (error: unknown) =>
  error instanceof RulesLoadError && error.code === expected;

// Rewrite one served file and keep the pointer honest, so only the intended check can fail.
function withManifest(pack: RulesPackage, edit: (m: Record<string, unknown>) => void) {
  const files = new Map(pack.files);
  const manifest = structuredClone(pack.manifest) as unknown as Record<string, unknown>;
  edit(manifest);
  const bytes = Buffer.from(JSON.stringify(manifest) + "\n");
  files.set(`${pack.base}manifest.json`, bytes);
  const pointer = {
    ...pack.pointer,
    manifest: { ...pack.pointer.manifest, bytes: bytes.byteLength, sha256: sha256(bytes) },
  };
  files.set(`${RULES_PREFIX}current.json`, Buffer.from(JSON.stringify(pointer)));
  return { ...pack, files };
}

test("fixture is real producer rows repackaged under this build's contract", () => {
  assert.equal(buffSlots.length, 3);
  assert.equal(forgeRecipes.length, 3);
  assert.equal(paired.manifest.contractSha256, contractSha256);
  assert.match(slice.scope, /^subset:/);
  assert.equal(foreign.manifest.databaseSha256, slice.source.databaseSha256);
  assert.notEqual(paired.manifest.databaseSha256, foreign.manifest.databaseSha256);
});

test("consumableBuffSlots and forgeRecipes each open one page and find a row by id", async () => {
  const requests: string[] = [];
  const rules = source(paired, requests);
  const buffPage = await rules.page("consumableBuffSlots", 0);
  assert.deepEqual(buffPage, buffSlots);
  const forgePage = await rules.page("forgeRecipes", 0);
  assert.deepEqual(forgePage, forgeRecipes);
  assert.deepEqual(await rules.find("consumableBuffSlots", buffSlots[1].id), buffSlots[1]);
  assert.deepEqual(await rules.find("forgeRecipes", forgeRecipes[2].id), forgeRecipes[2]);
  const base = paired.base;
  assert.deepEqual(requests, [
    `${RULES_PREFIX}current.json`,
    `${base}manifest.json`,
    `${base}consumableBuffSlots/0.json`,
    `${base}forgeRecipes/0.json`,
  ]);
});

test("a verified index without the id is no record; ids outside every page need no request", async () => {
  const requests: string[] = [];
  const rules = source(paired, requests);
  const dictionary = slice.collections.publicItems!;
  const gap = dictionary[4].id + 1; // inside the page's id range, but ids are not contiguous
  assert.ok(gap < dictionary[5].id && !dictionary.some((row) => row.id === gap));
  assert.equal(await rules.find("publicItems", gap), undefined);
  assert.deepEqual(await rules.find("publicItems", dictionary[5].id), dictionary[5]);
  const shardRequests = requests.length;
  assert.equal(await rules.find("consumableBuffSlots", buffSlots[2].id + 1_000_000_000), undefined);
  assert.equal(await rules.find("consumableBuffSlots", -1), undefined);
  assert.equal(await rules.find("enchantOperations", 16177), undefined);
  assert.equal(requests.length, shardRequests);
  await assert.rejects(rules.find("noSuchCollection" as "forgeRecipes", 1), RangeError);
});

test("a rules package from another release is rejected as 版本 before any page is requested", async () => {
  const requests: string[] = [];
  await assert.rejects(
    source(foreign, requests).find("forgeRecipes", forgeRecipes[0].id),
    code("version"),
  );
  assert.ok(requests.every((path) => !path.includes("/forgeRecipes/")));
  assert.equal(requests.length, 2); // pointer + manifest only
  // the game version named by the items manifest must agree as well
  assert.equal(rulesMatchItems({ ...items, gameVersion: "0.0.0" }, paired.manifest), false);
  assert.equal(rulesMatchItems(items, paired.manifest), true);
});

test("rules packages on any four-part game version open; items and rules must still name the same one", async () => {
  for (const gameVersion of ["11.2.1.1", "11.2.2.1"]) {
    const pack = buildRulesPackage({ databaseSha256: items.databaseSha256, gameVersion });
    const onItems = { ...items, gameVersion };
    const rules = createRulesSource({
      root: RULES_ROOT,
      contractSha256,
      sameRelease: (manifest) => rulesMatchItems(onItems, manifest),
      fetcher: fixtureFetcher(pack.files),
    });
    assert.deepEqual(await rules.find("forgeRecipes", forgeRecipes[0].id), forgeRecipes[0]);
    assert.equal(pack.manifest.gameVersion, gameVersion);
  }
  // same database, another game version: a mixed release, refused before any page is requested
  const requests: string[] = [];
  const newer = buildRulesPackage({ databaseSha256: items.databaseSha256, gameVersion: "11.2.2.1" });
  await assert.rejects(
    createRulesSource({
      root: RULES_ROOT,
      contractSha256,
      sameRelease: (manifest) => rulesMatchItems({ ...items, gameVersion: "11.2.1.1" }, manifest),
      fetcher: fixtureFetcher(newer.files, requests),
    }).find("forgeRecipes", forgeRecipes[0].id),
    code("version"),
  );
  assert.equal(requests.length, 2);
  // malformed game versions are not a reading-rules-v1 manifest
  for (const gameVersion of ["", "11.2.2", "11.2.2.1.1", "11.2.2.a", "v11.2.2.1", "11.2.2.1 ", "011.2.2.1"]) {
    const pack = buildRulesPackage({ databaseSha256: items.databaseSha256, gameVersion });
    await assert.rejects(
      source(pack, [], { pair: false }).find("forgeRecipes", forgeRecipes[0].id),
      code("document"),
      JSON.stringify(gameVersion),
    );
  }
});

test("items databaseSha256 decides; producer.inputSha256 is only the fallback", () => {
  const other = foreign.manifest.databaseSha256;
  // the items manifest names a database: producer.inputSha256 no longer counts
  const named = {
    ...items,
    databaseSha256: other,
    producer: { ...items.producer, inputSha256: paired.manifest.databaseSha256 },
  };
  assert.equal(rulesMatchItems(named, foreign.manifest), true);
  assert.equal(rulesMatchItems(named, paired.manifest), false);
  // no databaseSha256: fall back to the producer's input hash
  const bare = { producer: { ...items.producer, inputSha256: other } };
  assert.equal(rulesMatchItems(bare, foreign.manifest), true);
  assert.equal(rulesMatchItems(bare, paired.manifest), false);
});

test("pointer, manifest, contract and shard failures are classified and never shown as data", async () => {
  const open = (pack: RulesPackage, contract = contractSha256) =>
    openRulesRelease({
      root: RULES_ROOT,
      contractSha256: contract,
      fetcher: fixtureFetcher(pack.files),
    });
  await assert.rejects(open(paired, "not-a-hash"), code("configuration"));
  await assert.rejects(
    openRulesRelease({ root: "file:///private/", contractSha256, fetcher: fixtureFetcher(paired.files) }),
    code("configuration"),
  );
  await assert.rejects(open({ ...paired, files: new Map() }), code("request"));
  // pointer
  const badPointer = new Map(paired.files);
  badPointer.set(`${RULES_PREFIX}current.json`, Buffer.from('{"formatVersion":"items-v1"}'));
  await assert.rejects(open({ ...paired, files: badPointer }), code("document"));
  // manifest bytes differ from what the pointer promised
  const tampered = new Map(paired.files);
  // same length, still a well-formed game version: only the byte hash can tell
  const { gameVersion } = paired.manifest;
  const original = paired.files.get(`${paired.base}manifest.json`)!.toString();
  const altered = original.replace(`"gameVersion":"${gameVersion}"`, `"gameVersion":"${gameVersion.slice(0, -1)}${gameVersion.endsWith("1") ? "2" : "1"}"`);
  assert.ok(altered !== original && altered.length === original.length);
  tampered.set(`${paired.base}manifest.json`, Buffer.from(altered));
  await assert.rejects(open({ ...paired, files: tampered }), code("integrity"));
  // untrusted contract identity, and an identity that does not hash to its dataVersion
  await assert.rejects(open(buildRulesPackage({ contractSha256: "0".repeat(64) })), code("contract"));
  await assert.rejects(
    open(withManifest(paired, (m) => { m.dataVersion = "0".repeat(64); })),
    code("version"),
  );
  await assert.rejects(
    open(withManifest(paired, (m) => { m.kind = "versioned-export"; })),
    code("document"),
  );
  await assert.rejects(
    open(withManifest(paired, (m) => { m.databaseSha256 = "1".repeat(64); })),
    code("version"),
  );
  // shards: HTTP failure, wrong length, same-length corruption
  const lost = new Map(paired.files);
  lost.delete(`${paired.base}forgeRecipes/0.json`);
  await assert.rejects(source({ ...paired, files: lost }).page("forgeRecipes", 0), code("request"));
  const short = new Map(paired.files);
  short.set(`${paired.base}forgeRecipes/0.json`, Buffer.from("{}"));
  await assert.rejects(source({ ...paired, files: short }).page("forgeRecipes", 0), code("integrity"));
  const flipped = new Map(paired.files);
  const shard = Buffer.from(paired.files.get(`${paired.base}forgeRecipes/0.json`)!);
  shard[shard.length - 3] ^= 1;
  flipped.set(`${paired.base}forgeRecipes/0.json`, shard);
  await assert.rejects(source({ ...paired, files: flipped }).find("forgeRecipes", forgeRecipes[0].id), code("integrity"));
});

test("a failed read is remembered by neither page nor package, so retry succeeds", async () => {
  const files = new Map(paired.files);
  const shardUrl = `${paired.base}forgeRecipes/0.json`;
  const shard = files.get(shardUrl)!;
  files.delete(shardUrl);
  const rules = source({ ...paired, files });
  await assert.rejects(rules.find("forgeRecipes", forgeRecipes[0].id), code("request"));
  files.set(shardUrl, shard);
  assert.deepEqual(await rules.find("forgeRecipes", forgeRecipes[0].id), forgeRecipes[0]);
  // package-level failure (no pointer yet) is also retried
  const pending = new Map<string, Buffer>();
  const late = source({ ...paired, files: pending });
  await assert.rejects(late.page("forgeRecipes", 0), code("request"));
  for (const [path, bytes] of paired.files) pending.set(path, bytes);
  assert.deepEqual(await late.page("forgeRecipes", 0), forgeRecipes);
});

test("offline: visited tabs reopen from memory, and a cold reopen reads the browser's own cache", async () => {
  const requests: string[] = [];
  const stored = new Map<string, Buffer>();
  let online = true;
  // Stand-in for the HTTP cache / a service worker: only `force-cache` may answer offline.
  const fetcher: typeof fetch = async (input, init) => {
    const path = new URL(input instanceof Request ? input.url : input.toString()).pathname;
    if (!online) {
      const cached = stored.get(path);
      if (init?.cache === "force-cache" && cached) return new Response(new Uint8Array(cached));
      throw new TypeError("network down");
    }
    requests.push(path);
    const bytes = paired.files.get(path);
    if (!bytes) return new Response(null, { status: 404 });
    stored.set(path, bytes);
    return new Response(new Uint8Array(bytes));
  };
  const options = { root: RULES_ROOT, contractSha256, sameRelease, fetcher };
  const visited = createRulesSource(options);
  await visited.find("consumableBuffSlots", buffSlots[0].id);
  await visited.page("forgeRecipes", 0);
  online = false;
  const before = requests.length;
  // same session: tab reopened, nothing reaches the network
  assert.deepEqual(await visited.find("consumableBuffSlots", buffSlots[0].id), buffSlots[0]);
  assert.deepEqual(await visited.page("forgeRecipes", 0), forgeRecipes);
  assert.equal(requests.length, before);
  // after a reload: new source, no memory; visited pages come back, unvisited ones do not
  const reloaded = createRulesSource(options);
  assert.deepEqual(await reloaded.find("consumableBuffSlots", buffSlots[2].id), buffSlots[2]);
  assert.deepEqual(await reloaded.page("forgeRecipes", 0), forgeRecipes);
  await assert.rejects(createRulesSource({ ...options, root: `${RULES_ROOT}x/` }).page("forgeRecipes", 0), code("request"));
  // offline and never visited: an error, not 无记录
  stored.delete(`${paired.base}forgeRecipes/0.json`);
  await assert.rejects(createRulesSource(options).page("forgeRecipes", 0), code("request"));
  // a pointer answered by HTTP error is not replaced by a stale copy
  online = true;
  const broken: typeof fetch = async (input, init) =>
    new URL(input instanceof Request ? input.url : input.toString()).pathname.endsWith("current.json")
      ? new Response(null, { status: 503 })
      : fetcher(input, init);
  await assert.rejects(createRulesSource({ ...options, fetcher: broken }).page("forgeRecipes", 0), code("request"));
});

test("settleRule keeps 加载失败 apart from 无记录 and 有记录", async () => {
  assert.deepEqual(await settleRule(async () => undefined), { status: "absent" });
  assert.deepEqual(await settleRule(async () => [] as number[], (rows) => rows.length === 0), { status: "absent" });
  assert.deepEqual(await settleRule(async () => 7), { status: "ready", value: 7 });
  const failed = await settleRule(async () => {
    throw new RulesLoadError("integrity", "校验失败");
  });
  assert.deepEqual(failed, { status: "error", error: "校验失败" });
  assert.equal((await settleRule(async () => { throw new Error("x"); })).status, "error");
});

test("hook reports 未接入 without a data root and 加载中 until the read settles", () => {
  const state = (hook: () => { status: string }) => {
    function Probe() {
      return createElement("p", null, hook().status);
    }
    return renderToString(createElement(Probe)).replace(/<[^>]+>/g, "");
  };
  const page = globalThis as { document?: unknown };
  const previous = page.document;
  try {
    page.document = { querySelector: () => null };
    assert.equal(state(() => useRuleRow("forgeRecipes", 1, items)), "unconnected");
    assert.equal(state(() => useRuleRows("forgeRecipes", 0, items)), "unconnected");
    page.document = { querySelector: () => ({ content: RULES_PREFIX }) };
    assert.equal(state(() => useRuleRow("forgeRecipes", 1, items)), "loading");
    assert.equal(state(() => useRuleRows("forgeRecipes", 0, items)), "loading");
    assert.equal(state(() => useRuleRow("forgeRecipes", 1, undefined)), "loading");
  } finally {
    page.document = previous;
  }
});

test("three concurrent reads of one shard send one request; all() reads every shard once and is cached", async () => {
  const requests: string[] = [];
  const rules = source(paired, requests);
  const pages = await Promise.all([
    rules.page("forgeRecipes", 0),
    rules.page("forgeRecipes", 0),
    rules.page("forgeRecipes", 0),
  ]);
  assert.ok(pages.every((rows) => rows === pages[0]));
  assert.equal(requests.filter((path) => path.endsWith("forgeRecipes/0.json")).length, 1);

  const before = requests.length;
  const [first, second] = await Promise.all([rules.all("publicItems"), rules.all("publicItems")]);
  assert.equal(first, second);
  assert.deepEqual(first, slice.collections.publicItems);
  const parts = paired.manifest.collections.find((c) => c.name === "publicItems")!.parts.length;
  assert.equal(requests.length - before, parts);
  assert.equal(await rules.all("publicItems"), first);
  assert.equal(requests.length - before, parts);
  // A collection the package does not hold has no rows; that is not a failure.
  assert.deepEqual(await rules.all("noSuchCollection" as "forgeRecipes"), []);
});

test("a failed all() is forgotten, so retry reads again", async () => {
  let broken = true;
  const pack = paired;
  const fetcher = fixtureFetcher(pack.files);
  const rules = createRulesSource({
    root: RULES_ROOT,
    contractSha256,
    sameRelease,
    fetcher: async (input, init) =>
      broken && String(input).includes("/forgeRecipes/")
        ? new Response(null, { status: 503 })
        : fetcher(input, init),
  });
  await assert.rejects(rules.all("forgeRecipes"), code("request"));
  broken = false;
  assert.deepEqual(await rules.all("forgeRecipes"), forgeRecipes);
});

test("every reader message in READER_MESSAGES is what read.mjs really throws, and classifies as intended", async () => {
  const version = paired.pointer.dataVersion;
  const manifestBytes = paired.files.get(`${paired.base}manifest.json`)!;
  const realError = async (run: () => Promise<unknown>) => {
    try {
      await run();
    } catch (error) {
      return error;
    }
    assert.fail("the reader did not throw");
  };
  const classified = (error: unknown) => {
    try {
      classify(error);
    } catch (thrown) {
      return thrown;
    }
    assert.fail("classify did not throw");
  };
  const read = (path: string) =>
    Promise.resolve(
      path === "manifest.json" ? manifestBytes : Buffer.from("[]"),
    );
  const cases = [
    {
      key: "missingIdentity",
      error: await realError(() => openRules(read, "not-a-version", contractSha256)),
      code: "configuration",
      message: "规则资料契约身份未配置，资料未接入。",
    },
    {
      key: "untrustedManifest",
      error: await realError(() => openRules(read, "0".repeat(64), contractSha256)),
      code: "version",
      message: "规则资料版本身份不一致，未展示该资料包。",
    },
    {
      key: "damagedShard",
      error: await realError(async () =>
        (await openRules(read, version, contractSha256)).page("forgeRecipes", 0),
      ),
      code: "integrity",
      message: "规则资料分片校验失败，未展示该资料。",
    },
  ] as const;
  assert.deepEqual(
    cases.map((entry) => entry.key).sort(),
    Object.keys(READER_MESSAGES).sort(),
  );
  for (const entry of cases) {
    const text = (entry.error as Error).message;
    const expected = READER_MESSAGES[entry.key];
    assert.ok(
      entry.key === "damagedShard" ? text.startsWith(expected) : text === expected,
      `${entry.key}: ${text}`,
    );
    const result = classified(entry.error);
    assert.ok(result instanceof RulesLoadError);
    assert.equal(result.code, entry.code);
    assert.equal(result.message, entry.message);
  }
  // Anything else the reader throws is a format failure, never "no record".
  const other = classified(new Error("unexpected"));
  assert.ok(other instanceof RulesLoadError && other.code === "document");
});

test("a bad cached copy of the manifest or a shard is read once more with cache: reload", async () => {
  for (const path of [`${paired.base}manifest.json`, `${paired.base}forgeRecipes/0.json`]) {
    const modes: string[] = [];
    const good = fixtureFetcher(paired.files);
    const stale: typeof fetch = async (input, init) => {
      if (new URL(input.toString()).pathname === path) {
        modes.push(String(init?.cache));
        if (init?.cache === "force-cache") return new Response(new Uint8Array(paired.files.get(path)!.subarray(1)));
      }
      return good(input, init);
    };
    const rules = createRulesSource({ root: RULES_ROOT, contractSha256, sameRelease, fetcher: stale });
    assert.deepEqual(await rules.page("forgeRecipes", 0), forgeRecipes);
    assert.deepEqual(modes, ["force-cache", "reload"]);
  }
  // still damaged after the reload: integrity
  const damaged = new Map(paired.files);
  damaged.set(`${paired.base}forgeRecipes/0.json`, paired.files.get(`${paired.base}forgeRecipes/0.json`)!.subarray(1));
  await assert.rejects(source({ ...paired, files: damaged }).page("forgeRecipes", 0), code("integrity"));
});
