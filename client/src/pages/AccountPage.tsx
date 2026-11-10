import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ErrorMessage } from "../components/Feedback";
import { Icon } from "../components/Icon";

export function AccountPage() {
  const { user, changePassword } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (newPassword.length < 8) {
      setError("新密码至少 8 位");
      return;
    }
    if (newPassword !== confirmation) {
      setError("两次输入的新密码不一致");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await changePassword(currentPassword, newPassword);
      navigate("/login", { replace: true, state: { message: "密码已修改，请使用新密码重新登录" } });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "密码修改失败，请重试");
      setSubmitting(false);
    }
  };

  return (
    <div className="page narrow-page enter-animation">
      <header className="page-header"><div><p className="eyebrow">ACCOUNT & SECURITY</p><h1>账号设置</h1><p>管理登录凭证，修改密码后所有会话都会退出。</p></div></header>
      <section className="account-card paper-panel">
        <div className="account-profile"><span className="avatar large">{user?.name.slice(0, 1)}</span><div><h2>{user?.name}</h2><p>@{user?.username} · {user?.role === "leader" ? "部长" : "部员"}</p></div></div>
        <div className="section-divider" />
        <form onSubmit={submit} className="stack-form">
          <div className="section-heading"><Icon name="password" /><div><h2>修改密码</h2><p>新密码需为 8–128 位</p></div></div>
          <ErrorMessage message={error} />
          <label className="field"><span>当前密码</span><input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" required /></label>
          <label className="field"><span>新密码</span><input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={128} required /></label>
          <label className="field"><span>确认新密码</span><input type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" minLength={8} maxLength={128} required /></label>
          <button className="button button-primary" type="submit" disabled={submitting}>{submitting ? "正在修改…" : "确认修改密码"}</button>
        </form>
      </section>
    </div>
  );
}
