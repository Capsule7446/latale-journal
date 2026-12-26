import test from "node:test";
import assert from "node:assert/strict";
import { ITEMS_CONTRACT } from "../src/items-contract-lock.ts";
import { ItemsLoadError, decodeInSlices, loadItemsRelease, parseItemsText } from "../src/load-items.ts";
import { assertDocument } from "../contracts/items-v1/validate.mjs";
import type { Item } from "../contracts/items-v1/types.d.ts";
import {
  DATA_PREFIX,
  DATA_ROOT,
  fixtureFetcher,
  invalidPackage,
  readFixture,
  type Fixture,
  sha256,
} from "./fixture-package.ts";

const fixture = readFixture();
const load = (files = fixture.files, signal?: AbortSignal) =>
  loadItemsRelease({
    root: DATA_ROOT,
    contract: ITEMS_CONTRACT,
    signal,
    fetcher: fixtureFetcher(files),
  });
const rejects = (files: Map<string, Buffer>, code: string) =>
  assert.rejects(
    load(files),
    (error: unknown) => error instanceof ItemsLoadError && error.code === code,
  );

test("real producer fixture is accepted byte-for-byte with its frozen identity and coverage", async () => {
  const requests: string[] = [];
  const release = await loadItemsRelease({
    root: DATA_ROOT,
    contract: ITEMS_CONTRACT,
    fetcher: fixtureFetcher(fixture.files, requests),
  });
  assert.deepEqual(release.items, fixture.document.items);
  assert.deepEqual(release.manifest, fixture.manifest);
  assert.equal(release.manifest.coverage.kind, "producer-test-subset");
  assert.deepEqual(
    release.items.map((item) => item.id),
    release.manifest.coverage.selection,
  );
  assert.equal(requests.length, 3);
  assert.equal(requests[0], `${DATA_PREFIX}current.json`);
});

test("invalid roots and HTTP errors do not become unconnected or valid empty data", async () => {
  await assert.rejects(
    loadItemsRelease({ root: "file:///private/", contract: ITEMS_CONTRACT }),
    { code: "configuration" },
  );
  await rejects(new Map(), "request");
});

test("external pointer paths and retired format versions fail before manifest download", async () => {
  for (const change of [
    { ...fixture.current, formatVersion: "unsupported" },
    {
      ...fixture.current,
      manifest: {
        ...fixture.current.manifest,
        path: "https://invalid.example/items.json",
      },
    },
  ]) {
    const files = new Map(fixture.files);
    files.set(
      `${DATA_PREFIX}current.json`,
      Buffer.from(JSON.stringify(change)),
    );
    await rejects(files, "document");
  }
});

test("manifest and items must match both declared byte length and byte SHA-256", async () => {
  for (const path of [
    fixture.current.manifest.path,
    `versions/${fixture.current.dataVersion}/items.json`,
  ]) {
    for (const change of ["short", "long", "same-length"] as const) {
      const files = new Map(fixture.files);
      const original = files.get(`${DATA_PREFIX}${path}`)!;
      const damaged = Buffer.from(original);
      damaged[0] ^= 1;
      files.set(
        `${DATA_PREFIX}${path}`,
        change === "short"
          ? original.subarray(1)
          : change === "long"
            ? Buffer.concat([original, Buffer.from(" ")])
            : damaged,
      );
      await rejects(files, "integrity");
    }
  }
});

test("contract commit and content hash are independently trusted", async () => {
  for (const field of ["sourceCommit", "sha256"] as const) {
    await rejects(
      invalidPackage(fixture, (_, manifest) => {
        manifest.contract[field] = "0".repeat(
          field === "sourceCommit" ? 40 : 64,
        );
      }),
      "contract",
    );
  }
});

test("a rehashed manifest still cannot change its release identity", async () => {
  const manifest = structuredClone(fixture.manifest);
  manifest.producer.commit = "1".repeat(40);
  const bytes = Buffer.from(JSON.stringify(manifest));
  const current = structuredClone(fixture.current);
  current.manifest.bytes = bytes.byteLength;
  current.manifest.sha256 = sha256(bytes);
  const files = new Map(fixture.files);
  files.set(`${DATA_PREFIX}current.json`, Buffer.from(JSON.stringify(current)));
  files.set(`${DATA_PREFIX}${current.manifest.path}`, bytes);
  await rejects(files, "version");
});

