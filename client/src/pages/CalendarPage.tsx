import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { activityApi, calendarApi, memberApi, taskApi } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { ActivityForm } from "../components/ActivityForm";
import { ConfirmModal } from "../components/ConfirmModal";
import { EmptyState, ErrorMessage, LoadingState, SuccessMessage } from "../components/Feedback";
import { Icon } from "../components/Icon";
import { TaskForm } from "../components/TaskForm";
import type { CalendarItem, Member, Task } from "../types";
import { addDays, dateKey, formatDateTime, getMonthDays } from "../utils/date";

function activityOccursOn(activity: CalendarItem, day: string): boolean {
  const dayStart = new Date(`${day}T00:00:00`);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);
  return new Date(activity.startAt) < dayEnd && new Date(activity.endAt) > dayStart;
}

interface TaskFormState {
  task: Task | null;
  defaultDate?: string;
}

export function CalendarPage() {
  const { user } = useAuth();
  const [month, setMonth] = useState(() => dateKey(new Date()).slice(0, 7));
  const [tasks, setTasks] = useState<CalendarItem[]>([]);
  const [activities, setActivities] = useState<CalendarItem[]>([]);
  const [selectedDate, setSelectedDate] = useState(dateKey(new Date()));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [activityEditor, setActivityEditor] = useState<CalendarItem | null | undefined>(undefined);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [pendingActivity, setPendingActivity] = useState<CalendarItem | null>(null);
  const [taskForm, setTaskForm] = useState<TaskFormState | null>(null);
  const [formMembers, setFormMembers] = useState<Member[]>([]);
  const [formSources, setFormSources] = useState<Task[]>([]);
  const [preparing, setPreparing] = useState<number | "new" | null>(null);
  const days = useMemo(() => getMonthDays(month), [month]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [data, activityData] = await Promise.all([calendarApi.get(month), activityApi.list()]);
      setTasks(data.tasks);
      setActivities(data.activities.map((item) => ({
        ...item,
        description: activityData.activities.find((activity) => activity.id === item.id)?.description || ""
      })));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "日历加载失败");
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => { void load(); }, [load]);

  const changeMonth = (offset: number) => {
    const next = new Date(`${month}-01T00:00:00`);
    next.setMonth(next.getMonth() + offset);
    const nextMonth = dateKey(next).slice(0, 7);
    setMonth(nextMonth);
    setSelectedDate(`${nextMonth}-01`);
    setSuccess("");
  };

  const dayTasks = tasks.filter((task) => dateKey(new Date(task.endAt)) === selectedDate);
  const dayActivities = activities.filter((activity) => activityOccursOn(activity, selectedDate));

  const openTaskForm = async (options: { taskId?: number; defaultDate?: string }) => {
    if (preparing !== null) return;
    setPreparing(options.taskId ?? "new");
    setError("");
    try {
      const from = addDays(new Date(), -90).toISOString();
      const to = addDays(new Date(), 60).toISOString();
      const [memberData, taskData, detail] = await Promise.all([
        memberApi.list(),
        taskApi.list({ from, to }),
        options.taskId ? taskApi.get(options.taskId) : Promise.resolve(null)
      ]);
      setFormMembers(memberData.members);
      setFormSources([...taskData.tasks].reverse());
      setTaskForm({ task: detail?.task || null, defaultDate: options.defaultDate });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "任务表单加载失败，请重试");
    } finally {
      setPreparing(null);
    }
  };

  const removeActivity = async (activity: CalendarItem) => {
    if (deletingId !== null) return;
    setPendingActivity(activity);
  };

  const confirmRemoveActivity = async () => {
    const activity = pendingActivity;
    if (!activity || deletingId !== null) return;
    setDeletingId(activity.id);
    setError("");
    try {
      await activityApi.delete(activity.id);
      setSuccess("部门活动已删除");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "活动删除失败");
    } finally {
      setDeletingId(null);
      setPendingActivity(null);
    }
  };

  return (
    <div className="page calendar-page enter-animation">
      <header className="page-header"><div><p className="eyebrow">MONTHLY SCHEDULE</p><h1>部门日历</h1><p>{user?.role === "leader" ? "全部任务与部门活动，一屏核对；选中日期即可安排任务。" : "只显示你的任务与全部门活动。"}</p></div>{user?.role === "leader" && <button className="button button-primary" type="button" onClick={() => setActivityEditor(null)}><Icon name="plus" />新增活动</button>}</header>
      <ErrorMessage message={error} onRetry={() => void load()} />
      <SuccessMessage message={success} />
      <div className="calendar-layout">
        <section className="calendar-sheet paper-panel">
          <div className="calendar-toolbar"><button className="icon-button" type="button" onClick={() => changeMonth(-1)} aria-label="上个月"><Icon name="left" /></button><div><span className="eyebrow">值班月历</span><strong>{month.replace("-", " 年 ")} 月</strong></div><input type="month" value={month} aria-label="选择月份" onChange={(event) => { if (event.target.value) { setMonth(event.target.value); setSelectedDate(`${event.target.value}-01`); } }} /><button className="icon-button" type="button" onClick={() => changeMonth(1)} aria-label="下个月"><Icon name="right" /></button></div>
          <div className="calendar-legend"><span><i className="task-dot" />任务截止</span><span><i className="activity-dot" />部门活动</span></div>
          <div className="calendar-weekdays">{["周一", "周二", "周三", "周四", "周五", "周六", "周日"].map((day) => <span key={day}>{day}</span>)}</div>
          {loading ? <LoadingState label="正在整理月历…" /> : <div className="calendar-grid">{days.map((day) => {
            const key = dateKey(day);
            const dayTaskCount = tasks.filter((task) => dateKey(new Date(task.endAt)) === key).length;
            const dayActivityCount = activities.filter((activity) => activityOccursOn(activity, key)).length;
            const outside = key.slice(0, 7) !== month;
            const today = key === dateKey(new Date());
            return <button type="button" key={key} className={`calendar-day${outside ? " outside" : ""}${selectedDate === key ? " selected" : ""}${today ? " today" : ""}`} onClick={() => setSelectedDate(key)}><span className="day-number">{day.getDate()}</span><span className="day-events">{dayTaskCount > 0 && <span className="calendar-event task-event"><i />{dayTaskCount} 项任务</span>}{dayActivityCount > 0 && <span className="calendar-event activity-event"><i />{dayActivityCount} 项活动</span>}</span></button>;
          })}</div>}
        </section>
        <aside className="day-agenda paper-panel">
          <div className="agenda-heading"><p className="eyebrow">DAILY AGENDA</p><h2>{selectedDate.slice(5).replace("-", " 月 ")} 日</h2><p>当天任务与活动</p></div>
          {user?.role === "leader" && <button className="button button-secondary button-small agenda-create-task" type="button" onClick={() => void openTaskForm({ defaultDate: selectedDate })} disabled={preparing !== null}><Icon name="plus" size={16} />{preparing === "new" ? "正在打开…" : "在这天安排任务"}</button>}
          {dayTasks.length === 0 && dayActivities.length === 0 ? <EmptyState title="当天没有安排" description={user?.role === "leader" ? "可点击上方按钮，在这天直接安排任务。" : "选择带标记的日期查看任务或活动。"} /> : <div className="agenda-list">
            {dayTasks.map((task) => <article className="agenda-item task-agenda" key={`task-${task.id}`}><span className="agenda-type">任务截止</span><h3><Link to={`/tasks/${task.id}`}>{task.title}</Link></h3><p>{formatDateTime(task.startAt)}</p><p>{task.location}</p>{user?.role === "leader" && <div className="agenda-actions"><button className="text-button" type="button" disabled={preparing !== null} onClick={() => void openTaskForm({ taskId: task.id })}>{preparing === task.id ? "加载中…" : "编辑任务"}</button></div>}</article>)}
            {dayActivities.map((activity) => <article className="agenda-item activity-agenda" key={`activity-${activity.id}`}><span className="agenda-type">部门活动</span><h3>{activity.title}</h3><p>{formatDateTime(activity.startAt)}</p><p>{activity.location || "地点待定"}</p>{activity.description && <p className="agenda-description">{activity.description}</p>}{user?.role === "leader" && <div className="agenda-actions"><button className="text-button" type="button" onClick={() => setActivityEditor(activity)}>编辑</button><button className="text-button danger-text" type="button" disabled={deletingId === activity.id} onClick={() => void removeActivity(activity)}>{deletingId === activity.id ? "删除中…" : "删除"}</button></div>}</article>)}
          </div>}
        </aside>
      </div>
      {activityEditor !== undefined && <ActivityForm activity={activityEditor} defaultDate={selectedDate} onClose={() => setActivityEditor(undefined)} onSaved={(message) => { setActivityEditor(undefined); setSuccess(message); void load(); }} />}
      {taskForm && <TaskForm task={taskForm.task} members={formMembers} defaultDate={taskForm.defaultDate} sourceTasks={formSources} onClose={() => setTaskForm(null)} onSaved={(message) => { setTaskForm(null); setSuccess(message); void load(); }} />}
      {pendingActivity && <ConfirmModal
        eyebrow="DELETE ACTIVITY"
        title={`删除活动「${pendingActivity.title}」？`}
        description={<p>删除后这条部门活动会从日历上消失，无法恢复。关联的任务不受影响。</p>}
        confirmLabel="删除"
        busy={deletingId === pendingActivity.id}
        onConfirm={() => void confirmRemoveActivity()}
        onClose={() => setPendingActivity(null)}
      />}
    </div>
  );
}
