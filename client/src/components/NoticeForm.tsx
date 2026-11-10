import { useState, type FormEvent } from "react";
import { noticeApi } from "../api/client";
import type { Notice } from "../types";
import { ErrorMessage } from "./Feedback";
import { Modal } from "./Modal";

export function NoticeForm({ notice, onClose, onSaved }: { notice: Notice | null; onClose: () => void; onSaved: (message: string) => void }) {
  const [title, setTitle] = useState(notice?.title || "");
  const [body, setBody] = useState(notice?.body || "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    try {
      if (notice) await noticeApi.update(notice.id, title.trim(), body.trim());
      else await noticeApi.create(title.trim(), body.trim());
      onSaved(notice ? "通知已更新" : "通知已发布");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "通知保存失败，请重试");
      setSubmitting(false);
    }
  };

  return (
    <Modal title={notice ? "编辑通知" : "发布部门通知"} eyebrow="DEPARTMENT NOTICE" onClose={onClose}>
      <form className="stack-form" onSubmit={submit}>
        <ErrorMessage message={error} />
        <label className="field"><span>通知标题</span><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="一句话说明通知主题" required /></label>
        <label className="field"><span>通知内容</span><textarea value={body} onChange={(event) => setBody(event.target.value)} rows={9} maxLength={5000} placeholder="写下完整通知内容、时间与注意事项" required /></label>
        <div className="form-actions"><button type="button" className="button button-quiet" onClick={onClose} disabled={submitting}>取消</button><button type="submit" className="button button-primary" disabled={submitting}>{submitting ? "正在保存…" : notice ? "保存修改" : "立即发布"}</button></div>
      </form>
    </Modal>
  );
}
