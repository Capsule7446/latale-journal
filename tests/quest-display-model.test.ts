import test from "node:test";
import assert from "node:assert/strict";
import {
  activityPlacements,
  basicSection,
  chainLayers,
  conditionRows,
  conditionsSection,
  consumptionSection,
  detailCategory,
  dungeonsSection,
  giverRows,
  goalsSection,
  neighbors,
  pointView,
  readingOrder,
  restoreLineBreaks,
  rewardTiers,
  submissionSection,
  successorViews,
} from "../src/quests/quest-display-model.ts";
import type { Lookup, Row, Section } from "../src/quests/quest-display-model.ts";
import { slice } from "./fixtures/quests-v1/package.ts";

// Real producer rows (scope producer-test-subset), the same ones the browser tests serve.
const { categories, quests, questIndex, items, chains, catalogs, pointMissions } = slice.collections;
const questById = new Map(quests.map((quest) => [quest.id, quest]));
const nameOfQuest = new Map(questIndex.map((row) => [row.id, row.name]));
const nameOfItem = new Map(items.map((item) => [item.id, item.name]));
const lookup: Lookup = {
  questName: (id) => nameOfQuest.get(id),
  itemName: (id) => nameOfItem.get(id),
};
const category = (key: string) => categories.find((row) => row.key === key)!;
const catalogOf = (key: string) => catalogs.find((row) => row.id === category(key).id);

const rowsText = (rows: Row[]) =>
  rows
    .flatMap((row) => [
      row.label,
      row.note ?? "",
      ...row.pieces.map((piece) =>
        piece.kind === "text" ? piece.text : piece.name ?? `#${piece.id}`,
      ),
    ])
    .join("\n");
const allSections = (id: number): Section[] => {
  const quest = questById.get(id)!;
  return [
    basicSection(quest, []),
    conditionsSection(quest, lookup),
    goalsSection(quest, lookup),
    consumptionSection(quest, lookup),
    dungeonsSection(quest),
    submissionSection(quest),
  ].filter((section): section is Section => section !== null);
};

test("no section ever shows 「-」 or 「无限制」, and none is an empty shell", () => {
  for (const quest of quests) {
    for (const section of allSections(quest.id)) {
      assert.ok(section.rows.length > 0, `${quest.id} ${section.key} has a title but no rows`);
      assert.doesNotMatch(rowsText(section.rows), /无限制/);
      for (const row of section.rows)
        for (const piece of row.pieces)
          if (piece.kind === "text") assert.notEqual(piece.text.trim(), "-");
    }
  }
});

test("level: withheld (原值下限 999) and none hide the row; a range shows, max null reads 以上", () => {
  const withheld = quests.find((quest) => quest.conditions.level.state === "withheld")!;
  assert.ok(!conditionRows(withheld.conditions, lookup).some((row) => row.label === "等级"));
  const none = quests.find((quest) => quest.conditions.level.state === "none")!;
  assert.ok(!conditionRows(none.conditions, lookup).some((row) => row.label === "等级"));
  const open = quests.find(
    (quest) => quest.conditions.level.state === "range" && quest.conditions.level.max === null,
  )!;
  const level = conditionRows(open.conditions, lookup).find((row) => row.label === "等级")!;
  assert.match(rowsText([level]), /Lv\d+ 以上/);
  const closed = quests.find(
    (quest) =>
      quest.conditions.level.state === "range" &&
      quest.conditions.level.max !== null &&
      quest.conditions.level.max !== quest.conditions.level.min,
  );
  if (closed && closed.conditions.level.state === "range")
    assert.match(
      rowsText(conditionRows(closed.conditions, lookup).filter((row) => row.label === "等级")),
      new RegExp(`Lv${closed.conditions.level.min}–${closed.conditions.level.max}`),
    );
});

