import test from "node:test";
import assert from "node:assert/strict";
import {
  SOCKET_TOTAL_BUDGET,
  compileEnchant,
  expectedEnchantOperations,
  runEnchant,
  stageChance,
  validateEnchantPlan,
} from "./enchant.ts";
import type { EnchantPlan, EnchantStage } from "./enchant.ts";

const stage = (patch: Partial<EnchantStage> & Pick<EnchantStage, "fromLevel" | "level">): EnchantStage => ({
  kind: patch.fromLevel === 0 ? "addOption" : "accumulate",
  rateMin: 5,
  rateMax: 95,
  banded: true,
  modifier: 10,
  ely: 100,
  materials: { "1": 1 },
  valueRange: { min: 2, max: 2 },
  valueLimit: 0,
  durabilityCost: { min: 10, max: 10 },
  ...patch,
});

const plan = (patch: Partial<EnchantPlan> = {}, stages?: EnchantStage[]): EnchantPlan => ({
  startLevel: 0,
  stages: stages ?? [stage({ fromLevel: 0, level: 1 }), stage({ fromLevel: 1, level: 2 })],
  failure: "destroy",
  startValue: null,
  durability: 250,
  ignoreDurability: false,
  bonus: 0,
  burstChance: 0,
  ...patch,
});

test("耐久区间行：耐久度 − 修正值，夹在区间内；≥105 固定 95%，≤15 固定 5%", () => {
  const s = stage({ fromLevel: 0, level: 1 });
  assert.equal(stageChance(s, 250, false, 0), 0.95);
  assert.equal(stageChance(s, 105, false, 0), 0.95);
  assert.equal(stageChance(s, 104, false, 0), 0.94);
  assert.equal(stageChance(s, 60, false, 0), 0.5);
  assert.equal(stageChance(s, 15, false, 0), 0.05);
  assert.equal(stageChance(s, 0, false, 0), 0.05);
});

test("无视耐久度按区间上限；定值行取区间下限；加成后封顶 100%", () => {
  const banded = stage({ fromLevel: 0, level: 1 });
  assert.equal(stageChance(banded, 20, true, 0), 0.95);
  const fixed = stage({ fromLevel: 10, level: 11, banded: false, rateMin: 70, rateMax: 70, modifier: -70 });
  assert.equal(stageChance(fixed, 0, false, 0), 0.7);
  assert.equal(stageChance(fixed, 0, false, 0.5), 1);
});

test("必成功：一轮走完，次数、Ely、材料按阶累计，数值 = 添加 + 累加，耐久成功才扣", () => {
  const p = plan({ bonus: 1, ignoreDurability: true });
  const { stats } = runEnchant(p, 5, 1);
  assert.equal(stats.rounds, 5);
  assert.equal(stats.attempts.mean, 2);
  assert.equal(stats.failures.max, 0);
  assert.equal(stats.ely.mean, 200);
  assert.equal(stats.materials["1"]!.mean, 2);
  assert.deepEqual([stats.value!.min, stats.value!.max], [4, 4]);
  assert.equal(stats.durability.mean, 230);
  assert.equal(stats.directRate, 1);
  assert.equal(stats.equipment.mean, 1);
});

test("道具损坏：失败后换新装备从头来，装备件数 = 1 + 失败次数，耐久回到初始值", () => {
  const first = stage({ fromLevel: 0, level: 1, rateMin: 50, rateMax: 50, banded: false });
  const { stats } = runEnchant(plan({ failure: "destroy" }, [first]), 600, 5);
  assert.ok(Math.abs(stats.equipment.mean - 2) < 0.3, `equipment ${stats.equipment.mean}`);
  assert.ok(Math.abs(stats.equipment.mean - 1 - stats.failures.mean) < 1e-9);
  assert.equal(stats.durability.max, 240); // 最后一件新装备只升了一级：250 − 10
});

test("三种失败后果：只扣材料留在原级；降 1 级；损坏重来", () => {
  const stages = [
    stage({ fromLevel: 0, level: 1, banded: false, rateMin: 50, rateMax: 50 }),
    stage({ fromLevel: 1, level: 2, banded: false, rateMin: 50, rateMax: 50 }),
  ];
  const stay = runEnchant(plan({ failure: "stay" }, stages), 400, 7).stats;
  const down = runEnchant(plan({ failure: "down" }, stages), 400, 7).stats;
  const destroy = runEnchant(plan({ failure: "destroy" }, stages), 400, 7).stats;
  // 理论平均操作次数：留在原级 2+2=4；降级 h0=2,h1=(1+0.5*2)/0.5=4 → 6；损坏 T1=2,T2=(2+1)/0.5=6
  assert.ok(Math.abs(stay.attempts.mean - 4) < 0.5, `stay ${stay.attempts.mean}`);
  assert.ok(Math.abs(down.attempts.mean - 6) < 0.8, `down ${down.attempts.mean}`);
  assert.ok(Math.abs(destroy.attempts.mean - 6) < 0.8, `destroy ${destroy.attempts.mean}`);
  assert.equal(stay.equipment.max, 1);
  assert.equal(down.equipment.max, 1);
  assert.ok(destroy.equipment.mean > 1);
  assert.equal(expectedEnchantOperations(plan({ failure: "stay" }, stages)), 4);
  assert.equal(expectedEnchantOperations(plan({ failure: "down" }, stages)), 6);
  assert.equal(expectedEnchantOperations(plan({ failure: "destroy" }, stages)), 6);
});

