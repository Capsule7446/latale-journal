import type { ReactNode } from "react";
import { X } from "lucide-react";
import "./modal-shell.css";

/**
 * 弹出卡（桌面）与底部弹层（手机）的共用外壳零件：
 * - `ModalHead`：白底头部（图标、编号、名称、标签栏放这里）；下面接 `ModalStage`。
 * - `ModalStage`：内容区，#f5f5f7 底；各标签的内容放进白色圆角的 `.modal-card`（类名直接用）。
 * - `ModalClose`：右上角 44 圆形灰底「×」，和名称同一行。
 * - `SheetGrip`：手机底部弹层顶端的拖动条（桌面不显示）。
 */
export function ModalHead({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={className ? `modal-head ${className}` : "modal-head"}>{children}</div>;
}

export function ModalStage({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={className ? `modal-stage ${className}` : "modal-stage"}>{children}</div>;
}

export function ModalClose({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      className={className ? `modal-close ${className}` : "modal-close"}
      aria-label="关闭"
      onClick={onClick}
    >
      <X aria-hidden="true" />
    </button>
  );
}

export function SheetGrip() {
  return <span className="sheet-grip" aria-hidden="true" />;
}
