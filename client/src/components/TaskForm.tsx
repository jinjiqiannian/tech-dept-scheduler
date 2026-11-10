import { useState, type FormEvent } from "react";
import { taskApi } from "../api/client";
import type { Member, Task, TaskInput } from "../types";
import { addDays, dateKey, defaultTaskTimes, fromLocalInput, toLocalInput } from "../utils/date";
import { ErrorMessage } from "./Feedback";
import { Modal } from "./Modal";

interface TaskFormProps {
  task: Task | null;
  members: Member[];
  defaultDate?: string;
  sourceTasks?: Task[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

function initialTimes(task: Task | null, defaultDate?: string) {
  if (task) return { startAt: toLocalInput(task.startAt), endAt: toLocalInput(task.endAt), claimDeadline: toLocalInput(task.claimDeadline) };
  if (defaultDate) {
    const deadline = dateKey(addDays(new Date(`${defaultDate}T00:00:00`), -1));
    return { startAt: `${defaultDate}T09:00`, endAt: `${defaultDate}T12:00`, claimDeadline: `${deadline}T18:00` };
  }
  return defaultTaskTimes();
}

export function TaskForm({ task, members, defaultDate, sourceTasks = [], onClose, onSaved }: TaskFormProps) {
  const times = initialTimes(task, defaultDate);
  const [sourceId, setSourceId] = useState("");
  const [title, setTitle] = useState(task?.title || "");
  const [description, setDescription] = useState(task?.description || "");
  const [startAt, setStartAt] = useState(times.startAt);
  const [endAt, setEndAt] = useState(times.endAt);
  const [claimDeadline, setClaimDeadline] = useState(times.claimDeadline);
  const [location, setLocation] = useState(task?.location || "");
  const [requiredCount, setRequiredCount] = useState(task?.requiredCount || 1);
  const [memberIds, setMemberIds] = useState<number[]>(task?.assignments.map((item) => item.memberId) || []);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const toggleMember = (id: number) => {
    setMemberIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const applySource = (value: string) => {
    setSourceId(value);
    const source = sourceTasks.find((item) => String(item.id) === value);
    if (!source) return;
    setTitle(source.title);
    setDescription(source.description);
    setLocation(source.location);
    setRequiredCount(source.requiredCount);
    const activeIds = new Set(members.filter((member) => member.is_active).map((member) => member.id));
    setMemberIds(source.assignments.map((item) => item.memberId).filter((id) => activeIds.has(id)));

    const sourceStart = new Date(source.startAt);
    const baseDay = defaultDate || dateKey(new Date());
    const start = new Date(`${baseDay}T00:00:00`);
    start.setHours(sourceStart.getHours(), sourceStart.getMinutes(), 0, 0);
    const end = new Date(start.getTime() + (new Date(source.endAt).getTime() - sourceStart.getTime()));
    const deadline = dateKey(addDays(start, -1));
    setStartAt(toLocalInput(start.toISOString()));
    setEndAt(toLocalInput(end.toISOString()));
    setClaimDeadline(`${deadline}T18:00`);
    setError("");
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (new Date(startAt) >= new Date(endAt)) {
      setError("结束时间必须晚于开始时间");
      return;
    }
    if (memberIds.length !== requiredCount) {
      setError(`已选择 ${memberIds.length} 人，请再${memberIds.length < requiredCount ? "选择" : "移除"} ${Math.abs(requiredCount - memberIds.length)} 人`);
      return;
    }
    const input: TaskInput = {
      title: title.trim(),
      description: description.trim(),
      startAt: fromLocalInput(startAt),
      endAt: fromLocalInput(endAt),
      location: location.trim(),
      claimDeadline: fromLocalInput(claimDeadline),
      requiredCount,
      memberIds
    };
    setSubmitting(true);
    setError("");
    try {
      if (task) await taskApi.update(task.id, input);
      else await taskApi.create(input);
      onSaved(task ? "任务已更新" : "任务已创建并通知到工作台");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "保存失败，请重试");
      setSubmitting(false);
    }
  };

  return (
    <Modal title={task ? "编辑任务" : "新建周末任务"} eyebrow={task ? `DISPATCH NO. ${String(task.id).padStart(3, "0")}` : "NEW DISPATCH"} onClose={onClose} wide>
      <form className="stack-form" onSubmit={submit}>
        <ErrorMessage message={error} />
        {!task && sourceTasks.length > 0 && <div className="source-task-picker">
          <label className="field"><span>从已有任务带入 <small>选填，只带入内容，不会修改原任务</small></span>
            <select value={sourceId} onChange={(event) => applySource(event.target.value)}>
              <option value="">不使用已有任务</option>
              {sourceTasks.map((source) => <option key={source.id} value={source.id}>{source.title}（{toLocalInput(source.startAt).replace("T", " ")}）</option>)}
            </select>
          </label>
          {sourceId && <p className="form-note">已带入名称、要求、地点、人员与时长，可直接修改日期后保存。</p>}
        </div>}
        <label className="field"><span>任务名称 <b>必填</b></span><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100} placeholder="例如：迎新晚会设备保障" required /></label>
        <label className="field"><span>工作内容与要求 <b>必填</b></span><textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={3000} rows={5} placeholder="写清工作内容、准备事项与完成标准" required /></label>
        <div className="form-grid two-columns">
          <label className="field"><span>开始时间</span><input type="datetime-local" value={startAt} onChange={(event) => setStartAt(event.target.value)} required /></label>
          <label className="field"><span>结束时间</span><input type="datetime-local" value={endAt} onChange={(event) => setEndAt(event.target.value)} required /></label>
        </div>
        <div className="form-grid two-columns">
          <label className="field"><span>领取截止时间</span><input type="datetime-local" value={claimDeadline} onChange={(event) => setClaimDeadline(event.target.value)} required /></label>
          <label className="field"><span>地点</span><input value={location} onChange={(event) => setLocation(event.target.value)} maxLength={200} placeholder="例如：大学生活动中心" required /></label>
        </div>
        <div className="member-picker">
          <div className="member-picker-heading"><div><span className="field-label">安排部员</span><p>所选人数必须与所需人数一致</p></div><label className="count-input"><input type="number" min={1} max={50} value={requiredCount} onChange={(event) => setRequiredCount(Number(event.target.value))} required /><span>人</span></label></div>
          <div className={`selection-count${memberIds.length === requiredCount ? " valid" : ""}`}>已选 <strong>{memberIds.length}</strong> / {requiredCount} 人</div>
          <div className="member-check-grid">
            {members.map((member) => {
              const selected = memberIds.includes(member.id);
              const disabled = !member.is_active && !selected;
              return <label key={member.id} className={`member-check${selected ? " selected" : ""}${disabled ? " disabled" : ""}`}><input type="checkbox" checked={selected} disabled={disabled} onChange={() => toggleMember(member.id)} /><span className="avatar small">{member.name.slice(0, 1)}</span><span><strong>{member.name}</strong><small>{member.is_active ? `@${member.username}` : "账号已停用"}</small></span><i>{selected ? "已选" : "选择"}</i></label>;
            })}
          </div>
        </div>
        <div className="form-actions"><button type="button" className="button button-quiet" onClick={onClose} disabled={submitting}>取消</button><button type="submit" className="button button-primary" disabled={submitting}>{submitting ? "正在保存…" : task ? "保存任务修改" : "创建并安排任务"}</button></div>
      </form>
    </Modal>
  );
}
