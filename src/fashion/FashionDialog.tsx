import type { ReactNode } from "react";
import { Dialog, Heading, Link, Modal, ModalOverlay, TabPanel, Tabs } from "react-aria-components";
import type { RefView } from "../beauty";
import { ModalClose, ModalHead, SheetGrip } from "../modal-shell";
import { SegmentedTab, SegmentedTabList } from "../SegmentedTabs";

export type DialogTab = { id: string; label: string; content: ReactNode };

/**
 * 装扮弹窗（pen 组件 T3Iyi／IyGfK）：白底头部（图｜类别 #编号｜名称｜标签｜关闭）加分段标签栏，
 * 下面是 #f5f5f7 的内容区；除「展示」外，各标签的内容放在白色圆角卡里。
 * 桌面是卡顶约 y=150 的 640 宽卡，手机是带拖动条的底部弹层（样式见 `styles.css` 的 `.fashion-modal`）。
 * Esc、点遮罩、关闭按钮都收起；打开和收起由调用方用网址里的参数驱动，所以浏览器后退也能关。
 */
export function FashionDialog({
  onClose,
  icon,
  kicker,
  title,
  tags,
  tabs,
  tab,
  onTab,
}: {
  onClose: () => void;
  icon: ReactNode;
  kicker: string;
  title: string;
  tags: string[];
  tabs: DialogTab[];
  tab: string;
  onTab: (id: string) => void;
}) {
  const selected = tabs.some((entry) => entry.id === tab) ? tab : tabs[0]!.id;
  return (
    <ModalOverlay
      isOpen
      isDismissable
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      className="fashion-overlay"
    >
      <Modal className="fashion-modal">
        <Dialog className="fashion-dialog" id="fashion-dialog">
          <SheetGrip />
          <Tabs
            className="fashion-tabs"
            selectedKey={selected}
            onSelectionChange={(key) => onTab(String(key))}
          >
            <ModalHead>
              <header className="fashion-dialog-head">
                <span className="fashion-dialog-icon">{icon}</span>
                <div className="fashion-dialog-title">
                  <p className="fashion-kicker">{kicker}</p>
                  <Heading slot="title" id="detail-title">
                    {title}
                  </Heading>
                  {tags.length > 0 && (
                    <ul className="fashion-tags">
                      {tags.map((entry) => (
                        <li key={entry}>{entry}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <ModalClose onClick={onClose} />
              </header>
              <SegmentedTabList aria-label="装扮详情" className="fashion-tab-list">
                {tabs.map((entry) => (
                  <SegmentedTab key={entry.id} id={entry.id}>
                    {entry.label}
                  </SegmentedTab>
                ))}
              </SegmentedTabList>
            </ModalHead>
            {tabs.map((entry) => (
              <TabPanel key={entry.id} id={entry.id} className="fashion-tab-panel">
                {entry.id === "show" ? entry.content : <div className="modal-card">{entry.content}</div>}
              </TabPanel>
            ))}
          </Tabs>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/** 道具引用：公开且查得到名称的写成道具详情链接，其余写「—」或编号（不猜名称）。 */
export function ItemRefText({ view }: { view: RefView }) {
  switch (view.kind) {
    case "hidden":
    case "unset":
      return <span className="muted">—</span>;
    case "missing":
      return <span>道具 #{view.id}</span>;
    case "item":
      return view.name === null ? (
        <span>道具 #{view.id}</span>
      ) : (
        <Link className="fashion-item-link" href={`/?item=${view.id}`}>
          {view.name}
        </Link>
      );
  }
}

/** 缺值写「—」。 */
export function orDash(value: number | string | null | undefined) {
  return value === null || value === undefined ? "—" : String(value);
}
