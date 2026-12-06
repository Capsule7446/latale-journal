import test from "node:test";
import assert from "node:assert/strict";
import { normalize, pageState } from "../src/catalog.ts";
import {
  currentCategory,
  groupLabelText,
  isNumericQuery,
  isPagedList,
  isWikiNamed,
  labelSourceText,
  needsSearchAux,
  openingCategory,
  questsOf,
  searchCategory,
} from "../src/quests/quest-catalog.ts";
import { slice } from "./fixtures/quests-v1/package.ts";

// Real producer rows (scope producer-test-subset), the same ones the browser tests serve.
const { categories, questIndex: index, quests, chains, items } = slice.collections;
const aux = { chains, items };
const category = (key: string) => categories.find((row) => row.key === key)!;
const ids = (rows: { id: number }[]) => rows.map((row) => row.id);
const itemName = new Map(items.map((item) => [item.id, item.name]));
const questById = new Map(quests.map((quest) => [quest.id, quest]));

test("18 categories in table order; only 主线、支线、每日 carry game text, the rest are Wiki-named", () => {
  assert.equal(categories.length, 18);
  assert.deepEqual(categories.map((row) => row.id), Array.from({ length: 18 }, (_, i) => i + 1));
  assert.deepEqual(
    categories.filter((row) => !isWikiNamed(row)).map((row) => row.label),
    ["主线", "支线", "每日"],
  );
  assert.equal(labelSourceText(category("main")), "游戏原文（字符串 2300101）");
  assert.equal(labelSourceText(category("normal")), "Wiki 定名");
  assert.deepEqual(
    categories.filter(isPagedList).map((row) => row.key),
    ["everyday", "field", "tutorial", "normal"],
  );
  // an unknown or missing key opens the first category (主线)
  assert.equal(currentCategory(categories, null)!.key, "main");
  assert.equal(currentCategory(categories, "nope")!.key, "main");
  assert.equal(currentCategory(categories, "field")!.key, "field");
});

test("an unresolved reference is counted apart from members, never as a member", () => {
  const everyday = category("everyday");
  assert.equal(everyday.unresolvedReferenceCount, 46);
  assert.equal(questsOf(index, everyday).length, everyday.memberCount);
  // point missions are not QUEST identities: no quest rows for their categories
  assert.deepEqual(questsOf(index, category("awakenPoint1")), []);
});

test("directory labels: 章缺失 is its own word, never a neighbour's or an invented name", () => {
  assert.equal(groupLabelText({ state: "text", value: "章名" }), "章名");
  assert.equal(groupLabelText({ state: "chapter_row_missing", value: null }), "章缺失");
  assert.equal(groupLabelText({ state: "unnamed", value: null }), "未命名");
  const side = slice.collections.catalogs.find((row) => row.id === 2)!;
  const missing = side.groups.filter((g) => g.label.state === "chapter_row_missing");
  assert.ok(missing.length > 0);
  assert.ok(missing.every((g) => g.kind === "chapter" && g.children.length > 0));
});

test("an all-digit query is an exact quest number inside the category only", () => {
  const normal = category("normal");
  const members = questsOf(index, normal);
  const target = members[Math.floor(members.length / 2)];
  assert.deepEqual(ids(searchCategory(index, normal, String(target.id))), [target.id]);
  // full-width digits and surrounding spaces normalise to the same number
  const wide = ` ${String(target.id).replace(/\d/g, (d) => String.fromCharCode(0xff10 + Number(d)))} `;
  assert.deepEqual(ids(searchCategory(index, normal, wide)), [target.id]);
  // a prefix of the number is not a hit, and the number is not searched in other categories
  assert.deepEqual(searchCategory(index, normal, String(target.id).slice(0, -1)), []);
  assert.deepEqual(searchCategory(index, category("field"), String(target.id)), []);
  assert.equal(isNumericQuery("12a"), false);
  assert.equal(needsSearchAux("123"), false);
  assert.equal(needsSearchAux("  "), false);
  assert.equal(needsSearchAux("名字"), true);
  // digits never match names that merely contain them
  const digitName = members.find((row) => /\d/.test(row.name));
  if (digitName) {
    const digits = digitName.name.match(/\d+/)![0];
    assert.ok(searchCategory(index, normal, digits).every((row) => String(row.id) === digits));
  }
});