test("coverage counts, selection membership and selection order must match actual records", async () => {
  assert.ok(fixture.document.items.length > 1);
  await rejects(
    invalidPackage(fixture, (_, manifest) => {
      manifest.coverage.count += 1;
      manifest.coverage.selection.push(manifest.coverage.selection[0]);
    }),
    "document",
  );
  await rejects(
    invalidPackage(fixture, (_, manifest) => {
      manifest.coverage.selection.reverse();
    }),
    "coverage",
  );
  await rejects(
    invalidPackage(fixture, (_, manifest) => {
      manifest.coverage.kind = "full-public";
      manifest.coverage.count += 1;
      manifest.coverage.fullPublicCount = manifest.coverage.count;
      manifest.coverage.selection = [];
    }),
    "coverage",
  );
});

test("schema failures reject the whole package without inventing replacement values", async () => {
  await rejects(
    invalidPackage(fixture, (document) => {
      document.items[0].description.status =
        document.items[0].description.status === "success"
          ? "missing"
          : "success";
    }),
    "document",
  );
  await rejects(
    invalidPackage(fixture, (document) => {
      document.items[1].id = document.items[0].id;
    }),
    "document",
  );
});

test("cancelled loads remain cancelled", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(load(fixture.files, controller.signal), {
    name: "AbortError",
  });
});

test("the same consumer accepts two independently generated compatible real releases", async () => {
  const second = readFixture("items-v1-b");
  const original = await load();
  const updated = await load(second.files);
  assert.notEqual(original.manifest.dataVersion, updated.manifest.dataVersion);
  assert.deepEqual(updated.items, second.document.items);
  assert.deepEqual(original.items, fixture.document.items);
});

// ---- items-v2 search, placement and requirement fields ----
// Base fields and placement come from the real producer package; the other new
// fields in these fixtures are contract samples until a latale-wiki-data
// package for items-v2 is imported.
const second = readFixture("items-v1-b");
const statuses = (source: Fixture, pick: (item: Item) => string) =>
  [...new Set(source.document.items.map(pick))].sort();

test("fixtures cover required, none and unknown for classes, level, transcend I and II", () => {
  for (const source of [fixture, second]) {
    assert.equal(source.current.formatVersion, "items-v2");
    assert.equal(source.manifest.formatVersion, "items-v2");
  }
  for (const source of [fixture, second]) {
    for (const key of ["classes", "level", "transcend1", "transcend2"] as const) {
      assert.deepEqual(
        statuses(source, (item) => item.requirements[key].status),
        ["none", "required", "unknown"],
        key,
      );
    }
  }
  // Values and members exist only on the required state.
  for (const item of [...fixture.document.items, ...second.document.items]) {
    const { classes, level, transcend1, transcend2 } = item.requirements;
    assert.equal(classes.members.length > 0, classes.status === "required");
    for (const entry of [level, transcend1, transcend2])
      assert.equal(entry.value !== null, entry.status === "required");
  }
  // Transcend II may carry two decimals; level and transcend I are integers.
  assert.ok(
    fixture.document.items.some(
      (item) => (item.requirements.transcend2.value ?? 0) % 1 !== 0,
    ),
  );
});

test("fixtures cover all six bags, unproven placement, search scope, states and initial form", () => {
  assert.deepEqual(
    statuses(fixture, (item) => item.placement.bag ?? "unproven"),
    ["consumables", "equipment", "housing", "other", "pets", "quests"],
  );
  assert.deepEqual(
    statuses(fixture, (item) => item.search.exclusion ?? "included"),
    ["beauty-voucher", "housing-bag", "included", "locator-follow-grab", "seed"],
  );
  assert.ok(
    second.document.items.some(
      (i) =>
        i.placement.status === "missing" &&
        i.search.scope === "unknown" &&
        i.initialForm.status === "missing",
    ),
  );
  for (const source of [fixture, second]) {
    for (const key of ["trade", "storage", "auction"] as const) {
      assert.deepEqual(
        statuses(source, (item) => item.states[key]).includes("unknown"),
        true,
        key,
      );
    }
  }
  assert.deepEqual(
    statuses(fixture, (item) => item.initialForm.status),
    ["missing", "not-applicable", "success"],
  );
  assert.deepEqual(
    statuses(fixture, (item) => item.placement.second.status),
    ["missing", "none", "success"],
  );
  // The merged 消耗 type (2/1 with 2/3) keeps one key; the detail path stays separate from the bag.
  const merged = fixture.document.items.filter(
    (i) => i.placement.nativeType === "2/1" || i.placement.nativeType === "2/3",
  );
  assert.equal(merged.length, 2);
  assert.equal(new Set(merged.map((i) => i.placement.typeKey)).size, 1);
});

