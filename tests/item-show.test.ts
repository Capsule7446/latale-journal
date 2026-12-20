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
  infoRows,
  limitText,
  requirementText,
  setLine,
  stateLines,
  tierPieces,
  typeKindLabel,
} from "../src/item-show/format.ts";
import { openRules } from "../contracts/reading-rules-v1/read.mjs";
import {
  buildDisplayPackage,
  display,
  displayRow,
} from "./fixtures/reading-rules-v1/display.ts";
import type { RequirementRow } from "../src/item-show/format.ts";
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

const panelStrings = () => displayRow("panelStrings", 1)!;
const panel = (id: number) => displayRow("itemDisplayPanels", id)!;
/** Requirement rows of a panel as the page draws them: slot order, null rows dropped. */
const drawn = (id: number) => {
  const { requirements } = panel(id);
  return requirements.rows.flatMap((row) => {
    const text = requirementText(row, {
      strings: panelStrings(),
      classIds: requirements.classes.state === "required" ? requirements.classes.value : null,
      paragonName:
        requirements.transcendII.state === "required" ? requirements.transcendII.value : null,
    });
    return text ? [text] : [];
  });
};
const row = (
  type: number,
  code: number,
  label: RequirementRow["label"],
  value: Partial<RequirementRow["value"]> = {},
): RequirementRow => ({
  slot: 1,
  type,
  code,
  label,
  value: { value1: 0, value2: 0, range: null, ...value },
});
const context = { strings: undefined as ReturnType<typeof panelStrings> | undefined, classIds: null, paragonName: null };

test("要求行按槽序、用客户端原文模板：84905009 类型、限制级别 ▲、超越2 等级名称 ▲", () => {
  assert.deepEqual(drawn(84905009), [
    { kind: "classes", before: "类型：", after: "", classIds: [75] },
    { kind: "text", text: "限制级别：300 ▲" },
    { kind: "text", text: "所需超越2等级：SLv.0.01 ▲" },
  ]);
});

test("限制级别有上限：22224061 写「40 ▲ ~ 60 ▼」；只有下限只写 ▲；只有上限只写 ▼", () => {
  assert.deepEqual(drawn(22224061), [{ kind: "text", text: "限制级别：40 ▲ ~ 60 ▼" }]);
  const limits = panelStrings().limits;
  assert.equal(limitText({ min: 1, max: null }, limits), "1 ▲");
  assert.equal(limitText({ min: 0, max: 5 }, limits), "5 ▼");
  assert.equal(limitText({ min: 40, max: 60 }, limits), "40 ▲ ~ 60 ▼");
  // 字串读不出就写「—」，不自拟。
  assert.equal(limitText({ min: 1, max: null }, undefined), "—");
  assert.equal(limitText({ min: 1, max: 2 }, { ...limits, between: null }), "—");
});

test("超越等级：小于 10000 写「所需超越等级: Lv.N ▲」；10000 起是超越2，取名称，没有名称写「—」", () => {
  const ok = (value: string) => ({ status: "ok", value }) as const;
  const strings = panelStrings();
  assert.deepEqual(
    requirementText(row(1, 578, ok("所需超越等级: Lv.%s"), { value1: 1500, range: { min: 1500, max: null } }), { ...context, strings }),
    { kind: "text", text: "所需超越等级: Lv.1500 ▲" },
  );
  const paragon = row(1, 578, ok("所需超越2等级：SLv.%s"), { value1: 13000, range: { min: 13000, max: null } });
  assert.deepEqual(requirementText(paragon, { ...context, strings, paragonName: "12.50" }), {
    kind: "text",
    text: "所需超越2等级：SLv.12.50 ▲", // 名称原样，不去尾零
  });
  assert.deepEqual(requirementText(paragon, { ...context, strings }), {
    kind: "text",
    text: "所需超越2等级：SLv.—",
  });
});

test("不画的行与缺资料：notDrawn、unknown、noText 不画；含义未证的占位写「—」", () => {
  const strings = panelStrings();
  const withStrings = { ...context, strings };
  assert.equal(requirementText(row(14, 1, { status: "notDrawn", value: null }), withStrings), null);
  assert.equal(requirementText(row(1, 1, { status: "unknown", value: null }), withStrings), null);
  // 游戏会画、名称表没文字：只有「—」没有标签的行没有信息，不画。
  assert.equal(requirementText(row(5, 2, { status: "noText", value: null }), withStrings), null);
  // 技能等级、任务完成数、性别：占位含义没有证实，不从数字推名称。
  assert.deepEqual(
    requirementText(row(3, 2, { status: "ok", value: "所需技能等级：%s %d级" }, { value1: 9791103 }), withStrings),
    { kind: "text", text: "所需技能等级：— —级" },
  );
  assert.deepEqual(
    requirementText(row(1, 2, { status: "ok", value: "性别限制：%s" }, { value1: 1 }), withStrings),
    { kind: "text", text: "性别限制：—" },
  );
  // 类型行没有职业资料：写「—」。
  assert.deepEqual(
    requirementText(row(1, 1, { status: "ok", value: "类型：%s" }, { value1: 75 }), withStrings),
    { kind: "text", text: "类型：—" },
  );
});

