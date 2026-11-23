import { useCallback, useEffect, useMemo, useState } from "react";
import { assignmentApi, taskApi } from "../api/client";
import { EmptyState, ErrorMessage, LoadingState, SuccessMessage } from "../components/Feedback";
import { RequestAdjustmentModal } from "../components/RequestAdjustmentModal";
import { TaskCard } from "../components/TaskCard";
import type { Task } from "../types";

type Filter = "all" | "pending" | "accepted";

const statusOrder = { pending: 0, adjustment_requested: 1, accepted: 2, in_progress: 3, completed: 4 };

export function MemberTasksPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [adjusting, setAdjusting] = useState<Task | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await taskApi.list();
      setTasks(data.tasks);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "任务加载失败，请重试");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const visibleTasks = useMemo(() => tasks.filter((task) => {
    if (filter === "all") return true;
    // 已归档任务只出现在「全部」里，不算待领取也不算已领取
    if (task.archivedAt) return false;
    if (filter === "pending") return task.myAssignment?.status === "pending";
    return task.myAssignment && !["pending", "adjustment_requested"].includes(task.myAssignment.status);
  }).sort((a, b) => {
    const archiveDifference = Number(Boolean(a.archivedAt)) - Number(Boolean(b.archivedAt));
    const statusDifference = statusOrder[a.myAssignment?.status || "pending"] - statusOrder[b.myAssignment?.status || "pending"];
    return archiveDifference || statusDifference || new Date(a.startAt).getTime() - new Date(b.startAt).getTime();
  }), [tasks, filter]);

  const accept = async (task: Task) => {
    const assignment = task.myAssignment;
    if (!assignment || busyId !== null) return;
    setBusyId(assignment.id);
    setError("");
    setSuccess("");
    try {
      const result = await assignmentApi.accept(assignment.id, assignment.version);
      setSuccess(result.message);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "领取失败，请刷新后重试");
    } finally {
      setBusyId(null);
    }
  };

  const requested = (message: string) => {
    setAdjusting(null);
    setSuccess(message);
    void load();
  };

  const pendingCount = tasks.filter((task) => !task.archivedAt && task.myAssignment?.status === "pending").length;
  const claimedCount = tasks.filter((task) => !task.archivedAt && task.myAssignment && !["pending", "adjustment_requested"].includes(task.myAssignment.status)).length;

  return (
    <div className="page enter-animation">
      <header className="page-header member-task-header">
        <div><p className="eyebrow">MY WEEKEND DISPATCH</p><h1>我的任务</h1><p>{pendingCount ? `有 ${pendingCount} 项任务等待你确认领取。` : "当前没有待领取任务，执行安排都在下方。"}</p></div>
        <div className="pending-indicator"><span>待领取</span><strong>{pendingCount}</strong></div>
      </header>
      <div className="filter-tabs" role="tablist" aria-label="任务筛选">
        <button type="button" role="tab" aria-selected={filter === "all"} className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>全部 <span>{tasks.length}</span></button>
        <button type="button" role="tab" aria-selected={filter === "pending"} className={filter === "pending" ? "active" : ""} onClick={() => setFilter("pending")}>待领取 <span>{pendingCount}</span></button>
        <button type="button" role="tab" aria-selected={filter === "accepted"} className={filter === "accepted" ? "active" : ""} onClick={() => setFilter("accepted")}>已领取 <span>{claimedCount}</span></button>
      </div>
      <ErrorMessage message={error} onRetry={() => void load()} />
      <SuccessMessage message={success} />
      {loading ? <LoadingState /> : visibleTasks.length === 0 ? <EmptyState title={filter === "pending" ? "没有待领取任务" : "这里暂时没有任务"} description={filter === "all" ? "部长安排任务后，会出现在你的值班单里。" : "切换到其他筛选查看任务安排。"} /> : <div className="task-list">{visibleTasks.map((task) => <TaskCard key={task.id} task={task} mode="member" busy={busyId === task.myAssignment?.id} onAccept={() => void accept(task)} onAdjust={() => setAdjusting(task)} />)}</div>}
      {adjusting && <RequestAdjustmentModal task={adjusting} onClose={() => setAdjusting(null)} onRequested={requested} />}
    </div>
  );
}
