import test from "node:test";
import assert from "node:assert/strict";
import {
  DASH,
  npcLine,
  npcPiece,
  thousands,
  basicSection,
  chainLayers,
  conditionRows,
  conditionsSection,
  consumptionSection,
  detailCategory,
  dungeonsSection,
  giverRows,
  goalsSection,
  pointView,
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
      ...row.pieces.map((piece) =>
        piece.kind === "text" ? piece.text : piece.name ?? `#${piece.id}`,
      ),
    ])
    .join("\n");
const allSections = (id: number): Section[] => {
  const quest = questById.get(id)!;
  return [
    basicSection(quest),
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
  // 等级值不带「Lv」前缀（C18）
  assert.match(rowsText([level]), /\n\d+ 以上$/);
  assert.doesNotMatch(rowsText([level]), /Lv/);
  const closed = quests.find(
    (quest) =>
      quest.conditions.level.state === "range" &&
      quest.conditions.level.max !== null &&
      quest.conditions.level.max !== quest.conditions.level.min,
  );
  if (closed && closed.conditions.level.state === "range")
    assert.match(
      rowsText(conditionRows(closed.conditions, lookup).filter((row) => row.label === "等级")),
      new RegExp(`\\n${closed.conditions.level.min}–${closed.conditions.level.max}$`),
    );
});

