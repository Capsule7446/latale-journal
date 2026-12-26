import test from "node:test";
import assert from "node:assert/strict";
import { parseConfig, serializeConfig } from "../src/shell/local-config.ts";
import {
  PACKAGE_ORDER,
  formatBytes,
  iconsPackage,
  itemsPackage,
  packageTotal,
  questsPackage,
  rulesPackage,
  shortHash,
} from "../src/shell/data-packages.ts";
import { emptySettings, setDiplomacy, setFashionValue, setPrice, setRate, toggleBonus } from "../src/simulation/settings.ts";

const settings = setPrice(
  setFashionValue(setDiplomacy(setRate(toggleBonus(emptySettings(), "title:720", true), 800), "balt", 3), 42),
  "1001",
  5,
);
const appearance = { theme: "dark", density: "compact" } as const;

test("导出再导入：外观和模拟设置原样回来，材料单价不在文件里", () => {
  const text = serializeConfig(appearance, settings);
  assert.equal(text.includes("prices"), false);
  assert.equal(text.includes("1001"), false);
  const result = parseConfig(text);
  assert.ok(result.ok);
  assert.deepEqual(result.appearance, appearance);
  assert.deepEqual(result.simulation, {
    version: 2,
    bonuses: ["title:720"],
    diplomacy: { balt: 3, mary: 1 },
    fashionValue: 42,
    elyPerRmb: 800,
  });
});

test("导入坏文件：整份拒绝并给出原因", () => {
  const good = JSON.parse(serializeConfig(appearance, settings));
  const bad = (change: (file: any) => void) => {
    const file = structuredClone(good);
    change(file);
    return parseConfig(JSON.stringify(file));
  };
  assert.deepEqual(parseConfig("{不是 JSON"), { ok: false, error: "文件不是有效的 JSON" });
  assert.equal(parseConfig("[]").ok, false);
  assert.equal(parseConfig("null").ok, false);
  assert.equal(bad((f) => (f.format = "other")).ok, false);
  assert.equal(bad((f) => (f.version = 2)).ok, false);
  assert.equal(bad((f) => (f.appearance.theme = "blue")).ok, false);
  assert.equal(bad((f) => delete f.appearance).ok, false);
  assert.equal(bad((f) => (f.simulation.version = 1)).ok, false);
  assert.equal(bad((f) => (f.simulation.bonuses = ["a", 3])).ok, false);
  assert.equal(bad((f) => (f.simulation.diplomacy.mary = 6)).ok, false);
  assert.equal(bad((f) => (f.simulation.diplomacy = null)).ok, false);
  assert.equal(bad((f) => (f.simulation.fashionValue = -1)).ok, false);
  assert.equal(bad((f) => (f.simulation.fashionValue = 1.5)).ok, false);
  assert.equal(bad((f) => (f.simulation.elyPerRmb = 0)).ok, false);
  assert.equal(bad((f) => delete f.simulation.elyPerRmb).ok, false);
  // 没填的值（null）合法
  assert.ok(bad((f) => ((f.simulation.fashionValue = null), (f.simulation.elyPerRmb = null))).ok);
});

test("资料包表：每包的文件数和大小取自自己的清单，合计要四个包都在", () => {
  const items = itemsPackage({
    formatVersion: "items-v2",
    dataVersion: "ab".repeat(32),
    items: { path: "items.json", sha256: "x", bytes: 2048 },
  } as never);
  const rules = rulesPackage({
    formatVersion: "reading-rules-v1",
    dataVersion: "cd".repeat(32),
    collections: [
      { name: "a", count: 3, parts: [{ bytes: 100 }, { bytes: 200 }] },
      { name: "b", count: 0, parts: [] },
    ],
  } as never);
  const quests = questsPackage({
    formatVersion: "quests-v1",
    dataVersion: "ef".repeat(32),
    collections: [{ name: "q", count: 1, parts: [{ bytes: 1024 }] }],
  } as never);
  const icons = iconsPackage({
    formatVersion: "icons-v1",
    dataVersion: "01".repeat(32),
    collections: {
      frames: { count: 1, parts: [{ bytes: 10 }] },
      images: { count: 2, parts: [{ bytes: 20 }, { bytes: 30 }] },
      itemIcons: { count: 0, parts: [] },
    },
    // files/ 下的图片不逐个登记，个数和字节数取 stats.images，算进图标包
    stats: { images: { count: 2, bytes: 500 } },
  } as never);
  assert.deepEqual([items.files, rules.files, quests.files, icons.files], [1, 2, 1, 5]);
  assert.deepEqual([items.bytes, rules.bytes, quests.bytes, icons.bytes], [2048, 300, 1024, 560]);
  assert.deepEqual(packageTotal([items, rules, quests, icons]), { files: 9, bytes: 3932 });
  assert.equal(packageTotal([items, rules, quests, undefined]), undefined, "缺一个包不给合计，不把缺的当 0");
  assert.equal(PACKAGE_ORDER.length, 4);
  assert.equal(shortHash(items.dataVersion), "abababab");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2.0 KB");
  assert.equal(formatBytes(36 * 1024 * 1024), "36.0 MB");
});
