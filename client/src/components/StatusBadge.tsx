import type { Assignment } from "../types";

export const statusLabels: Record<Assignment["status"], string> = {
  pending: "待领取",
  accepted: "已领取",
  in_progress: "进行中",
  completed: "已完成",
  adjustment_requested: "调整审核中"
};

export function StatusBadge({ assignment }: { assignment: Assignment }) {
  return (
    <span className={`status-badge status-${assignment.status}`}>
      <span className="status-dot" />{statusLabels[assignment.status]}
    </span>
  );
}

export function OverdueBadge({ type }: { type: "claim" | "completion" }) {
  return <span className="overdue-badge">{type === "claim" ? "领取逾期" : "完成逾期"}</span>;
}
