import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  activeCategories,
  categoryState,
  categoryTrails,
  categoryTree,
  classOptions,
  filterCount,
  filterItems,
  PAGE_SIZES,
  pageState,
  pageWindow,
  placementKeys,
  rangeError,
  rangeErrors,
  normalize,
  toggleCategory,
} from "../src/catalog.ts";
import { assertDocument } from "../contracts/items-v1/validate.mjs";
import type { Item } from "../src/item-data.ts";
import { categoryPath } from "../src/item-data.ts";
import { readFixture } from "./fixture-package.ts";

const {
  document: { items },
} = readFixture();

test("unconnected input never supplies records for any query or restored URL", () => {
  for (const query of [
    "",
    "q=1",
    "initial=0",
    "cats=equipment",
    "lvmin=0",
    "state=ready&item=1",
  ]) {
    assert.deepEqual(filterItems([], new URLSearchParams(query)), []);
  }
  assert.ok(categoryTree([]).every((node) => node.children.length === 0));
});

test("retired fixture assets and generator are absent", () => {
  for (const file of [
    "items.json",
    "consumable.svg",
    "equipment.svg",
    "material.svg",
    "pet.svg",
    "quest.svg",
  ]) {
    assert.equal(
      fs.existsSync(new URL(`../public/demo/${file}`, import.meta.url)),
      false,
    );
  }
  assert.equal(
    fs.existsSync(new URL("../scripts/create-demo.mjs", import.meta.url)),
    false,
  );
});

test("invalid filter input is rejected without rewriting the user's text", () => {
  for (const query of [
    "lvmin=1.2",
    "limin=-1",
    "liimin=0.001",
    "lvmin=5&lvmax=2",
    "lvmin=1e3",
  ]) {
    const params = new URLSearchParams(query);
    assert.ok(rangeError(params));
    assert.equal(params.toString(), query);
  }
});

test("pagination normalizes invalid page input and handles no records", () => {
  assert.deepEqual(pageState(new URLSearchParams("page=99&size=10"), 0, "", [10, 20, 40]), {
    size: 10,
    page: 1,
    pages: 1,
    start: 0,
  });
  assert.equal(pageState(new URLSearchParams("page=2.5&size=11"), 17, "", [10, 20, 40]).page, 1);
  const original = pageState(new URLSearchParams("page=2&size=10"), 17, "", [10, 20, 40]);
  const resized = pageState(
    new URLSearchParams(`page=${Math.floor(original.start / 20) + 1}&size=20`),
    17,
    "",
    [10, 20, 40],
  );
  assert.ok(
    original.start >= resized.start &&
      original.start < resized.start + resized.size,
  );
});

