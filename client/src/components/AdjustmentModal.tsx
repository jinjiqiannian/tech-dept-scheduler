import { useState, type FormEvent } from "react";
import { adjustmentApi } from "../api/client";
import type { AdjustmentRequest, Member } from "../types";
import { formatDateTime, fromLocalInput, toLocalInput } from "../utils/date";
import { ErrorMessage } from "./Feedback";
import { Modal } from "./Modal";

type Action = "reject" | "reschedule" | "replace";

export function AdjustmentModal({ request, members, onClose, onHandled }: {
  request: AdjustmentRequest;
  members: Member[];
  onClose: () => void;
  onHandled: (message: string) => void;
}) {
  const [action, setAction] = useState<Action>("reject");
  const [note, setNote] = useState("");
  const [startAt, setStartAt] = useState(request.startAt ? toLocalInput(request.startAt) : "");
  const [endAt, setEndAt] = useState(request.endAt ? toLocalInput(request.endAt) : "");
  const [claimDeadline, setClaimDeadline] = useState(request.claimDeadline ? toLocalInput(request.claimDeadline) : "");
  const [newMemberId, setNewMemberId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (action === "reschedule" && new Date(startAt) >= new Date(endAt)) {
      setError("结束时间必须晚于开始时间");
      return;
    }
    if (action === "replace" && !newMemberId) {
      setError("请选择接替的部员");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      if (action === "reject") {
        const result = await adjustmentApi.reject(request.id, note.trim());
        onHandled(result.message);
      } else if (action === "reschedule") {
        const result = await adjustmentApi.reschedule(request.id, {
          startAt: fromLocalInput(startAt),
          endAt: fromLocalInput(endAt),
          claimDeadline: fromLocalInput(claimDeadline),
          resolutionNote: note.trim()
        });
        onHandled(result.message);
      } else {
        const result = await adjustmentApi.replace(request.id, Number(newMemberId), note.trim());
        onHandled(result.message);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "处理失败，请刷新后重试");
      setSubmitting(false);
    }
  };

  return (
    <Modal title="处理调整申请" eyebrow="ADJUSTMENT REVIEW" onClose={onClose}>
      <div className="request-summary"><span className="avatar">{request.memberName.slice(0, 1)}</span><div><h3>{request.memberName} · {request.taskTitle || "任务调整"}</h3>{request.startAt && <p>{formatDateTime(request.startAt)}{request.location ? ` · ${request.location}` : ""}</p>}</div></div>
      <blockquote className="reason-block">{request.reason}</blockquote>
      <div className="segmented-control three" aria-label="处理方式">
        <button type="button" className={action === "reject" ? "active" : ""} onClick={() => { setAction("reject"); setError(""); }}>驳回申请</button>
        <button type="button" className={action === "reschedule" ? "active" : ""} onClick={() => { setAction("reschedule"); setError(""); }}>修改时间</button>
        <button type="button" className={action === "replace" ? "active" : ""} onClick={() => { setAction("replace"); setError(""); }}>更换人员</button>
      </div>
      <form className="stack-form" onSubmit={submit}>
        <ErrorMessage message={error} />
        {action === "reschedule" && <div className="form-grid two-columns">
          <label className="field"><span>新的开始时间</span><input type="datetime-local" value={startAt} onChange={(event) => setStartAt(event.target.value)} required /></label>
          <label className="field"><span>新的结束时间</span><input type="datetime-local" value={endAt} onChange={(event) => setEndAt(event.target.value)} required /></label>
          <label className="field full-span"><span>新的领取截止时间</span><input type="datetime-local" value={claimDeadline} onChange={(event) => setClaimDeadline(event.target.value)} required /></label>
        </div>}
        {action === "replace" && <label className="field"><span>接替部员</span><select value={newMemberId} onChange={(event) => setNewMemberId(event.target.value)} required><option value="">请选择启用中的部员</option>{members.filter((member) => member.is_active).map((member) => <option key={member.id} value={member.id}>{member.name}（@{member.username}）</option>)}</select></label>}
        <label className="field"><span>处理说明 <small>选填，最多 1000 字</small></span><textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} maxLength={1000} placeholder={action === "reject" ? "说明维持原安排的原因" : "补充本次处理说明"} /></label>
        <p className="form-note">{action === "reject" ? "驳回后，该部员恢复为待领取状态。" : action === "reschedule" ? "改期后，该任务所有参与人都需要重新领取。" : "换人后，原安排取消，新部员进入待领取状态。"}</p>
        <div className="form-actions"><button type="button" className="button button-quiet" onClick={onClose} disabled={submitting}>取消</button><button type="submit" className="button button-primary" disabled={submitting}>{submitting ? "正在提交…" : "确认处理"}</button></div>
      </form>
    </Modal>
  );
}
