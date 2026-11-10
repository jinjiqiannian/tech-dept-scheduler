import { useState, type FormEvent } from "react";
import { assignmentApi } from "../api/client";
import type { Task } from "../types";
import { ErrorMessage } from "./Feedback";
import { Modal } from "./Modal";

export function RequestAdjustmentModal({ task, onClose, onRequested }: { task: Task; onClose: () => void; onRequested: (message: string) => void }) {
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const assignment = task.myAssignment;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!assignment || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const result = await assignmentApi.requestAdjustment(assignment.id, assignment.version, reason.trim());
      onRequested(result.message);
    } catch (reasonValue) {
      setError(reasonValue instanceof Error ? reasonValue.message : "申请提交失败，请重试");
      setSubmitting(false);
    }
  };

  return (
    <Modal title="申请调整任务" eyebrow={`DISPATCH NO. ${String(task.id).padStart(3, "0")}`} onClose={onClose}>
      <form className="stack-form" onSubmit={submit}>
        <div className="form-context"><strong>{task.title}</strong><span>提交申请后，原安排仍然保留，由部长处理。</span></div>
        <ErrorMessage message={error} />
        <label className="field"><span>调整原因 <b>必填</b></span><textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={5} maxLength={1000} placeholder="请说明时间冲突、地点问题或其他需要调整的原因" required /></label>
        <div className="form-actions"><button type="button" className="button button-quiet" onClick={onClose} disabled={submitting}>取消</button><button type="submit" className="button button-primary" disabled={submitting || !reason.trim()}>{submitting ? "正在提交…" : "提交调整申请"}</button></div>
      </form>
    </Modal>
  );
}
