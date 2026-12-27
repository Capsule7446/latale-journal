import type { Manifest as ItemsManifest } from "../../contracts/items-v1/types.d.ts";
import type { Manifest as IconsManifest } from "../../contracts/icons-v1/types.d.ts";
import type { Manifest as QuestsManifest } from "../../contracts/quests-v1/types.d.ts";
import type { RuleManifest } from "../../contracts/reading-rules-v1/types.d.ts";

/**
 * 设置·资料版本里的资料包表：每个包一行，数字全部来自该包自己的清单，
 * 清单里没有的写「—」（读不到的包整行用「—」）。下载、切换、移除不在这里。
 * 文件数和大小只算这一版的资料：数据分片，图标包再加 `files/` 下的图片；
 * 入口 `current.json` 和清单 `manifest.json` 本身不算。
 */

export type PackageId = "items" | "rules" | "quests" | "icons";

export interface PackageRow {
  id: PackageId;
  name: string;
  /** 清单的 `dataVersion`（内容哈希），完整值。 */
  dataVersion: string;
  /** 清单的 `formatVersion`。 */
  format: string;
  /** 清单登记的资料文件个数（数据分片，图标包含图片）。 */
  files: number;
  /** 这些文件的字节数之和。 */
  bytes: number;
}

type Part = { bytes: number };
const sum = (parts: readonly Part[]) => parts.reduce((total, part) => total + part.bytes, 0);

export function itemsPackage(manifest: ItemsManifest): PackageRow {
  return {
    id: "items",
    name: "道具",
    dataVersion: manifest.dataVersion,
    format: manifest.formatVersion,
    files: 1,
    bytes: manifest.items.bytes,
  };
}

export function rulesPackage(manifest: RuleManifest): PackageRow {
  const parts = manifest.collections.flatMap((collection) => collection.parts);
  return {
    id: "rules",
    name: "规则",
    dataVersion: manifest.dataVersion,
    format: manifest.formatVersion,
    files: parts.length,
    bytes: sum(parts),
  };
}

export function questsPackage(manifest: QuestsManifest): PackageRow {
  const parts = manifest.collections.flatMap((collection) => collection.parts);
  return {
    id: "quests",
    name: "任务",
    dataVersion: manifest.dataVersion,
    format: manifest.formatVersion,
    files: parts.length,
    bytes: sum(parts),
  };
}

/** 图片文件不逐个进清单，个数和总字节数取 `stats.images`（契约要求它与 `images` 集合一致）。 */
export function iconsPackage(manifest: IconsManifest): PackageRow {
  const { frames, images, itemIcons } = manifest.collections;
  const parts: Part[] = [...frames.parts, ...images.parts, ...itemIcons.parts];
  return {
    id: "icons",
    name: "图标",
    dataVersion: manifest.dataVersion,
    format: manifest.formatVersion,
    files: parts.length + manifest.stats.images.count,
    bytes: sum(parts) + manifest.stats.images.bytes,
  };
}

export const PACKAGE_ORDER: readonly PackageId[] = ["items", "rules", "quests", "icons"];
export const PACKAGE_NAMES: Record<PackageId, string> = {
  items: "道具",
  rules: "规则",
  quests: "任务",
  icons: "图标",
};

/** 合计：四个包都读到了才给；缺一个就不给，免得把缺的当 0。 */
export function packageTotal(rows: readonly (PackageRow | undefined)[]): { files: number; bytes: number } | undefined {
  const all = rows.filter((row): row is PackageRow => row !== undefined);
  if (all.length !== PACKAGE_ORDER.length) return undefined;
  return {
    files: all.reduce((total, row) => total + row.files, 0),
    bytes: all.reduce((total, row) => total + row.bytes, 0),
  };
}

/** 文件大小：B／KB／MB（1024 进位），MB 和 KB 保留一位小数。 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** 哈希只显示前 8 位。 */
export const shortHash = (hash: string) => hash.slice(0, 8);
