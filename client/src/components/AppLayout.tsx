import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ErrorMessage } from "./Feedback";
import { Icon, type IconName } from "./Icon";

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
}

const leaderNav: NavItem[] = [
  { to: "/board", label: "周任务", icon: "tasks" },
  { to: "/notices", label: "通知", icon: "notice" },
  { to: "/calendar", label: "日历", icon: "calendar" },
  { to: "/statistics", label: "统计", icon: "stats" },
  { to: "/members", label: "成员", icon: "members" }
];

const memberNav: NavItem[] = [
  { to: "/my", label: "我的任务", icon: "tasks" },
  { to: "/notices", label: "通知", icon: "notice" },
  { to: "/calendar", label: "日历", icon: "calendar" },
  { to: "/account", label: "我的", icon: "user" }
];

const pageTitles: Record<string, string> = {
  "/board": "周任务看板",
  "/my": "我的任务",
  "/notices": "部门通知",
  "/calendar": "部门日历",
  "/statistics": "工作量统计",
  "/members": "成员管理",
  "/account": "账号设置"
};

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");
  if (!user) return null;
  const nav = user.role === "leader" ? leaderNav : memberNav;
  const title = pageTitles[location.pathname] || (location.pathname.startsWith("/tasks/") ? "任务详情" : "技术部工作台");

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setError("");
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "退出失败，请重试");
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link to={user.role === "leader" ? "/board" : "/my"} className="brand">
          <span className="brand-seal">技</span>
          <span><strong>技术部</strong><small>周末值班单</small></span>
        </Link>
        <div className="sidebar-caption">DISPATCH DESK · 2026</div>
        <nav className="side-nav" aria-label="主要导航">
          {nav.map((item) => <NavLink key={item.to} to={item.to} className={({ isActive }) => isActive ? "active" : ""}><Icon name={item.icon} /><span>{item.label}</span></NavLink>)}
        </nav>
        <div className="sidebar-footer">
          <Link to="/account" className="user-card"><span className="avatar">{user.name.slice(0, 1)}</span><span><strong>{user.name}</strong><small>{user.role === "leader" ? "部长账号" : "部员账号"}</small></span></Link>
          <button type="button" className="logout-button" onClick={handleLogout} disabled={loggingOut}><Icon name="logout" />{loggingOut ? "正在退出" : "退出登录"}</button>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <Link to={user.role === "leader" ? "/board" : "/my"} className="mobile-brand"><span className="brand-seal">技</span><strong>技术部 · 值班单</strong></Link>
          <div className="desktop-page-title"><span className="eyebrow">WEEKEND DISPATCH</span><strong>{title}</strong></div>
          <div className="topbar-actions">
            {user.role === "leader" && <Link className="account-link" to="/account"><Icon name="password" /><span>修改密码</span></Link>}
            <button type="button" className="mobile-logout icon-button" onClick={handleLogout} disabled={loggingOut} aria-label="退出登录"><Icon name="logout" /></button>
          </div>
        </header>
        <main className="main-content">
          <ErrorMessage message={error} />
          <Outlet />
        </main>
      </div>

      <nav className="bottom-nav" aria-label="手机主要导航">
        {nav.map((item) => <NavLink key={item.to} to={item.to} className={({ isActive }) => isActive ? "active" : ""}><Icon name={item.icon} /><span>{item.label}</span></NavLink>)}
      </nav>
    </div>
  );
}
