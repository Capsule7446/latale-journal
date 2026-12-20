import type { ComponentProps } from "react";
import { Tab, TabList } from "react-aria-components";
import "./segmented-tabs.css";

/**
 * 分段标签（灰底胶囊，当前项黑底白字，14px）：道具详情、装扮弹窗、羁绊「支援能力｜喜爱礼物」共用。
 * 觉醒词条的「阶段」标签保持下划线样式，不用这个。
 *
 * 用法一：React Aria 的 `Tabs`（装扮、羁绊）——把 `TabList`／`Tab` 换成下面两个：
 *
 *     <Tabs selectedKey={tab} onSelectionChange={…}>
 *       <SegmentedTabList aria-label="…">
 *         <SegmentedTab id="show">展示</SegmentedTab>
 *       </SegmentedTabList>
 *       <TabPanel id="show">…</TabPanel>
 *     </Tabs>
 *
 * 用法二：自己写 `role="tablist"` 的按钮（道具详情，要自管键盘与「未接入」禁用）——直接用类名：
 *
 *     <div role="tablist" className={SEGMENTED_TABLIST}>
 *       <button role="tab" aria-selected={on} className={SEGMENTED_TAB}>展示</button>
 *     </div>
 *
 * 选中态认 `aria-selected="true"` 或 React Aria 的 `data-selected`；超出宽度时横向滚动（不折行）。
 * 需要把标签条放在白色头部里时，外面套 `ModalHead`（见 `modal-shell.tsx`）。
 */
export const SEGMENTED_TABLIST = "seg-tablist";
export const SEGMENTED_TAB = "seg-tab";

const join = (...names: (string | undefined)[]) => names.filter(Boolean).join(" ");

type Rest<T> = Omit<T, "className"> & { className?: string };

export function SegmentedTabList({ className, ...props }: Rest<ComponentProps<typeof TabList>>) {
  return <TabList {...props} className={join(SEGMENTED_TABLIST, className)} />;
}

export function SegmentedTab({ className, ...props }: Rest<ComponentProps<typeof Tab>>) {
  return <Tab {...props} className={join(SEGMENTED_TAB, className)} />;
}
