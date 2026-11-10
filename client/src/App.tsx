import type { ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import { AppLayout } from "./components/AppLayout";
import { AccountPage } from "./pages/AccountPage";
import { CalendarPage } from "./pages/CalendarPage";
import { LeaderDashboard } from "./pages/LeaderDashboard";
import { LoginPage } from "./pages/LoginPage";
import { MembersPage } from "./pages/MembersPage";
import { MemberTasksPage } from "./pages/MemberTasksPage";
import { NoticeDetailPage } from "./pages/NoticeDetailPage";
import { NoticesPage } from "./pages/NoticesPage";
import { StatisticsPage } from "./pages/StatisticsPage";
import { TaskDetailPage } from "./pages/TaskDetailPage";
import type { Role } from "./types";

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={user?.role === "leader" ? "/board" : "/my"} replace />;
}

function ProtectedLayout() {
  const { user } = useAuth();
  const location = useLocation();
  return user ? <AppLayout /> : <Navigate to="/login" replace state={{ from: location.pathname }} />;
}

function RoleRoute({ role, children }: { role: Role; children: ReactNode }) {
  const { user } = useAuth();
  return user?.role === role ? children : <HomeRedirect />;
}

export default function App() {
  const { loading } = useAuth();
  if (loading) return <div className="app-loading"><span className="brand-seal">技</span><div className="loading-line"><span /></div><p>正在恢复工作台会话…</p></div>;

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedLayout />}>
        <Route index element={<HomeRedirect />} />
        <Route path="/board" element={<RoleRoute role="leader"><LeaderDashboard /></RoleRoute>} />
        <Route path="/my" element={<RoleRoute role="member"><MemberTasksPage /></RoleRoute>} />
        <Route path="/tasks/:id" element={<TaskDetailPage />} />
        <Route path="/notices" element={<NoticesPage />} />
        <Route path="/notices/:id" element={<NoticeDetailPage />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/statistics" element={<RoleRoute role="leader"><StatisticsPage /></RoleRoute>} />
        <Route path="/members" element={<RoleRoute role="leader"><MembersPage /></RoleRoute>} />
        <Route path="/account" element={<AccountPage />} />
      </Route>
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
