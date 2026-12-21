import type { ReactNode } from "react";
import { Dialog, Heading, Link, Modal, ModalOverlay, TabPanel, Tabs } from "react-aria-components";
import { PackageOpen } from "lucide-react";
import type { RefView } from "../beauty";
import { GameIcon } from "../icons/GameIcon";
import { ModalClose, ModalHead, SheetGrip } from "../modal-shell";
import { SegmentedTab, SegmentedTabList } from "../SegmentedTabs";

export type DialogTab = { id: string; label: string; content: ReactNode };

/**
 * 装扮弹窗（pen 组件 T3Iyi／IyGfK）：白底头部（图｜类别 #编号｜名称｜标签｜关闭）加分段标签栏，
 * 下面是 #f5f5f7 的内容区；除「展示」外，各标签的内容分块放在白色圆角卡里（每块自带 `.modal-card`，块间 16）。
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
                {entry.id === "show" ? entry.content : <div className="fashion-cards">{entry.content}</div>}
              </TabPanel>
            ))}
          </Tabs>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/** 道具图标位：查得到编号的画游戏图标，其余留一个灰色空位，让各行的名称对齐。 */
function ItemIcon({ id }: { id: number | null }) {
  return id === null ? (
    <span className="fashion-item-icon" aria-hidden="true" />
  ) : (
    <GameIcon
      target={{ kind: "item", id }}
      placeholder={<PackageOpen />}
      unconnectedText="—"
      className="fashion-item-icon"
      decorative
    />
  );
}

/**
 * 道具引用：图标位＋名称。公开且查得到名称的写成道具详情链接，其余写「—」或编号（不猜名称）。
 * `suffix`（手机并进链接的「×1」）写在链接里面，和名称一样是蓝色粗体；不是链接时跟在文字后面。
 */
export function ItemRefText({ view, suffix }: { view: RefView; suffix?: ReactNode }) {
  switch (view.kind) {
    case "hidden":
    case "unset":
      return (
        <span className="fashion-item">
          <ItemIcon id={null} />
          <span className="muted">—</span>
        </span>
      );
    case "missing":
      return (
        <span className="fashion-item">
          <ItemIcon id={null} />
          <span>道具 #{view.id}</span>
          {suffix}
        </span>
      );
    case "item":
      return (
        <span className="fashion-item">
          <ItemIcon id={view.id} />
          {view.name === null ? (
            <span>
              道具 #{view.id}
              {suffix}
            </span>
          ) : (
            <Link className="fashion-item-link" href={`/?item=${view.id}`}>
              {view.name}
              {suffix}
            </Link>
          )}
        </span>
      );
  }
}

/**
 * 「展示」标签：照游戏提示框画（评审记录第二十七节第 20 条），版式同道具展示面板（`.game-panel`）。
 * 灰底上居中一个 204 宽的框：名称居中，下面是说明原文，再是衬线字的数值行（`lines`）；
 * `outside` 的行放在框外，白底一行，值靠右。名称默认粗体（原型坐骑 GdGuI）；`plainName` 时常规字重（原型美容 n3ePB4）。
 */
export function ShowPanel({
  name,
  plainName = false,
  description,
  lines,
  outside,
}: {
  name: string | null;
  plainName?: boolean;
  description?: string | null;
  lines: { label: string; value: string }[];
  outside?: { label: string; value: string }[];
}) {
  return (
    <div className="fashion-show">
      <div className="fashion-show-stage">
        <div className="game-panel">
          {/* 名称已是弹窗标题，框里的名称不再是标题层级，免得读屏重复。 */}
          {name !== null && (
            <p className="game-name" data-plain={plainName || undefined}>
              {name}
            </p>
          )}
          {description && <p className="fashion-show-desc">{description}</p>}
          {lines.map((line) => (
            <p key={line.label}>
              {line.label}：{line.value}
            </p>
          ))}
        </div>
      </div>
      {outside && outside.length > 0 && (
        <dl className="fashion-show-outside">
          {outside.map((line) => (
            <div key={line.label}>
              <dt>{line.label}</dt>
              <dd>{line.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** 缺值写「—」。 */
export function orDash(value: number | string | null | undefined) {
  return value === null || value === undefined ? "—" : String(value);
}
