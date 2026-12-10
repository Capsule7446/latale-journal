import test from "node:test";
import assert from "node:assert/strict";
import {
  activityLine,
  NONE_OPEN,
  browsePosition,
  cardsOf,
  chestLines,
  itemRefText,
  kindWord,
  leavesOf,
  membersTotal,
  neighbours,
  nodeName,
  openCards,
  parseStopKey,
  pointGoalText,
  searchDirectory,
  searchPointMissions,
  stopKey,
  stopsOf,
  toggleCard,
} from "../src/quests/directory-model.ts";
import { isDirectory, isPointList, questsOf, searchCategory } from "../src/quests/quest-catalog.ts";
import { slice } from "./fixtures/quests-v1/package.ts";

// Real producer rows (scope producer-test-subset), the same ones the browser tests serve.
const { categories, catalogs, questIndex: index, chains, items, pointMissions, activeChests } =
  slice.collections;
const aux = { chains, items };
const category = (key: string) => categories.find((row) => row.key === key)!;
const catalogOf = (key: string) => catalogs.find((row) => row.id === category(key).id)!;
const itemNames = new Map(items.map((item) => [item.id, item.name]));
const ids = (rows: { questId: number }[]) => rows.map((row) => row.questId);

test("directory categories are the ones whose browse is catalog or chainOrder; point lists are apart", () => {
  assert.deepEqual(
    categories.filter(isDirectory).map((row) => row.key),
    ["main", "side", "class1", "class2", "awaken", "partner", "legend1", "legend2", "relic", "ultra", "activity"],
  );
  assert.deepEqual(
    categories.filter(isPointList).map((row) => row.key),
    ["awakenPoint1", "awakenPoint2", "ultraPoint"],
  );
  // every directory category has its catalogs row in this package, and no other category has one
  assert.deepEqual(
    catalogs.map((row) => row.id),
    categories.filter(isDirectory).map((row) => row.id),
  );
});

test("a directory lists exactly the category's quests: every member once per leaf, none invented", () => {
  for (const row of categories.filter(isDirectory)) {
    const catalog = catalogOf(row.key);
    const listed = new Set(stopsOf(catalog).map((stop) => stop.questId));
    const members = new Set(questsOf(index, row).map((quest) => quest.id));
    assert.deepEqual([...listed].sort((a, b) => a - b), [...members].sort((a, b) => a - b), row.key);
    assert.equal(members.size, row.memberCount, row.key);
    // inside one leaf a quest is unique (stop keys never collide)
    const keys = stopsOf(catalog).map((stop) => stop.key);
    assert.equal(new Set(keys).size, keys.length, row.key);
  }
});

test("reading order is the package order: group, sub-group, member; sub-groups hold the members", () => {
  const main = catalogOf("main");
  const leaves = leavesOf(main);
  assert.equal(leaves[0].path, "0.0");
  assert.deepEqual(
    leaves.map((leaf) => leaf.path),
    main.groups.flatMap((group, g) => group.children.map((_, c) => `${g}.${c}`)),
  );
  assert.equal(
    stopsOf(main).length,
    main.groups.reduce((sum, group) => sum + membersTotal(group), 0),
  );
  // a group without sub-groups is its own leaf and has no child index
  const partner = leavesOf(catalogOf("partner"));
  assert.deepEqual(partner.map((leaf) => [leaf.path, leaf.childIndex]), [["0", null]]);
  // two-level categories never hang members on the group itself
  for (const key of ["main", "side", "legend1", "legend2", "activity"])
    for (const group of catalogOf(key).groups) {
      assert.ok(group.children.length > 0, key);
      assert.equal(group.members.length, 0, key);
    }
});

