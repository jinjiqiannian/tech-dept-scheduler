import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { assignmentApi, downloadAttachment } from "../api/client";
import type { Assignment, Deliverable } from "../types";
import { formatBytes } from "../utils/date";
import { ConfirmModal } from "./ConfirmModal";
import { ErrorMessage, LoadingState, SuccessMessage } from "./Feedback";
import { Icon } from "./Icon";

export function DeliverablePanel({ assignment, editable }: { assignment: Assignment; editable: boolean }) {
  const [deliverable, setDeliverable] = useState<Deliverable | null>(null);
  const [content, setContent] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: number; filename: string } | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await assignmentApi.getDeliverable(assignment.id);
      setDeliverable(data.deliverable);
      setContent(data.deliverable.content);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "成果加载失败");
    } finally {
      setLoading(false);
    }
  }, [assignment.id]);

  useEffect(() => { void load(); }, [load]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const data = await assignmentApi.saveDeliverable(assignment.id, content);
      setDeliverable(data.deliverable);
      setSuccess("成果说明已保存");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "成果保存失败，请重试");
    } finally {
      setSaving(false);
    }
  };

  const upload = async () => {
    if (uploading || !files.length) return;
    if (files.length > 5) {
      setError("每次最多上传 5 个文件");
      return;
    }
    if (files.some((file) => file.size > 10 * 1024 * 1024)) {
      setError("单个文件不能超过 10MB");
      return;
    }
    setUploading(true);
    setError("");
    setSuccess("");
    try {
      const data = await assignmentApi.uploadAttachments(assignment.id, files);
      setDeliverable(data.deliverable);
      setFiles([]);
      if (fileInput.current) fileInput.current.value = "";
      setSuccess("附件已上传");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "附件上传失败，请重试");
    } finally {
      setUploading(false);
    }
  };

  const download = async (id: number, filename: string) => {
    if (downloadingId !== null) return;
    setDownloadingId(id);
    setError("");
    try {
      await downloadAttachment(id, filename);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "附件下载失败");
    } finally {
      setDownloadingId(null);
    }
  };

  const remove = async (id: number, filename: string) => {
    if (deletingId !== null) return;
    setPendingDelete({ id, filename });
  };

  const confirmDelete = async () => {
    if (!pendingDelete || deletingId !== null) return;
    const { id } = pendingDelete;
    setDeletingId(id);
    setError("");
    setSuccess("");
    try {
      await assignmentApi.deleteAttachment(assignment.id, id);
      setDeliverable((current) => current ? { ...current, attachments: current.attachments.filter((item) => item.id !== id) } : current);
      setSuccess("附件已删除");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "附件删除失败");
    } finally {
      setDeletingId(null);
      setPendingDelete(null);
    }
  };

  return (
    <section className="deliverable-panel">
      <div className="section-title-row"><div><p className="eyebrow">WORK OUTPUT</p><h3>{editable ? "我的成果" : `${assignment.memberName}的成果`}</h3></div>{deliverable?.updatedAt && <span className="section-note">已保存</span>}</div>
      {loading ? <LoadingState label="正在读取成果…" /> : <>
        <ErrorMessage message={error} onRetry={() => void load()} />
        <SuccessMessage message={success} />
        <form onSubmit={save} className="deliverable-form">
          <label className="field"><span>成果说明</span><textarea value={content} onChange={(event) => setContent(event.target.value)} readOnly={!editable} rows={4} maxLength={5000} placeholder={editable ? "记录完成内容、文件说明或需要交接的信息" : "尚未填写成果说明"} /></label>
          {editable && <button className="button button-secondary button-small align-self-end" type="submit" disabled={saving}>{saving ? "正在保存…" : "保存成果说明"}</button>}
        </form>
        <div className="attachment-block">
          <div className="attachment-heading"><strong>附件</strong><span>{deliverable?.attachments.length || 0} 个文件</span></div>
          {deliverable?.attachments.length ? <ul className="attachment-list">{deliverable.attachments.map((attachment) => <li key={attachment.id}><Icon name="file" /><div><strong>{attachment.originalName}</strong><span>{formatBytes(attachment.sizeBytes)}</span></div><button type="button" className="icon-button" onClick={() => void download(attachment.id, attachment.originalName)} disabled={downloadingId === attachment.id} aria-label={`下载 ${attachment.originalName}`}><Icon name="download" /></button>{editable && <button type="button" className="icon-button danger" onClick={() => void remove(attachment.id, attachment.originalName)} disabled={deletingId === attachment.id} aria-label={`删除 ${attachment.originalName}`}><Icon name="trash" /></button>}</li>)}</ul> : <p className="muted-text">暂无附件</p>}
          {editable && <div className="upload-control"><label className="file-picker"><Icon name="plus" /><span>{files.length ? `已选择 ${files.length} 个文件` : "选择附件"}</span><input ref={fileInput} type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.xls,.xlsx,.zip" onChange={(event) => { setFiles(Array.from(event.target.files || [])); setError(""); setSuccess(""); }} /></label><button className="button button-primary button-small" type="button" onClick={() => void upload()} disabled={!files.length || uploading}>{uploading ? "正在上传…" : "上传附件"}</button><p>支持图片、PDF、Office 文档和 ZIP；单次最多 5 个，每个不超过 10MB。</p></div>}
        </div>
      </>}
      {pendingDelete && <ConfirmModal
        eyebrow="DELETE FILE"
        title={`删除附件「${pendingDelete.filename}」？`}
        description={<p>删除后文件会从服务器移除，无法恢复；成果说明不受影响。</p>}
        confirmLabel="删除"
        busy={deletingId === pendingDelete.id}
        onConfirm={() => void confirmDelete()}
        onClose={() => setPendingDelete(null)}
      />}
    </section>
  );
}