test("old items-v1 packages are not accepted as items-v2", async () => {
  const files = new Map(fixture.files);
  files.set(
    `${DATA_PREFIX}current.json`,
    Buffer.from(
      JSON.stringify({ ...fixture.current, formatVersion: "items-v1" }),
    ),
  );
  await rejects(files, "document");
  await rejects(
    invalidPackage(fixture, (document) => {
      (document as { formatVersion: string }).formatVersion = "items-v1";
    }),
    "document",
  );
});

type Pick = (item: Item) => boolean;
const check = (name: string, pick: Pick, change: (item: Item, items: Item[]) => void, valid: boolean) =>
  test(`${valid ? "valid" : "rejected"}: ${name}`, () => {
    const items = fixture.document.items.map((i) => structuredClone(i));
    const target = items.find(pick);
    assert.ok(target, "fixture lacks the case this test mutates");
    change(target, items);
    const run = () =>
      assertDocument("items", { formatVersion: "items-v2", items });
    if (valid) run();
    else assert.throws(run);
  });
const accepted = (name: string, pick: Pick, change: (item: Item, items: Item[]) => void) =>
  check(name, pick, change, true);
const refused = (name: string, pick: Pick, change: (item: Item, items: Item[]) => void) =>
  check(name, pick, change, false);

const noNodes = (): Item["placement"]["second"] => ({ status: "none", nodes: [] });
const inBag = (bag: string): Pick => (i) => i.placement.bag === bag;
const equipmentAuction: Pick = (i) =>
  i.placement.bag === "equipment" &&
  i.states.auction === "yes" &&
  i.initialForm.status === "success" &&
  i.placement.second.status === "success";
const required = (key: "level" | "transcend1" | "transcend2"): Pick => (i) =>
  i.requirements[key].status === "required";
const asType = (item: Item, nativeType: string, bag: Item["placement"]["bag"], typeLabel: string) => {
  item.placement.nativeType = nativeType;
  item.placement.bag = bag;
  item.placement.typeKey = `native:${nativeType.replace("/", ":")}`;
  item.placement.typeLabel = typeLabel;
};

accepted("a seed, a locator and housing are excluded by type", inBag("quests"), (item) => {
  item.initialForm = { status: "not-applicable", value: null };
  asType(item, "6/1", "housing", "家具");
  item.placement.second = noNodes();
  item.search = { scope: "excluded", exclusion: "housing-bag" };
});
accepted("evidence-based exclusions are producer decisions", inBag("pets"), (item) => {
  item.search = { scope: "excluded", exclusion: "battle-pet" };
});
accepted("a searchable item may still be unknown to search", inBag("other"), (item) => {
  item.search = { scope: "unknown", exclusion: null };
});