test("rank is 级别 with its reading flagged, never called 等级", () => {
  const ranked = quests.find((quest) => quest.conditions.rank.state === "range")!;
  const row = conditionRows(ranked.conditions, lookup).find((r) => r.label === "级别")!;
  assert.match(row.note ?? "", /读法待证/);
  assert.ok(row.pieces.every((piece) => piece.kind !== "text" || !piece.text.includes("Lv")));
});

test("prerequisites: resolved ones carry the name, completion limits are not shown at all", () => {
  const withPre = quests.find((quest) => quest.conditions.prerequisites.length > 0)!;
  const row = conditionRows(withPre.conditions, lookup).find((r) => r.label === "前置任务")!;
  assert.deepEqual(
    row.pieces.map((piece) => (piece.kind === "quest" ? piece.id : null)),
    withPre.conditions.prerequisites.map((pre) => pre.questId),
  );
  assert.ok(row.pieces.every((piece) => piece.kind === "quest" && piece.name !== null));
  // 4/2 completionLimits exist on most quests but must never surface as 可重复／每日／终身
  const wording = quests
    .flatMap((quest) => conditionRows(quest.conditions, lookup))
    .map((row) => `${row.label}\n${row.note ?? ""}`)
    .join("\n");
  assert.doesNotMatch(wording, /可重复|每日|终身|完成次数|上限/);
  assert.ok(quests.some((quest) => quest.conditions.completionLimits.length > 0));
});

test("classes: two registries are OR groups, shown by their own text and numbers", () => {
  const classy = quests.find((quest) => quest.conditions.classes.state === "required")!;
  const row = conditionRows(classy.conditions, lookup).find((r) => r.label === "职业")!;
  assert.match(rowsText([row]), /职业编号 \d+/);
});

test("giver: text, place and each candidate NPC separately, never merged by name", () => {
  const twins = quests.find((quest) => quest.giver.candidates.length > 1)!;
  const rows = giverRows(twins.giver);
  const npc = rows.find((row) => row.label === "领取 NPC")!;
  assert.equal(npc.pieces.length, twins.giver.candidates.length);
  assert.ok(rows.some((row) => row.label === "领取地点"));
});

test("goals: only a complete/partial set with parsed items makes a section; partial says so", () => {
  const withheld = quests.find((quest) => quest.goals.completeness === "withheld")!;
  assert.equal(goalsSection(withheld, lookup), null);
  const unconfigured = quests.find((quest) => quest.goals.completeness === "unconfigured")!;
  assert.equal(goalsSection(unconfigured, lookup), null);
  const partial = quests.find(
    (quest) => quest.goals.completeness === "partial" && quest.goals.items.length > 0,
  )!;
  const section = goalsSection(partial, lookup)!;
  assert.equal(section.rows.length, partial.goals.items.length);
  assert.match(section.footnote ?? "", /部分目标暂无法完整解析/);
  const complete = quests.find(
    (quest) => quest.goals.completeness === "complete" && quest.goals.items.length > 1,
  )!;
  assert.equal(goalsSection(complete, lookup)!.footnote, undefined);
});

test("every goal kind of the real subset renders from its own fields", () => {
  const seen = new Set<string>();
  for (const quest of quests)
    for (const goal of quest.goals.items) {
      seen.add(goal.kind);
      const section = goalsSection({ ...quest, goals: { ...quest.goals, items: [goal] } }, lookup)!;
      const piece = section.rows[0].pieces[0];
      if (goal.kind === "kill")
        assert.deepEqual(piece, { kind: "text", text: `击败 ${goal.mobName} ×${goal.count}` });
      if (goal.kind === "event") assert.deepEqual(piece, { kind: "text", text: goal.text });
      if (goal.kind === "holdItem" || goal.kind === "useItem")
        assert.deepEqual(piece, {
          kind: "item",
          id: goal.item.id,
          name: nameOfItem.get(goal.item.id) ?? null,
          count: goal.count,
        });
    }
  assert.ok(seen.has("kill") && seen.has("holdItem") && seen.has("event"));
});

