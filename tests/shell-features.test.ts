import test from "node:test";
import assert from "node:assert/strict";
import {
  FEATURES,
  areaHref,
  countText,
  featureById,
  inAllFeatures,
  onlineFeatures,
  resolveArea,
  visibleGroups,
} from "../src/shell/features.ts";

const area = (query: string) => resolveArea(new URLSearchParams(query));

test("首页是没有任何查询参数的 /", () => {
  assert.equal(area(""), "home");
});

test("?area= 指向已上线功能就进该功能", () => {
  assert.equal(area("area=items"), "items");
  assert.equal(area("area=quests&qcat=main"), "quests");
  assert.equal(area("area=beauty&part=hair"), "beauty");
  assert.equal(area("area=bond&bregion=5"), "bond");
});

test("只带道具参数的旧链接仍进图鉴", () => {
  for (const query of ["item=1", "q=abc", "item=1&tab=uses", "filters=1", "state=ready", 'open-routes=["x"]&item=1'])
    assert.equal(area(query), "items", query);
});

test("没上线或不认识的 area 回首页，不进图鉴", () => {
  assert.equal(area("area=tryOn"), "home");
  assert.equal(area("area=nonsense"), "home");
  assert.equal(area("area="), "home");
});

test("全部功能：只列已上线功能，没有功能的分组不画", () => {
  const groups = visibleGroups();
  const listed = groups.flatMap((group) => group.features.map((feature) => feature.id));
  assert.deepEqual(listed, onlineFeatures().map((feature) => feature.id));
  assert.ok(groups.every((group) => group.features.length > 0));
  assert.ok(listed.includes("bond"), "羁绊已上线，在「成长」组");
  const outfit = groups.find((group) => group.id === "outfit");
  assert.deepEqual(
    outfit?.features.map((feature) => feature.id),
    ["beauty", "damage", "card", "mount", "motion", "weaponSkin", "footEffect"],
    "装扮七类按固定顺序在「装扮」组",
  );
});

test("功能 id 唯一，且就是 ?area= 的值", () => {
  const ids = FEATURES.map((feature) => feature.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(areaHref("home"), "/");
  assert.equal(areaHref("quests"), "/?area=quests");
  for (const feature of FEATURES) assert.equal(featureById(feature.id), feature);
});

test("顶栏上「全部功能」是当前项：除首页和道具图鉴外的功能", () => {
  assert.equal(inAllFeatures("home"), false);
  assert.equal(inAllFeatures("items"), false);
  assert.equal(inAllFeatures("quests"), true);
  assert.equal(inAllFeatures("beauty"), true);
  assert.equal(inAllFeatures("bond"), true);
});

test("条数：没有资料写「—」，0 是真实的 0", () => {
  const items = featureById("items")!;
  assert.equal(countText(items, undefined), "—");
  assert.equal(countText(items, 0), "0 条");
  assert.equal(countText(items, 84300), "84,300 条");
  assert.equal(countText(featureById("beauty")!, 1611), "1,611 款");
});