test("search matches names only: an exact ID finds nothing, and same-name identities keep stable numeric order", () => {
  const anchor = items.find((item) => item.id === "84905009");
  assert.ok(anchor);
  assert.deepEqual(filterItems(items, new URLSearchParams({ q: anchor.id })), []);
  assert.deepEqual(filterItems(items, new URLSearchParams({ q: anchor.name })), [
    anchor,
  ]);
  assert.deepEqual(
    filterItems(items, new URLSearchParams({ q: "849050" })),
    [],
  );
  assert.equal(normalize(" AＢＣ "), "abc");
  const groups = new Map<string, typeof items>();
  for (const item of items) {
    const key = normalize(item.name);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  const sameName = [...groups.values()].find((group) => group.length > 1);
  assert.ok(
    sameName,
    "Producer fixture must cover duplicate names with distinct IDs",
  );
  const result = filterItems(
    items,
    new URLSearchParams({ q: ` ${sameName[0].name} ` }),
  );
  assert.deepEqual(
    result.slice(0, sameName.length).map((item) => item.id),
    sameName.map((item) => item.id),
  );
  assert.equal(new Set(result.map((item) => item.id)).size, result.length);
});

test("description and other retired search scopes never match", () => {
  const candidate = items.find(
    (item) =>
      item.search.scope === "included" &&
      item.description.status === "success" &&
      !normalize(item.name).includes(normalize(item.description.value)),
  );
  assert.ok(candidate);
  for (const extra of ["", "&desc=1", "&buff=1&setname=1"])
    assert.ok(
      !filterItems(
        items,
        new URLSearchParams(`q=${encodeURIComponent(candidate.description.value)}${extra}`),
      ).includes(candidate),
      extra,
    );
});

const searchable = items.filter((item) => item.search.scope === "included");
const ids = (list: Item[]) => list.map((item) => item.id);
const run = (list: Item[], query: string) =>
  ids(filterItems(list, new URLSearchParams(query)));
const allBags = "equipment,consumables,other,quests,pets";
// Category keys are percent-encoded segments, so the whole list is encoded once more.
const cats = (keys: string[]) => `cats=${encodeURIComponent(keys.join(","))}`;

test("items outside search never appear, with or without any filter; unknown scope only without a category", () => {
  const { document: other } = readFixture("items-v1-b");
  const all = [...items, ...other.items];
  const excluded = all.filter((item) => item.search.scope === "excluded");
  assert.ok(
    excluded.length >= 4,
    "fixtures cover housing, voucher, locator, seed",
  );
  for (const item of excluded) {
    assert.ok(!run(all, `q=${encodeURIComponent(item.name)}`).includes(item.id));
    assert.ok(!run(all, "").includes(item.id));
  }
  assert.equal(run(items, "").length, searchable.length);
  const unknown = other.items.find((item) => item.search.scope === "unknown")!;
  assert.ok(unknown);
  const byName = `q=${encodeURIComponent(unknown.name)}`;
  assert.ok(run(other.items, byName).includes(unknown.id));
  assert.ok(!run(other.items, `${byName}&cats=${allBags}`).includes(unknown.id));
});

test("category tree is bag > type > second layer from searchable items only", () => {
  const tree = categoryTree(items);
  assert.ok(!tree.map((node) => node.key).includes("housing"));
  assert.ok(tree.every((bag) => bag.children.length > 0));
  for (const item of searchable) {
    const keys = placementKeys(item);
    assert.ok(keys.length >= 2);
    const bag = tree.find((node) => node.key === keys[0])!;
    const type = bag.children.find((node) => node.key === keys[1])!;
    assert.ok(type, `${item.id} type present`);
    if (keys[2]) assert.ok(type.children.some((node) => node.key === keys[2]));
  }
  // Excluded types (locator, seed, housing) add no tree nodes.
  const text = JSON.stringify(tree);
  assert.ok(
    !text.includes("定位仪") &&
      !text.includes("种子") &&
      !text.includes("外壳"),
  );
  // The same second key under different types stays separate nodes.
  const equipment = tree.find((node) => node.key === "equipment")!;
  const seconds = equipment.children.flatMap((type) =>
    type.children.map((node) => node.key),
  );
  assert.equal(new Set(seconds).size, seconds.length);
  const shared = seconds.filter((key) => key.endsWith("/position%3A4"));
  assert.ok(shared.length > 1);
});

test("a ticked bag selects the same records as ticking each of its types", () => {
  const tree = categoryTree(items);
  for (const bag of tree) {
    const byBag = run(items, cats([bag.key]));
    const byTypes = run(items, cats(bag.children.map((type) => type.key)));
    assert.deepEqual(byBag, byTypes);
    assert.deepEqual(
      byBag,
      ids(searchable.filter((item) => item.placement.bag === bag.key)),
    );
    const ticked = toggleCategory(tree, [], bag.key);
    assert.deepEqual(ticked, [bag.key]);
    for (const type of bag.children)
      assert.equal(categoryState(ticked, type.key), "on");
  }
});

test("an item with no second layer is reached by its type but not by a sibling second layer", () => {
  const tree = categoryTree(items);
  const noSecond = searchable.find(
    (item) =>
      item.placement.bag === "equipment" &&
      item.placement.second.status !== "success",
  )!;
  assert.ok(
    noSecond,
    "fixture covers an equipment item without a second layer",
  );
  const typeKey = placementKeys(noSecond)[1];
  assert.ok(run(items, cats([typeKey])).includes(noSecond.id));
  const type = tree
    .find((node) => node.key === "equipment")!
    .children.find((node) => node.key === typeKey);
  for (const child of type?.children ?? [])
    assert.ok(!run(items, cats([child.key])).includes(noSecond.id));
});

test("stale or unknown category keys from old links are ignored, not an empty result", () => {
  assert.deepEqual(run(items, "cats=equipment/old-key,legacy"), run(items, ""));
  assert.deepEqual(
    activeCategories(items, new URLSearchParams("cats=legacy,equipment")),
    ["equipment"],
  );
  assert.deepEqual(
    run(items, "cats=legacy,equipment"),
    run(items, "cats=equipment"),
  );
});

test("initial-form filter touches only the equipment bag", () => {
  const equipment = searchable.filter(
    (item) => item.placement.bag === "equipment",
  );
  const others = searchable.filter(
    (item) => item.placement.bag !== "equipment",
  );
  const result = run(items, "initial=1");
  assert.deepEqual(
    result,
    ids(
      searchable.filter(
        (item) =>
          item.placement.bag !== "equipment" || item.initialForm.value === true,
      ),
    ),
  );
  assert.ok(others.every((item) => result.includes(item.id)));
  // success/false and missing never pass: missing is not treated as an initial form.
  assert.ok(equipment.some((item) => item.initialForm.status === "missing"));
  assert.ok(equipment.some((item) => item.initialForm.value === false));
  assert.ok(
    equipment
      .filter((item) => item.initialForm.value !== true)
      .every((item) => !result.includes(item.id)),
  );
  assert.deepEqual(run(items, "initial=0"), run(items, ""));
});

test("trade, storage and auction filter yes/no and keep unknown only for any", () => {
  for (const key of ["trade", "storage", "auction"] as const) {
    const yes = run(items, `${key}=1`),
      no = run(items, `${key}=0`);
    assert.deepEqual(
      yes,
      ids(searchable.filter((item) => item.states[key] === "yes")),
    );
    assert.deepEqual(
      no,
      ids(searchable.filter((item) => item.states[key] === "no")),
    );
    const unknown = searchable.filter((item) => item.states[key] === "unknown");
    assert.ok(unknown.length > 0);
    for (const item of unknown)
      assert.ok(
        !yes.includes(item.id) &&
          !no.includes(item.id) &&
          run(items, "").includes(item.id),
      );
  }
  assert.deepEqual(
    run(items, "trade=1&auction=1"),
    ids(
      searchable.filter(
        (item) => item.states.trade === "yes" && item.states.auction === "yes",
      ),
    ),
  );
});

test("destroy, auction category and other retired parameters never filter", () => {
  const base = run(items, "");
  for (const query of [
    "destroy=0",
    "destroy=1",
    "auctioncat=1&acat=x&source=unsupported",
    "buff=1&setname=1&state=empty&open-routes=obsolete",
    "initial=0&trade=2&storage=yes&auction=",
    "job=unsupported&lvmin=invalid&lvmax=0&liimin=-1&limin=1.5",
    "exact=0",
    "exact=x",
    "exact=1",
  ])
    assert.deepEqual(run(items, query), base, query);
});

// Contract-valid samples that mirror the H24 acceptance case. The producer fixture has no
// warrior and none of these IDs; real-package acceptance is tracked on wiki-data#1.
const template = items.find((item) => item.id === "84905009")!;
const warrior = { key: "class:warrior", label: "战士" };
const mage = { key: "class:mage", label: "法师" };
type Spec = {
  id: string;
  type?: [string, string];
  native?: string;
  second?: [string, string] | null;
  bag?: NonNullable<Item["placement"]["bag"]>;
  classes?: Item["requirements"]["classes"];
  level?: Item["requirements"]["level"];
  scope?: Item["search"];
};
const none: Item["requirements"]["classes"] = { status: "none", members: [] };
const required = (...members: { key: string; label: string }[]) =>
  ({ status: "required", members }) as Item["requirements"]["classes"];
const level = (value: number | null, status: "none" | "unknown" = "none") =>
  (value === null
    ? { status, value: null }
    : { status: "required", value }) as Item["requirements"]["level"];
function sample(spec: Spec): Item {
  const [typeKey, typeLabel] = spec.type ?? ["native:1:1", "战斗物品"];
  const bag = spec.bag ?? "equipment";
  const [major, minor] = typeKey.replace("native:", "").split(":");
  return {
    ...structuredClone(template),
    id: spec.id,
    name: `样本${spec.id}`,
    placement: {
      status: "success",
      nativeType: spec.native ?? `${major}/${minor}`,
      bag,
      typeKey,
      typeLabel,
      second: spec.second
        ? {
            status: "success",
            nodes: [{ key: spec.second[0], label: spec.second[1] }],
          }
        : { status: "none", nodes: [] },
    },
    search: spec.scope ?? { scope: "included", exclusion: null },
    initialForm:
      bag === "equipment"
        ? { status: "success", value: true }
        : { status: "not-applicable", value: null },
    requirements: {
      classes: spec.classes ?? none,
      level: spec.level ?? level(null),
      transcend1: { status: "none", value: null },
      transcend2: { status: "none", value: null },
    },
  };
}
const samples = [
  sample({ id: "10210612", second: ["position:2", "手套"], level: level(54) }),
  sample({ id: "10210613", second: ["position:2", "手套"], level: level(40) }),
  sample({
    id: "10210614",
    second: ["position:2", "手套"],
    level: level(null, "unknown"),
  }),
  sample({
    id: "80100602",
    second: ["kind:8", "爪"],
    classes: required(mage, warrior),
    level: level(56),
  }),
  sample({
    id: "80100603",
    second: ["kind:8", "爪"],
    classes: required(warrior),
    level: level(40),
  }),
  sample({
    id: "80100604",
    second: ["kind:8", "爪"],
    classes: required(mage),
    level: level(60),
  }),
  sample({
    id: "80100605",
    second: ["kind:8", "爪"],
    classes: { status: "unknown", members: [] },
    level: level(60),
  }),
  sample({ id: "200124", bag: "consumables", type: ["native:2:1", "消耗"] }),
  sample({
    id: "130117001",
    bag: "consumables",
    native: "2/3",
    type: ["native:2:1", "消耗"],
    scope: { scope: "excluded", exclusion: "beauty-voucher" },
  }),
  sample({
    id: "13000402",
    bag: "housing",
    type: ["native:6:0", "外壳"],
    scope: { scope: "excluded", exclusion: "housing-bag" },
  }),
].sort((a, b) => Number(a.id) - Number(b.id));

test("unticking below a ticked bag keeps its siblings, ticking above absorbs descendants", () => {
  const tree = categoryTree(samples);
  const equipment = tree.find((node) => node.key === "equipment")!;
  const type = equipment.children.find((node) => node.children.length > 1)!;
  const second = type.children[0];
  const split = toggleCategory(tree, ["equipment"], second.key);
  assert.ok(!split.includes("equipment") && !split.includes(second.key));
  assert.equal(categoryState(split, second.key), "off");
  assert.equal(categoryState(split, type.key), "partial");
  assert.equal(categoryState(split, "equipment"), "partial");
  for (const sibling of type.children.filter((node) => node !== second))
    assert.equal(categoryState(split, sibling.key), "on");
  // Splitting must not widen or narrow anything else.
  const searchableSamples = samples.filter(
    (item) => item.search.scope === "included",
  );
  assert.deepEqual(
    run(samples, cats(split)),
    ids(
      searchableSamples.filter(
        (item) =>
          item.placement.bag === "equipment" &&
          !placementKeys(item).includes(second.key),
      ),
    ),
  );
  assert.deepEqual(toggleCategory(tree, split, "equipment"), ["equipment"]);
  assert.deepEqual(toggleCategory(tree, ["equipment"], "equipment"), []);
  assert.deepEqual(toggleCategory(tree, split, second.key), [
    ...split.filter((key) => !key.startsWith(`${second.key}/`)),
    second.key,
  ]);
  // Unticking a whole type below a ticked bag keeps every other type ticked.
  const lone = toggleCategory(tree, ["equipment"], type.key);
  assert.equal(categoryState(lone, type.key), "off");
  for (const other of equipment.children.filter((node) => node !== type))
    assert.equal(categoryState(lone, other.key), "on");
});

test("sample items are contract-valid", () => {
  assert.doesNotThrow(() =>
    assertDocument("items", { formatVersion: "items-v2", items: samples }),
  );
});

test("H24 acceptance 3: warrior at level >= 50, default and exact", () => {
  const base = "job=class%3Awarrior&lvmin=50";
  const normal = run(samples, base);
  assert.deepEqual(normal, ["200124", "10210612", "80100602"]);
  const exact = run(samples, `${base}&exact=1`);
  assert.deepEqual(exact, ["80100602"]);
  // Level 40 warrior gear (80100603) is out in both modes; unknown never matches.
  for (const result of [normal, exact])
    for (const id of [
      "80100603",
      "10210613",
      "10210614",
      "80100604",
      "80100605",
    ])
      assert.ok(!result.includes(id), id);
});

test("unknown requirements appear only when the filter is any", () => {
  assert.ok(run(samples, "").includes("10210614"));
  assert.ok(run(samples, "").includes("80100605"));
  assert.ok(run(samples, "exact=1").includes("10210614"));
  assert.ok(!run(samples, "lvmax=100").includes("10210614"));
  assert.ok(!run(samples, "job=class%3Awarrior").includes("80100605"));
  assert.ok(!run(samples, "job=class%3Awarrior&exact=1").includes("80100605"));
});

test("level ranges include both ends, single ends constrain one side, none passes unless exact", () => {
  assert.deepEqual(run(samples, "lvmin=54&lvmax=56"), [
    "200124",
    "10210612",
    "80100602",
  ]);
  assert.deepEqual(run(samples, "lvmin=54&lvmax=56&exact=1"), [
    "10210612",
    "80100602",
  ]);
  assert.deepEqual(run(samples, "lvmax=40&exact=1"), ["10210613", "80100603"]);
  assert.deepEqual(run(samples, "lvmin=56&lvmax=56&exact=1"), ["80100602"]);
});

test("transcend ranges and exact apply to their own field, all bags", () => {
  const withTranscend = samples.map((item) =>
    item.id === "200124"
      ? ({
          ...item,
          requirements: {
            ...item.requirements,
            transcend1: { status: "required", value: 3 },
            transcend2: { status: "required", value: 2.5 },
          },
        } as Item)
      : item,
  );
  assert.deepEqual(run(withTranscend, "limin=3&limax=3&exact=1"), ["200124"]);
  assert.deepEqual(run(withTranscend, "liimin=2.5&liimax=2.5&exact=1"), [
    "200124",
  ]);
  assert.deepEqual(run(withTranscend, "liimin=2.51&exact=1"), []);
  // Without exact, items that have no transcend requirement stay.
  assert.ok(run(withTranscend, "limin=5").includes("10210612"));
  assert.ok(!run(withTranscend, "limin=5").includes("200124"));
});

test("an invalid or inverted level field is ignored while its message stays", () => {
  const params = new URLSearchParams("lvmin=60&lvmax=50");
  assert.ok(rangeError(params));
  assert.equal(params.toString(), "lvmin=60&lvmax=50");
  assert.deepEqual(run(samples, "lvmin=60&lvmax=50"), run(samples, ""));
  assert.deepEqual(
    run(samples, "lvmin=60&lvmax=50&limin=3"),
    run(samples, "limin=3"),
  );
});

test("H24 acceptance 4: the equipment bag equals its seven types and housing is absent", () => {
  const types: [string, string][] = [
    ["native:1:1", "战斗物品"],
    ["native:1:2", "时装"],
    ["native:1:3", "特效物品"],
    ["native:1:4", "宝石"],
    ["native:1:5", "觉醒石"],
    ["native:1:6", "圣石"],
    ["native:1:22", "傀儡时装包"],
  ];
  const world = [
    ...types.map(([key, label], index) =>
      sample({ id: String(1000 + index), type: [key, label] }),
    ),
    sample({ id: "2000", bag: "consumables", type: ["native:2:1", "消耗"] }),
    sample({
      id: "2001",
      bag: "housing",
      type: ["native:6:1", "家具"],
      scope: { scope: "excluded", exclusion: "housing-bag" },
    }),
    sample({
      id: "2002",
      bag: "consumables",
      native: "2/3",
      type: ["native:2:1", "消耗"],
      scope: { scope: "excluded", exclusion: "beauty-voucher" },
    }),
  ];
  assert.doesNotThrow(() =>
    assertDocument("items", { formatVersion: "items-v2", items: world }),
  );
  const tree = categoryTree(world);
  assert.deepEqual(
    tree.map((node) => node.key),
    ["equipment", "consumables"],
  );
  const equipment = tree[0];
  assert.equal(equipment.children.length, 7);
  assert.deepEqual(
    equipment.children.map((node) => node.label),
    types.map(([, label]) => label),
  );
  assert.equal(
    tree[1].children.length,
    1,
    "consumables hold only searchable 消耗",
  );
  const byBag = run(world, cats(["equipment"]));
  assert.deepEqual(
    byBag,
    run(world, cats(equipment.children.map((node) => node.key))),
  );
  assert.equal(byBag.length, 7);
  assert.deepEqual(run(world, "cats=housing"), run(world, ""));
  assert.ok(
    !run(world, "").includes("2001") && !run(world, "").includes("2002"),
  );
});

test("class options list every member once, in key order", () => {
  assert.deepEqual(
    classOptions(samples),
    [warrior, mage].sort((a, b) => a.key.localeCompare(b.key)),
  );
  assert.deepEqual(classOptions([]), []);
  const fixtureClasses = classOptions(items);
  assert.ok(fixtureClasses.length > 0);
  assert.equal(
    new Set(fixtureClasses.map((option) => option.key)).size,
    fixtureClasses.length,
  );
});

test("page buttons: no ellipsis up to 5 pages, otherwise first, last and the current neighbours", () => {
  assert.deepEqual(pageWindow(1, 1), [1]);
  assert.deepEqual(pageWindow(3, 4), [1, 2, 3, 4]);
  assert.deepEqual(pageWindow(5, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(pageWindow(1, 6), [1, 2, 3, null, 6]);
  assert.deepEqual(pageWindow(1, 3513), [1, 2, 3, null, 3513]);
  assert.deepEqual(pageWindow(3513, 3513), [1, null, 3511, 3512, 3513]);
  // 只隔一页时直接画出那一页，不用省略号占位。
  assert.deepEqual(pageWindow(3, 6), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(pageWindow(4, 6), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(pageWindow(4, 8), [1, 2, 3, 4, 5, null, 8]);
  assert.deepEqual(pageWindow(6, 6), [1, null, 4, 5, 6]);
  assert.deepEqual(pageWindow(50, 100), [1, null, 49, 50, 51, null, 100]);
  for (let pages = 1; pages <= 5; pages++)
    for (let page = 1; page <= pages; page++)
      assert.ok(!pageWindow(page, pages).includes(null));
});

test("the condition count treats the category selection as one and ignores stale values", () => {
  const count = (query: string) => filterCount(items, new URLSearchParams(query));
  assert.equal(count(""), 0);
  assert.equal(count("cats=equipment"), 1);
  assert.equal(count("cats=equipment,consumables"), 1);
  assert.equal(count("cats=legacy,old%2Fpath"), 0);
  assert.equal(count("job=gone&exact=maybe&trade=maybe"), 0);
  assert.equal(count("lvmin=300&limax=3&trade=1&storage=0&initial=1&exact=1"), 6);
  assert.equal(count("cats=equipment&lvmin=300&job=" + encodeURIComponent(classOptions(items)[0].key)), 3);
});

test("range errors are reported per field and never rewrite the input", () => {
  const params = new URLSearchParams("lvmin=60&lvmax=50&limin=x&liimin=1.234");
  const errors = rangeErrors(params);
  assert.deepEqual(Object.keys(errors).sort(), ["li", "lii", "lv"]);
  assert.match(errors.lv!, /最低值不能大于最高值/);
  assert.equal(params.toString(), "lvmin=60&lvmax=50&limin=x&liimin=1.234");
  assert.deepEqual(rangeErrors(new URLSearchParams("lvmin=1&lvmax=2")), {});
});

test("the category path starts at the item type, skips unnamed layers and never writes the bag", () => {
  const path = (id: string) => categoryPath(items.find((item) => item.id === id)!);
  assert.equal(path("84905009"), "战斗物品 / 武器 / 雨伞");
  assert.equal(path("751601"), "时装 / 上衣");
  assert.equal(path("9776001"), "战斗物品 / 武器");
  assert.equal(path("1044408"), "消耗");
  assert.equal(path("1986300"), "怪物图鉴");
  for (const item of items) assert.ok(!categoryPath(item).includes("装备栏"));
});

test("道具图鉴每页条数：默认 24，可选 24／48／96，旧链接的 10／20／40 按 24 处理", () => {
  assert.deepEqual(PAGE_SIZES, [24, 48, 96]);
  const sizeOf = (query: string) => pageState(new URLSearchParams(query), 500, "", PAGE_SIZES);
  assert.equal(sizeOf("").size, 24);
  for (const old of [10, 20, 40]) assert.equal(sizeOf(`size=${old}`).size, 24);
  assert.equal(sizeOf("size=48").size, 48);
  assert.equal(sizeOf("size=96").size, 96);
  const second = sizeOf("page=2&size=10");
  assert.deepEqual([second.page, second.pages, second.start], [2, 21, 24]);
});

test("filterItems returns the same array while only item, tab or page change, and refilters on any filter change", () => {
  const list = [...items];
  const base = new URLSearchParams("q=a&cats=equipment&lvmin=1&trade=1");
  const first = filterItems(list, base);
  for (const extra of ["item=84905009", "tab=set", "page=3", "size=48", "item=1&tab=enchant&page=2"]) {
    const params = new URLSearchParams(`${base}&${extra}`);
    assert.equal(filterItems(list, params), first, extra);
  }
  for (const change of ["q=b", "exact=1", "job=1", "cats=consumables", "lvmax=9", "limin=1", "liimax=2", "storage=0", "auction=1", "initial=1"]) {
    const params = new URLSearchParams(base);
    const [key, value] = change.split("=");
    params.set(key!, value!);
    const result = filterItems(list, params);
    assert.notEqual(result, first, change);
    assert.deepEqual(result, filterItems([...list], params), change);
  }
  // Another items array (a new release) never reuses a result.
  assert.notEqual(filterItems([...list], base), first);
  assert.deepEqual(filterItems([...list], base), first);
});

test("derived lists are computed once per items array and per tree", () => {
  const list = [...items];
  assert.equal(classOptions(list), classOptions(list));
  assert.equal(categoryTree(list), categoryTree(list));
  assert.equal(categoryTrails(categoryTree(list)), categoryTrails(categoryTree(list)));
  assert.deepEqual(categoryTree([...list]), categoryTree(list));
});