test("consumption keeps the pairing note only where the contract paired it", () => {
  const paired = quests.find((quest) =>
    quest.consumption.some((c) => c.pairedGoalSlot !== null && c.item.state === "resolved"),
  )!;
  const section = consumptionSection(paired, lookup)!;
  assert.ok(section.rows.some((row) => /是同一道具、同数量/.test(row.note ?? "")));
  const unpaired = quests.find(
    (quest) =>
      quest.consumption.length > 0 &&
      quest.consumption.every((c) => c.pairedGoalSlot === null && c.item.state === "resolved"),
  )!;
  assert.ok(consumptionSection(unpaired, lookup)!.rows.every((row) => row.note === undefined));
  const none = quests.find((quest) => quest.consumption.length === 0)!;
  assert.equal(consumptionSection(none, lookup), null);
});

test("dungeons: no evidence path means no section (not 「无相关副本」)", () => {
  const none = quests.find((quest) => quest.dungeons.length === 0)!;
  assert.equal(dungeonsSection(none), null);
  const some = quests.find((quest) => quest.dungeons.length > 0);
  if (some) assert.equal(dungeonsSection(some)!.rows.length, some.dungeons.length);
});

test("submission: remote flag is a configuration value, only shown when 1", () => {
  const remote = quests.find((quest) => quest.submission.remoteFlag === 1)!;
  const section = submissionSection(remote)!;
  const row = section.rows.find((r) => r.label === "远程提交标记")!;
  assert.match(row.note ?? "", /不代表游戏端的执行方式/);
  const local = quests.find(
    (quest) => quest.submission.remoteFlag === 0 && quest.submission.npc.state === "resolved",
  )!;
  assert.ok(!submissionSection(local)!.rows.some((r) => r.label === "远程提交标记"));
  const missing = quests.find((quest) => quest.submission.npc.state === "missing");
  if (missing)
    assert.match(
      rowsText(submissionSection(missing)!.rows),
      new RegExp(`NPC #${missing.submission.npc.id}`),
    );
});

test("rewards: each tier stays alone; nothing is added across tiers; unconfigured has no tiers", () => {
  const unconfigured = quests.find((quest) => quest.rewards.state === "unconfigured")!;
  assert.deepEqual(rewardTiers(unconfigured, lookup), []);
  const multi = quests.find((quest) => quest.rewards.tiers.length > 1)!;
  const tiers = rewardTiers(multi, lookup);
  assert.deepEqual(
    tiers.map((tier) => tier.rank),
    multi.rewards.tiers.map((tier) => tier.rank),
  );
  multi.rewards.tiers.forEach((source, at) => {
    if (source.state !== "resolved") return;
    const text = rowsText(tiers[at].rows);
    if (source.experience !== null) assert.ok(text.includes(source.experience));
    // the other tiers' numbers do not leak in as a sum
    const sum = multi.rewards.tiers.reduce(
      (total, tier) => total + (tier.state === "resolved" ? (tier.ely ?? 0) : 0),
      0,
    );
    if (multi.rewards.tiers.length > 1 && source.ely !== null && sum !== source.ely)
      assert.ok(!text.includes(sum.toLocaleString("zh-CN")));
  });
  // probability is the raw 原值 and carries its caveat; build the case from a real quest
  const base = quests.find(
    (quest) => quest.rewards.state === "configured" && quest.rewards.tiers[0].state === "resolved",
  )!;
  const tierRows = rewardTiers(
    {
      ...base,
      rewards: {
        state: "configured",
        tiers: base.rewards.tiers.map((tier) =>
          tier.state === "resolved" ? { ...tier, probability: 5 } : tier,
        ),
      },
    },
    lookup,
  )[0].rows;
  const probability = tierRows.find((row) => row.label === "机率原值")!;
  assert.match(probability.note ?? "", /不换算成百分比/);
  assert.doesNotMatch(rowsText(tierRows), /%/);
  const missing = quests.find((quest) => quest.rewards.tiers.some((t) => t.state === "missing"));
  if (missing) {
    const view = rewardTiers(missing, lookup).find((t) => t.state === "missing")!;
    assert.deepEqual(view.rows, []);
  }
});

