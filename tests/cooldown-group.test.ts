import test from "node:test";
import assert from "node:assert/strict";
import type { ItemRef } from "../contracts/reading-rules-v1/types.d.ts";
import {
  GROUP_PAGE_SIZE,
  countedMembers,
  filterMembers,
  groupPageWindow,
  memberHasNoDetail,
  pageCount,
  pageSlice,
} from "../src/tabs/consume/cooldown-group.ts";
import type { GroupContext, GroupMember } from "../src/tabs/consume/cooldown-group.ts";

const ref = (id: number): ItemRef => ({ id, state: "resolved" });
const hidden: ItemRef = { id: null, state: "excluded" };
const member = (item: ItemRef, cooldownTenthsOfSecond: number | null): GroupMember => ({
  item,
  cooldownTenthsOfSecond,
});

// 170195401（本件，10 秒）所在组：本件、两个类型 7（没有详情页）、一个非公开、三个普通成员
const SELF = 170195401;
const names = new Map<number, string>([
  [SELF, "普通恢复药水"],
  [1, "红药水"],
  [2, "蓝药水"],
  [3, "名师葡萄药剂"],
  [701, "梦灵碎片甲"],
  [702, "梦灵碎片乙"],
]);
const members = [
  member(ref(SELF), 100),
  member(ref(1), 50),
  member(ref(2), 100),
  member(ref(3), 600),
  member(ref(701), 10),
  member(ref(702), 10),
  member(hidden, null),
];
const context: GroupContext = {
  selfId: SELF,
  selfCooldown: 100,
  nameOf: (item) => (item.id === null ? null : (names.get(item.id) ?? null)),
  hasNoDetail: (item) => item.id !== null && item.id >= 700,
};

test("共 N 件：不计本件和没有详情页的类型 7；非公开道具照常计入", () => {
  const counted = countedMembers(members, context);
  assert.deepEqual(
    counted.map((entry) => entry.item.id),
    [1, 2, 3, null],
  );
  // 没有道具表（无法判断类型）时只去掉本件
  const blind = countedMembers(members, { ...context, hasNoDetail: () => false });
  assert.equal(blind.length, 6);
});

test("没有详情页：类型 7 与道具表里查不到的已解析道具（梦境不收录）；非公开、道具表未读到都不判", () => {
  const catalog = new Map([
    ["1", { placement: { nativeType: "2/1" } }],
    ["701", { placement: { nativeType: "7/0" } }],
    ["2", { placement: { nativeType: null } }],
  ]);
  assert.equal(memberHasNoDetail(ref(1), catalog, true), false);
  assert.equal(memberHasNoDetail(ref(2), catalog, true), false);
  assert.equal(memberHasNoDetail(ref(701), catalog, true), true);
  // 真实包组 10001：200115、200116 是梦境，不在 items-v2 里
  assert.equal(memberHasNoDetail(ref(200115), catalog, true), true);
  assert.equal(memberHasNoDetail(hidden, catalog, true), false);
  assert.equal(memberHasNoDetail(ref(200115), null, true), false);
  // 测试子集里查不到只是没选进子集：不判
  assert.equal(memberHasNoDetail(ref(200115), catalog, false), false);
  assert.equal(memberHasNoDetail(ref(701), catalog, false), true);
});

test("冷却时间小于本件：严格小于；成员没有冷却时间的不算；本件没有冷却时一个都不出", () => {
  const shorter = filterMembers(members, context, "shorter", "");
  assert.deepEqual(
    shorter.map((entry) => entry.item.id),
    [1],
  );
  assert.deepEqual(filterMembers(members, { ...context, selfCooldown: null }, "shorter", ""), []);
  assert.deepEqual(filterMembers(members, { ...context, selfCooldown: 0 }, "shorter", ""), []);
});

test("名称搜索：包含即可、不分大小写、两端空白忽略；非公开道具没有名字，搜索时不命中", () => {
  assert.deepEqual(
    filterMembers(members, context, "all", " 药水 ").map((entry) => entry.item.id),
    [1, 2],
  );
  assert.deepEqual(
    filterMembers(members, context, "all", "葡萄").map((entry) => entry.item.id),
    [3],
  );
  assert.equal(filterMembers(members, context, "all", "").length, 4);
  // 筛选与搜索叠加
  assert.deepEqual(filterMembers(members, context, "shorter", "药水").map((entry) => entry.item.id), [1]);
  assert.deepEqual(filterMembers(members, context, "shorter", "葡萄"), []);
});

test("分页：每页固定 10 条，至少 1 页", () => {
  assert.equal(GROUP_PAGE_SIZE, 10);
  assert.equal(pageCount(0), 1);
  assert.equal(pageCount(10), 1);
  assert.equal(pageCount(11), 2);
  assert.equal(pageCount(125), 13);
  const rows = Array.from({ length: 25 }, (_, index) => index);
  assert.deepEqual(pageSlice(rows, 1), rows.slice(0, 10));
  assert.deepEqual(pageSlice(rows, 3), [20, 21, 22, 23, 24]);
});

test("分页条页码：「‹ 1 2 3 … 13 ›」，最多 5 页全列，空隙只缺一页时补上", () => {
  assert.deepEqual(groupPageWindow(1, 1), [1]);
  assert.deepEqual(groupPageWindow(1, 4), [1, 2, 3, 4]);
  assert.deepEqual(groupPageWindow(3, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(groupPageWindow(1, 13), [1, 2, 3, null, 13]);
  assert.deepEqual(groupPageWindow(2, 13), [1, 2, 3, null, 13]);
  assert.deepEqual(groupPageWindow(3, 13), [1, 2, 3, 4, null, 13]);
  assert.deepEqual(groupPageWindow(7, 13), [1, null, 6, 7, 8, null, 13]);
  assert.deepEqual(groupPageWindow(12, 13), [1, null, 11, 12, 13]);
  assert.deepEqual(groupPageWindow(13, 13), [1, null, 11, 12, 13]);
  assert.deepEqual(groupPageWindow(4, 6), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(groupPageWindow(5, 8), [1, null, 4, 5, 6, 7, 8]);
});
