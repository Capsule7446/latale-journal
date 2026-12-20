import test from "node:test";
import assert from "node:assert/strict";
import { templateName } from "../src/tabs/shared/format.ts";
import { percentText, plainName, plainRange, plainValue, spawnText, stripOrdinal, templateUnit, totalRange } from "../src/tabs/equip/affix-format.ts";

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
  // 超级视图的规则名（B-R4-1）：只去序号，「增加／变化」留着。
  assert.equal(stripOrdinal("1. 力量 增加"), "力量 增加");
  assert.equal(stripOrdinal("10. 地伤害(物理攻击时) 变化"), "地伤害(物理攻击时) 变化");
  assert.equal(stripOrdinal("力量 增加"), "力量 增加");
  assert.equal(stripOrdinal("3."), "3.");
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

test("J#128 逐档三值：85% 参考带单位，占比两位小数，刷出前加 ≈，没有值写「—」", () => {
  assert.equal(plainValue("力量 %+d", 3), "3");
  assert.equal(plainValue("魔法攻击命中率 %+d％", 2), "2%");
  assert.equal(plainValue("最大生命值 %+d", 15300), "15,300");
  assert.equal(percentText(36.9003690036), "36.90%");
  assert.equal(percentText(29.88929889), "29.89%");
  assert.equal(percentText(100), "100.00%");
  assert.equal(percentText(0), "0.00%");
  assert.equal(spawnText(3.0750307503), "≈3.08%");
  assert.equal(spawnText(2.4907749), "≈2.49%");
  for (const missing of [null, undefined, Number.NaN]) {
    assert.equal(percentText(missing), "—");
    assert.equal(spawnText(missing), "—");
  }
});

test("镶嵌满级累计：只写范围，单位跟在最大值后面", () => {
  assert.equal(totalRange("力量 %+d", 28, 58), "28～58");
  assert.equal(totalRange("多属性发生概率 %+d％", 109, 290), "109～290%");
});
