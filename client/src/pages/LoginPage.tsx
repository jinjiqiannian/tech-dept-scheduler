import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ErrorMessage } from "../components/Feedback";
import { Icon } from "../components/Icon";

export function LoginPage() {
  const { user, login, error: sessionError, clearError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const message = (location.state as { message?: string } | null)?.message;

  if (user) return <Navigate to={user.role === "leader" ? "/board" : "/my"} replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    clearError();
    try {
      const current = await login(username, password);
      navigate(current.role === "leader" ? "/board" : "/my", { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "登录失败，请重试");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-intro">
        <div className="login-brand"><span className="brand-seal">技</span><span>技术部 · 周末工作台</span></div>
        <div className="login-statement">
          <p className="eyebrow light">WEEKEND DISPATCH SHEET</p>
          <h1>把周末安排，<br />写进同一张值班单。</h1>
          <p>任务、搭档、地点与进度清晰归档。<br />不用翻聊天记录，也不会错过确认。</p>
        </div>
        <div className="login-index"><span>01</span><p>明确任务<br /><small>安排与领取</small></p><span>02</span><p>协同执行<br /><small>进度与成果</small></p></div>
      </section>
      <section className="login-form-wrap">
        <form className="login-form" onSubmit={submit}>
          <p className="eyebrow">MEMBER SIGN IN</p>
          <h2>欢迎回来</h2>
          <p className="form-intro">使用部长分配的账号登录</p>
          {message && <div className="success-message"><Icon name="check" />{message}</div>}
          <ErrorMessage message={error || sessionError} />
          <label className="field"><span>登录账号</span><input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" placeholder="请输入账号" required autoFocus /></label>
          <label className="field"><span>密码</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" placeholder="请输入密码" required /></label>
          <button className="button button-primary button-large" type="submit" disabled={submitting}>{submitting ? <><span className="spinner light" />正在登录…</> : "进入工作台"}</button>
          <p className="login-help">登录状态将保持 30 天。账号问题请联系部长。</p>
        </form>
        <footer className="login-footer">TECH DEPARTMENT · 内部工作系统</footer>
      </section>
    </main>
  );
}