test("耐久度写范围、属性强化最高等级、可封印次数；不画已觉醒与时限；未证的行不画", () => {
  assert.deepEqual(infoRows(panel(84905009), panelStrings()), [
    { key: "durability", text: "强化耐久度：200 ~ 250" },
    { key: "enhanceMax", text: "属性强化最高等级：22" },
    // 标点照客户端原文：可封印次数是半角冒号加空格，另两条是全角冒号。
    { key: "seal", text: "可封印次数: 2次" },
  ]);
  // 画耐久度行但记录没有范围：整行不画（原型 fYxkg，df142 B-N9），不写「强化耐久度：—」；
  // notDrawn 的最高等级、noRecord 的封印也不画。
  assert.deepEqual(infoRows(panel(162300006), panelStrings()), [
    { key: "enhanceMax", text: "属性强化最高等级：6" },
  ]);
  assert.deepEqual(infoRows(panel(51000644), panelStrings()), []);
  // 时装（1/2、1/3）即使记录有最高等级，也不画这一行（原型 fYxkg，df155 B-N9）。
  for (const subtypeCode of [2, 3]) {
    const fashion = { ...panel(162300006), typeCode: 1, subtypeCode } as ReturnType<typeof panel>;
    assert.deepEqual(infoRows(fashion, panelStrings()), []);
  }
  const unknown = { ...panel(84905009), durability: { row: "unknown", range: { status: "unknown", value: null } } } as ReturnType<typeof panel>;
  assert.equal(infoRows(unknown, panelStrings()).some((entry) => entry.key === "durability"), false);
  // 定值：不写成「n ~ n」。
  const fixed = { ...panel(84905009), durability: { row: "drawn", range: { status: "inferred", value: { min: 200, max: 200 } } } } as ReturnType<typeof panel>;
  assert.equal(infoRows(fixed, panelStrings())[0]!.text, "强化耐久度：200");
});

test("信息行字样来自 panelStrings.info 模板；模板读不到或没有 panelStrings 行，整行写「—」", () => {
  const strings = panelStrings();
  assert.deepEqual(strings.info, {
    durability: "强化耐久度：%d",
    enhanceMax: "属性强化最高等级：%d",
    sealCount: "可封印次数: %d次",
  });
  // 模板换成别的字样，行跟着变：证明字样不是写在代码里。
  const other = { ...strings, info: { durability: "D<%d>", enhanceMax: "E<%d>", sealCount: "S<%d>" } };
  assert.deepEqual(
    infoRows(panel(84905009), other).map((row) => row.text),
    ["D<200 ~ 250>", "E<22>", "S<2>"],
  );
  // 一条读不到（null）只影响那一行；行仍画，值不单独露出。
  const partial = { ...strings, info: { ...strings.info, sealCount: null } };
  assert.deepEqual(infoRows(panel(84905009), partial).map((row) => row.text), [
    "强化耐久度：200 ~ 250",
    "属性强化最高等级：22",
    "—",
  ]);
  // 整个 panelStrings 行没有：三行都是「—」，不退回写死的字样。
  assert.deepEqual(infoRows(panel(84905009), undefined).map((row) => row.text), ["—", "—", "—"]);
});

test("四状态两行：交易、破坏、存仓一行，拍卖一行（只写大类）；措辞取 panelStrings", () => {
  const strings = panelStrings();
  const lines = (id: number) => {
    const row = panel(id);
    const { permissions, auction } = stateLines(row.statuses, row.auctionCategory, strings);
    return { permissions: permissions.map((slot) => slot.text), auction: auction?.text };
  };
  assert.deepEqual(lines(84905009), {
    permissions: ["不能交易", "可以破坏", "不能存仓"],
    auction: "不能拍卖",
  });
  // 180190104：可拍卖，只写大类「综合」，不带小类。
  assert.deepEqual(lines(180190104), {
    permissions: ["可以交易", "可以破坏", "可以存仓"],
    auction: "拍卖分类：综合",
  });
  // 未知的状态不画，不写成「否」；字串读不出写「—」。
  const unknown = stateLines(
    { trade: "unknown", storage: "allowed", breakdown: "unknown", auction: "unknown" },
    null,
    strings,
  );
  assert.deepEqual(unknown.permissions.map((slot) => slot.text), ["可以存仓"]);
  assert.equal(unknown.auction, null);
  const noStrings = stateLines(
    { trade: "allowed", storage: "forbidden", breakdown: "allowed", auction: "allowed" },
    { majorId: 7, majorName: null, minorId: 9, minorName: null },
    undefined,
  );
  assert.deepEqual(noStrings.permissions.map((slot) => slot.text), ["—", "—", "—"]);
  assert.equal(noStrings.auction!.text, "—");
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