refused("an item without requirements", inBag("equipment"), (item) => {
  delete (item as Partial<Item>).requirements;
});
refused("an unknown extra field", inBag("equipment"), (item) => {
  (item as unknown as Record<string, unknown>).destroyable = "yes";
});
refused("level required without a value", required("level"), (item) => {
  item.requirements.level.value = null;
});
refused("level none that still carries a value", (i) => i.requirements.level.status === "none", (item) => {
  item.requirements.level.value = 5;
});
refused("level unknown that carries 0", (i) => i.requirements.level.status === "unknown", (item) => {
  item.requirements.level.value = 0;
});
refused("required value 0", required("level"), (item) => {
  item.requirements.level.value = 0;
});
refused("fractional level", required("level"), (item) => {
  item.requirements.level.value = 20.5;
});
refused("transcend I with decimals", required("transcend1"), (item) => {
  item.requirements.transcend1.value = 3.5;
});
refused("transcend II with three decimals", required("transcend2"), (item) => {
  item.requirements.transcend2.value = 12.125;
});
refused("required classes without members", (i) => i.requirements.classes.status === "required", (item) => {
  item.requirements.classes.members = [];
});
refused("members on classes none", (i) => i.requirements.classes.status === "none", (item) => {
  item.requirements.classes.members = [{ key: "class:1", label: "职业1" }];
});
refused("class members out of order", (i) => i.requirements.classes.members.length > 1, (item) => {
  item.requirements.classes.members.reverse();
});
refused("duplicate class members", (i) => i.requirements.classes.members.length > 1, (item) => {
  item.requirements.classes.members[1] = { ...item.requirements.classes.members[0] };
});
refused("bag that disagrees with the native type", inBag("equipment"), (item) => {
  item.placement.bag = "quests";
});
refused("dream items (type 7) are not collected", inBag("equipment"), (item) => {
  asType(item, "7/1", "equipment", "梦境装备");
});
refused("unproven placement that still carries a type", inBag("equipment"), (item) => {
  item.placement.status = "missing";
});
refused("unproven placement with a definite search scope", inBag("equipment"), (item) => {
  item.placement = {
    status: "missing",
    nativeType: null,
    bag: null,
    typeKey: null,
    typeLabel: null,
    second: { status: "missing", nodes: [] },
  };
  item.initialForm = { status: "missing", value: null };
});
refused("excluded without a reason", inBag("equipment"), (item) => {
  item.search = { scope: "excluded", exclusion: null };
});
refused("included with a reason", inBag("equipment"), (item) => {
  item.search = { scope: "included", exclusion: "battle-pet" };
});
refused("housing bag that is still searchable", inBag("housing"), (item) => {
  item.search = { scope: "included", exclusion: null };
});
refused("beauty voucher 2/3 left in search", (i) => i.placement.nativeType === "2/3", (item) => {
  item.search = { scope: "included", exclusion: null };
});
refused("seed left in search", (i) => i.placement.nativeType === "100/0", (item) => {
  item.search = { scope: "included", exclusion: null };
});
refused("type-derived reason on the wrong type", inBag("equipment"), (item) => {
  item.search = { scope: "excluded", exclusion: "seed" };
});
refused("same type key with two labels in one bag", (i) => i.placement.nativeType === "2/1", (item) => {
  item.placement.typeLabel = "其他消耗";
});
refused("same type label under two keys in one bag", (i) => i.placement.nativeType === "2/1", (item) => {
  item.placement.typeKey = "native:2:99";
});
refused("same second-layer key with two labels", equipmentAuction, (item, items) => {
  const twin = structuredClone(item);
  twin.id = String(Number(items.at(-1)!.id) + 1);
  twin.placement.second.nodes[0].label = "另一个名字";
  items.push(twin);
});
refused("auction on an untradable item", (i) => i.states.trade === "yes" && i.states.auction === "yes", (item) => {
  item.states.trade = "no";
});
refused("auction yes without a category", (i) => i.states.auction === "yes", (item) => {
  item.auctionCategory = noNodes();
});
refused("auction category with one node only", (i) => i.states.auction === "yes", (item) => {
  item.auctionCategory.nodes.pop();
});
refused("auction unknown with a category", (i) => i.states.auction === "yes", (item) => {
  item.states.auction = "unknown";
});
refused("initial form not-applicable on the equipment bag", equipmentAuction, (item) => {
  item.initialForm = { status: "not-applicable", value: null };
});
refused("initial form value outside the equipment bag", inBag("quests"), (item) => {
  item.initialForm = { status: "success", value: true };
});
refused("initial form success without a boolean", equipmentAuction, (item) => {
  item.initialForm.value = null;
});

test("manifest carries gameVersion and databaseSha256 that match the rules package names", async () => {
  for (const source of [fixture, second]) {
    assert.match(source.manifest.gameVersion, /^\d+\.\d+\.\d+\.\d+$/);
    assert.equal(source.manifest.databaseSha256, source.manifest.producer.inputSha256);
  }
  await rejects(
    invalidPackage(fixture, (_, manifest) => {
      manifest.databaseSha256 = "1".repeat(64);
    }),
    "document",
  );
  // gameVersion follows the producer's input baseline: any four-part version opens and is shown as declared
  for (const gameVersion of ["11.2.1.1", "11.2.2.1"]) {
    const release = await load(
      invalidPackage(fixture, (_, manifest) => {
        manifest.gameVersion = gameVersion;
      }),
    );
    assert.equal(release.manifest.gameVersion, gameVersion);
    assert.deepEqual(release.items, fixture.document.items);
  }
  for (const gameVersion of ["", "11.2.2", "11.2.2.1.1", "11.2.2.a", "v11.2.2.1", "11.2.2.1 ", "011.2.2.1"]) {
    await rejects(
      invalidPackage(fixture, (_, manifest) => {
        manifest.gameVersion = gameVersion;
      }),
      "document",
    );
  }
  await rejects(
    invalidPackage(fixture, (_, manifest) => {
      delete (manifest as Partial<typeof manifest>).databaseSha256;
    }),
    "document",
  );
});