test("successors: resolved link, missing keep the number and say where they come from", () => {
  const quest = quests.find((candidate) => candidate.successors.length > 1)!;
  const views = successorViews(quest, lookup);
  assert.deepEqual(
    views.map((view) => view.questId),
    quest.successors.map((next) => next.questId),
  );
  assert.ok(views.every((view) => view.linkable && view.name));
  assert.ok(views.every((view) => view.sources.length > 0));
  const gone = successorViews(
    { ...quest, successors: [{ questId: 987654321, state: "missing", sources: ["explicitNext"] }] },
    lookup,
  );
  assert.deepEqual(gone, [
    { questId: 987654321, name: null, linkable: false, sources: ["显式后续"] },
  ]);
});

test("chain layers keep forks and merges, mark the current node, and count every node once", () => {
  const forked = chains.find((chain) => {
    const out = new Map<number, number>();
    for (const edge of chain.edges) out.set(edge.from, (out.get(edge.from) ?? 0) + 1);
    return [...out.values()].some((n) => n > 1);
  })!;
  const current = forked.nodes[Math.floor(forked.nodes.length / 2)];
  const layers = chainLayers(forked, current, lookup);
  const nodes = layers.flatMap((layer) => layer.nodes);
  assert.equal(nodes.length, forked.nodes.length);
  assert.deepEqual(nodes.filter((node) => node.current).map((node) => node.id), [current]);
  assert.ok(nodes.some((node) => node.to.length > 1), "a fork stays a fork");
  // every edge goes to a strictly later layer
  const layerOf = new Map(nodes.map((node) => [node.id, node.layer]));
  for (const edge of forked.edges) assert.ok(layerOf.get(edge.from)! < layerOf.get(edge.to)!);
  assert.deepEqual(
    layers.map((layer) => layer.layer),
    [...new Set(layers.map((layer) => layer.layer))].sort((a, b) => a - b),
  );
});

test("chain layers: a merge names every predecessor and appears once", () => {
  const merged = {
    id: 9,
    nodes: [1, 2, 3, 4],
    edges: [
      { from: 1, to: 2, sources: ["prerequisite" as const] },
      { from: 1, to: 3, sources: ["prerequisite" as const] },
      { from: 2, to: 4, sources: ["prerequisite" as const] },
      { from: 3, to: 4, sources: ["explicitNext" as const] },
    ],
  };
  const layers = chainLayers(merged, 4, { questName: () => undefined, itemName: () => undefined });
  assert.deepEqual(layers.map((layer) => layer.nodes.map((node) => node.id)), [[1], [2, 3], [4]]);
  const last = layers[2].nodes[0];
  assert.deepEqual(last.from, [2, 3]);
  assert.equal(last.current, true);
  assert.equal(layers[0].nodes[0].to.length, 2);
});

test("reading order flattens a directory; a quest shared by classes keeps its own position", () => {
  const order = readingOrder(catalogOf("legend1"));
  const shared = (() => {
    const seen = new Map<number, number[]>();
    order.forEach((stop, at) => seen.set(stop.questId, [...(seen.get(stop.questId) ?? []), at]));
    return [...seen].find(([, at]) => at.length > 1)!;
  })();
  const [questId, positions] = shared;
  // the position from the URL wins when it points at this quest …
  const second = neighbors(order, questId, positions[1])!;
  assert.equal(second.position, positions[1]);
  assert.equal(second.previous?.position, positions[1] - 1);
  // … and the first occurrence is used when it is missing or wrong
  assert.equal(neighbors(order, questId, null)!.position, positions[0]);
  assert.equal(neighbors(order, questId, 0 === positions[0] ? 1 : 0)!.position, positions[0]);
  assert.equal(neighbors(order, 987654321, null), null);
  // the first and last stops lack a previous / next
  assert.equal(neighbors(order, order[0].questId, 0)!.previous, null);
  assert.equal(neighbors(order, order.at(-1)!.questId, order.length - 1)!.next, null);
  assert.deepEqual(readingOrder(undefined), []);
});

