import test from "node:test";
import assert from "node:assert/strict";
import { EXPANDED_KEY, readExpanded, shareUrl } from "../src/detail-layout.ts";
import { readRulePicks, writeRulePicks } from "../src/routes.ts";

test("展开状态：只认本机存的 1，存储不可用按没展开", () => {
  assert.equal(readExpanded({ getItem: (key) => (key === EXPANDED_KEY ? "1" : null), setItem() {} }), true);
  assert.equal(readExpanded({ getItem: () => "0", setItem() {} }), false);
  assert.equal(readExpanded({ getItem: () => null, setItem() {} }), false);
  assert.equal(
    readExpanded({
      getItem() {
        throw new Error("denied");
      },
      setItem() {},
    }),
    false,
  );
  assert.equal(readExpanded(null), false);
});

test("分享链接：只带道具、标签、目标阶和所选方案；不带筛选、页码、展开的路线", () => {
  const params = new URLSearchParams(
    "item=1224101&tab=strengthen&forge-target=4&forge-plan=9001&forge-rate=9001:50&enchant-group=3&q=%E9%BE%99&page=2&open-routes=%5B%5D&sources-group=%E5%88%B6%E4%BD%9C",
  );
  const url = new URL(shareUrl(params, "https://example.test/journal/?old=1#top"));
  assert.equal(url.origin + url.pathname, "https://example.test/journal/");
  assert.equal(url.hash, "");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    item: "1224101",
    tab: "strengthen",
    "forge-target": "4",
    "forge-plan": "9001",
    "forge-rate": "9001:50",
    "enchant-group": "3",
  });
});

test("镶嵌各级所选规则：往返一致，坏项丢弃", () => {
  assert.deepEqual(readRulePicks(new URLSearchParams("enchant-rules=0:12,3:45,x:1,2:")), { 0: 12, 3: 45 });
  assert.equal(writeRulePicks({ 3: 45, 0: 12 }), "0:12,3:45");
  assert.equal(writeRulePicks({}), null);
});