test("only current.json revalidates; the immutable manifest and items.json may come from the HTTP cache", async () => {
  const modes = new Map<string, RequestCache | undefined>();
  const files = fixtureFetcher(fixture.files);
  await loadItemsRelease({
    root: DATA_ROOT,
    contract: ITEMS_CONTRACT,
    fetcher: async (input, init) => {
      modes.set(new URL(input.toString()).pathname.split("/").pop()!, init?.cache);
      return files(input, init);
    },
  });
  assert.deepEqual(Object.fromEntries(modes), {
    "current.json": "no-cache",
    "manifest.json": "force-cache",
    "items.json": "force-cache",
  });
});

test("a body longer than the manifest says is refused as integrity while streaming", async () => {
  const path = `${DATA_PREFIX}versions/${fixture.current.dataVersion}/items.json`;
  const longer = new Map(fixture.files);
  longer.set(path, Buffer.concat([fixture.files.get(path)!, Buffer.from(" ")]));
  await rejects(longer, "integrity");
  const shorter = new Map(fixture.files);
  shorter.set(path, fixture.files.get(path)!.subarray(1));
  await rejects(shorter, "integrity");
});

test("checkItems gets the verified items.json bytes; its verdict decides, and unchecked falls back to this thread", async () => {
  const itemsPath = `${DATA_PREFIX}versions/${fixture.current.dataVersion}/items.json`;
  const withCheck = (files: Map<string, Buffer>, verdict: "valid" | "invalid" | "unchecked" | undefined) => {
    const seen: string[] = [];
    const release = loadItemsRelease({
      root: DATA_ROOT,
      contract: ITEMS_CONTRACT,
      fetcher: fixtureFetcher(files),
      checkItems: (bytes) => {
        seen.push(sha256(bytes));
        return verdict === undefined ? undefined : Promise.resolve(verdict);
      },
    });
    return { release, seen };
  };
  const valid = withCheck(fixture.files, "valid");
  assert.deepEqual((await valid.release).items, fixture.document.items);
  assert.deepEqual(valid.seen, [sha256(fixture.files.get(itemsPath)!)]);

  await assert.rejects(withCheck(fixture.files, "invalid").release, {
    code: "document",
    message: "资料不符合 items-v1 格式，未展示该资料包。",
  });
  // A worker that could not start or run leaves the check to this thread, which still rejects bad data.
  const broken = invalidPackage(fixture, (document) => {
    document.items.reverse();
  });
  for (const verdict of ["unchecked", undefined] as const) {
    assert.deepEqual((await withCheck(fixture.files, verdict).release).items, fixture.document.items);
    await assert.rejects(withCheck(broken, verdict).release, {
      code: "document",
      message: "资料不符合 items-v1 格式，未展示该资料包。",
    });
  }
});

test("a matching verified mark skips checkItems; changed bytes still fail integrity, and a new pass is remembered", async () => {
  const itemsPath = `${DATA_PREFIX}versions/${fixture.current.dataVersion}/items.json`;
  const expected = `${ITEMS_CONTRACT.sha256}\n${fixture.manifest.items.sha256}`;
  let stored: string | null = null;
  const verified = { read: () => stored, write: (value: string) => void (stored = value) };
  let checks = 0;
  const load = (files: Map<string, Buffer>) =>
    loadItemsRelease({
      root: DATA_ROOT,
      contract: ITEMS_CONTRACT,
      fetcher: fixtureFetcher(files),
      verified,
      checkItems: () => {
        checks += 1;
        return Promise.resolve("valid");
      },
    });
  await load(fixture.files);
  assert.equal(checks, 1);
  assert.equal(stored, expected);
  const again = await load(fixture.files);
  assert.equal(checks, 1, "the mark matches, so the contract check is skipped");
  assert.deepEqual(again.items, fixture.document.items);

  const changed = new Map(fixture.files);
  const bytes = Buffer.from(fixture.files.get(itemsPath)!);
  bytes[bytes.length - 2] ^= 1;
  changed.set(itemsPath, bytes);
  await assert.rejects(load(changed), { code: "integrity" });
  assert.equal(checks, 1);

  // A mark for other bytes or another contract is not trusted; storage failures count as no mark.
  stored = `${ITEMS_CONTRACT.sha256}\n${"0".repeat(64)}`;
  await load(fixture.files);
  assert.equal(checks, 2);
  const throwing = {
    read: () => {
      throw new Error("blocked");
    },
    write: () => {
      throw new Error("blocked");
    },
  };
  const release = await loadItemsRelease({
    root: DATA_ROOT,
    contract: ITEMS_CONTRACT,
    fetcher: fixtureFetcher(fixture.files),
    verified: throwing,
  });
  assert.equal(release.items.length, fixture.document.items.length);
});

