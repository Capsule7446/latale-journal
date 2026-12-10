import test from "node:test";
import assert from "node:assert/strict";
import {
  colorCss,
  formatStat,
  itemNameColorCss,
  nameColorCss,
  qualityColorCss,
  stateColorCss,
  qualityText,
  requirementLines,
  setLine,
  stateParts,
  tierPieces,
  typeKindLabel,
} from "../src/item-show/format.ts";
import { openRules } from "../contracts/reading-rules-v1/read.mjs";
import {
  buildDisplayPackage,
  display,
  displayRow,
} from "./fixtures/reading-rules-v1/display.ts";
import { RULES_PREFIX, contractSha256 } from "./fixtures/reading-rules-v1/package.ts";

const template = (type: number) =>
  displayRow("equipmentStatFormats", type)!.template;

test("夹具行都是契约合法的生产者输出：整包经契约读取器逐页校验后读回", async () => {
  const pack = buildDisplayPackage("0".repeat(64));
  const reader = await openRules(
    (path) => {
      const bytes = pack.files.get(`${pack.base}${path}`);
      assert.ok(bytes, `missing ${path}`);
      return bytes;
    },
    pack.manifest.dataVersion,
    contractSha256,
  );
  for (const [name, rows] of Object.entries(display.collections))
    assert.deepEqual(await reader.page(name as "classes", 0), rows);
  assert.ok(RULES_PREFIX.startsWith("/"));
  assert.ok(display.items.includes(51000644));
});

test("属性行照客户端模板，千分比照写 ‰，不转成 %", () => {
  assert.equal(formatStat(template(440), 40), "技能冷却时间减少 +40‰");
  assert.equal(formatStat(template(455), 1000), "所有属性 +1000");
  assert.equal(formatStat(template(456), 40), "所有属性 +40％");
  // The template's own sign placeholder decides the sign; a negative value keeps its minus.
  assert.equal(formatStat("体力 %+d", -5), "体力 -5");
  assert.equal(formatStat("体力 %d", 5), "体力 5");
});

test("没有模板或模板没有数字占位符时不猜名称", () => {
  assert.equal(formatStat(undefined, 7), null);
  assert.equal(formatStat("没有占位符", 7), null);
});

test("金羽铃·索拉腿甲 51000644：套装第 3 档是 (4)套装 技能冷却时间减少 +40‰", () => {
  const economy = displayRow("itemEconomyDetails", 51000644)!;
  assert.equal(economy.setId, 2004);
  const set = displayRow("equipmentSetRules", 2004)!;
  assert.equal(set.name, "归来索拉套装");
  // Tiers (2)～(5): the k-th source slot is the (k+1)-piece tier.
  assert.deepEqual(set.partial.map((entry) => tierPieces(entry.slot)), [2, 3, 4, 5]);
  const fourth = set.partial.find((entry) => tierPieces(entry.slot) === 4)!;
  const line = setLine(fourth);
  assert.equal(line.kind, "stat");
  if (line.kind === "stat")
    assert.equal(formatStat(template(line.code), line.value), "技能冷却时间减少 +40‰");
  // Full-set effect (type 2) is an effect id; its text is the client's, a few words off the
  // screenshot is still shown as written.
  const full = set.full.map(setLine);
  const effect = full.find((entry) => entry.kind === "effect");
  assert.ok(effect && effect.kind === "effect");
  assert.equal(
    displayRow("growthEffects", effect.effectId)!.name,
    "冠军效果：攻击概率触发，提升物理, 魔法 贯穿力120%",
  );
});

test("未识别的套装效果类型保留原值，不当成属性", () => {
  assert.deepEqual(setLine({ slot: 2, type: 9, code: 5, value: 3 }), {
    kind: "unrecognized",
    slot: 2,
    type: 9,
    code: 5,
    value: 3,
  });
});

test("要求：有要求写值，没有要求不出现，未知单独写未知", () => {
  const umbrella = displayRow("itemDisplayPanels", 84905009)!;
  assert.deepEqual(requirementLines(umbrella.requirements), [
    { key: "classes", label: "职业", state: "required", classIds: [75] },
    { key: "level", label: "等级", state: "required", text: "300" },
    { key: "transcendII", label: "超越Ⅱ", state: "required", text: "0.01" },
  ]);
  const none = { state: "none", value: null } as const;
  const unknown = { state: "unknown", value: null } as const;
  assert.deepEqual(
    requirementLines({ classes: none, level: unknown, transcendI: none, transcendII: none, rows: [] }),
    [{ key: "level", label: "等级", state: "unknown" }],
  );
});

