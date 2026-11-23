import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { noticeApi } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { ConfirmModal } from "../components/ConfirmModal";
import { EmptyState, ErrorMessage, LoadingState, SuccessMessage } from "../components/Feedback";
import { Icon } from "../components/Icon";
import { NoticeForm } from "../components/NoticeForm";
import type { Notice } from "../types";
import { formatFullDateTime } from "../utils/date";

export function NoticeDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError("");
    try {
      const data = await noticeApi.get(Number(id));
      setNotice(data.notice);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "通知加载失败");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const remove = async () => {
    if (!notice || deleting) return;
    setConfirmingDelete(true);
  };

  const confirmRemove = async () => {
    if (!notice || deleting) return;
    setDeleting(true);
    setError("");
    try {
      await noticeApi.delete(notice.id);
      navigate("/notices", { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "通知删除失败");
      setDeleting(false);
      setConfirmingDelete(false);
    }
  };

  if (loading && !notice) return <LoadingState label="正在打开通知…" />;
  if (!notice) return <div className="page"><ErrorMessage message={error} onRetry={() => void load()} /><EmptyState title="通知不存在" description="通知可能已被删除。" /><Link to="/notices" className="button button-secondary">返回通知列表</Link></div>;

  return (
    <div className="page narrow-page enter-animation">
      <div className="detail-nav-row"><Link to="/notices" className="back-link"><Icon name="left" size={17} />返回通知列表</Link>{user?.role === "leader" && <div className="detail-admin-actions"><button className="button button-quiet button-small" type="button" onClick={() => setEditing(true)}><Icon name="edit" size={16} />编辑</button><button className="button button-danger-quiet button-small" type="button" onClick={() => void remove()} disabled={deleting}><Icon name="trash" size={16} />{deleting ? "删除中…" : "删除"}</button></div>}</div>
      <ErrorMessage message={error} />
      <SuccessMessage message={success} />
      <article className="notice-detail paper-panel"><div className="notice-detail-label"><span>部门通知</span><strong>NOTICE / {String(notice.id).padStart(3, "0")}</strong></div><p className="notice-date">{formatFullDateTime(notice.createdAt)}</p><h1>{notice.title}</h1><div className="notice-author"><span className="avatar small">{notice.creatorName.slice(0, 1)}</span><span>发布人：{notice.creatorName}</span>{notice.updatedAt !== notice.createdAt && <span>· 已编辑</span>}</div><div className="notice-body">{notice.body}</div><footer>技术部 · 周末工作台</footer></article>
      {editing && <NoticeForm notice={notice} onClose={() => setEditing(false)} onSaved={(message) => { setEditing(false); setSuccess(message); void load(); }} />}
      {confirmingDelete && <ConfirmModal
        eyebrow="DELETE NOTICE"
        title="删除这条通知？"
        description={<p>删除后通知会从列表消失，无法恢复。</p>}
        confirmLabel="删除"
        busy={deleting}
        onConfirm={() => void confirmRemove()}
        onClose={() => setConfirmingDelete(false)}
      />}
    </div>
  );
}
