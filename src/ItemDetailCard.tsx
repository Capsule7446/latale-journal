import { useRef } from "react";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { Dialog, Modal, ModalOverlay } from "react-aria-components";
import { useCardScroll } from "./card-scroll";
import { originOf } from "./navigation";

/**
 * 道具详情的容器（评审记录第十四节、第二十一节）：桌面是 960 宽的弹出卡，手机是整页（同一层，
 * 样式铺满）。Esc、点遮罩、点「关闭」都等于后退一步；列表一直挂在下面，所以页码、搜索、筛选、
 * 滚动位置原样还在，焦点由 React Aria 还给打开前的那一格。
 *
 * 内容区归各标签：#58–#60 只改 `ItemDetails` 里各标签的内容，不管外壳。
 */
export function ItemDetailCard({
  onClose,
  scrollKey,
  children,
}: {
  onClose: () => void;
  /** 换了一件道具就变：卡片滚回顶部。 */
  scrollKey: string;
  children: ReactNode;
}) {
  const card = useRef<HTMLElement>(null);
  useCardScroll(card, scrollKey);
  return (
    <ModalOverlay
      className="item-modal-overlay"
      isOpen
      isDismissable
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Modal className="item-modal">
        <Dialog className="item-dialog" id="item-dialog" aria-label="道具详情" ref={card}>
          {children}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/**
 * 手机顶栏：44 高，只有左上「‹ 返回」；从任务来的详情写「返回任务」。桌面没有这条顶栏，
 * 关闭用头部右上角的圆形「×」（`ModalClose`）。
 */
export function DetailBar({ onClose }: { onClose: () => void }) {
  return (
    <div className="detail-toolbar">
      <button
        type="button"
        className="button back-button"
        data-origin={originOf()}
        onClick={onClose}
      >
        <ChevronLeft aria-hidden="true" />
        {originOf() === "quest" ? "返回任务" : "返回"}
      </button>
    </div>
  );
}