test("rank is 级别, never called 等级", () => {
  const ranked = quests.find((quest) => quest.conditions.rank.state === "range")!;
  const row = conditionRows(ranked.conditions, lookup).find((r) => r.label === "级别")!;
  assert.equal("note" in row, false, "rows carry no explanatory note");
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
  // 名称后面带编号（C17）
  assert.ok(row.pieces.every((piece) => piece.kind === "quest" && piece.showId === true));
  // 4/2 completionLimits exist on most quests but must never surface as 可重复／每日／终身
  const wording = quests
    .flatMap((quest) => conditionRows(quest.conditions, lookup))
    .map((row) => row.label)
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

test("goals: only a complete/partial set with parsed items makes a section", () => {
  const withheld = quests.find((quest) => quest.goals.completeness === "withheld")!;
  assert.equal(goalsSection(withheld, lookup), null);
  const unconfigured = quests.find((quest) => quest.goals.completeness === "unconfigured")!;
  assert.equal(goalsSection(unconfigured, lookup), null);
  const partial = quests.find(
    (quest) => quest.goals.completeness === "partial" && quest.goals.items.length > 0,
  )!;
  const section = goalsSection(partial, lookup)!;
  assert.equal(section.rows.length, partial.goals.items.length);
  // 「部分目标暂无法完整解析」属于证据说明，不进界面：区段不带脚注。
  assert.equal("footnote" in section, false);
});

test("every goal kind of the real subset renders from its own fields", () => {
  const seen = new Set<string>();
  for (const quest of quests)
    for (const goal of quest.goals.items) {
      seen.add(goal.kind);
      const section = goalsSection({ ...quest, goals: { ...quest.goals, items: [goal] } }, lookup)!;
      const piece = section.rows[0].pieces[0];
      if (goal.kind === "kill")
        // 标签写「击败」，值只写「名 ×数量」（C22）
        assert.deepEqual(piece, { kind: "text", text: `${goal.mobName} ×${goal.count}` });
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

test("consumption: one row per resolvable item, no pairing note", () => {
  const paired = quests.find((quest) =>
    quest.consumption.some((c) => c.pairedGoalSlot !== null && c.item.state === "resolved"),
  )!;
  const section = consumptionSection(paired, lookup)!;
  assert.ok(section.rows.length > 0);
  assert.ok(section.rows.every((row) => !("note" in row)));
  const none = quests.find((quest) => quest.consumption.length === 0)!;
  assert.equal(consumptionSection(none, lookup), null);
});

test("dungeons: no evidence path means no section (not 「无相关副本」)", () => {
  const none = quests.find((quest) => quest.dungeons.length === 0)!;
  assert.equal(dungeonsSection(none), null);
  const some = quests.find((quest) => quest.dungeons.length > 0);
  if (some) assert.equal(dungeonsSection(some)!.rows.length, some.dungeons.length);
});

test("submission: remote flag is shown as the raw value, only when 1", () => {
  const remote = quests.find((quest) => quest.submission.remoteFlag === 1)!;
  const section = submissionSection(remote)!;
  const row = section.rows.find((r) => r.label === "远程提交标记")!;
  assert.deepEqual(row.pieces, [{ kind: "text", text: "1" }]);
  const local = quests.find(
    (quest) => quest.submission.remoteFlag === 0 && quest.submission.npc.state === "resolved",
  )!;
  assert.ok(!submissionSection(local)!.rows.some((r) => r.label === "远程提交标记"));
  const missing = quests.find((quest) => quest.submission.npc.state === "missing");
  if (missing)
    assert.match(
      rowsText(submissionSection(missing)!.rows),
      new RegExp(`\\(#${missing.submission.npc.id}\\)`),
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
  // probability is the raw 原值 (no percentage); build the case from a real quest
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
  assert.deepEqual(probability.pieces, [{ kind: "text", text: "5" }]);
  assert.doesNotMatch(rowsText(tierRows), /%/);
  const missing = quests.find((quest) => quest.rewards.tiers.some((t) => t.state === "missing"));
  if (missing) {
    const view = rewardTiers(missing, lookup).find((t) => t.state === "missing")!;
    assert.deepEqual(view.rows, []);
  }
});

test("successors: resolved link, missing keep the number; no source is written", () => {
  const quest = quests.find((candidate) => candidate.successors.length > 1)!;
  const views = successorViews(quest, lookup);
  assert.deepEqual(
    views.map((view) => view.questId),
    quest.successors.map((next) => next.questId),
  );
  assert.ok(views.every((view) => view.linkable && view.name));
  const gone = successorViews(
    { ...quest, successors: [{ questId: 987654321, state: "missing", sources: ["explicitNext"] }] },
    lookup,
  );
  assert.deepEqual(gone, [{ questId: 987654321, name: null, linkable: false }]);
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

test("活跃: the detail writes 种类 · 等级段 · 活跃值 · 随机权重 in one line, plus the short title (C28)", () => {
  const catalog = catalogOf("activity")!;
  const band = catalog.groups[0].children[0];
  const member = band.members[0];
  const quest = questById.get(member.questId)!;
  const placement = {
    levelBand: band.levelBand,
    activityValueRaw: member.activity!.activityValueRaw,
    randomWeightRaw: member.activity!.randomWeightRaw,
    kind: "副本／野外讨伐",
    title: member.activity!.title,
  };
  const rows = basicSection(quest, placement)!.rows;
  const text = rowsText(rows);
  assert.deepEqual(rows.find((row) => row.label === "活跃")!.pieces, [
    {
      kind: "text",
      text: `副本／野外讨伐 · Lv${band.levelBand!.minLv}–${band.levelBand!.maxLv} · 活跃值 ${placement.activityValueRaw} · 随机权重 ${placement.randomWeightRaw}`,
    },
  ]);
  assert.deepEqual(rows.find((row) => row.label === "活跃短标题")!.pieces, [
    { kind: "text", text: placement.title.trim() ? placement.title : "—" },
  ]);
  // no probability is invented
  assert.doesNotMatch(text, /%|概率/);
  // 「超越」 only when the band's scale says transcend
  const transcend = catalog.groups[0].children.find((child) => child.levelBand?.scale.value === "transcend")!;
  const transcendText = rowsText(
    basicSection(quest, { ...placement, levelBand: transcend.levelBand })!.rows,
  );
  assert.match(transcendText, /超越 Lv\d+–\d+/);
  assert.doesNotMatch(text, /超越/);
  // without a placement the rows are the quest's own only
  assert.doesNotMatch(rowsText(basicSection(quest)?.rows ?? []), /活跃值|活跃短标题/);
  // a band that is unknown reads as the dash, never a guessed range; no kind or title → the dash
  assert.match(
    rowsText(
      basicSection(quest, { levelBand: null, activityValueRaw: 5, randomWeightRaw: 6, kind: null, title: null })!.rows,
    ),
    /活跃\n— · — · 活跃值 5 · 随机权重 6\n活跃短标题\n—/,
  );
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
  const shown = basicSection(noted)!.rows.find((row) => row.label === "补充说明")!;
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

test("NPC line (C19): 「名(#编号) 地图(x,y)」, placements joined by 、, unknown map is —, no placement has no coordinates", () => {
  const at = (mapName: string | null, x: number, y: number) => ({ mapId: "1-0", mapName, x, y });
  assert.equal(npcLine("梅缇娅", 7866, [at("卡利", 640, 1355)]), "梅缇娅(#7866) 卡利(640,1355)");
  assert.equal(
    npcLine("甲", 1, [at("地图甲", 1, 2), at("地图乙", 3, 4)]),
    "甲(#1) 地图甲(1,2)、地图乙(3,4)",
  );
  // 同一 NPC 同场景同坐标（地图编号不同）的摆放只写一次（C-R4-4）；坐标不同仍逐处列出。
  assert.equal(
    npcLine("甲", 1, [at("地图甲", 1, 2), { ...at("地图甲", 1, 2), mapId: "1-2" }]),
    "甲(#1) 地图甲(1,2)",
  );
  assert.equal(npcLine("甲", 1, [at("地图甲", 1, 2), at("地图甲", 3, 4)]), "甲(#1) 地图甲(1,2)、地图甲(3,4)");
  assert.deepEqual(npcPiece("甲", 1, [at("地图甲", 1, 2), at("地图乙", 3, 4)]), {
    kind: "text",
    text: "甲(#1) 地图甲(1,2)、地图乙(3,4)",
    npc: { head: "甲(#1)", places: ["地图甲(1,2)", "地图乙(3,4)"] },
  });
  assert.equal(npcLine("托尼奥", 8100, [at(null, 5, 6)]), "托尼奥(#8100) —(5,6)");
  assert.equal(npcLine("托尼奥", 8100, []), "托尼奥(#8100)");
  assert.equal(npcLine(null, 8100, []), `${DASH}(#8100)`);
  assert.equal(npcLine(null, 8100, [at("地图甲", 0, 0)]), "—(#8100) 地图甲(0,0)");

  const find = (id: number) => questById.get(id)!;
  const labels = (rows: Row[]) => rows.map((row) => row.label);
  const plain = (row: Row | undefined) =>
    (row?.pieces ?? []).map((piece) => (piece.kind === "text" ? piece.text : ""));
  // 提交：NPC 行只有一行，坐标不再单独成行。
  for (const quest of quests) {
    const { npc } = quest.submission;
    const rows = submissionSection(quest)?.rows ?? [];
    assert.ok(!labels(rows).includes("提交坐标"), String(quest.id));
    const row = rows.find((r) => r.label === "提交 NPC");
    if (npc.state === "resolved")
      assert.deepEqual(plain(row), [npcLine(npc.name, npc.id, npc.positions)], String(quest.id));
    else if (npc.state === "missing") assert.deepEqual(plain(row), [`${DASH}(#${npc.id})`], String(quest.id));
    else assert.equal(row, undefined, String(quest.id));
  }
  assert.ok(!labels(submissionSection(find(901000007))?.rows ?? []).includes("提交 NPC"));

  // 领取：每个候选 NPC 一格，顺序与候选一致；没有候选就没有这一行。
  for (const quest of quests) {
    const rows = giverRows(quest.giver);
    assert.ok(!labels(rows).includes("领取坐标"), String(quest.id));
    if (quest.giver.candidates.length === 0) {
      assert.ok(!labels(rows).includes("领取 NPC"), String(quest.id));
      continue;
    }
    assert.deepEqual(
      plain(rows.find((row) => row.label === "领取 NPC")),
      quest.giver.candidates.map((npc) => npcLine(npc.name, npc.npcId, npc.positions)),
      String(quest.id),
    );
  }
});

test("thousands separators for 经验 and Ely only; the rest keep their raw text", () => {
  assert.equal(thousands(1234567), "1,234,567");
  assert.equal(thousands("1500000"), "1,500,000");
  assert.equal(thousands(0), "0");
  assert.equal(thousands("30%"), "30%");
  const quest = questById.get(101100)!;
  const tiers = rewardTiers(quest, lookup);
  assert.equal(tiers.length, 2);
  const shown = (row: Row) => (row.pieces[0].kind === "text" ? row.pieces[0].text : "");
  for (const [at, source] of quest.rewards.tiers.entries()) {
    if (source.state !== "resolved") continue;
    const rows = tiers[at].rows;
    if (source.experience !== null)
      assert.equal(shown(rows.find((row) => row.label === "经验")!), thousands(source.experience));
    if (source.ely !== null)
      assert.equal(shown(rows.find((row) => row.label === "Ely")!), source.ely.toLocaleString("en-US"));
  }
});
