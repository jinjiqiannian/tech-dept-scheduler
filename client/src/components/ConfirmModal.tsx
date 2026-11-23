import type { ReactNode } from "react";
import { Modal } from "./Modal";

interface ConfirmModalProps {
  title: string;
  eyebrow?: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** danger 用于不可恢复的操作（如彻底删除），按钮会变成实心红色 */
  tone?: "primary" | "danger";
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * 页面内的确认弹窗。刻意不用 window.confirm：原生弹窗样式不可控，
 * 在部分内嵌浏览器里会被直接拦截（点了等于取消），这里统一走自己的 Modal。
 */
export function ConfirmModal({ title, eyebrow, description, confirmLabel, cancelLabel = "取消", tone = "primary", busy = false, onConfirm, onClose }: ConfirmModalProps) {
  return (
    <Modal title={title} eyebrow={eyebrow} onClose={onClose}>
      <div className={`confirm-body${tone === "danger" ? " danger" : ""}`}>{description}</div>
      <div className="form-actions">
        <button className="button button-quiet" type="button" onClick={onClose} disabled={busy}>{cancelLabel}</button>
        <button className={`button ${tone === "danger" ? "button-danger" : "button-primary"}`} type="button" onClick={onConfirm} disabled={busy}>{busy ? "处理中…" : confirmLabel}</button>
      </div>
    </Modal>
  );
}