test("支线「天衍来客」chapter gap shows as 章缺失 in the path, not a neighbour's name", () => {
  const order = readingOrder(catalogOf("side"));
  assert.ok(order.some((stop) => stop.path[0] === "章缺失"));
});

test("活跃: level band, activity value and raw weight come from the catalog, weight stays raw", () => {
  const catalog = catalogOf("activity");
  const activeId = catalog!.groups[0].children[0].members[0].questId;
  const placements = activityPlacements(catalog, activeId);
  assert.ok(placements.length >= 1);
  const [first] = placements;
  assert.ok(first.levelBand);
  const quest = questById.get(activeId)!;
  const section = basicSection(quest, placements)!;
  const text = rowsText(section.rows);
  assert.match(text, new RegExp(`活跃值 ${first.activityValueRaw}`));
  assert.match(text, new RegExp(`随机权重 ${first.randomWeightRaw}`));
  assert.match(text, /不换算成概率/);
  assert.doesNotMatch(text, /%|概率 ?\d/);
  // a quest that is not in the activity catalog gets nothing
  assert.deepEqual(activityPlacements(catalog, 987654321), []);
  assert.deepEqual(activityPlacements(undefined, activeId), []);
});

test("detail category: the URL one when owned, else the first in table order", () => {
  const quest = { categories: [category("legend1").id, category("normal").id] };
  assert.equal(detailCategory(quest, categories, "normal")!.key, "normal");
  assert.equal(detailCategory(quest, categories, "main")!.key, "legend1");
  assert.equal(detailCategory(quest, categories, null)!.key, "legend1");
});

test("descriptions restore the game's literal \\n as a line break; names and places stay as they are", () => {
  assert.equal(restoreLineBreaks("甲\\n乙"), "甲\n乙");
  const noted = quests.find(
    (quest) => quest.note.state === "present" && quest.note.value.includes("\\n"),
  )!;
  const shown = basicSection(noted, [])!.rows.find((row) => row.label === "补充说明")!;
  const text = shown.pieces[0].kind === "text" ? shown.pieces[0].text : "";
  assert.ok(!text.includes("\\n"), "no literal backslash-n is shown");
  assert.equal(text, text.trimEnd(), "no trailing break");
  const mission = pointMissions.find(
    (row) => row.description.state === "present" && row.description.value.includes("\\n"),
  )!;
  assert.ok(!(pointView(mission, lookup).description ?? "").includes("\\n"));
});

test("point missions: name, description, goals, reward points; kinds stay kill / holdItem", () => {
  assert.equal(pointMissions.length, 141);
  for (const mission of pointMissions) {
    const view = pointView(mission, lookup);
    assert.equal(view.name, mission.name);
    assert.equal(view.rewardPoints, mission.rewardPoints);
    assert.equal(view.goals.length, mission.goals.length);
    if (mission.description.state === "empty") assert.equal(view.description, null);
  }
  const hold = pointMissions.find((mission) => mission.goals.some((goal) => goal.kind === "holdItem"))!;
  const piece = pointView(hold, lookup).goals.find((row) => row.label === "所需道具")!.pieces[0];
  assert.equal(piece.kind, "item");
  // 觉醒1 / 觉醒2 / 超能点数 are separate identities from same-named ordinary quests
  assert.deepEqual([...new Set(pointMissions.map((mission) => mission.category))].sort(), [10, 11, 13]);
});