test("same name, different numbers: every one is listed, whole-name match first, then ascending number", () => {
  let checked = 0;
  for (const key of ["everyday", "field", "tutorial", "normal"]) {
    const members = questsOf(index, category(key));
    const count = new Map<string, number[]>();
    for (const row of members) count.set(row.name, [...(count.get(row.name) ?? []), row.id]);
    const twin = [...count].find(([, list]) => list.length > 1);
    if (!twin) continue;
    checked++;
    const [name, list] = twin;
    const found = searchCategory(index, category(key), name, aux);
    const whole = found.filter((row) => normalize(row.name) === normalize(name));
    assert.deepEqual(ids(whole), list, `${key}: all same-name quests are kept apart`);
    // whole-name matches lead; the rest keep ascending number
    const head = found.slice(0, whole.length);
    assert.deepEqual(ids(head), list);
    const rest = ids(found.slice(whole.length));
    assert.deepEqual(rest, [...rest].sort((a, b) => a - b));
  }
  assert.ok(checked > 0, "fixture has same-name quests with different numbers");
});

test("ordering holds for a partial name too: exact names first, then ascending number", () => {
  const normal = category("normal");
  const members = questsOf(index, normal);
  // a name that is part of other names: pick the shortest name with at least two containing it
  const word = members
    .map((row) => row.name)
    .filter((name) => name.length >= 2 && members.filter((r) => r.name.includes(name)).length > 1)
    .sort((a, b) => a.length - b.length)[0];
  assert.ok(word, "fixture has a name that other names contain");
  const found = searchCategory(index, normal, word, aux);
  const exact = found.filter((row) => normalize(row.name) === normalize(word));
  assert.deepEqual(ids(found.slice(0, exact.length)), ids(exact));
  const rest = ids(found.slice(exact.length));
  assert.deepEqual(rest, [...rest].sort((a, b) => a - b));
  assert.ok(found.length > exact.length);
});

test("case and width are normalised for the query only; names keep their original text", () => {
  const normal = category("normal");
  const latin = questsOf(index, normal).find((row) => /[A-Za-z]{3}/.test(row.name));
  assert.ok(latin, "fixture has a quest name with Latin letters");
  const letters = latin.name.match(/[A-Za-z]{3,}/)![0];
  const upper = searchCategory(index, normal, letters.toUpperCase(), aux);
  const lower = searchCategory(index, normal, letters.toLowerCase(), aux);
  assert.deepEqual(ids(upper), ids(lower));
  assert.ok(ids(upper).includes(latin.id));
  assert.ok(upper.some((row) => row.name === latin.name), "the row shows the original spelling");
});

