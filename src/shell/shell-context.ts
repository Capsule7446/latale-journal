import { createContext, useContext } from "react";
import type { AreaId } from "./features.ts";
import type { FeatureCounts } from "./use-feature-counts.ts";

export type ShellApi = {
  area: AreaId;
  /** 各功能的条数；缺的写「—」。 */
  counts: FeatureCounts;
  /** 资料的游戏版本：道具清单的 `gameVersion`（契约只限四段数字，具体值随资料输入基线）；资料没读到时为空。 */
  gameVersion: string | undefined;
  /** 打开设置。不带参数是「本机配置」页签；`data-version` 直达「资料版本」。 */
  openSettings: (section?: "data-version") => void;
};

export const ShellContext = createContext<ShellApi | null>(null);

export function useShell(): ShellApi {
  const value = useContext(ShellContext);
  if (!value) throw new Error("useShell must be used inside <Shell>");
  return value;
}