test("上一项／下一项: neighbours in reading order, across sections, none at the ends", () => {
  const main = catalogOf("main");
  const stops = stopsOf(main);
  const middle = stops[7];
  const around = neighbours(stops, middle.key)!;
  assert.equal(around.previous, stops[6]);
  assert.equal(around.next, stops[8]);
  // the last quest of one section is followed by the first of the next one
  const first = leavesOf(main)[0];
  const lastOfFirst = stops[first.members.length - 1];
  assert.equal(neighbours(stops, lastOfFirst.key)!.next, stops[first.members.length]);
  assert.notEqual(stops[first.members.length].path, lastOfFirst.path);
  assert.equal(neighbours(stops, stops[0].key)!.previous, undefined);
  assert.equal(neighbours(stops, stops.at(-1)!.key)!.next, undefined);
  assert.equal(neighbours(stops, "9.9:1"), undefined);
});

test("stop keys round-trip and reject anything that is not a position", () => {
  assert.equal(stopKey("2.5", 901000003), "2.5:901000003");
  assert.deepEqual(parseStopKey("2.5:901000003"), { path: "2.5", questId: 901000003 });
  assert.deepEqual(parseStopKey("0:7"), { path: "0", questId: 7 });
  for (const bad of [null, "", "7", "a:1", "1.2.3:4", "1:x", "1:", ":1", "-1:2"])
    assert.equal(parseStopKey(bad), null, String(bad));
});

test("search 希丽斯之弓 in 主线: only the quest that really rewards it, group counts = rows under them", () => {
  const main = category("main");
  const hits = new Set(searchCategory(index, main, "希丽斯之弓", aux).map((row) => row.id));
  assert.deepEqual([...hits], [901000003]);
  const view = searchDirectory(catalogOf("main"), hits);
  assert.equal(view.rows, 1);
  assert.equal(view.groups.length, 1);
  const [group] = view.groups;
  assert.equal(group.count, 1);
  assert.equal(group.sections.length, 1);
  assert.equal(group.sections[0].leaf.path, "0.0");
  assert.deepEqual(ids(group.sections[0].members), [901000003]);
  // a word only in a quest's goals or materials is not an item name, so it does not match
  assert.deepEqual(searchCategory(index, main, "希丽斯之弓不存在", aux), []);
});

test("every group count equals the rows listed under it, for every directory and several queries", () => {
  for (const row of categories.filter(isDirectory)) {
    const members = questsOf(index, row);
    const sample = [members[0], members[Math.floor(members.length / 2)], members.at(-1)!];
    for (const quest of sample) {
      const hits = new Set(searchCategory(index, row, String(quest.id), aux).map((hit) => hit.id));
      assert.ok(hits.has(quest.id), row.key);
      const view = searchDirectory(catalogOf(row.key), hits);
      let rows = 0;
      for (const group of view.groups) {
        const listed = group.sections.reduce((sum, section) => sum + section.members.length, 0);
        assert.equal(group.count, listed, `${row.key} group ${group.groupIndex}`);
        assert.ok(group.sections.every((section) => section.members.length > 0));
        rows += listed;
      }
      assert.equal(view.rows, rows, row.key);
      // no hit is dropped: each hit shows at least once
      const shown = new Set(view.groups.flatMap((g) => g.sections.flatMap((s) => ids(s.members))));
      assert.deepEqual([...shown].sort(), [...hits].sort(), row.key);
    }
  }
});

test("a quest listed under several groups is one row in each, and the counts follow rows", () => {
  const legend = category("legend1");
  const catalog = catalogOf("legend1");
  const shared = stopsOf(catalog).find(
    (stop) => stopsOf(catalog).filter((other) => other.questId === stop.questId).length > 1,
  )!;
  const copies = stopsOf(catalog).filter((stop) => stop.questId === shared.questId);
  assert.ok(copies.length > 1);
  const view = searchDirectory(catalog, new Set([shared.questId]));
  assert.equal(view.rows, copies.length);
  assert.equal(new Set(copies.map((stop) => stop.key)).size, copies.length);
  // the category member count is the distinct quests, not the rows
  assert.equal(questsOf(index, legend).length, legend.memberCount);
  assert.ok(stopsOf(catalog).length > legend.memberCount);
});