test("an unchanged pointer returns the previous release as is, without requesting items.json", async () => {
  const first = await load();
  const requests: string[] = [];
  const again = await loadItemsRelease({
    root: DATA_ROOT,
    contract: ITEMS_CONTRACT,
    fetcher: fixtureFetcher(fixture.files, requests),
    previous: first,
  });
  assert.equal(again, first);
  assert.deepEqual(requests, [
    `${DATA_PREFIX}current.json`,
    `${DATA_PREFIX}${fixture.current.manifest.path}`,
  ]);
  // The small manifest is still checked, so a damaged copy is an update failure, not "unchanged".
  const damaged = new Map(fixture.files);
  damaged.set(`${DATA_PREFIX}${fixture.current.manifest.path}`, Buffer.from(" "));
  await assert.rejects(
    loadItemsRelease({ root: DATA_ROOT, contract: ITEMS_CONTRACT, fetcher: fixtureFetcher(damaged), previous: first }),
    { code: "integrity" },
  );

  // A release this loader did not hand out, or a pointer to other bytes, is read again in full.
  const copy = { ...first };
  const reread: string[] = [];
  const fresh = await loadItemsRelease({
    root: DATA_ROOT,
    contract: ITEMS_CONTRACT,
    fetcher: fixtureFetcher(fixture.files, reread),
    previous: copy,
  });
  assert.notEqual(fresh, copy);
  assert.equal(reread.length, 3);
  const moved = new Map(fixture.files);
  moved.set(
    `${DATA_PREFIX}current.json`,
    Buffer.from(JSON.stringify({ ...fixture.current, manifest: { ...fixture.current.manifest, sha256: "0".repeat(64) } })),
  );
  await assert.rejects(
    loadItemsRelease({ root: DATA_ROOT, contract: ITEMS_CONTRACT, fetcher: fixtureFetcher(moved), previous: first }),
    { code: "integrity" },
  );
});

test("onManifest hands out the verified manifest before items.json is requested, and only then", async () => {
  const events: string[] = [];
  const requests: string[] = [];
  const files = fixtureFetcher(fixture.files, requests);
  const release = await loadItemsRelease({
    root: DATA_ROOT,
    contract: ITEMS_CONTRACT,
    fetcher: (input, init) => {
      events.push(`request ${new URL(input.toString()).pathname.split("/").pop()}`);
      return files(input, init);
    },
    onManifest: (manifest) => {
      events.push("manifest");
      assert.deepEqual(manifest, fixture.manifest);
    },
  });
  assert.deepEqual(events, [
    "request current.json",
    "request manifest.json",
    "manifest",
    "request items.json",
  ]);
  assert.deepEqual(release.manifest, fixture.manifest);
  // A manifest that fails its identity checks is never handed out.
  let called = false;
  await assert.rejects(
    loadItemsRelease({
      root: DATA_ROOT,
      contract: { ...ITEMS_CONTRACT, sha256: "0".repeat(64) },
      fetcher: fixtureFetcher(fixture.files),
      onManifest: () => (called = true),
    }),
    { code: "contract" },
  );
  assert.equal(called, false);
});

test("items.json parsed in slices equals JSON.parse, and anything unusual falls back to one JSON.parse", async () => {
  const itemsPath = `${DATA_PREFIX}versions/${fixture.current.dataVersion}/items.json`;
  const text = fixture.files.get(itemsPath)!.toString("utf8");
  for (const slice of [1, 64, 4096, 1 << 21])
    assert.deepEqual(await parseItemsText(text, slice), JSON.parse(text), `slice ${slice}`);
  const nested = JSON.stringify({
    formatVersion: "items-v2",
    items: [
      { id: "1", parts: [{ id: "a" }, { id: "b" }], text: '},{"id":' },
      { id: "2", parts: [] },
    ],
  });
  assert.deepEqual(await parseItemsText(nested, 1), JSON.parse(nested));
  for (const other of [
    JSON.stringify(JSON.parse(nested), null, 2),
    JSON.stringify({ items: [], formatVersion: "items-v2" }),
    '{"formatVersion":"items-v2","items":[]}\n',
    '{"formatVersion":"items-v2","items":[],"items":[{"id":"1"}]}',
  ])
    assert.deepEqual(await parseItemsText(other, 1), JSON.parse(other));
  for (const broken of ['{"formatVersion":"items-v2","items":[{"id":"1"},{"id":]}', '{"formatVersion":"items-v2","items":[{"id":"1"}'])
    await assert.rejects(parseItemsText(broken, 1), SyntaxError);
});

