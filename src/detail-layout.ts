import { SIM_PARAMS } from "./routes.ts";
import { TAB_PARAM } from "./detail-tabs.ts";

/**
 * 分享链接：只带道具、标签和模拟的目标阶／所选方案，不带列表筛选、页码、模拟结果、历史和本机设置。
 * 返回相对于当前页面的完整地址。
 *
 * （2026-12-10，#57：详情改成弹出卡／手机整页后，原来的「展开」状态和本机存储已删除。）
 */
export function shareUrl(params: URLSearchParams, base: string): string {
  const keep = new URLSearchParams();
  for (const key of ["item", TAB_PARAM, ...SIM_PARAMS]) {
    const value = params.get(key);
    if (value) keep.set(key, value);
  }
  const url = new URL(base);
  url.search = keep.toString();
  url.hash = "";
  return url.toString();
}