test("browse position: anything out of range or malformed opens the first group and sub-group", () => {
  const main = catalogOf("main");
  assert.deepEqual(browsePosition(main, null, null), { groupIndex: 0, childIndex: 0 });
  assert.deepEqual(browsePosition(main, "1", "1"), { groupIndex: 1, childIndex: 1 });
  assert.deepEqual(browsePosition(main, "99", "99"), { groupIndex: 0, childIndex: 0 });
  assert.deepEqual(browsePosition(main, "1", "99"), { groupIndex: 1, childIndex: 0 });
  assert.deepEqual(browsePosition(main, "x", "-1"), { groupIndex: 0, childIndex: 0 });
  assert.deepEqual(browsePosition(main, "1.5", "1e1"), { groupIndex: 0, childIndex: 0 });
  assert.deepEqual(browsePosition(catalogOf("partner"), "3", "2"), { groupIndex: 0, childIndex: null });
});

test("folded cards: the group's leaves that hold members; the first two are open until the URL says otherwise", () => {
  const main = catalogOf("main");
  const cards = cardsOf(main, 0);
  assert.deepEqual(
    cards.map((card) => card.path),
    leavesOf(main).filter((leaf) => leaf.groupIndex === 0 && leaf.members.length > 0).map((leaf) => leaf.path),
  );
  assert.ok(cards.length > 2);
  // no qopen: the first two cards
  assert.deepEqual([...openCards(null, cards, null)], ["0.0", "0.1"]);
  // qopen lists leaf paths; unknown paths (another chapter's, garbage) are ignored
  assert.deepEqual([...openCards("0.2,1.0,zz", cards, null)], ["0.2"]);
  // "-" is every card folded, not a missing value
  assert.deepEqual([...openCards(NONE_OPEN, cards, null)], []);
  // the card of the selected position is always open
  assert.deepEqual([...openCards(NONE_OPEN, cards, "0.3")].sort(), ["0.3"]);
  assert.deepEqual([...openCards(null, cards, "0.4")].sort(), ["0.0", "0.1", "0.4"]);
  // opening and folding write the value back in card order
  const open = openCards(null, cards, null);
  assert.equal(toggleCard(open, cards, "0.4", true), "0.0,0.1,0.4");
  assert.equal(toggleCard(open, cards, "0.0", false), "0.1");
  assert.equal(toggleCard(new Set(["0.1"]), cards, "0.1", false), NONE_OPEN);
  // a group without sub-groups has no cards: its rows are listed directly
  assert.equal(cardsOf(catalogOf("partner"), 0).length, 1);
  assert.equal(leavesOf(catalogOf("partner"))[0].childIndex, null);
});

test("group labels: game text as is, 章缺失 on its own, unnamed ones by what the package carries", () => {
  const side = catalogOf("side");
  const missing = side.groups.find((group) => group.label.state === "chapter_row_missing")!;
  const name = nodeName(missing, 2);
  assert.equal(name.text, `第 ${missing.number} 章 · 章缺失`);
  assert.equal(name.wikiNamed, false);
  assert.equal(nodeName(side.groups[0], 1).text, "NEVER");
  assert.equal(nodeName(side.groups[0], 1).wikiNamed, false);
  // 活跃 kinds are Wiki-named (the label says so); level bands are described by their numbers
  const activity = catalogOf("activity").groups[0];
  assert.equal(nodeName(activity, 1).text, "副本／野外讨伐");
  assert.equal(nodeName(activity, 1).wikiNamed, true);
  const band = activity.children[0];
  assert.deepEqual(nodeName(band, 1), {
    text: `等级 ${band.levelBand!.minLv}–${band.levelBand!.maxLv}`,
    wikiNamed: false,
    // the raw IsULV flag is evidence, not界面 text: it stays out of the label
    detail: null,
  });
  // legend classes and awakening routes: class ids, never an invented class name
  const legend = catalogOf("legend1").groups[0];
  assert.equal(nodeName(legend, 1).text, `职业 #${legend.classIds.join("、")}`);
  const route = catalogOf("awaken").groups[0];
  assert.equal(nodeName(route, 1).text, "开启路线 1");
  assert.match(nodeName(route, 1).detail!, new RegExp(`^适用职业编号（${route.classIds.length}）：`));
  assert.equal(nodeName(catalogOf("class2").groups[0], 1).text, "任务链顺序");
  assert.equal(nodeName(catalogOf("partner").groups[0], 1).text, "卡勒迪安");
  assert.equal(kindWord.activityKind, "活跃种类");
});

