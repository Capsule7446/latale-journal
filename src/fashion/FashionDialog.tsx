import type { ReactNode } from "react";
import {
  Button,
  Dialog,
  Heading,
  Link,
  Modal,
  ModalOverlay,
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "react-aria-components";
import { X } from "lucide-react";
import type { RefView } from "../beauty";

export type DialogTab = { id: string; label: string; content: ReactNode };

/**
 * 装扮弹窗（pen 组件 T3Iyi／IyGfK）：头部（图｜类别 #编号｜名称｜标签｜关闭）加标签栏。
 * 桌面是居中的 640 宽卡，手机是底部弹层（样式见 `styles.css` 的 `.fashion-modal`）。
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
            <Button className="icon-button fashion-close" aria-label="关闭" onPress={onClose}>
              <X aria-hidden="true" />
            </Button>
          </header>
          <Tabs
            className="fashion-tabs"
            selectedKey={selected}
            onSelectionChange={(key) => onTab(String(key))}
          >
            <TabList className="fashion-tab-list" aria-label="装扮详情">
              {tabs.map((entry) => (
                <Tab key={entry.id} id={entry.id} className="fashion-tab">
                  {entry.label}
                </Tab>
              ))}
            </TabList>
            {tabs.map((entry) => (
              <TabPanel key={entry.id} id={entry.id} className="fashion-tab-panel">
                {entry.content}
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
export const orDash = (value: number | string | null | undefined) =>
  value === null || value === undefined ? "—" : String(value);
