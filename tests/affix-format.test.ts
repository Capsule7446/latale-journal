import test from "node:test";
import assert from "node:assert/strict";
import { templateName } from "../src/tabs/shared/format.ts";
import { plainName, plainRange, templateUnit, totalRange } from "../src/tabs/equip/affix-format.ts";

test("词条名：全角 ％ 结尾的模板也去掉占位符（不漏出 %+d）", () => {
  assert.equal(templateName("魔法攻击命中率 %+d％"), "魔法攻击命中率");
  assert.equal(templateName("最大生命值 %+d%%"), "最大生命值");
  assert.equal(templateName("力量 %+d"), "力量");
  assert.equal(plainName("魔法攻击命中率 %+d％"), "魔法攻击命中率");
});

test("词条名：去掉镶嵌词条定义的「2. 」等级序号前缀", () => {
  assert.equal(plainName("2. 力量 %+d"), "力量");
  assert.equal(plainName("1. 多属性发生概率 %+d％"), "多属性发生概率");
  assert.equal(plainName(null), null);
});

test("单位取自模板结尾：％／%% → %，‰ 照写", () => {
  assert.equal(templateUnit("多属性发生概率 %+d％"), "%");
  assert.equal(templateUnit("最大生命值 %+d%%"), "%");
  assert.equal(templateUnit("精英怪物支配力 %+d‰"), "‰");
  assert.equal(templateUnit("力量 %+d"), "");
  assert.equal(templateUnit(null), "");
});

test("数值列只写「最小 ~ 最大」，带千分位和单位，相同值只写一个", () => {
  assert.equal(plainRange("力量 %+d", 2, 3), "2 ~ 3");
  assert.equal(plainRange("魔法攻击命中率 %+d％", 1, 2), "1% ~ 2%");
  assert.equal(plainRange("最大生命值 %+d", 1350, 18000), "1,350 ~ 18,000");
  assert.equal(plainRange("最终减伤 %+d%%", 1, 1), "1%");
});

test("镶嵌满级累计：只写范围，单位跟在最大值后面", () => {
  assert.equal(totalRange("力量 %+d", 28, 58), "28～58");
  assert.equal(totalRange("多属性发生概率 %+d％", 109, 290), "109～290%");
});