test("sliced parsing finishes while timers are frozen, so it never waits on setTimeout", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "setImmediate"] });
  const itemsPath = `${DATA_PREFIX}versions/${fixture.current.dataVersion}/items.json`;
  const text = fixture.files.get(itemsPath)!.toString("utf8");
  assert.deepEqual(await parseItemsText(text, 64), JSON.parse(text));
});

test("cancelling between slices stops decoding and parsing with the abort reason, without falling back to one JSON.parse", async () => {
  const itemsPath = `${DATA_PREFIX}versions/${fixture.current.dataVersion}/items.json`;
  const raw = fixture.files.get(itemsPath)!;
  const bytes = new Uint8Array(raw.byteLength);
  bytes.set(raw);
  const text = raw.toString("utf8");

  // 第一段已经同步解完，取消发生在让出主线程的间隙：下一段开始前就停。
  const decoding = new AbortController();
  const decoded = decodeInSlices(bytes, decoding.signal, 64);
  decoding.abort();
  await assert.rejects(decoded, { name: "AbortError" });
  assert.equal(await decodeInSlices(bytes, new AbortController().signal, 64), text);

  const parsing = new AbortController();
  const reason = new Error("left the page");
  const parsed = parseItemsText(text, 64, parsing.signal);
  parsing.abort(reason);
  await assert.rejects(parsed, (error) => error === reason);
  // 坏 JSON 没有取消时照旧整份解析、抛 SyntaxError。
  await assert.rejects(parseItemsText('{"formatVersion":"items-v2","items":[{"id":"1"},{"id":]}', 1, new AbortController().signal), SyntaxError);
});

test("a load cancelled once items.json is decoded parses nothing more and rejects with the abort reason, not a document error", async () => {
  const controller = new AbortController();
  const reason = new Error("left the page");
  const decode = TextDecoder.prototype.decode;
  const parse = JSON.parse;
  let reading = false;
  let aborted = false;
  let parsedAfterAbort = 0;
  // 字节已读完、哈希已核对之后才取消（解码收尾那次不带参数的 decode()），只有解析的下一段能发现。
  TextDecoder.prototype.decode = function (this: TextDecoder, ...args: Parameters<typeof decode>) {
    if (reading && args.length === 0 && !aborted) {
      aborted = true;
      controller.abort(reason);
    }
    return decode.apply(this, args);
  };
  JSON.parse = ((...args: Parameters<typeof parse>) => {
    if (aborted) parsedAfterAbort += 1;
    return parse(...args);
  }) as typeof parse;
  try {
    const release = loadItemsRelease({
      root: DATA_ROOT,
      contract: ITEMS_CONTRACT,
      signal: controller.signal,
      fetcher: fixtureFetcher(fixture.files),
      checkItems: () => {
        reading = true;
        return undefined;
      },
    });
    await assert.rejects(release, (error) => error === reason);
    assert.equal(aborted, true);
    assert.equal(parsedAfterAbort, 0);
  } finally {
    TextDecoder.prototype.decode = decode;
    JSON.parse = parse;
  }
});

test("when the copy for checkItems cannot be allocated, checkItems is skipped and this thread validates", async () => {
  const itemsPath = `${DATA_PREFIX}versions/${fixture.current.dataVersion}/items.json`;
  const size = fixture.files.get(itemsPath)!.byteLength;
  const slice = Uint8Array.prototype.slice;
  let refused = 0;
  Uint8Array.prototype.slice = function (this: Uint8Array, ...args: [number?, number?]) {
    if (args.length === 0 && this.byteLength === size && !Buffer.isBuffer(this)) {
      refused += 1;
      throw new RangeError("Array buffer allocation failed");
    }
    return slice.apply(this, args);
  } as typeof slice;
  try {
    const run = (files: Map<string, Buffer>) => {
      let called = 0;
      const release = loadItemsRelease({
        root: DATA_ROOT,
        contract: ITEMS_CONTRACT,
        fetcher: fixtureFetcher(files),
        checkItems: () => {
          called += 1;
          return Promise.resolve("valid");
        },
      });
      return { release, called: () => called };
    };
    const good = run(fixture.files);
    assert.deepEqual((await good.release).items, fixture.document.items);
    assert.equal(good.called(), 0);
    assert.equal(refused, 1);
    // 本线程校验照样拒绝坏资料（checkItems 本来会说 valid，但没轮到它）。
    const broken = invalidPackage(fixture, (document) => {
      document.items.reverse();
    });
    const bad = run(broken);
    await assert.rejects(bad.release, { code: "document", message: "资料不符合 items-v1 格式，未展示该资料包。" });
    assert.equal(bad.called(), 0);
  } finally {
    Uint8Array.prototype.slice = slice;
  }
});

