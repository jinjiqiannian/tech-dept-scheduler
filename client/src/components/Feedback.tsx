import { Icon } from "./Icon";

export function LoadingState({ label = "正在读取最新安排…" }: { label?: string }) {
  return <div className="loading-state" role="status"><span className="spinner" />{label}</div>;
}

export function ErrorMessage({ message, onRetry }: { message: string; onRetry?: () => void }) {
  if (!message) return null;
  return <div className="error-message" role="alert"><Icon name="alert" /><span>{message}</span>{onRetry && <button type="button" className="text-button" onClick={onRetry}>重新加载</button>}</div>;
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return <div className="empty-state"><span className="empty-mark">—</span><h3>{title}</h3><p>{description}</p></div>;
}

export function SuccessMessage({ message }: { message: string }) {
  if (!message) return null;
  return <div className="success-message" role="status"><Icon name="check" />{message}</div>;
}
