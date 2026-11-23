import { useCallback, useEffect, useMemo, useState } from "react";
import { adjustmentApi, memberApi, taskApi } from "../api/client";
import { AdjustmentModal } from "../components/AdjustmentModal";
import { ConfirmModal } from "../components/ConfirmModal";
import { EmptyState, ErrorMessage, LoadingState, SuccessMessage } from "../components/Feedback";
import { Icon } from "../components/Icon";
import { TaskCard } from "../components/TaskCard";
import { TaskForm } from "../components/TaskForm";
import type { AdjustmentRequest, Member, Task, TaskSummary } from "../types";
import { addDays, dateKey, startOfWeek, weekLabel } from "../utils/date";

export function LeaderDashboard() {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [tasks, setTasks] = useState<Task[]>([]);
  const [summary, setSummary] = useState<TaskSummary | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [requests, setRequests] = useState<AdjustmentRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [editor, setEditor] = useState<Task | null | undefined>(undefined);
  const [sourceTasks, setSourceTasks] = useState<Task[]>([]);
  const [createDate, setCreateDate] = useState<string | undefined>(undefined);
  const [selectedRequest, setSelectedRequest] = useState<AdjustmentRequest | null>(null);
  const [copyingId, setCopyingId] = useState<number | null>(null);
  const [actingId, setActingId] = useState<number | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Task | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const range = useMemo(() => ({
    from: weekStart.toISOString(),
    to: new Date(addDays(weekStart, 7).getTime() - 1).toISOString()
  }), [weekStart]);
  const archivedTasks = tasks.filter((task) => task.archivedAt);
  const visibleTasks = showArchived ? archivedTasks : tasks.filter((task) => !task.archivedAt);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [taskData, memberData, adjustmentData] = await Promise.all([taskApi.list(range), memberApi.list(), adjustmentApi.list()]);
      setTasks(taskData.tasks);
      setSummary(taskData.summary);
      setMembers(memberData.members);
      setRequests(adjustmentData.requests);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "看板加载失败，请重试");
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => { void load(); }, [load]);

  const openCreate = async () => {
    setCreateDate(dateKey(addDays(weekStart, 5)));
    setEditor(null);
    setSourceTasks([]);
    try {
      const data = await taskApi.list({ from: addDays(new Date(), -90).toISOString(), to: addDays(new Date(), 60).toISOString() });
      setSourceTasks([...data.tasks].reverse());
    } catch {
      setSourceTasks([]);
    }
  };

  const saved = (message: string) => {
    setEditor(undefined);
    setSuccess(message);
    void load();
  };

  const handled = (message: string) => {
    setSelectedRequest(null);
    setSuccess(message);
    void load();
  };

  const copyToNextWeek = async (task: Task) => {
    if (copyingId !== null) return;
    setCopyingId(task.id);
    setError("");
    setSuccess("");
    try {
      await taskApi.copy(task.id, {
        startAt: addDays(new Date(task.startAt), 7).toISOString(),
        endAt: addDays(new Date(task.endAt), 7).toISOString(),
        claimDeadline: addDays(new Date(task.claimDeadline), 7).toISOString()
      });
      setSuccess(`“${task.title}”已复制到下一周`);
      setWeekStart((current) => addDays(current, 7));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "复制失败，请重试");
    } finally {
      setCopyingId(null);
    }
  };

  const changeWeek = (days: number) => {
    setSuccess("");
    setWeekStart((current) => addDays(current, days));
  };

  // 归档只是把任务从看板收起，数据全保留，所以确认框写清"可以恢复"即可，不用吓人
  const archive = async () => {
    const task = archiveTarget;
    if (!task || actingId !== null) return;
    setActingId(task.id);
    setError("");
    setSuccess("");
    try {
      const result = await taskApi.archive(task.id);
      setArchiveTarget(null);
      setSuccess(`「${result.task.title}」已归档，可在「已归档」里查看或恢复`);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "归档失败，请重试");
    } finally {
      setActingId(null);
    }
  };

  // 彻底删除不可恢复，所以单独一个弹窗、红色按钮，并写清会连带删掉什么
  const remove = async () => {
    const task = deleteTarget;
    if (!task || actingId !== null) return;
    setActingId(task.id);
    setError("");
    setSuccess("");
    try {
      await taskApi.remove(task.id);
      setDeleteTarget(null);
      setSuccess(`「${task.title}」已彻底删除`);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "删除失败，请重试");
    } finally {
      setActingId(null);
    }
  };

  const restore = async (task: Task) => {
    if (actingId !== null) return;
    setActingId(task.id);
    setError("");
    setSuccess("");
    try {
      const result = await taskApi.restore(task.id);
      setSuccess(`「${result.task.title}」已恢复`);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "恢复失败，请重试");
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="page enter-animation">
      <header className="page-header board-header">
        <div><p className="eyebrow">WEEKLY DISPATCH BOARD</p><h1>周任务看板</h1><p>安排人员、确认状态，把本周工作交代清楚。</p></div>
        <button className="button button-primary" type="button" onClick={() => void openCreate()}><Icon name="plus" />新建任务</button>
      </header>

      <section className="week-switcher paper-panel">
        <button className="icon-button" type="button" onClick={() => changeWeek(-7)} aria-label="上一周"><Icon name="left" /></button>
        <div><span className="eyebrow">本周值班周期</span><strong>{weekLabel(weekStart)}</strong></div>
        <input type="date" aria-label="选择所在周" value={dateKey(weekStart)} onChange={(event) => event.target.value && setWeekStart(startOfWeek(new Date(`${event.target.value}T00:00:00`)))} />
        <button className="text-button today-button" type="button" onClick={() => setWeekStart(startOfWeek(new Date()))}>回到本周</button>
        <button className="icon-button" type="button" onClick={() => changeWeek(7)} aria-label="下一周"><Icon name="right" /></button>
      </section>

      <ErrorMessage message={error} onRetry={() => void load()} />
      <SuccessMessage message={success} />

      <section className="summary-strip" aria-label="本周任务汇总">
        <div><span>任务总数</span><strong>{summary?.taskCount ?? "—"}</strong><small>TASKS</small></div>
        <div><span>所需人次</span><strong>{summary?.requiredPeople ?? "—"}</strong><small>PEOPLE</small></div>
        <div><span>待领取</span><strong className="accent-orange">{summary?.pendingCount ?? "—"}</strong><small>PENDING</small></div>
        <div><span>调整申请</span><strong className="accent-blue">{summary?.adjustmentCount ?? "—"}</strong><small>REQUESTS</small></div>
      </section>

      {!loading && requests.length > 0 && <section className="adjustment-section paper-panel">
        <div className="section-title-row"><div><p className="eyebrow">NEEDS YOUR DECISION</p><h2>待处理调整 <span>{requests.length}</span></h2></div><span className="section-note">原安排处理前持续有效</span></div>
        <div className="request-list">{requests.map((request) => <article className="request-row" key={request.id}><div className="request-person"><span className="avatar small">{request.memberName.slice(0, 1)}</span><div><strong>{request.taskTitle}</strong><span>{request.memberName} 申请调整</span></div></div><p>{request.reason}</p><button className="button button-secondary button-small" type="button" onClick={() => setSelectedRequest(request)}>处理申请</button></article>)}</div>
      </section>}

      <section className="task-list-section">
        <div className="section-title-row">
          <div><p className="eyebrow">ASSIGNMENT SHEETS</p><h2>任务安排</h2></div>
          <div className="section-tools">
            <span className="section-note">按开始时间排序</span>
            {archivedTasks.length > 0 && <button type="button" className={`text-button archive-toggle${showArchived ? " active" : ""}`} onClick={() => setShowArchived((value) => !value)}>{showArchived ? "隐藏已归档" : `已归档 ${archivedTasks.length}`}</button>}
          </div>
        </div>
        {loading ? <LoadingState /> : visibleTasks.length === 0 ? <EmptyState title={showArchived ? "没有已归档的任务" : "这一周还没有任务"} description={showArchived ? "归档过的任务会出现在这里，可以随时恢复。" : "点击“新建任务”，写下第一张周末值班单。"} /> : <div className="task-list">{visibleTasks.map((task) => <TaskCard key={task.id} task={task} mode="leader" busy={copyingId === task.id || actingId === task.id} onEdit={() => setEditor(task)} onCopy={() => void copyToNextWeek(task)} onArchive={() => setArchiveTarget(task)} onRestore={() => void restore(task)} onDelete={() => setDeleteTarget(task)} />)}</div>}
      </section>

      {editor !== undefined && <TaskForm task={editor} members={members} defaultDate={createDate} sourceTasks={sourceTasks} onClose={() => setEditor(undefined)} onSaved={saved} />}
      {selectedRequest && <AdjustmentModal request={selectedRequest} members={members} onClose={() => setSelectedRequest(null)} onHandled={handled} />}
      {archiveTarget && <ConfirmModal
        eyebrow="ARCHIVE TASK"
        title={`归档「${archiveTarget.title}」？`}
        description={<>
          <p>归档后这条任务会从看板收起，部员不需要再处理，未完成的调整申请会自动关闭。</p>
          <p>任务内容、人员安排、已提交的成果都会保留，随时可以在「已归档」里恢复。</p>
        </>}
        confirmLabel="归档"
        busy={actingId === archiveTarget.id}
        onConfirm={() => void archive()}
        onClose={() => setArchiveTarget(null)}
      />}
      {deleteTarget && <ConfirmModal
        eyebrow="DELETE PERMANENTLY"
        tone="danger"
        title={`彻底删除「${deleteTarget.title}」？`}
        description={<>
          <p><strong>这个操作不可恢复。</strong>任务内容、{deleteTarget.assignments.length} 位参与人的安排、已提交的成果说明和附件文件都会一起从系统中删除。</p>
          <p>如果只是想把任务从看板收起，请用「归档」——归档会保留全部记录，随时可以恢复。</p>
        </>}
        confirmLabel="彻底删除"
        busy={actingId === deleteTarget.id}
        onConfirm={() => void remove()}
        onClose={() => setDeleteTarget(null)}
      />}
    </div>
  );
}