test("offline: current.json falls back to the browser's cached copy only when the request itself fails", async () => {
  const stored = new Map(fixture.files);
  const modes: string[] = [];
  // Stand-in for the HTTP cache: offline, only `force-cache` is answered from what was stored.
  const offline: typeof fetch = async (input, init) => {
    const path = new URL(input.toString()).pathname;
    modes.push(`${path.split("/").pop()} ${init?.cache}`);
    const cached = stored.get(path);
    if (init?.cache === "force-cache" && cached) return new Response(new Uint8Array(cached));
    throw new TypeError("network down");
  };
  const release = await loadItemsRelease({ root: DATA_ROOT, contract: ITEMS_CONTRACT, fetcher: offline });
  assert.deepEqual(release.items, fixture.document.items);
  assert.deepEqual(modes, [
    "current.json no-cache",
    "current.json force-cache",
    "manifest.json force-cache",
    "items.json force-cache",
  ]);
  // never visited: still a request failure
  stored.delete(`${DATA_PREFIX}current.json`);
  await assert.rejects(
    loadItemsRelease({ root: DATA_ROOT, contract: ITEMS_CONTRACT, fetcher: offline }),
    { code: "request" },
  );
  // the server answered with an error: no stale copy
  const files = fixtureFetcher(fixture.files);
  const broken: typeof fetch = async (input, init) =>
    new URL(input.toString()).pathname.endsWith("current.json")
      ? new Response(null, { status: 503 })
      : files(input, init);
  await assert.rejects(
    loadItemsRelease({ root: DATA_ROOT, contract: ITEMS_CONTRACT, fetcher: broken }),
    { code: "request" },
  );
});

test("a bad cached copy of an immutable file is read once more with cache: reload", async () => {
  const itemsPath = `${DATA_PREFIX}versions/${fixture.current.dataVersion}/items.json`;
  const manifestPath = `${DATA_PREFIX}${fixture.current.manifest.path}`;
  for (const [path, damage] of [
    [itemsPath, (bytes: Buffer) => Buffer.concat([bytes.subarray(0, -1), Buffer.from("x")])],
    [itemsPath, (bytes: Buffer) => bytes.subarray(1)],
    [manifestPath, (bytes: Buffer) => Buffer.concat([bytes, Buffer.from(" ")])],
  ] as const) {
    const modes: string[] = [];
    const files = fixtureFetcher(fixture.files);
    const stale: typeof fetch = async (input, init) => {
      const url = new URL(input.toString());
      if (url.pathname === path) modes.push(String(init?.cache));
      if (url.pathname === path && init?.cache === "force-cache")
        return new Response(new Uint8Array(damage(fixture.files.get(path)!)));
      return files(input, init);
    };
    const seen: number[] = [];
    const release = await loadItemsRelease({
      root: DATA_ROOT,
      contract: ITEMS_CONTRACT,
      fetcher: stale,
      checkItems: (bytes) => {
        seen.push(bytes.byteLength);
        return Promise.resolve("valid");
      },
    });
    assert.deepEqual(release.items, fixture.document.items);
    assert.deepEqual(modes, ["force-cache", "reload"]);
    // the worker check of a damaged copy is dropped; the reread bytes are checked again
    if (path === itemsPath) assert.equal(seen.at(-1), fixture.files.get(itemsPath)!.byteLength);
  }
  // still damaged after the reload: integrity, and no third request
  const modes: string[] = [];
  const files = fixtureFetcher(fixture.files);
  const broken = new Map(fixture.files);
  broken.set(itemsPath, fixture.files.get(itemsPath)!.subarray(1));
  const always = fixtureFetcher(broken);
  await assert.rejects(
    loadItemsRelease({
      root: DATA_ROOT,
      contract: ITEMS_CONTRACT,
      fetcher: async (input, init) => {
        if (new URL(input.toString()).pathname === itemsPath) modes.push(String(init?.cache));
        return (new URL(input.toString()).pathname === itemsPath ? always : files)(input, init);
      },
    }),
    { code: "integrity" },
  );
  assert.deepEqual(modes, ["force-cache", "reload"]);
});
