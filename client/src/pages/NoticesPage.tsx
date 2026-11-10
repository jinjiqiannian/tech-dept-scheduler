import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { noticeApi } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { EmptyState, ErrorMessage, LoadingState, SuccessMessage } from "../components/Feedback";
import { Icon } from "../components/Icon";
import { NoticeForm } from "../components/NoticeForm";
import type { Notice } from "../types";
import { formatFullDateTime } from "../utils/date";

export function NoticesPage() {
  const { user } = useAuth();
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await noticeApi.list();
      setNotices(data.notices);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "通知加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="page enter-animation">
      <header className="page-header"><div><p className="eyebrow">DEPARTMENT BULLETIN</p><h1>部门通知</h1><p>重要事项统一发布，按时间倒序归档。</p></div>{user?.role === "leader" && <button className="button button-primary" type="button" onClick={() => setCreating(true)}><Icon name="plus" />发布通知</button>}</header>
      <ErrorMessage message={error} onRetry={() => void load()} />
      <SuccessMessage message={success} />
      {loading ? <LoadingState label="正在读取部门通知…" /> : notices.length === 0 ? <EmptyState title="暂时没有部门通知" description={user?.role === "leader" ? "发布第一条通知，让成员了解最新安排。" : "部长发布通知后，会显示在这里。"} /> : <div className="notice-list">{notices.map((notice, index) => <article className="notice-item paper-panel" key={notice.id}><div className="notice-index">{String(index + 1).padStart(2, "0")}</div><Link to={`/notices/${notice.id}`} className="notice-content"><p className="notice-date">{formatFullDateTime(notice.createdAt)} · {notice.creatorName}</p><h2>{notice.title}</h2><p>{notice.body}</p><span className="text-link">阅读全文<Icon name="right" size={16} /></span></Link></article>)}</div>}
      {creating && <NoticeForm notice={null} onClose={() => setCreating(false)} onSaved={(message) => { setCreating(false); setSuccess(message); void load(); }} />}
    </div>
  );
}
