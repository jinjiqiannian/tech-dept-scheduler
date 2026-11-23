import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { assignmentApi, taskApi } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { DeliverablePanel } from "../components/DeliverablePanel";
import { EmptyState, ErrorMessage, LoadingState, SuccessMessage } from "../components/Feedback";
import { Icon } from "../components/Icon";
import { RequestAdjustmentModal } from "../components/RequestAdjustmentModal";
import { OverdueBadge, StatusBadge } from "../components/StatusBadge";
import type { AssignmentStatus, Task } from "../types";
import { formatFullDateTime } from "../utils/date";

export function TaskDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [task, setTask] = useState<Task | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [adjusting, setAdjusting] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError("");
    try {
      const data = await taskApi.get(Number(id));
      setTask(data.task);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "任务详情加载失败");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const accept = async () => {
    const assignment = task?.myAssignment;
    if (!assignment || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await assignmentApi.accept(assignment.id, assignment.version);
      setSuccess(result.message);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "领取失败，请刷新后重试");
    } finally {
      setBusy(false);
    }
  };

  const progress = async (status: Extract<AssignmentStatus, "in_progress" | "completed">) => {
    const assignment = task?.myAssignment;
    if (!assignment || busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const result = await assignmentApi.progress(assignment.id, assignment.version, status);
      setSuccess(result.message);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "进度更新失败，请刷新后重试");
    } finally {
      setBusy(false);
    }
  };

  if (loading && !task) return <LoadingState label="正在打开值班单…" />;
  if (!task) return <div className="page"><ErrorMessage message={error || "任务不存在"} onRetry={() => void load()} /><EmptyState title="无法打开任务" description="任务可能不存在，或你没有查看权限。" /><Link className="button button-secondary" to={user?.role === "leader" ? "/board" : "/my"}>返回任务列表</Link></div>;

  const mine = task.myAssignment;
  const partners = mine ? task.assignments.filter((item) => item.id !== mine.id) : [];
  const canEditDeliverable = user?.role === "member" && mine && !task.archivedAt && ["accepted", "in_progress", "completed"].includes(mine.status);

  return (
    <div className="page detail-page enter-animation">
      <Link to={user?.role === "leader" ? "/board" : "/my"} className="back-link"><Icon name="left" size={17} />返回{user?.role === "leader" ? "周任务看板" : "我的任务"}</Link>
      <ErrorMessage message={error} onRetry={() => void load()} />
      <SuccessMessage message={success} />
      <article className="dispatch-detail paper-panel">
        <header className="dispatch-detail-header">
          <div className="detail-number"><span>WEEKEND DISPATCH</span><strong>NO. {String(task.id).padStart(3, "0")}</strong></div>
          <div className="detail-status">{task.archivedAt ? <span className="status-badge status-archived">已归档</span> : mine ? <StatusBadge assignment={mine} /> : <span className={`overall-status${task.isCompleted ? " completed" : ""}`}>{task.isCompleted ? "全员已完成" : "任务执行中"}</span>}{!task.archivedAt && mine?.claimOverdue && <OverdueBadge type="claim" />}{!task.archivedAt && mine?.completionOverdue && <OverdueBadge type="completion" />}</div>
        </header>
        <div className="detail-title"><p className="eyebrow">任务名称 / TASK</p><h1>{task.title}</h1><p>由 {task.creatorName} 发布</p></div>
        <div className="detail-time-grid">
          <div><span>开始时间</span><strong>{formatFullDateTime(task.startAt)}</strong></div>
          <div><span>结束时间</span><strong>{formatFullDateTime(task.endAt)}</strong></div>
          <div><span>领取截止</span><strong>{formatFullDateTime(task.claimDeadline)}</strong></div>
          <div><span>所需人数</span><strong>{task.requiredCount} 人</strong></div>
        </div>
        <div className="detail-info-grid">
          <section><h2>工作地点</h2><p className="with-icon"><Icon name="pin" />{task.location}</p></section>
          <section><h2>{user?.role === "leader" ? "参与人员" : "我的搭档"}</h2><p className="with-icon"><Icon name="users" />{user?.role === "leader" ? task.assignments.map((item) => item.memberName).join("、") : partners.length ? partners.map((item) => item.memberName).join("、") : "无搭档，独立完成"}</p></section>
        </div>
        <section className="requirement-section"><h2>工作内容与要求</h2><p>{task.description}</p></section>

        {task.archivedAt && <p className="archived-note"><Icon name="file" />该任务已归档，不需要再执行；记录与成果都已保留，如需继续请联系部长恢复。</p>}

        {user?.role === "member" && mine && !task.archivedAt && <section className="progress-section">
          <div className="section-title-row"><div><p className="eyebrow">MY PROGRESS</p><h2>我的执行进度</h2></div></div>
          <div className="progress-track">
            {(["accepted", "in_progress", "completed"] as const).map((status, index) => {
              const currentIndex = mine.status === "accepted" ? 0 : mine.status === "in_progress" ? 1 : mine.status === "completed" ? 2 : -1;
              return <div className={`progress-step${index <= currentIndex ? " reached" : ""}`} key={status}><span>{index < currentIndex ? <Icon name="check" size={16} /> : index + 1}</span><strong>{index === 0 ? "已领取 · 待开始" : index === 1 ? "进行中" : "已完成"}</strong></div>;
            })}
          </div>
          {mine.status === "pending" && <div className="detail-actions"><button className="button button-quiet" type="button" onClick={() => setAdjusting(true)} disabled={busy}>申请调整</button><button className="button button-primary" type="button" onClick={() => void accept()} disabled={busy}><Icon name="check" />{busy ? "处理中…" : "确认领取任务"}</button></div>}
          {mine.status === "adjustment_requested" && <p className="form-note">调整申请正在等待部长处理，原任务安排仍然保留。</p>}
          {mine.status === "accepted" && <button className="button button-primary" type="button" onClick={() => void progress("in_progress")} disabled={busy}>{busy ? "正在更新…" : "开始工作，转为进行中"}</button>}
          {mine.status === "in_progress" && <button className="button button-primary" type="button" onClick={() => void progress("completed")} disabled={busy}>{busy ? "正在更新…" : "标记为已完成"}</button>}
          {mine.status === "completed" && <p className="completion-note"><Icon name="check" />这项工作已完成，仍可补充成果说明与附件。</p>}
        </section>}
      </article>

      {user?.role === "leader" ? <section className="leader-output-section">
        <div className="section-title-row"><div><p className="eyebrow">MEMBER STATUS & OUTPUT</p><h2>人员进度与成果</h2></div><span className="section-note">{task.assignments.length} 位参与人</span></div>
        <div className="member-output-list">{task.assignments.map((assignment) => <article className="paper-panel member-output" key={assignment.id}><header><div className="request-person"><span className="avatar">{assignment.memberName.slice(0, 1)}</span><div><strong>{assignment.memberName}</strong><span>安排版本 v{assignment.version}</span></div></div><div className="badge-row"><StatusBadge assignment={assignment} />{assignment.claimOverdue && <OverdueBadge type="claim" />}{assignment.completionOverdue && <OverdueBadge type="completion" />}</div></header><DeliverablePanel assignment={assignment} editable={false} /></article>)}</div>
      </section> : mine && !task.archivedAt && (canEditDeliverable ? <div className="paper-panel detail-deliverable"><DeliverablePanel assignment={mine} editable /> </div> : <p className="form-note standalone-note">确认领取后，即可在此提交成果说明和附件。</p>)}

      {adjusting && <RequestAdjustmentModal task={task} onClose={() => setAdjusting(false)} onRequested={(message) => { setAdjusting(false); setSuccess(message); void load(); }} />}
    </div>
  );
}
