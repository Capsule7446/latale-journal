import test from "node:test";
import assert from "node:assert/strict";
import { auctionYesText } from "../src/item-show/auction-text.ts";

const node = (key: string, label: string) => ({ key, label });

test("可拍卖：有大类、小类写「拍卖分类：大类 > 小类」", () => {
  assert.equal(
    auctionYesText({ status: "success", nodes: [node("1", "消耗品"), node("2", "药水")] }),
    "拍卖分类：消耗品 > 药水",
  );
});

test("可拍卖：包里没有分类或节点不全，写「拍卖分类：—」，不另造字段", () => {
  assert.equal(auctionYesText({ status: "missing", nodes: [] }), "拍卖分类：—");
  assert.equal(auctionYesText({ status: "none", nodes: [] }), "拍卖分类：—");
  assert.equal(auctionYesText({ status: "success", nodes: [node("1", "消耗品")] }), "拍卖分类：—");
});