test("预计操作量：任一阶成功率为 0 时为无穷；超预算由界面按 SOCKET_TOTAL_BUDGET 拦下", () => {
  const zero = [stage({ fromLevel: 0, level: 1, banded: false, rateMin: 0, rateMax: 0 })];
  for (const failure of ["stay", "down", "destroy"] as const)
    assert.equal(expectedEnchantOperations(plan({ failure }, zero)), Infinity);
  assert.ok(SOCKET_TOTAL_BUDGET > 1_000_000);
});

test("耐久度越低成功率越低：同一路线低耐久平均尝试次数更多", () => {
  const stages = [
    stage({ fromLevel: 0, level: 1 }),
    stage({ fromLevel: 1, level: 2 }),
    stage({ fromLevel: 2, level: 3 }),
  ];
  const high = runEnchant(plan({ failure: "stay", durability: 250 }, stages), 300, 3).stats;
  const low = runEnchant(plan({ failure: "stay", durability: 40 }, stages), 300, 3).stats;
  const ignore = runEnchant(plan({ failure: "stay", durability: 40, ignoreDurability: true }, stages), 300, 3).stats;
  assert.ok(low.attempts.mean > high.attempts.mean * 1.5);
  assert.ok(Math.abs(ignore.attempts.mean - high.attempts.mean) < 0.3);
});

test("人品爆发：每次升级成功后抽一次，爆发 +1 数值、RP 每次 5；概率 0 即关闭", () => {
  const p = plan({ bonus: 1, burstChance: 1 });
  const { stats } = runEnchant(p, 4, 2);
  assert.equal(stats.bursts.mean, 2);
  assert.equal(stats.rp.mean, 10);
  assert.equal(stats.value!.mean, 6);
  const off = runEnchant(plan({ bonus: 1, burstChance: 0 }), 4, 2).stats;
  assert.equal(off.bursts.max, 0);
  assert.equal(off.value!.mean, 4);
});

test("数值不超过该级上限；起点非 Lv.0 又没填数值时数值未知", () => {
  const limited = plan({ bonus: 1, burstChance: 1 }, [
    stage({ fromLevel: 0, level: 1, valueRange: { min: 5, max: 5 }, valueLimit: 5 }),
  ]);
  assert.equal(runEnchant(limited, 3, 1).stats.value!.max, 5);
  const unknown = plan({ startLevel: 1, bonus: 1, startValue: null }, [stage({ fromLevel: 1, level: 2 })]);
  assert.equal(runEnchant(unknown, 3, 1).stats.value, null);
  const known = plan({ startLevel: 1, bonus: 1, startValue: 10 }, [stage({ fromLevel: 1, level: 2 })]);
  assert.equal(runEnchant(known, 3, 1).stats.value!.mean, 12);
});

test("同一种子可复现；第一轮有操作日志", () => {
  const p = plan({ failure: "stay" });
  const a = runEnchant(p, 50, 9);
  const b = runEnchant(p, 50, 9);
  assert.deepEqual(a.stats, b.stats);
  assert.ok(a.log.length >= 2);
  assert.equal(a.log[0]!.fromLevel, 0);
});

test("计划校验：断链、不升级、起点 Lv.0 却累加、概率越界都拒绝", () => {
  const ok = plan();
  assert.doesNotThrow(() => validateEnchantPlan(ok));
  assert.throws(() => compileEnchant(plan({}, [stage({ fromLevel: 0, level: 1 }), stage({ fromLevel: 2, level: 3 })])), /接上/);
  assert.throws(() => compileEnchant(plan({ startLevel: 1 }, [stage({ fromLevel: 1, level: 1 })])), /必须升级/);
  assert.throws(() => compileEnchant(plan({ burstChance: 2 })), /人品爆发/);
  assert.throws(
    () => compileEnchant(plan({}, [stage({ fromLevel: 0, level: 1, kind: "accumulate" })])),
    /添加词条/,
  );
});
