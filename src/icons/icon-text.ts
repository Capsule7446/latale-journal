import type { Manifest } from "../../contracts/icons-v1/types.d.ts";
import type { IconView } from "./use-icons.ts";

/** Fixed interface wording for the six icons-v1 reasons (journal#36); the contract only fixes the vocabulary. */
export const MISSING_REASON_TEXT = {
  noResource: "无图标：资料里没有图标资源编号",
  notConfigured: "无图标：来源资料没有配置图标",
  noAtlas: "无图标：找不到对应的图标图集",
  badIndex: "无图标：图标格号超出图集范围",
  blank: "无图标：图标格是空白（整格透明）",
  undecodable: "无图标：图标图集或图格无法解码",
} as const satisfies Record<string, string>;

/** Tooltip / label of a slot that shows no image; `unconnectedText` keeps each page's existing wording. */
export function placeholderText(view: IconView, unconnectedText: string) {
  switch (view.status) {
    case "ok":
      return null;
    case "missing":
      return MISSING_REASON_TEXT[view.reason];
    case "error":
      return `图标读取失败：${view.message}`;
    case "loading":
      return "正在读取图标…";
    default:
      return unconnectedText;
  }
}

/** One-line page notice about the package's origin; null for a verified full release. */
export function iconsNoticeText(manifest: Manifest) {
  if (manifest.scope === "producer-test-subset")
    return "图标：真实测试子集，仅覆盖部分图标，不是全量";
  if (manifest.kind === "workspace-candidate") return "图标：候选资料，未经正式重建，仅供预览";
  return null;
}