test("四状态灰字一行：可拍卖写分类，否则写不能拍卖，未知不写成否", () => {
  assert.deepEqual(
    stateParts(
      { trade: "forbidden", storage: "forbidden", breakdown: "forbidden", auction: "forbidden" },
      null,
    ),
    ["不可交易", "不可存仓", "不可破坏", "不能拍卖"],
  );
  assert.deepEqual(
    stateParts(
      { trade: "allowed", storage: "allowed", breakdown: "allowed", auction: "allowed" },
      { majorId: 1, majorName: "大类名", minorId: 2, minorName: "小类名" },
    ),
    ["可以交易", "可以存仓", "可以破坏", "拍卖分类：大类名 > 小类名"],
  );
  assert.deepEqual(
    stateParts(
      { trade: "unknown", storage: "allowed", breakdown: "unknown", auction: "unknown" },
      null,
    ),
    ["交易未知", "可以存仓", "破坏未知", "拍卖未知"],
  );
  // Names missing from the package stay visible as ids.
  assert.equal(
    stateParts(
      { trade: "allowed", storage: "allowed", breakdown: "allowed", auction: "allowed" },
      { majorId: 7, majorName: null, minorId: 9, minorName: null },
    ).at(-1),
    "拍卖分类：大类 7 > 小类 9",
  );
});

test("名称颜色、[类型 - 种类]、品质", () => {
  assert.equal(nameColorCss({ red: 158, green: 126, blue: 138 }), "rgb(158, 126, 138)");
  assert.equal(nameColorCss(null), undefined);
  assert.equal(typeKindLabel("战斗物品", "雨伞"), "[战斗物品 - 雨伞]");
  assert.equal(typeKindLabel("消耗", null), "[消耗]");
  assert.equal(typeKindLabel(null, null), null);
  // The whole row is the client string of the tier (panelStrings), not qualityLabel.
  const strings = displayRow("panelStrings", 1)!;
  assert.equal(qualityText({ quality: 5 }, strings), "品质：传说");
  assert.equal(qualityText({ quality: 1 }, strings), "品质：普通");
  // 读不出 → 「—」，不是不显示，也不是 0；字串没接入同样写「—」。
  assert.equal(qualityText({ quality: null }, strings), "—");
  assert.equal(qualityText({ quality: 9 }, strings), "—");
  assert.equal(qualityText({ quality: 5 }, undefined), "—");
});

test("面板颜色全部取 panelColors：品质、要求、四状态、套装；unknown 不画颜色", () => {
  const colors = displayRow("panelColors", 1)!;
  assert.equal(qualityColorCss(colors, 5), "rgb(255, 0, 0)");
  assert.equal(qualityColorCss(colors, 4), "rgb(222, 146, 27)");
  assert.equal(qualityColorCss(colors, 1), "rgb(0, 0, 0)");
  assert.equal(qualityColorCss(colors, 8), undefined); // 6 档以上没有导出
  assert.equal(qualityColorCss(colors, null), undefined);
  assert.equal(qualityColorCss(undefined, 5), undefined);
  assert.equal(colorCss(colors.requirement.met), "rgb(180, 43, 69)");
  assert.equal(stateColorCss(colors, "allowed"), colorCss(colors.state.allowed));
  assert.equal(stateColorCss(colors, "unknown"), undefined);
  assert.equal(colorCss(colors.set.header), "rgb(154, 65, 176)");
  // 面板底色、描边在客户端里是 PNG 皮肤：unknown，页面用占位值，不从资料取。
  assert.equal(colors.panel.background.status, "unknown");
  assert.equal(colorCss(colors.panel.border), undefined);
});

test("名称色：资料有色用资料色；没有就跟品质色；两者都没有就不画颜色", () => {
  const colors = displayRow("panelColors", 1)!;
  assert.equal(
    itemNameColorCss({ nameColor: { red: 158, green: 126, blue: 138 }, quality: 5 }, colors),
    "rgb(158, 126, 138)",
  );
  assert.equal(itemNameColorCss({ nameColor: null, quality: 4 }, colors), "rgb(222, 146, 27)");
  assert.equal(itemNameColorCss({ nameColor: null, quality: 9 }, colors), undefined);
  assert.equal(itemNameColorCss({ nameColor: null, quality: 4 }, undefined), undefined);
  const unknownDefault = { ...colors, nameDefault: { status: "unknown", follows: null } } as typeof colors;
  assert.equal(itemNameColorCss({ nameColor: null, quality: 4 }, unknownDefault), undefined);
});
