import { Link } from "react-router-dom";
import type { Task } from "../types";
import { formatDateTime, formatTime } from "../utils/date";
import { Icon } from "./Icon";
import { OverdueBadge, StatusBadge } from "./StatusBadge";

interface TaskCardProps {
  task: Task;
  mode: "leader" | "member";
  busy?: boolean;
  onEdit?: () => void;
  onCopy?: () => void;
  onAccept?: () => void;
  onAdjust?: () => void;
}

export function TaskCard({ task, mode, busy = false, onEdit, onCopy, onAccept, onAdjust }: TaskCardProps) {
  const mine = task.myAssignment;
  const partners = mine ? task.assignments.filter((item) => item.id !== mine.id).map((item) => item.memberName) : [];
  const accepted = task.assignments.filter((item) => ["accepted", "in_progress", "completed"].includes(item.status)).length;

  return (
    <article className="task-card">
      <div className="task-card-index"><span>NO.</span>{String(task.id).padStart(3, "0")}</div>
      <div className="task-card-main">
        <header className="task-card-header">
          <div>
            <p className="task-date">{formatDateTime(task.startAt)} <span>— {formatTime(task.endAt)}</span></p>
            <Link to={`/tasks/${task.id}`} className="task-title-link"><h2>{task.title}</h2></Link>
          </div>
          {mode === "member" && mine ? <StatusBadge assignment={mine} /> : <span className="claim-count">{accepted}/{task.assignments.length} 已领取</span>}
        </header>
        <div className="task-meta-row">
          <span><Icon name="pin" size={17} />{task.location}</span>
          <span><Icon name="users" size={17} />{task.requiredCount} 人</span>
          {mode === "member" && <span className="partners">搭档：{partners.length ? partners.join("、") : "无"}</span>}
        </div>
        {mode === "member" && mine && (mine.claimOverdue || mine.completionOverdue) && <div className="badge-row">{mine.claimOverdue && <OverdueBadge type="claim" />}{mine.completionOverdue && <OverdueBadge type="completion" />}</div>}
        {mode === "leader" && (
          <div className="assignment-strip">
            {task.assignments.map((assignment) => <div className="assignment-person" key={assignment.id}><span className="person-name">{assignment.memberName}</span><StatusBadge assignment={assignment} />{assignment.claimOverdue && <OverdueBadge type="claim" />}{assignment.completionOverdue && <OverdueBadge type="completion" />}</div>)}
          </div>
        )}
        <footer className="task-card-actions">
          <Link to={`/tasks/${task.id}`} className="text-link">查看详情<Icon name="right" size={16} /></Link>
          <div>
            {mode === "leader" ? <>
              <button type="button" className="button button-quiet button-small" onClick={onCopy} disabled={busy}><Icon name="copy" size={16} />{busy ? "复制中…" : "复制到下周"}</button>
              <button type="button" className="button button-secondary button-small" onClick={onEdit}><Icon name="edit" size={16} />编辑</button>
            </> : mine?.status === "pending" ? <>
              <button type="button" className="button button-quiet button-small" onClick={onAdjust} disabled={busy}>申请调整</button>
              <button type="button" className="button button-primary button-small" onClick={onAccept} disabled={busy}><Icon name="check" size={16} />{busy ? "处理中…" : "确认领取"}</button>
            </> : mine?.status === "adjustment_requested" ? <span className="action-hint">部长处理中，原安排仍保留</span> : <Link to={`/tasks/${task.id}`} className="button button-secondary button-small">更新进度与成果</Link>}
          </div>
        </footer>
      </div>
    </article>
  );
}