test("actual reward item names hit; submission materials and goals do not", () => {
  const normal = category("normal");
  const names = new Set(index.map((row) => normalize(row.name)));
  const nameHas = (text: string) => [...names].some((name) => name.includes(normalize(text)));
  const rewarded = (questId: number) => new Set(index.find((r) => r.id === questId)!.rewardItemIds);
  // reward: a quest whose reward item name appears in no quest name
  const rewardHit = questsOf(index, normal).find((row) =>
    row.rewardItemIds.some((id) => itemName.get(id) && !nameHas(itemName.get(id)!)),
  );
  assert.ok(rewardHit, "fixture has a quest rewarding an item that is named in no quest");
  const rewardItem = rewardHit.rewardItemIds.find((id) => itemName.get(id) && !nameHas(itemName.get(id)!))!;
  const hits = searchCategory(index, normal, itemName.get(rewardItem)!, aux);
  assert.ok(ids(hits).includes(rewardHit.id));
  assert.ok(hits.every((row) => row.rewardItemIds.some((id) => normalize(itemName.get(id) ?? "").includes(normalize(itemName.get(rewardItem)!)))));

  // consumption: an item that quest consumes but never rewards, named in no quest and rewarded by nobody it matches
  const rewardNames = new Set([...index.flatMap((row) => row.rewardItemIds)].map((id) => normalize(itemName.get(id) ?? "")));
  const rewardHas = (text: string) => [...rewardNames].some((name) => name.includes(normalize(text)));
  for (const quest of quests) {
    if (!quest.categories.includes(18)) continue;
    for (const entry of quest.consumption) {
      if (entry.item.state !== "resolved") continue;
      const name = itemName.get(entry.item.id);
      if (!name || nameHas(name) || rewardHas(name)) continue;
      assert.deepEqual(searchCategory(index, normal, name, aux), [], `consumed material "${name}" must not hit`);
      assert.ok(!rewarded(quest.id).has(entry.item.id));
      // goal items likewise
      const goal = quest.goals.items.find((g) => g.kind === "holdItem" || g.kind === "useItem");
      if (goal && "item" in goal) {
        const goalName = itemName.get(goal.item.id);
        if (goalName && !nameHas(goalName) && !rewardHas(goalName))
          assert.deepEqual(searchCategory(index, normal, goalName, aux), []);
      }
      return;
    }
  }
  assert.fail("fixture has a quest consuming an item no quest name or reward matches");
});

test("a name in the same quest chain hits, but only inside the chosen category", () => {
  const cats = new Map(categories.map((row) => [row.id, row]));
  for (const chain of chains) {
    const members = chain.nodes.map((id) => questById.get(id)!);
    for (const holder of members) {
      const other = members.find(
        (member) =>
          member.id !== holder.id &&
          !holder.name.includes(member.name) &&
          members.filter((m) => m.name.includes(member.name)).length === 1 &&
          member.name.length >= 3,
      );
      if (!other) continue;
      const owner = cats.get(holder.categories[0])!;
      const found = searchCategory(index, owner, other.name, aux);
      assert.ok(ids(found).includes(holder.id), `${holder.id} is found through chain member ${other.id}`);
      assert.ok(found.every((row) => row.categories.includes(owner.id)), "hits stay inside the category");
      // a category the holder does not belong to never lists it
      const elsewhere = categories.find((row) => row.memberKind === "quest" && !holder.categories.includes(row.id))!;
      assert.ok(!ids(searchCategory(index, elsewhere, other.name, aux)).includes(holder.id));
      return;
    }
  }
  assert.fail("fixture has a chain with a uniquely named member");
});

test("text search without the chain and item dictionaries is refused, not answered from the index alone", () => {
  assert.throws(() => searchCategory(index, category("normal"), "任务"), RangeError);
  assert.equal(searchCategory(index, category("normal"), "").length, category("normal").memberCount);
});

test("switching category or query returns to page one; sizes are 10 / 20 / 40", () => {
  const params = new URLSearchParams("qpage=3&qsize=20");
  assert.deepEqual(pageState(params, 100, "q", [10, 20, 40]), { size: 20, page: 3, pages: 5, start: 40 });
  assert.equal(pageState(new URLSearchParams("qsize=7"), 100, "q", [10, 20, 40]).size, 10);
  assert.equal(pageState(new URLSearchParams("qpage=99"), 25, "q", [10, 20, 40]).page, 3);
  assert.equal(pageState(new URLSearchParams(), 25, "q", [10, 20, 40]).page, 1);
});

test("道具跳到任务：打开所属大类中表序最前的一个，与任务自带的大类顺序无关", () => {
  const key = (categoryIds: number[]) => openingCategory(categories, { categories: categoryIds })?.key;
  assert.equal(key([2]), "side");
  assert.equal(key([18, 2]), "side");
  assert.equal(key([2, 18]), "side");
  assert.equal(key([18, 14, 1]), "main");
  // 子集里 18 个大类都在表里；任务的大类在表里一个也找不到时没有可打开的大类，不改开别的
  assert.equal(key([99]), undefined);
  assert.equal(key([]), undefined);
});