test("一转／二转: chain order with the direct follow-up marked and still a member", () => {
  const class2 = catalogOf("class2");
  const stops = stopsOf(class2);
  assert.equal(stops.length, category("class2").memberCount);
  assert.deepEqual(
    stops.filter((stop) => stop.member.role === "followUp").map((stop) => stop.questId).length,
    1,
  );
  assert.equal(stops.at(-1)!.member.role, "followUp");
  assert.equal(stopsOf(catalogOf("class1")).length, 1);
});

test("活跃 rows carry the title and both raw values, unchanged", () => {
  const stop = stopsOf(catalogOf("activity"))[0];
  const line = activityLine(stop.member)!;
  assert.equal(line.title, stop.member.activity!.title);
  assert.equal(line.value, stop.member.activity!.activityValueRaw);
  assert.equal(line.weight, stop.member.activity!.randomWeightRaw);
  assert.equal(activityLine(stopsOf(catalogOf("main"))[0].member), null);
});

test("chest boxes: items by name, null fields left out and never printed as 0", () => {
  const box = activeChests[0].boxes[0];
  const lines = chestLines(box, itemNames);
  assert.equal(lines.length, box.items.length + 3);
  assert.ok(lines.includes(`经验 ${box.experience}`));
  const bare = chestLines({ threshold: 50, items: [], experience: null, ely: null, familyPoints: null }, itemNames);
  assert.deepEqual(bare, []);
  assert.deepEqual(
    chestLines({ threshold: 50, items: [], experience: null, ely: 0, familyPoints: null }, itemNames),
    ["Ely 0"],
  );
  assert.equal(itemRefText({ state: "resolved", id: 80999211 }, itemNames), "希丽斯之弓");
  assert.equal(itemRefText({ state: "missing", id: 5 }, itemNames), "道具 #5（资料包没有此道具）");
  assert.equal(itemRefText({ state: "excluded", id: null }, itemNames), "未公开的道具");
  assert.equal(itemRefText({ state: "unknown", id: null }, itemNames), "来源不明的道具");
  assert.equal(activeChests.length, 7);
  for (const chest of activeChests) assert.deepEqual(chest.boxes.map((b) => b.threshold), [50, 100, 150, 200]);
});

test("point missions: own identity, searched by name inside their category only", () => {
  for (const key of ["awakenPoint1", "awakenPoint2", "ultraPoint"] as const) {
    const row = category(key);
    const own = searchPointMissions(pointMissions, row.id, "");
    assert.equal(own.length, row.memberCount, key);
    assert.ok(own.every((mission) => mission.category === row.id));
  }
  const first = pointMissions.find((mission) => mission.category === 10)!;
  const hit = searchPointMissions(pointMissions, 10, ` ${first.name.slice(0, 3)} `);
  assert.ok(hit.some((mission) => mission.id === first.id));
  assert.deepEqual(searchPointMissions(pointMissions, 11, "不存在的点数任务名"), []);
  // a name hit in another category does not leak in
  assert.ok(searchPointMissions(pointMissions, 11, first.name).every((m) => m.category === 11));
  const goal = first.goals[0];
  assert.match(pointGoalText(goal, itemNames), goal.kind === "kill" ? /^击败 / : /^所需道具 /);
  assert.match(pointGoalText({ slot: 1, kind: "holdItem", item: { state: "resolved", id: 1 }, count: 3 }, new Map()), /#1 ×3$/);
});
