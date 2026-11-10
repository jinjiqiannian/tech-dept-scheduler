import { useState, type FormEvent } from "react";
import { activityApi } from "../api/client";
import type { CalendarItem } from "../types";
import { fromLocalInput, toLocalInput } from "../utils/date";
import { ErrorMessage } from "./Feedback";
import { Modal } from "./Modal";

export function ActivityForm({ activity, defaultDate, onClose, onSaved }: { activity: CalendarItem | null; defaultDate: string; onClose: () => void; onSaved: (message: string) => void }) {
  const [title, setTitle] = useState(activity?.title || "");
  const [description, setDescription] = useState(activity?.description || "");
  const [startAt, setStartAt] = useState(activity ? toLocalInput(activity.startAt) : `${defaultDate}T09:00`);
  const [endAt, setEndAt] = useState(activity ? toLocalInput(activity.endAt) : `${defaultDate}T10:00`);
  const [location, setLocation] = useState(activity?.location || "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (new Date(startAt) >= new Date(endAt)) {
      setError("结束时间必须晚于开始时间");
      return;
    }
    setSubmitting(true);
    setError("");
    const input = { title: title.trim(), description: description.trim(), startAt: fromLocalInput(startAt), endAt: fromLocalInput(endAt), location: location.trim() };
    try {
      if (activity) await activityApi.update(activity.id, input);
      else await activityApi.create(input);
      onSaved(activity ? "活动已更新" : "部门活动已添加");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "活动保存失败，请重试");
      setSubmitting(false);
    }
  };

  return (
    <Modal title={activity ? "编辑部门活动" : "新增部门活动"} eyebrow="DEPARTMENT ACTIVITY" onClose={onClose}>
      <form className="stack-form" onSubmit={submit}>
        <ErrorMessage message={error} />
        <label className="field"><span>活动名称</span><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} required /></label>
        <div className="form-grid two-columns"><label className="field"><span>开始时间</span><input type="datetime-local" value={startAt} onChange={(event) => setStartAt(event.target.value)} required /></label><label className="field"><span>结束时间</span><input type="datetime-local" value={endAt} onChange={(event) => setEndAt(event.target.value)} required /></label></div>
        <label className="field"><span>活动地点 <small>选填</small></span><input value={location} onChange={(event) => setLocation(event.target.value)} maxLength={200} /></label>
        <label className="field"><span>活动说明 <small>选填</small></span><textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={5} maxLength={3000} /></label>
        <div className="form-actions"><button type="button" className="button button-quiet" onClick={onClose} disabled={submitting}>取消</button><button type="submit" className="button button-primary" disabled={submitting}>{submitting ? "正在保存…" : "保存活动"}</button></div>
      </form>
    </Modal>
  );
}
